import 'dotenv/config';
import express from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';

const execFileAsync = promisify(execFile);
import * as webPush from 'web-push';
import {
  buildCircleMessagePushPayload,
  isValidPushEndpointUrl,
  isValidPushSubscriptionPayload,
  normalizeVapidKey,
  normalizeVapidSubject,
  sanitizeSafeThreadId,
  type PushSubscriptionPayload,
  type WebPushNotificationPayload,
} from './src/utils/push.ts';
import {
  clampByteRangeChunk,
  classifyFfprobeFailure,
  formatVideoInvalidReason,
  parseFfprobeJsonOutput,
  planVideoNormalization,
  selectPrimaryAvStreams,
  VIDEO_RANGE_CHUNK_BYTES,
  type FfprobeStreamLike,
  type VideoProbeInfo,
} from './src/utils/videoUpload.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Cached exchange rate to avoid hammering external API
let cachedRate: {
  rate: number;
  updatedAt: string;
  fetchedAtMs: number;
  provider: string;
} | null = null;

const FALLBACK_TWD_TO_PHP = 1.82;
const RATE_TTL_MS = 60 * 1000;

// ---- Server-side 5-minute Phone OTP store (salted scrypt hashes only, zero plaintext) ----
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 seconds
const OTP_MAX_ATTEMPTS = 5;
const otpSessionSecret = process.env.OTP_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

interface OtpRecord {
  salt: string;
  hashHex: string;
  expiresAt: number;
  lastSentAt: number;
  attempts: number;
}

const otpStore = new Map<string, OtpRecord>();

function normalizeE164Server(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[\s\-()]/g, '');
  if (!/^\+[1-9]\d{7,14}$/.test(cleaned)) return null;
  return cleaned;
}

function hashOtpCode(code: string, salt: string): string {
  return crypto.scryptSync(code, salt, 32).toString('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function stripWrappingQuotes(raw?: string): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

interface TwilioReadiness {
  accountSidReady: boolean;
  authTokenReady: boolean;
  fromNumberReady: boolean;
  smsConfigured: boolean;
}

function getTwilioReadiness(): TwilioReadiness {
  const sid = stripWrappingQuotes(process.env.TWILIO_ACCOUNT_SID);
  const token = stripWrappingQuotes(process.env.TWILIO_AUTH_TOKEN);
  const from = stripWrappingQuotes(process.env.TWILIO_FROM_NUMBER);
  const accountSidReady = /^AC[a-f0-9]{32}$/i.test(sid);
  const authTokenReady = token.length >= 20 && !/^(your_|my_|placeholder|enter_|xxx)/i.test(token);
  const normalizedFrom = from.startsWith('+') ? from : `+${from.replace(/\D/g, '')}`;
  const fromNumberReady =
    /^MG[a-f0-9]{32}$/i.test(from) || /^\+[1-9]\d{6,14}$/.test(normalizedFrom);
  return {
    accountSidReady,
    authTokenReady,
    fromNumberReady,
    smsConfigured: accountSidReady && authTokenReady && fromNumberReady,
  };
}

function getTwilioConfig(): { sid: string; token: string; from: string } | null {
  const readiness = getTwilioReadiness();
  if (!readiness.smsConfigured) return null;
  const sid = stripWrappingQuotes(process.env.TWILIO_ACCOUNT_SID);
  const token = stripWrappingQuotes(process.env.TWILIO_AUTH_TOKEN);
  const from = stripWrappingQuotes(process.env.TWILIO_FROM_NUMBER);
  return { sid, token, from };
}

function formatTwilioError(status: number, rawBody: string): string {
  let code: number | undefined;
  let message = '';
  try {
    const parsed = JSON.parse(rawBody) as { code?: unknown; message?: unknown };
    if (typeof parsed.code === 'number') code = parsed.code;
    if (typeof parsed.message === 'string') message = parsed.message;
  } catch {
    // Non-JSON response
  }

  switch (code) {
    case 20003:
      return 'Twilio rejected your TWILIO_ACCOUNT_SID or TWILIO_AUTH_TOKEN. Double-check both values in AI Studio Secrets.';
    case 21211:
      return 'That recipient phone number is invalid. Check the country code (TW +886 uses 9 digits; PH +63 uses 10 digits).';
    case 21212:
    case 21606:
      return 'Your TWILIO_FROM_NUMBER is not a valid SMS-enabled Twilio number. Include the + country code (for example +14155551234).';
    case 21408:
      return 'Twilio SMS geo-permissions are turned off for this country. Enable it in Twilio Console → Messaging → Settings → Geo permissions.';
    case 21608:
      return 'Twilio trial accounts can only text verified numbers. Add this phone number under Twilio Console → Verified Caller IDs, or upgrade your Twilio account.';
    case 21614:
      return 'That phone number cannot receive SMS text messages.';
    case 21659:
    case 21660:
      return 'Your TWILIO_FROM_NUMBER does not belong to this Twilio account.';
    case 21612:
      return 'Twilio cannot send SMS to this destination from your selected sender number.';
    default: {
      const sanitized = message
        .replace(/AC[a-f0-9]{32}/gi, '[SID]')
        .replace(/[A-Za-z0-9+/=]{32,}/g, '[REDACTED]')
        .slice(0, 140);
      if (code && sanitized) {
        return `Twilio could not send SMS (error ${code}): ${sanitized}`;
      }
      if (code) {
        return `Twilio could not send SMS (error ${code}). Check your Twilio Console logs.`;
      }
      return `Could not deliver SMS message (provider HTTP ${status}). Check your Twilio settings and phone number.`;
    }
  }
}

function buildPhoneUid(phone: string): string {
  const digest = crypto.createHash('sha256').update(phone).digest('hex').slice(0, 16);
  return `phone_${digest}`;
}

function signPhoneProof(uid: string, phone: string): string {
  const payload = Buffer.from(JSON.stringify({ uid, phone, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', otpSessionSecret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

let cachedAi: { key: string; client: GoogleGenAI } | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (cachedAi && cachedAi.key === apiKey) {
    return cachedAi.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedAi = { key: apiKey, client };
  return client;
}

// Dedicated module-scope v1beta client for Gemini TTS (required for gemini-3.8-flash-lite-tts).
let cachedAudioAi: { key: string; client: GoogleGenAI } | null = null;
function getAudioGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (cachedAudioAi && cachedAudioAi.key === apiKey) {
    return cachedAudioAi.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  cachedAudioAi = { key: apiKey, client };
  return client;
}

const MAX_TTS_CACHE = 40;
const ttsAudioCache = new Map<string, { audioBase64: string; mimeType: string }>();

function cleanTextForTts(raw: string): string {
  return raw
    .replace(/[*_`#>~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/NT\$\s*([\d,]+(?:\.\d+)?)/gi, '$1 NTD')
    .replace(/₱\s*([\d,]+(?:\.\d+)?)/g, '$1 pesos')
    .replace(/[→↔]/g, ' to ')
    .replace(/[·•|]/g, ', ')
    .replace(/([!?.,])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 480);
}

const HUMAN_MALE_VOICE_STYLE =
  'A real, warm, friendly young man speaking casually to a close friend. Natural human rhythm, relaxed gentle tone, subtle smile in the voice, soft breathing pauses between sentences, expressive and lifelike — never robotic or like a newsreader.';

// Pin one single voice model (gemini-3.8-flash-lite-tts, Charon) so Devey's voice never drifts mid-conversation.
const DEVEY_TTS_MODEL = 'gemini-3.8-flash-lite-tts' as const;
const DEVEY_TTS_VOICE = 'Charon' as const;

async function synthesizeDeveyVoice(
  rawText: string,
  lang: string | undefined,
  timeoutMs = 12000
): Promise<{ audioBase64: string; mimeType: string; cached: boolean; model?: string } | null> {
  const audioAi = getAudioGeminiClient();
  if (!audioAi) return null;

  const cleanText = cleanTextForTts(rawText);
  if (!cleanText) return null;

  const speechLang = lang === 'zh-TW' ? 'zh-TW' : 'en-US';
  const cacheKey = `${DEVEY_TTS_MODEL}|${DEVEY_TTS_VOICE}|${speechLang}|${cleanText}`;
  const cachedTts = ttsAudioCache.get(cacheKey);
  if (cachedTts) {
    return {
      audioBase64: cachedTts.audioBase64,
      mimeType: cachedTts.mimeType,
      cached: true,
      model: DEVEY_TTS_MODEL,
    };
  }

  let lastError: unknown = null;
  // Retry the exact same model & voice once on transient errors rather than switching to another voice/model
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const ttsPromise = audioAi.interactions.create({
        model: DEVEY_TTS_MODEL,
        input: [
          {
            type: 'text',
            text: cleanText,
            annotations: [
              {
                type: 'speech_metadata',
                style: HUMAN_MALE_VOICE_STYLE,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: speechLang,
              voice: DEVEY_TTS_VOICE,
            },
          ],
        },
        store: false,
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('TTS_TIMEOUT')), timeoutMs);
      });

      const interaction = await Promise.race([ttsPromise, timeoutPromise]);
      const audio = interaction.output_audio;
      if (!audio?.data) {
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          continue;
        }
        break;
      }

      const mimeType = audio.mime_type || 'audio/wav';
      if (ttsAudioCache.size >= MAX_TTS_CACHE) {
        const oldestKey = ttsAudioCache.keys().next().value;
        if (oldestKey) ttsAudioCache.delete(oldestKey);
      }
      ttsAudioCache.set(cacheKey, { audioBase64: audio.data, mimeType });
      return { audioBase64: audio.data, mimeType, cached: false, model: DEVEY_TTS_MODEL };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      if (attempt === 0 && (msg.includes('429') || msg.includes('503') || msg.includes('500') || msg.includes('fetch') || msg === 'TTS_TIMEOUT')) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        continue;
      }
      break;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  if (lastError) {
    throw lastError;
  }
  return null;
}

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), geolocation=(), payment=(), microphone=(self)'
    );
    next();
  });
  app.use(express.json({ limit: '6mb' }));

  // ---- Social Media Upload & Streaming (verified Firebase ID token, allowlisted MIME + magic bytes) ----
  const SOCIAL_MEDIA_DIR = path.resolve(__dirname, '.data', 'social-media');
  const SOCIAL_CHUNKS_DIR = path.resolve(SOCIAL_MEDIA_DIR, '.chunks');
  fs.mkdirSync(SOCIAL_MEDIA_DIR, { recursive: true });
  fs.mkdirSync(SOCIAL_CHUNKS_DIR, { recursive: true });
  const SOCIAL_CHUNK_MAX_BYTES = 16 * 1024 * 1024; // Per-chunk transport safety cap (client uses 4 MB chunks)
  const SOCIAL_MIN_FREE_DISK_BYTES = 128 * 1024 * 1024; // 128 MB disk safety headroom
  const SOCIAL_UPLOAD_WINDOW_MS = 10 * 60 * 1000;
  const SOCIAL_UPLOAD_MAX_PER_WINDOW = 60;
  const SOCIAL_STALE_CHUNK_TTL_MS = 24 * 60 * 60 * 1000;
  const socialUploadLog = new Map<string, number[]>();

  // Clean ONLY abandoned incomplete chunk uploads older than 24h; never touch finalized media files
  const cleanupStaleSocialChunks = async () => {
    try {
      const entries = await fs.promises.readdir(SOCIAL_CHUNKS_DIR, { withFileTypes: true });
      const cutoff = Date.now() - SOCIAL_STALE_CHUNK_TTL_MS;
      for (const entry of entries) {
        const entryPath = path.resolve(SOCIAL_CHUNKS_DIR, entry.name);
        if (!entryPath.startsWith(SOCIAL_CHUNKS_DIR + path.sep)) continue;
        try {
          const st = await fs.promises.stat(entryPath);
          if (st.mtimeMs < cutoff) {
            await fs.promises.rm(entryPath, { recursive: true, force: true });
          }
        } catch {
          // Ignore individual stat/unlink races
        }
      }
    } catch {
      // Ignore if chunks dir temporarily unreadable
    }
  };
  void cleanupStaleSocialChunks();
  const chunkCleanupTimer = setInterval(() => {
    void cleanupStaleSocialChunks();
  }, 60 * 60 * 1000);
  chunkCleanupTimer.unref?.();

  const SOCIAL_MEDIA_MIME_MAP: Record<string, { ext: string; mediaType: 'image' | 'video' | 'audio' | 'file' }> = {
    'image/jpeg': { ext: 'jpg', mediaType: 'image' },
    'image/png': { ext: 'png', mediaType: 'image' },
    'image/webp': { ext: 'webp', mediaType: 'image' },
    'video/mp4': { ext: 'mp4', mediaType: 'video' },
    'video/mp4v-es': { ext: 'mp4', mediaType: 'video' },
    'video/h264': { ext: 'mp4', mediaType: 'video' },
    'video/x-h264': { ext: 'mp4', mediaType: 'video' },
    'video/avc': { ext: 'mp4', mediaType: 'video' },
    'video/hevc': { ext: 'mp4', mediaType: 'video' },
    'video/x-hevc': { ext: 'mp4', mediaType: 'video' },
    'video/h265': { ext: 'mp4', mediaType: 'video' },
    'video/x-h265': { ext: 'mp4', mediaType: 'video' },
    'application/mp4': { ext: 'mp4', mediaType: 'video' },
    'video/webm': { ext: 'webm', mediaType: 'video' },
    'video/x-webm': { ext: 'webm', mediaType: 'video' },
    'video/quicktime': { ext: 'mov', mediaType: 'video' },
    'video/x-quicktime': { ext: 'mov', mediaType: 'video' },
    'video/mov': { ext: 'mov', mediaType: 'video' },
    'video/x-m4v': { ext: 'm4v', mediaType: 'video' },
    'video/m4v': { ext: 'm4v', mediaType: 'video' },
    'video/3gp': { ext: '3gp', mediaType: 'video' },
    'video/3gpp': { ext: '3gp', mediaType: 'video' },
    'video/x-3gpp': { ext: '3gp', mediaType: 'video' },
    'video/3gpp2': { ext: '3gp', mediaType: 'video' },
    'video/x-3gpp2': { ext: '3gp', mediaType: 'video' },
    'video/mkv': { ext: 'mkv', mediaType: 'video' },
    'video/matroska': { ext: 'mkv', mediaType: 'video' },
    'video/x-matroska': { ext: 'mkv', mediaType: 'video' },
    'video/x-msvideo': { ext: 'avi', mediaType: 'video' },
    'video/avi': { ext: 'avi', mediaType: 'video' },
    'video/msvideo': { ext: 'avi', mediaType: 'video' },
    'video/x-ms-avi': { ext: 'avi', mediaType: 'video' },
    'video/mpeg': { ext: 'mpeg', mediaType: 'video' },
    'video/mpg': { ext: 'mpeg', mediaType: 'video' },
    'video/x-mpeg': { ext: 'mpeg', mediaType: 'video' },
    'video/x-mpg': { ext: 'mpeg', mediaType: 'video' },
    'video/ogg': { ext: 'ogv', mediaType: 'video' },
    'video/ogv': { ext: 'ogv', mediaType: 'video' },
    'application/ogg': { ext: 'ogv', mediaType: 'video' },
    'video/x-flv': { ext: 'flv', mediaType: 'video' },
    'video/flv': { ext: 'flv', mediaType: 'video' },
    'video/x-flash-video': { ext: 'flv', mediaType: 'video' },
    'video/mp2t': { ext: 'ts', mediaType: 'video' },
    'video/ts': { ext: 'ts', mediaType: 'video' },
    'video/x-m2ts': { ext: 'ts', mediaType: 'video' },
    'video/vnd.dlna.mpeg-tts': { ext: 'ts', mediaType: 'video' },
    'video/x-ms-wmv': { ext: 'wmv', mediaType: 'video' },
    'video/wmv': { ext: 'wmv', mediaType: 'video' },
    'video/x-ms-asf': { ext: 'wmv', mediaType: 'video' },
    'video/asf': { ext: 'wmv', mediaType: 'video' },
    'audio/mpeg': { ext: 'mp3', mediaType: 'audio' },
    'audio/mp3': { ext: 'mp3', mediaType: 'audio' },
    'audio/mp4': { ext: 'm4a', mediaType: 'audio' },
    'audio/x-m4a': { ext: 'm4a', mediaType: 'audio' },
    'audio/m4a': { ext: 'm4a', mediaType: 'audio' },
    'audio/wav': { ext: 'wav', mediaType: 'audio' },
    'audio/x-wav': { ext: 'wav', mediaType: 'audio' },
    'audio/wave': { ext: 'wav', mediaType: 'audio' },
    'audio/ogg': { ext: 'ogg', mediaType: 'audio' },
    'audio/aac': { ext: 'aac', mediaType: 'audio' },
    'audio/flac': { ext: 'flac', mediaType: 'audio' },
    'application/pdf': { ext: 'pdf', mediaType: 'file' },
    'text/plain': { ext: 'txt', mediaType: 'file' },
    'text/csv': { ext: 'csv', mediaType: 'file' },
    'application/zip': { ext: 'zip', mediaType: 'file' },
    'application/x-zip-compressed': { ext: 'zip', mediaType: 'file' },
    'application/msword': { ext: 'doc', mediaType: 'file' },
    'application/vnd.ms-excel': { ext: 'xls', mediaType: 'file' },
    'application/vnd.ms-powerpoint': { ext: 'ppt', mediaType: 'file' },
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { ext: 'docx', mediaType: 'file' },
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { ext: 'xlsx', mediaType: 'file' },
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': { ext: 'pptx', mediaType: 'file' },
  };

  const SOCIAL_EXT_TO_MIME: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/mp4',
    m4v: 'video/mp4',
    '3gp': 'video/3gpp',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    mpg: 'video/mpeg',
    mpeg: 'video/mpeg',
    ogv: 'video/ogg',
    flv: 'video/x-flv',
    ts: 'video/mp2t',
    wmv: 'video/x-ms-wmv',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    aac: 'audio/aac',
    flac: 'audio/flac',
    pdf: 'application/pdf',
    txt: 'text/plain; charset=utf-8',
    csv: 'text/csv; charset=utf-8',
    zip: 'application/zip',
    doc: 'application/msword',
    xls: 'application/vnd.ms-excel',
    ppt: 'application/vnd.ms-powerpoint',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  };

  const SOCIAL_ATTACHMENT_EXTS = new Set(['pdf', 'txt', 'csv', 'zip', 'doc', 'xls', 'ppt', 'docx', 'xlsx', 'pptx']);

  let cachedFirebaseApiKey: string | null = null;
  function getFirebaseWebApiKey(): string | null {
    if (cachedFirebaseApiKey) return cachedFirebaseApiKey;
    try {
      const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
      if (!fs.existsSync(configPath)) return null;
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { apiKey?: unknown };
      if (typeof parsed.apiKey === 'string' && parsed.apiKey.trim()) {
        cachedFirebaseApiKey = parsed.apiKey.trim();
        return cachedFirebaseApiKey;
      }
    } catch {
      // Ignore malformed config
    }
    return null;
  }

  async function verifyFirebaseIdTokenHeader(authHeader: string | undefined): Promise<string | null> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const idToken = authHeader.slice(7).trim();
    if (!idToken || idToken.length > 4096) return null;
    const apiKey = getFirebaseWebApiKey();
    if (!apiKey) return null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const resp = await fetch(
          `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
            signal: AbortSignal.timeout(8000),
          }
        );
        if (resp.status >= 500 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        if (!resp.ok) return null;
        const data = (await resp.json()) as {
          users?: Array<{ localId?: string; emailVerified?: boolean; phoneNumber?: string }>;
        };
        const account = data.users?.[0];
        if (!account?.localId) return null;
        if (!account.emailVerified && !account.phoneNumber) return null;
        return account.localId;
      } catch {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 250));
          continue;
        }
        return null;
      }
    }
    return null;
  }

  const ISO_BMFF_BOX_TAGS = new Set([
    'ftyp',
    'wide',
    'free',
    'skip',
    'moov',
    'moof',
    'mdat',
    'pnot',
    'styp',
    'sidx',
    'uuid',
    'meta',
    'emsg',
    'prft',
    'pdin',
  ]);

  function hasValidMediaSignature(buf: Buffer, mime: string): boolean {
    if (mime === 'text/plain' || mime === 'text/csv') {
      return buf.length >= 1 && !buf.includes(0);
    }
    if (mime === 'application/pdf') {
      return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
    }
    if (
      mime === 'application/zip' ||
      mime === 'application/x-zip-compressed' ||
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      return (
        buf.length >= 4 &&
        buf[0] === 0x50 &&
        buf[1] === 0x4b &&
        ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06))
      );
    }
    if (
      mime === 'application/msword' ||
      mime === 'application/vnd.ms-excel' ||
      mime === 'application/vnd.ms-powerpoint'
    ) {
      return (
        buf.length >= 8 &&
        buf[0] === 0xd0 &&
        buf[1] === 0xcf &&
        buf[2] === 0x11 &&
        buf[3] === 0xe0 &&
        buf[4] === 0xa1 &&
        buf[5] === 0xb1 &&
        buf[6] === 0x1a &&
        buf[7] === 0xe1
      );
    }
    if (buf.length < 12) return false;
    switch (mime) {
      case 'image/jpeg':
        return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
      case 'image/png':
        return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      case 'image/webp':
        return (
          buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buf.subarray(8, 12).toString('ascii') === 'WEBP'
        );
      case 'video/mp4':
      case 'video/mp4v-es':
      case 'video/h264':
      case 'video/x-h264':
      case 'video/avc':
      case 'video/hevc':
      case 'video/x-hevc':
      case 'video/h265':
      case 'video/x-h265':
      case 'application/mp4':
      case 'video/quicktime':
      case 'video/x-quicktime':
      case 'video/mov':
      case 'video/x-m4v':
      case 'video/m4v':
      case 'video/3gp':
      case 'video/3gpp':
      case 'video/x-3gpp':
      case 'video/3gpp2':
      case 'video/x-3gpp2':
        return ISO_BMFF_BOX_TAGS.has(buf.subarray(4, 8).toString('ascii'));
      case 'video/webm':
      case 'video/x-webm':
      case 'video/mkv':
      case 'video/matroska':
      case 'video/x-matroska':
        return buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
      case 'video/x-msvideo':
      case 'video/avi':
      case 'video/msvideo':
      case 'video/x-ms-avi':
        return (
          buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buf.subarray(8, 12).toString('ascii') === 'AVI '
        );
      case 'video/mpeg':
      case 'video/mpg':
      case 'video/x-mpeg':
      case 'video/x-mpg':
        return (
          (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && (buf[3] === 0xba || buf[3] === 0xb3)) ||
          buf[0] === 0x47
        );
      case 'video/ogg':
      case 'video/ogv':
      case 'application/ogg':
        return buf.subarray(0, 4).toString('ascii') === 'OggS';
      case 'video/x-flv':
      case 'video/flv':
      case 'video/x-flash-video':
        return buf.subarray(0, 3).toString('ascii') === 'FLV';
      case 'video/mp2t':
      case 'video/ts':
      case 'video/x-m2ts':
      case 'video/vnd.dlna.mpeg-tts':
        return buf[0] === 0x47 && (buf.length < 189 || buf[188] === 0x47);
      case 'video/x-ms-wmv':
      case 'video/wmv':
      case 'video/x-ms-asf':
      case 'video/asf':
        return (
          buf[0] === 0x30 &&
          buf[1] === 0x26 &&
          buf[2] === 0xb2 &&
          buf[3] === 0x75 &&
          buf[4] === 0x8e &&
          buf[5] === 0x66 &&
          buf[6] === 0xcf &&
          buf[7] === 0x11
        );
      case 'audio/mpeg':
      case 'audio/mp3':
        return (
          buf.subarray(0, 3).toString('ascii') === 'ID3' ||
          (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
        );
      case 'audio/mp4':
      case 'audio/x-m4a':
      case 'audio/m4a':
        return ISO_BMFF_BOX_TAGS.has(buf.subarray(4, 8).toString('ascii'));
      case 'audio/wav':
      case 'audio/x-wav':
      case 'audio/wave':
        return (
          buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buf.subarray(8, 12).toString('ascii') === 'WAVE'
        );
      case 'audio/ogg':
        return buf.subarray(0, 4).toString('ascii') === 'OggS';
      case 'audio/aac':
        return buf[0] === 0xff && (buf[1] === 0xf1 || buf[1] === 0xf9);
      case 'audio/flac':
        return buf.subarray(0, 4).toString('ascii') === 'fLaC';
      default:
        return false;
    }
  }

  function checkSocialUploadRate(uid: string): boolean {
    const now = Date.now();
    const recent = (socialUploadLog.get(uid) || []).filter(
      (ts) => now - ts < SOCIAL_UPLOAD_WINDOW_MS
    );
    if (recent.length >= SOCIAL_UPLOAD_MAX_PER_WINDOW) {
      socialUploadLog.set(uid, recent);
      return false;
    }
    recent.push(now);
    socialUploadLog.set(uid, recent);
    return true;
  }

  async function ensureDiskHeadroom(requiredBytes: number): Promise<boolean> {
    if (!Number.isFinite(requiredBytes) || requiredBytes <= 0) return true;
    try {
      const stats = await fs.promises.statfs(SOCIAL_MEDIA_DIR);
      const freeBytes = Number(stats.bavail) * Number(stats.bsize);
      if (Number.isFinite(freeBytes) && freeBytes < requiredBytes + SOCIAL_MIN_FREE_DISK_BYTES) {
        return false;
      }
    } catch {
      // Proceed if statfs is unsupported
    }
    return true;
  }

  async function syncAndRenameMediaFile(partPath: string, targetPath: string): Promise<void> {
    let fh: fs.promises.FileHandle | null = null;
    try {
      fh = await fs.promises.open(partPath, 'r');
      await fh.sync();
    } catch {
      // Some container overlays do not support fsync on read descriptors; proceed safely
    } finally {
      if (fh) {
        await fh.close().catch(() => {});
      }
    }
    await fs.promises.rename(partPath, targetPath);
  }

  interface FfprobeStreamInfo {
    index?: number;
    codec_type?: string;
    codec_name?: string;
    pix_fmt?: string;
    disposition?: { attached_pic?: number };
  }

  interface VideoNormalizeJob {
    id: string;
    uid: string;
    status: 'processing' | 'ready' | 'failed';
    url?: string;
    mediaType: 'video';
    sizeBytes?: number;
    error?: string;
    createdAtMs: number;
    updatedAtMs: number;
  }

  const VIDEO_JOB_TTL_MS = 60 * 60 * 1000;
  const videoNormalizeJobs = new Map<string, VideoNormalizeJob>();
  const videoJobCleanupTimer = setInterval(() => {
    const cutoff = Date.now() - VIDEO_JOB_TTL_MS;
    for (const [id, job] of videoNormalizeJobs.entries()) {
      if (job.updatedAtMs < cutoff) {
        videoNormalizeJobs.delete(id);
      }
    }
  }, 15 * 60 * 1000);
  videoJobCleanupTimer.unref?.();

  class InvalidVideoStreamError extends Error {
    status: number;
    constructor(status: number, message: string) {
      super(message);
      this.status = status;
    }
  }

  async function probeVideoStreams(filePath: string): Promise<{
    info: VideoProbeInfo;
    streams: FfprobeStreamLike[];
  }> {
    const args = [
      '-v',
      'error',
      '-analyzeduration',
      '50000000',
      '-probesize',
      '50000000',
      '-print_format',
      'json',
      '-show_entries',
      'stream=index,codec_type,codec_name,pix_fmt:stream_disposition=attached_pic',
      filePath,
    ];
    const { stdout } = await execFileAsync('ffprobe', args, {
      timeout: 60_000,
      maxBuffer: 4 * 1024 * 1024,
    });
    const streams = parseFfprobeJsonOutput(stdout);
    if (!streams) {
      throw new Error('FFPROBE_INVALID_JSON');
    }
    return {
      info: selectPrimaryAvStreams(streams),
      streams,
    };
  }

  function buildFfmpegArgs(
    rawFilePath: string,
    tempOutPath: string,
    probe: VideoProbeInfo,
    mode: 'copy' | 'copy-video-transcode-audio' | 'full-transcode'
  ): string[] {
    const videoMap = typeof probe.videoIndex === 'number' ? `0:${probe.videoIndex}` : '0:v:0';
    const audioMap = typeof probe.audioIndex === 'number' ? `0:${probe.audioIndex}` : '0:a:0';
    const mapArgs = ['-map', videoMap, ...(probe.hasAudio ? ['-map', audioMap] : ['-an'])];

    if (mode === 'copy') {
      return ['-y', '-i', rawFilePath, ...mapArgs, '-c', 'copy', '-movflags', '+faststart', tempOutPath];
    }
    if (mode === 'copy-video-transcode-audio') {
      return [
        '-y',
        '-i',
        rawFilePath,
        ...mapArgs,
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-ac',
        '2',
        '-max_muxing_queue_size',
        '1024',
        '-movflags',
        '+faststart',
        tempOutPath,
      ];
    }
    return [
      '-y',
      '-fflags',
      '+genpts',
      '-i',
      rawFilePath,
      ...mapArgs,
      '-vf',
      "scale=w='if(gt(iw,ih),min(1920,iw),min(1080,iw))':h='if(gt(iw,ih),min(1080,ih),min(1920,ih))':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2",
      '-c:v',
      'libx264',
      '-profile:v',
      'main',
      '-level:v',
      '4.1',
      '-pix_fmt',
      'yuv420p',
      '-tag:v',
      'avc1',
      '-preset',
      'veryfast',
      '-crf',
      '24',
      '-threads',
      '0',
      '-max_muxing_queue_size',
      '1024',
      ...(probe.hasAudio ? ['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000'] : []),
      '-movflags',
      '+faststart',
      tempOutPath,
    ];
  }

  function logFfmpegFailure(label: string, err: unknown): void {
    const stderr =
      err && typeof err === 'object' && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr || '')
        : '';
    const tail = stderr.trim().slice(-600);
    console.error(`[social-video] ${label}:`, tail || (err instanceof Error ? err.message : String(err)));
  }

  async function runFfmpegNormalization(
    rawFilePath: string,
    probe: VideoProbeInfo,
    mode: 'copy' | 'copy-video-transcode-audio' | 'full-transcode'
  ): Promise<{ finalFilename: string; sizeBytes: number }> {
    const finalFilename = `${crypto.randomUUID()}.mp4`;
    const finalPath = path.resolve(SOCIAL_MEDIA_DIR, finalFilename);
    const tempOutPath = path.resolve(SOCIAL_MEDIA_DIR, `${finalFilename}.norm.mp4`);
    if (
      !finalPath.startsWith(SOCIAL_MEDIA_DIR + path.sep) ||
      !tempOutPath.startsWith(SOCIAL_MEDIA_DIR + path.sep)
    ) {
      throw new Error('Invalid destination path.');
    }

    const args = buildFfmpegArgs(rawFilePath, tempOutPath, probe, mode);
    try {
      await execFileAsync('ffmpeg', args, {
        timeout: mode === 'full-transcode' ? 15 * 60 * 1000 : 2 * 60 * 1000,
        maxBuffer: 4 * 1024 * 1024,
      });
      const outStat = await fs.promises.stat(tempOutPath);
      if (!outStat.isFile() || outStat.size <= 0) {
        throw new Error('VIDEO_NORMALIZE_FAILED');
      }
      await syncAndRenameMediaFile(tempOutPath, finalPath);
      await fs.promises.rm(rawFilePath, { force: true }).catch(() => {});
      return { finalFilename, sizeBytes: outStat.size };
    } catch (err) {
      await fs.promises.rm(tempOutPath, { force: true }).catch(() => {});
      logFfmpegFailure(`mode=${mode}`, err);
      throw err;
    }
  }

  function enqueueAsyncVideoTranscode(
    uid: string,
    rawFilePath: string,
    probe: VideoProbeInfo
  ): VideoNormalizeJob {
    const jobId = crypto.randomUUID();
    const now = Date.now();
    const job: VideoNormalizeJob = {
      id: jobId,
      uid,
      status: 'processing',
      mediaType: 'video',
      createdAtMs: now,
      updatedAtMs: now,
    };
    videoNormalizeJobs.set(jobId, job);

    void runFfmpegNormalization(rawFilePath, probe, 'full-transcode')
      .then((normalized) => {
        job.status = 'ready';
        job.url = `/api/social/media/${normalized.finalFilename}`;
        job.sizeBytes = normalized.sizeBytes;
        job.updatedAtMs = Date.now();
      })
      .catch(async () => {
        await fs.promises.rm(rawFilePath, { force: true }).catch(() => {});
        job.status = 'failed';
        job.error =
          'Could not optimize this video for web playback. Please try another MP4, MOV, or WebM clip.';
        job.updatedAtMs = Date.now();
      });

    return job;
  }

  async function serveRawVerifiedVideo(rawFilePath: string): Promise<{
    status: 'ready';
    finalFilename: string;
    sizeBytes: number;
  }> {
    const stat = await fs.promises.stat(rawFilePath);
    if (!stat.isFile() || stat.size <= 0) {
      throw new InvalidVideoStreamError(400, formatVideoInvalidReason('corrupt'));
    }
    return {
      status: 'ready',
      finalFilename: path.basename(rawFilePath),
      sizeBytes: stat.size,
    };
  }

  async function finalizeUploadedVideo(
    uid: string,
    rawFilePath: string,
    sourceExt: string
  ): Promise<
    | { status: 'ready'; finalFilename: string; sizeBytes: number }
    | { status: 'processing'; jobId: string }
  > {
    let probe: VideoProbeInfo | null = null;
    let parsedStreams: FfprobeStreamLike[] | null = null;
    let probeErr: unknown = null;

    try {
      const result = await probeVideoStreams(rawFilePath);
      probe = result.info;
      parsedStreams = result.streams;
    } catch (err) {
      probeErr = err;
      logFfmpegFailure('ffprobe', err);
      const stdout =
        err && typeof err === 'object' && 'stdout' in err
          ? String((err as { stdout?: unknown }).stdout || '')
          : '';
      const recoveredStreams = parseFfprobeJsonOutput(stdout);
      if (recoveredStreams) {
        parsedStreams = recoveredStreams;
        const info = selectPrimaryAvStreams(recoveredStreams);
        if (info.hasVideo) {
          probe = info;
        }
      }
    }

    if (!probe || !probe.hasVideo) {
      const errObj = probeErr && typeof probeErr === 'object' ? (probeErr as { code?: unknown; killed?: unknown; stderr?: unknown }) : {};
      const decision = classifyFfprobeFailure({
        code: typeof errObj.code === 'string' ? errObj.code : undefined,
        killed: Boolean(errObj.killed),
        stderr: typeof errObj.stderr === 'string' ? errObj.stderr : undefined,
        ext: sourceExt,
        parsedStreams,
      });
      if (decision === 'passthrough') {
        console.warn(`[social-video] serving verified raw .${sourceExt} without ffprobe normalization`);
        return serveRawVerifiedVideo(rawFilePath);
      }
      throw new InvalidVideoStreamError(
        decision === 'transcoder-unavailable' ? 503 : 400,
        formatVideoInvalidReason(decision)
      );
    }

    const mode = planVideoNormalization(probe, sourceExt);
    if (mode === 'copy' || mode === 'copy-video-transcode-audio') {
      try {
        const normalized = await runFfmpegNormalization(rawFilePath, probe, mode);
        return {
          status: 'ready',
          finalFilename: normalized.finalFilename,
          sizeBytes: normalized.sizeBytes,
        };
      } catch (normErr) {
        const errCode =
          normErr && typeof normErr === 'object' && 'code' in normErr
            ? String((normErr as { code?: unknown }).code || '')
            : '';
        // If ffmpeg binary is missing in this runtime, keep the verified browser-native upload directly
        if (errCode === 'ENOENT' || errCode === 'EACCES') {
          return serveRawVerifiedVideo(rawFilePath);
        }
        // Container quirk during fast remux -> hand off to async full transcode instead of blocking request
        const job = enqueueAsyncVideoTranscode(uid, rawFilePath, probe);
        return { status: 'processing', jobId: job.id };
      }
    }

    const job = enqueueAsyncVideoTranscode(uid, rawFilePath, probe);
    return { status: 'processing', jobId: job.id };
  }

  async function writeBufferFully(
    fh: fs.promises.FileHandle,
    payload: Buffer,
    offset: number
  ): Promise<void> {
    let written = 0;
    while (written < payload.length) {
      const { bytesWritten } = await fh.write(
        payload,
        written,
        payload.length - written,
        offset + written
      );
      if (bytesWritten <= 0) {
        throw new Error('SHORT_CHUNK_WRITE');
      }
      written += bytesWritten;
    }
  }

  interface ChunkUploadSessionMeta {
    uploadId: string;
    uid: string;
    mimeType: string;
    ext: string;
    mediaType: 'image' | 'video' | 'audio' | 'file';
    totalSize: number;
    createdAtMs: number;
  }

  const UUID_RE = /^[a-f0-9-]{36}$/i;

  function resolveChunkSessionPaths(uploadId: string) {
    if (!UUID_RE.test(uploadId)) return null;
    const partPath = path.resolve(SOCIAL_CHUNKS_DIR, `${uploadId}.part`);
    const metaPath = path.resolve(SOCIAL_CHUNKS_DIR, `${uploadId}.meta.json`);
    if (
      !partPath.startsWith(SOCIAL_CHUNKS_DIR + path.sep) ||
      !metaPath.startsWith(SOCIAL_CHUNKS_DIR + path.sep)
    ) {
      return null;
    }
    return { partPath, metaPath };
  }

  // Step 1 of unlimited chunked upload: allocate session
  app.post('/api/social/upload/init', async (req, res) => {
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Please sign in with a verified Google account to upload media.' });
      return;
    }
    if (!checkSocialUploadRate(uid)) {
      res.status(429).json({ error: 'Too many uploads. Please wait a few minutes and try again.' });
      return;
    }
    const rawMime = String(req.body?.mimeType || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const spec = SOCIAL_MEDIA_MIME_MAP[rawMime];
    if (!spec) {
      res.status(415).json({
        error: 'Unsupported format. Use photos, videos (MP4/MOV/WebM/M4V/MKV/3GP), songs, or documents.',
      });
      return;
    }
    const totalSize = Number(req.body?.totalSize);
    if (!Number.isFinite(totalSize) || totalSize <= 0) {
      res.status(400).json({ error: 'Invalid upload file size.' });
      return;
    }
    const hasSpace = await ensureDiskHeadroom(totalSize);
    if (!hasSpace) {
      res.status(507).json({ error: 'Server storage is temporarily full. Please free space and retry.' });
      return;
    }

    const uploadId = crypto.randomUUID();
    const paths = resolveChunkSessionPaths(uploadId);
    if (!paths) {
      res.status(500).json({ error: 'Could not initialize upload.' });
      return;
    }

    const meta: ChunkUploadSessionMeta = {
      uploadId,
      uid,
      mimeType: rawMime,
      ext: spec.ext,
      mediaType: spec.mediaType,
      totalSize: Math.trunc(totalSize),
      createdAtMs: Date.now(),
    };

    try {
      await fs.promises.writeFile(paths.metaPath, JSON.stringify(meta), 'utf8');
      const fh = await fs.promises.open(paths.partPath, 'w');
      await fh.close();
      res.status(201).json({ uploadId, chunkSize: 4 * 1024 * 1024 });
    } catch {
      await fs.promises.rm(paths.partPath, { force: true }).catch(() => {});
      await fs.promises.rm(paths.metaPath, { force: true }).catch(() => {});
      res.status(500).json({ error: 'Could not prepare upload storage.' });
    }
  });

  // Step 2 of unlimited chunked upload: stream each chunk at byte offset
  app.post('/api/social/upload/chunk', async (req, res) => {
    req.pause();
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      req.resume();
      res.status(401).json({ error: 'Upload session expired. Refreshing sign-in and retrying…' });
      return;
    }
    const uploadId = String(req.headers['x-upload-id'] || '').trim();
    const rawOffset = String(req.headers['x-chunk-offset'] || '').trim();
    const offset = Number.parseInt(rawOffset, 10);
    const paths = resolveChunkSessionPaths(uploadId);
    if (!paths || !Number.isFinite(offset) || offset < 0) {
      req.resume();
      res.status(400).json({ error: 'Invalid upload chunk parameters.' });
      return;
    }

    let meta: ChunkUploadSessionMeta;
    try {
      meta = JSON.parse(await fs.promises.readFile(paths.metaPath, 'utf8')) as ChunkUploadSessionMeta;
    } catch {
      req.resume();
      res.status(404).json({ error: 'Upload session was not found or expired.' });
      return;
    }
    if (meta.uid !== uid) {
      req.resume();
      res.status(403).json({ error: 'Forbidden upload session.' });
      return;
    }
    if (offset >= meta.totalSize) {
      req.resume();
      res.status(400).json({ error: 'Chunk offset exceeds declared file size.' });
      return;
    }

    res.setTimeout(5 * 60 * 1000);
    const chunks: Buffer[] = [];
    let chunkBytes = 0;
    let aborted = false;

    req.on('aborted', () => {
      aborted = true;
    });

    req.on('data', (buf: Buffer) => {
      if (aborted) return;
      chunkBytes += buf.length;
      if (chunkBytes > SOCIAL_CHUNK_MAX_BYTES) {
        aborted = true;
        if (!res.headersSent) {
          res.status(413).json({ error: 'Single upload chunk too large.' });
        }
        req.resume();
        return;
      }
      chunks.push(buf);
    });

    req.on('error', () => {
      if (!aborted && !res.headersSent) {
        res.status(400).json({ error: 'Chunk connection interrupted.' });
      }
    });

    req.on('end', async () => {
      if (aborted) return;
      if (chunkBytes === 0) {
        res.status(400).json({ error: 'Empty chunk payload.' });
        return;
      }
      if (offset + chunkBytes > meta.totalSize) {
        res.status(400).json({ error: 'Chunk exceeds declared upload size.' });
        return;
      }
      const declaredChunkLen = Number.parseInt(String(req.headers['content-length'] || ''), 10);
      if (Number.isFinite(declaredChunkLen) && declaredChunkLen > 0 && chunkBytes !== declaredChunkLen) {
        res.status(400).json({ error: 'Upload chunk arrived incomplete. Retrying…' });
        return;
      }

      const payload = Buffer.concat(chunks);
      if (offset === 0 && !hasValidMediaSignature(payload.subarray(0, 512), meta.mimeType)) {
        await fs.promises.rm(paths.partPath, { force: true }).catch(() => {});
        await fs.promises.rm(paths.metaPath, { force: true }).catch(() => {});
        res.status(400).json({ error: 'Invalid media file signature.' });
        return;
      }

      let fh: fs.promises.FileHandle | null = null;
      try {
        fh = await fs.promises.open(paths.partPath, 'r+');
        await writeBufferFully(fh, payload, offset);
        res.status(200).json({ ok: true, bytesWritten: payload.length, nextOffset: offset + payload.length });
      } catch {
        if (!res.headersSent) {
          res.status(500).json({ error: 'Failed writing media chunk.' });
        }
      } finally {
        if (fh) {
          await fh.close().catch(() => {});
        }
      }
    });

    req.resume();
  });

  // Step 3 of unlimited chunked upload: verify size & magic bytes, fsync, and finalize atomically
  app.post('/api/social/upload/complete', async (req, res) => {
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Upload session expired. Refreshing sign-in and retrying…' });
      return;
    }
    const uploadId = String(req.body?.uploadId || '').trim();
    const paths = resolveChunkSessionPaths(uploadId);
    if (!paths) {
      res.status(400).json({ error: 'Invalid uploadId.' });
      return;
    }

    let meta: ChunkUploadSessionMeta;
    try {
      meta = JSON.parse(await fs.promises.readFile(paths.metaPath, 'utf8')) as ChunkUploadSessionMeta;
    } catch {
      res.status(404).json({ error: 'Upload session was not found or expired.' });
      return;
    }
    if (meta.uid !== uid) {
      res.status(403).json({ error: 'Forbidden upload session.' });
      return;
    }

    res.setTimeout(20 * 60 * 1000);

    try {
      const stat = await fs.promises.stat(paths.partPath);
      if (stat.size !== meta.totalSize) {
        res.status(400).json({
          error: `Incomplete upload (${stat.size} / ${meta.totalSize} bytes). Please retry.`,
        });
        return;
      }

      const head = Buffer.alloc(512);
      const fh = await fs.promises.open(paths.partPath, 'r');
      let bytesRead = 0;
      try {
        const readResult = await fh.read(head, 0, 512, 0);
        bytesRead = readResult.bytesRead;
      } finally {
        await fh.close();
      }
      if (!hasValidMediaSignature(head.subarray(0, bytesRead), meta.mimeType)) {
        await fs.promises.rm(paths.partPath, { force: true }).catch(() => {});
        await fs.promises.rm(paths.metaPath, { force: true }).catch(() => {});
        res.status(400).json({ error: 'Invalid media file content.' });
        return;
      }

      let finalFilename = `${crypto.randomUUID()}.${meta.ext}`;
      const targetPath = path.resolve(SOCIAL_MEDIA_DIR, finalFilename);
      if (!targetPath.startsWith(SOCIAL_MEDIA_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid destination path.' });
        return;
      }
      await syncAndRenameMediaFile(paths.partPath, targetPath);
      await fs.promises.rm(paths.metaPath, { force: true }).catch(() => {});

      let finalSizeBytes = stat.size;
      if (meta.mediaType === 'video') {
        try {
          const outcome = await finalizeUploadedVideo(uid, targetPath, meta.ext);
          if (outcome.status === 'processing') {
            res.status(202).json({
              status: 'processing',
              jobId: outcome.jobId,
              mediaType: 'video',
            });
            return;
          }
          finalFilename = outcome.finalFilename;
          finalSizeBytes = outcome.sizeBytes;
        } catch (normErr) {
          await fs.promises.rm(targetPath, { force: true }).catch(() => {});
          if (normErr instanceof InvalidVideoStreamError) {
            res.status(normErr.status).json({ error: normErr.message });
            return;
          }
          res.status(500).json({
            error: 'Could not convert video for web playback. Please try a standard MP4 or MOV clip.',
          });
          return;
        }
      }

      res.status(201).json({
        status: 'ready',
        url: `/api/social/media/${finalFilename}`,
        mediaType: meta.mediaType,
        sizeBytes: finalSizeBytes,
      });
    } catch {
      res.status(500).json({ error: 'Could not finalize uploaded media.' });
    }
  });

  // Poll endpoint for asynchronous video optimization jobs
  app.get('/api/social/upload/status/:jobId', async (req, res) => {
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Upload session expired. Refreshing sign-in and retrying…' });
      return;
    }
    const jobId = String(req.params.jobId || '').trim();
    if (!UUID_RE.test(jobId)) {
      res.status(400).json({ error: 'Invalid upload jobId.' });
      return;
    }
    const job = videoNormalizeJobs.get(jobId);
    if (!job) {
      res.status(404).json({ error: 'Video processing job was not found or expired. Please upload again.' });
      return;
    }
    if (job.uid !== uid) {
      res.status(403).json({ error: 'Forbidden video processing job.' });
      return;
    }
    if (job.status === 'ready') {
      res.status(200).json({
        status: 'ready',
        url: job.url,
        mediaType: job.mediaType,
        sizeBytes: job.sizeBytes,
      });
      return;
    }
    if (job.status === 'failed') {
      res.status(200).json({
        status: 'failed',
        error: job.error || 'Could not optimize video for web playback.',
      });
      return;
    }
    res.status(200).json({ status: 'processing', jobId: job.id });
  });

  // Single-request upload (suitable for photos/short non-video files; videos use chunked routes above)
  app.post('/api/social/upload-media', async (req, res) => {
    req.pause();
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      req.resume();
      res.status(401).json({ error: 'Please sign in with a verified Google account to upload media.' });
      return;
    }
    if (!checkSocialUploadRate(uid)) {
      req.resume();
      res.status(429).json({ error: 'Too many uploads. Please wait a few minutes and try again.' });
      return;
    }
    const rawMime = String(req.headers['content-type'] || '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const spec = SOCIAL_MEDIA_MIME_MAP[rawMime];
    if (!spec) {
      req.resume();
      res.status(415).json({
        error: 'Unsupported format. Use photos, videos, songs, or PDF/DOC/XLS/TXT/CSV/ZIP files.',
      });
      return;
    }

    const contentLengthHeader = req.headers['content-length'];
    if (contentLengthHeader) {
      const declared = Number.parseInt(String(contentLengthHeader), 10);
      if (Number.isFinite(declared) && declared > 0) {
        const hasSpace = await ensureDiskHeadroom(declared);
        if (!hasSpace) {
          req.resume();
          res.status(507).json({ error: 'Server storage is temporarily full. Please free space and retry.' });
          return;
        }
      }
    }

    // Allow slow mobile connections up to 20 minutes for large uploads
    res.setTimeout(20 * 60 * 1000);

    const filename = `${crypto.randomUUID()}.${spec.ext}`;
    const partPath = path.resolve(SOCIAL_MEDIA_DIR, `${filename}.part`);
    const targetPath = path.resolve(SOCIAL_MEDIA_DIR, filename);
    if (
      !partPath.startsWith(SOCIAL_MEDIA_DIR + path.sep) ||
      !targetPath.startsWith(SOCIAL_MEDIA_DIR + path.sep)
    ) {
      req.resume();
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }

    const writeStream = fs.createWriteStream(partPath, { flags: 'wx' });
    let received = 0;
    let signatureChecked = false;
    let headChunks: Buffer[] = [];
    let headLen = 0;
    let finished = false;

    const cleanupPart = () => {
      try {
        if (fs.existsSync(partPath)) {
          fs.unlinkSync(partPath);
        }
      } catch {
        // Ignore cleanup failure
      }
    };

    const fail = (status: number, message: string) => {
      if (finished) return;
      finished = true;
      req.unpipe(writeStream);
      writeStream.destroy();
      cleanupPart();
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      }
      req.resume();
    };

    writeStream.on('error', () => {
      fail(500, 'Could not save uploaded media.');
    });

    req.on('aborted', () => {
      if (finished) return;
      finished = true;
      writeStream.destroy();
      cleanupPart();
    });

    req.on('data', (chunk: Buffer) => {
      if (finished) return;
      received += chunk.length;

      if (!signatureChecked) {
        const needed = 512 - headLen;
        if (needed > 0) {
          headChunks.push(chunk.subarray(0, needed));
          headLen += Math.min(chunk.length, needed);
        }
        if (headLen >= 512) {
          const headBuf = Buffer.concat(headChunks);
          headChunks = [];
          signatureChecked = true;
          if (!hasValidMediaSignature(headBuf, rawMime)) {
            fail(400, 'Invalid media file content.');
            return;
          }
        }
      }

      if (!writeStream.write(chunk)) {
        req.pause();
        writeStream.once('drain', () => {
          if (!finished) req.resume();
        });
      }
    });

    req.on('error', () => {
      fail(400, 'Upload connection was interrupted.');
    });

    req.on('end', () => {
      if (finished) return;
      if (received === 0) {
        fail(400, 'Empty media upload.');
        return;
      }
      if (!signatureChecked) {
        const headBuf = Buffer.concat(headChunks);
        if (!hasValidMediaSignature(headBuf, rawMime)) {
          fail(400, 'Invalid media file content.');
          return;
        }
      }
      writeStream.end(() => {
        if (finished) return;
        syncAndRenameMediaFile(partPath, targetPath)
          .then(async () => {
            let finalFilename = filename;
            let finalSizeBytes = received;
            if (spec.mediaType === 'video') {
              try {
                const outcome = await finalizeUploadedVideo(uid, targetPath, spec.ext);
                if (outcome.status === 'processing') {
                  finished = true;
                  if (!res.headersSent) {
                    res.status(202).json({
                      status: 'processing',
                      jobId: outcome.jobId,
                      mediaType: 'video',
                    });
                  }
                  return;
                }
                finalFilename = outcome.finalFilename;
                finalSizeBytes = outcome.sizeBytes;
              } catch (normErr) {
                await fs.promises.rm(targetPath, { force: true }).catch(() => {});
                if (normErr instanceof InvalidVideoStreamError) {
                  finished = true;
                  if (!res.headersSent) {
                    res.status(normErr.status).json({ error: normErr.message });
                  }
                  return;
                }
                throw normErr;
              }
            }
            finished = true;
            if (!res.headersSent) {
              res.status(201).json({
                status: 'ready',
                url: `/api/social/media/${finalFilename}`,
                mediaType: spec.mediaType,
                sizeBytes: finalSizeBytes,
              });
            }
          })
          .catch(() => {
            fail(500, 'Could not finalize uploaded media.');
          });
      });
    });

    req.resume();
  });

  app.get('/api/social/media/:filename', (req, res) => {
    const safeName = path.basename(String(req.params.filename || ''));
    const match = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|mp4|webm|mov|m4v|3gp|mkv|avi|mpg|mpeg|ogv|flv|ts|wmv|mp3|m4a|wav|ogg|aac|flac|pdf|txt|csv|zip|doc|xls|ppt|docx|xlsx|pptx)$/.exec(
      safeName
    );
    if (!match) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }
    const ext = match[1].toLowerCase();
    const mime = SOCIAL_EXT_TO_MIME[ext];
    if (!mime) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).end();
      return;
    }
    const resolved = path.resolve(SOCIAL_MEDIA_DIR, safeName);
    if (!resolved.startsWith(SOCIAL_MEDIA_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).end();
      return;
    }
    const stat = fs.statSync(resolved);
    if (!stat.isFile() || stat.size <= 0) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).end();
      return;
    }
    const total = stat.size;
    const etag = `"${total.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Accept-Ranges', 'bytes');
    // Vary: Range prevents browser/CDN proxies from serving a stale 206 slice to a different Range request after cache TTL transitions
    res.setHeader('Vary', 'Range');
    res.setHeader('ETag', etag);
    res.setHeader('Last-Modified', stat.mtime.toUTCString());
    res.setHeader('Cache-Control', 'public, max-age=31536000');
    res.setHeader('X-Accel-Buffering', 'no');
    if (SOCIAL_ATTACHMENT_EXTS.has(ext)) {
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    }

    const range = req.headers.range;
    if (!range && req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }

    if (range) {
      const rangeMatch = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (!rangeMatch || (!rangeMatch[1] && !rangeMatch[2])) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      let start: number;
      let end: number;
      if (!rangeMatch[1] && rangeMatch[2]) {
        // Suffix range (bytes=-N): required for MP4/MOV moov atoms at the end of the file
        const suffix = Number.parseInt(rangeMatch[2], 10);
        if (!Number.isFinite(suffix) || suffix <= 0 || total <= 0) {
          res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
          return;
        }
        start = Math.max(0, total - suffix);
        end = total - 1;
      } else {
        start = Number.parseInt(rangeMatch[1], 10);
        end = rangeMatch[2] ? Number.parseInt(rangeMatch[2], 10) : total - 1;
      }
      if (
        !Number.isFinite(start) ||
        !Number.isFinite(end) ||
        start < 0 ||
        start > end ||
        start >= total
      ) {
        res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
        return;
      }
      const isStreamable = mime.startsWith('video/') || mime.startsWith('audio/');
      const { start: clampedStart, end: safeEnd } = isStreamable
        ? clampByteRangeChunk(start, end, total, VIDEO_RANGE_CHUNK_BYTES)
        : { start, end: Math.min(end, total - 1) };
      res.status(206);
      res.setHeader('Content-Range', `bytes ${clampedStart}-${safeEnd}/${total}`);
      res.setHeader('Content-Length', String(safeEnd - clampedStart + 1));
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(resolved, { start: clampedStart, end: safeEnd });
      stream.on('error', () => {
        if (!res.headersSent) res.status(404).end();
        else res.end();
      });
      res.on('close', () => stream.destroy());
      stream.pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(total));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const fullStream = fs.createReadStream(resolved);
    fullStream.on('error', () => {
      if (!res.headersSent) res.status(404).end();
      else res.end();
    });
    res.on('close', () => fullStream.destroy());
    fullStream.pipe(res);
  });

  // Live song search proxy for Community posts (extends the 2,754 built-in tracks)
  const songSearchHits = new Map<string, { count: number; resetAt: number }>();
  app.get('/api/social/songs/search', async (req, res) => {
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Please sign in with Google to search online songs.' });
      return;
    }

    const now = Date.now();
    const bucket = songSearchHits.get(uid);
    if (!bucket || now > bucket.resetAt) {
      songSearchHits.set(uid, { count: 1, resetAt: now + 60_000 });
    } else if (bucket.count >= 20) {
      res.status(429).json({ error: 'Too many searches. Please wait a moment.' });
      return;
    } else {
      bucket.count += 1;
    }

    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q.length < 2) {
      res.json({ songs: [] });
      return;
    }

    try {
      const apiUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=40`;
      const upstream = await fetch(apiUrl, { signal: AbortSignal.timeout(8000) });
      if (!upstream.ok) {
        res.status(502).json({ error: 'Song search service is temporarily unavailable.' });
        return;
      }
      const data = (await upstream.json()) as {
        results?: Array<{
          trackId?: number | string;
          trackName?: string;
          artistName?: string;
          previewUrl?: string;
          artworkUrl100?: string;
          trackTimeMillis?: number;
        }>;
      };
      const seen = new Set<string>();
      const songs: Array<{
        id: string;
        title: string;
        artist: string;
        category: string;
        audioUrl: string;
        artworkUrl: string;
        durationSec: number;
      }> = [];
      for (const r of data.results || []) {
        const audioUrl = typeof r.previewUrl === 'string' ? r.previewUrl.trim() : '';
        if (!audioUrl.startsWith('https://') || audioUrl.length > 512) continue;
        const id = String(r.trackId || '').trim();
        if (!id || seen.has(id)) continue;
        const title = String(r.trackName || '').trim().slice(0, 70);
        const artist = String(r.artistName || '').trim().slice(0, 50);
        if (!title || !artist) continue;
        seen.add(id);
        songs.push({
          id,
          title,
          artist,
          category: 'pop',
          audioUrl,
          artworkUrl:
            typeof r.artworkUrl100 === 'string' && r.artworkUrl100.startsWith('https://')
              ? r.artworkUrl100.trim()
              : '',
          durationSec:
            typeof r.trackTimeMillis === 'number' && r.trackTimeMillis > 0
              ? Math.round(r.trackTimeMillis / 1000)
              : 30,
        });
      }
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.json({ songs });
    } catch {
      res.status(502).json({ error: 'Could not reach song search right now.' });
    }
  });

  // ---- Background Web Push Notifications (VAPID + persisted per-user device subscriptions) ----
  const PUSH_DATA_DIR = path.resolve(__dirname, '.data', 'push');
  const VAPID_FILE_PATH = path.resolve(PUSH_DATA_DIR, 'vapid.json');
  const PUSH_SUBS_FILE_PATH = path.resolve(PUSH_DATA_DIR, 'subscriptions.json');
  fs.mkdirSync(PUSH_DATA_DIR, { recursive: true });

  interface StoredPushSubscription extends PushSubscriptionPayload {
    corridorEnabled: boolean;
    updatedAt: number;
  }

  let vapidPublicKey = '';
  let vapidConfigured = false;
  try {
    const subject = normalizeVapidSubject(process.env.VAPID_SUBJECT);

    let publicKey = normalizeVapidKey(process.env.VAPID_PUBLIC_KEY, 65);
    let privateKey = normalizeVapidKey(process.env.VAPID_PRIVATE_KEY, 32);

    // If either env key is missing, a placeholder (e.g. MY_VAPID_*), or malformed, fall back to persisted/generated keys
    if (!publicKey || !privateKey) {
      publicKey = null;
      privateKey = null;

      if (fs.existsSync(VAPID_FILE_PATH)) {
        try {
          const saved = JSON.parse(fs.readFileSync(VAPID_FILE_PATH, 'utf8')) as {
            publicKey?: unknown;
            privateKey?: unknown;
          };
          const savedPub = normalizeVapidKey(saved.publicKey, 65);
          const savedPriv = normalizeVapidKey(saved.privateKey, 32);
          if (savedPub && savedPriv) {
            publicKey = savedPub;
            privateKey = savedPriv;
          }
        } catch {
          // Corrupted saved VAPID file will be regenerated below
        }
      }

      if (!publicKey || !privateKey) {
        const generated = webPush.generateVAPIDKeys();
        const genPub = normalizeVapidKey(generated.publicKey, 65);
        const genPriv = normalizeVapidKey(generated.privateKey, 32);
        if (!genPub || !genPriv) {
          throw new Error('Generated VAPID keys did not match P-256 dimensions.');
        }
        publicKey = genPub;
        privateKey = genPriv;
        const tmpVapid = `${VAPID_FILE_PATH}.${crypto.randomUUID()}.tmp`;
        fs.writeFileSync(tmpVapid, JSON.stringify({ publicKey, privateKey }, null, 2), { mode: 0o600 });
        fs.renameSync(tmpVapid, VAPID_FILE_PATH);
      }
    }

    webPush.setVapidDetails(subject, publicKey, privateKey);
    vapidPublicKey = publicKey;
    vapidConfigured = true;
  } catch (err) {
    console.warn('Web Push VAPID initialization failed:', err instanceof Error ? err.message : err);
  }

  function loadAllPushSubscriptions(): Record<string, StoredPushSubscription[]> {
    try {
      if (!fs.existsSync(PUSH_SUBS_FILE_PATH)) return {};
      const parsed = JSON.parse(fs.readFileSync(PUSH_SUBS_FILE_PATH, 'utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      const cleaned: Record<string, StoredPushSubscription[]> = {};
      for (const [uid, list] of Object.entries(parsed as Record<string, unknown>)) {
        if (!uid || !Array.isArray(list)) continue;
        const valid = list.filter((item): item is StoredPushSubscription => {
          if (!isValidPushSubscriptionPayload(item)) return false;
          const rec = item as StoredPushSubscription;
          return typeof rec.updatedAt === 'number';
        });
        if (valid.length > 0) {
          cleaned[uid] = valid.slice(-10);
        }
      }
      return cleaned;
    } catch {
      return {};
    }
  }

  let pushSubsByUid: Record<string, StoredPushSubscription[]> = loadAllPushSubscriptions();
  let pushPersistQueue: Promise<void> = Promise.resolve();

  function persistPushSubscriptions(): Promise<void> {
    const snapshot = JSON.stringify(pushSubsByUid);
    pushPersistQueue = pushPersistQueue
      .then(async () => {
        const tmpPath = `${PUSH_SUBS_FILE_PATH}.${crypto.randomUUID()}.tmp`;
        await fs.promises.writeFile(tmpPath, snapshot, { mode: 0o600 });
        await fs.promises.rename(tmpPath, PUSH_SUBS_FILE_PATH);
      })
      .catch(() => {
        // Keep in-memory state intact even if transient disk write fails
      });
    return pushPersistQueue;
  }

  function removeExpiredEndpoints(expiredByUid: Array<{ uid: string; endpoint: string }>): void {
    if (expiredByUid.length === 0) return;
    let changed = false;
    for (const { uid, endpoint } of expiredByUid) {
      const existing = pushSubsByUid[uid];
      if (!existing) continue;
      const filtered = existing.filter((sub) => sub.endpoint !== endpoint);
      if (filtered.length !== existing.length) {
        changed = true;
        if (filtered.length > 0) pushSubsByUid[uid] = filtered;
        else delete pushSubsByUid[uid];
      }
    }
    if (changed) {
      void persistPushSubscriptions();
    }
  }

  async function sendPushToTargets(
    targets: Array<{ uid: string; sub: PushSubscriptionPayload }>,
    payload: WebPushNotificationPayload
  ): Promise<{ delivered: number; failed: number; pruned: number }> {
    if (!vapidConfigured || targets.length === 0) {
      return { delivered: 0, failed: 0, pruned: 0 };
    }
    const bodyStr = JSON.stringify(payload);
    const expired: Array<{ uid: string; endpoint: string }> = [];
    let delivered = 0;
    let failed = 0;

    await Promise.allSettled(
      targets.map(async ({ uid, sub }) => {
        try {
          await webPush.sendNotification(
            {
              endpoint: sub.endpoint,
              expirationTime: sub.expirationTime ?? null,
              keys: sub.keys,
            },
            bodyStr,
            {
              TTL: 86_400,
              urgency: 'high',
            }
          );
          delivered += 1;
        } catch (err: unknown) {
          failed += 1;
          const statusCode =
            err && typeof err === 'object' && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            expired.push({ uid, endpoint: sub.endpoint });
          }
        }
      })
    );

    if (expired.length > 0) {
      removeExpiredEndpoints(expired);
    }
    return { delivered, failed, pruned: expired.length };
  }

  const pushDispatchHits = new Map<string, { count: number; resetAt: number }>();
  function checkPushDispatchRate(uid: string): boolean {
    const now = Date.now();
    const bucket = pushDispatchHits.get(uid);
    if (!bucket || now > bucket.resetAt) {
      pushDispatchHits.set(uid, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    if (bucket.count >= 40) return false;
    bucket.count += 1;
    return true;
  }

  app.get('/api/push/vapid-public-key', (_req, res) => {
    if (!vapidConfigured || !vapidPublicKey) {
      res.status(503).json({ error: 'Background push notifications are unavailable right now.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ publicKey: vapidPublicKey });
  });

  app.post('/api/push/subscribe', async (req, res) => {
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Please sign in with a verified account to enable background push alerts.' });
      return;
    }
    const body = req.body as { subscription?: unknown; corridorEnabled?: unknown };
    if (!isValidPushSubscriptionPayload(body?.subscription)) {
      res.status(400).json({ error: 'Invalid push subscription details.' });
      return;
    }
    const corridorEnabled = typeof body?.corridorEnabled === 'boolean' ? body.corridorEnabled : true;
    const sub = body.subscription;
    const nextRecord: StoredPushSubscription = {
      endpoint: sub.endpoint.trim(),
      expirationTime: sub.expirationTime ?? null,
      keys: {
        p256dh: sub.keys.p256dh.trim(),
        auth: sub.keys.auth.trim(),
      },
      corridorEnabled,
      updatedAt: Date.now(),
    };

    const existing = pushSubsByUid[uid] ?? [];
    const filtered = existing.filter((item) => item.endpoint !== nextRecord.endpoint);
    filtered.push(nextRecord);
    pushSubsByUid[uid] = filtered.slice(-10);
    await persistPushSubscriptions();

    res.json({
      ok: true,
      subscribedDevices: pushSubsByUid[uid].length,
      corridorEnabled,
    });
  });

  app.post('/api/push/unsubscribe', async (req, res) => {
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    const body = req.body as { endpoint?: unknown; all?: unknown };
    const existing = pushSubsByUid[uid] ?? [];

    if (body?.all === true) {
      delete pushSubsByUid[uid];
      await persistPushSubscriptions();
      res.json({ ok: true, subscribedDevices: 0 });
      return;
    }

    if (!isValidPushEndpointUrl(body?.endpoint)) {
      res.status(400).json({ error: 'Missing valid push endpoint.' });
      return;
    }
    const endpoint = String(body.endpoint).trim();
    const filtered = existing.filter((item) => item.endpoint !== endpoint);
    if (filtered.length > 0) {
      pushSubsByUid[uid] = filtered;
    } else {
      delete pushSubsByUid[uid];
    }
    await persistPushSubscriptions();
    res.json({ ok: true, subscribedDevices: filtered.length });
  });

  app.post('/api/push/notify-circle-message', async (req, res) => {
    const senderUid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!senderUid) {
      res.status(401).json({ error: 'Unauthorized.' });
      return;
    }
    if (!checkPushDispatchRate(senderUid)) {
      res.status(429).json({ error: 'Too many push notifications sent. Please wait a moment.' });
      return;
    }

    const body = req.body as {
      recipientUids?: unknown;
      kind?: unknown;
      senderName?: unknown;
      previewText?: unknown;
      mediaType?: unknown;
      fileName?: unknown;
      convId?: unknown;
      forumId?: unknown;
      forumName?: unknown;
    };

    const rawRecipients = Array.isArray(body?.recipientUids) ? body.recipientUids : [];
    const recipientUids = Array.from(
      new Set(
        rawRecipients
          .map((id) => sanitizeSafeThreadId(id))
          .filter((id) => id.length > 0 && id !== senderUid)
      )
    ).slice(0, 25);

    if (recipientUids.length === 0) {
      res.json({ ok: true, delivered: 0, failed: 0, pruned: 0 });
      return;
    }

    const kind: 'dm' | 'forum' = body?.kind === 'forum' ? 'forum' : 'dm';
    const mediaTypeRaw = body?.mediaType;
    const mediaType =
      mediaTypeRaw === 'image' ||
      mediaTypeRaw === 'video' ||
      mediaTypeRaw === 'file' ||
      mediaTypeRaw === 'sticker'
        ? mediaTypeRaw
        : 'none';

    const payload = buildCircleMessagePushPayload({
      kind,
      senderName: typeof body?.senderName === 'string' ? body.senderName : 'Someone',
      previewText: typeof body?.previewText === 'string' ? body.previewText : undefined,
      mediaType,
      fileName: typeof body?.fileName === 'string' ? body.fileName : undefined,
      convId: typeof body?.convId === 'string' ? body.convId : undefined,
      forumId: typeof body?.forumId === 'string' ? body.forumId : undefined,
      forumName: typeof body?.forumName === 'string' ? body.forumName : undefined,
    });

    const seenEndpoints = new Set<string>();
    const targets: Array<{ uid: string; sub: PushSubscriptionPayload }> = [];
    for (const rUid of recipientUids) {
      const subs = pushSubsByUid[rUid] ?? [];
      for (const sub of subs) {
        if (!sub.corridorEnabled) continue;
        if (seenEndpoints.has(sub.endpoint)) continue;
        seenEndpoints.add(sub.endpoint);
        targets.push({ uid: rUid, sub });
      }
    }

    const stats = await sendPushToTargets(targets, payload);
    res.json({ ok: true, ...stats });
  });

  app.post('/api/push/test', async (req, res) => {
    const uid = await verifyFirebaseIdTokenHeader(req.headers.authorization);
    if (!uid) {
      res.status(401).json({ error: 'Please sign in with a verified account to test background push alerts.' });
      return;
    }

    const body = req.body as { subscription?: unknown };
    const stored = (pushSubsByUid[uid] ?? []).filter((sub) => sub.corridorEnabled);
    const targets: Array<{ uid: string; sub: PushSubscriptionPayload }> = stored.map((sub) => ({
      uid,
      sub,
    }));

    const incomingSub = body?.subscription;
    if (
      isValidPushSubscriptionPayload(incomingSub) &&
      !targets.some((t) => t.sub.endpoint === incomingSub.endpoint)
    ) {
      targets.push({ uid, sub: incomingSub });
    }

    if (targets.length === 0) {
      res.status(400).json({
        error: 'No active push subscription registered for this device yet. Enable notifications first.',
      });
      return;
    }

    const stats = await sendPushToTargets(targets, {
      title: 'Corridor Circle Alerts Ready',
      body: 'You will get a pop-up when someone messages you in Corridor Circle — even if the app is closed.',
      url: '/?tab=community&subTab=messages',
      tag: 'cc-push-test',
      kind: 'test',
    });
    res.json({ ok: true, ...stats });
  });

  // Live TWD -> PHP exchange rate endpoint (60-second cache + multi-provider fallback)
  app.get('/api/rates', async (req, res) => {
    const force = req.query.force === '1';
    const now = Date.now();

    if (!force && cachedRate && now - cachedRate.fetchedAtMs < RATE_TTL_MS) {
      const ageSec = Math.floor((now - cachedRate.fetchedAtMs) / 1000);
      res.json({
        rate: cachedRate.rate,
        inverseRate: Number((1 / cachedRate.rate).toFixed(4)),
        updatedAt: cachedRate.updatedAt,
        fetchedAt: new Date(cachedRate.fetchedAtMs).toISOString(),
        provider: cachedRate.provider,
        nextRefreshInSec: Math.max(0, Math.floor(RATE_TTL_MS / 1000) - ageSec),
        source: 'live',
      });
      return;
    }

    const providers: Array<{
      name: string;
      url: string;
      extract: (json: unknown) => { rate: number; updatedAt?: string } | null;
    }> = [
      {
        name: 'ExchangeRate-API',
        url: 'https://open.er-api.com/v6/latest/TWD',
        extract: (json) => {
          const d = json as { rates?: Record<string, number>; time_last_update_utc?: string };
          const php = d?.rates?.PHP;
          if (typeof php === 'number' && php > 0.5 && php < 10) {
            return { rate: php, updatedAt: d.time_last_update_utc };
          }
          return null;
        },
      },
      {
        name: 'ExchangeRate-API v4',
        url: 'https://api.exchangerate-api.com/v4/latest/TWD',
        extract: (json) => {
          const d = json as { rates?: Record<string, number>; date?: string };
          const php = d?.rates?.PHP;
          if (typeof php === 'number' && php > 0.5 && php < 10) {
            return { rate: php, updatedAt: d.date ? new Date(d.date).toISOString() : undefined };
          }
          return null;
        },
      },
      {
        name: 'FawazAhmed Currency API',
        url: 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/twd.json',
        extract: (json) => {
          const d = json as { twd?: Record<string, number>; date?: string };
          const php = d?.twd?.php;
          if (typeof php === 'number' && php > 0.5 && php < 10) {
            return { rate: php, updatedAt: d.date ? new Date(d.date).toISOString() : undefined };
          }
          return null;
        },
      },
    ];

    for (const provider of providers) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const response = await fetch(provider.url, { signal: controller.signal });
        clearTimeout(timer);
        if (!response.ok) continue;
        const json = await response.json();
        const extracted = provider.extract(json);
        if (extracted) {
          const rounded = Number(extracted.rate.toFixed(4));
          const updatedAt = extracted.updatedAt || new Date(now).toISOString();
          cachedRate = { rate: rounded, updatedAt, fetchedAtMs: now, provider: provider.name };
          res.json({
            rate: rounded,
            inverseRate: Number((1 / rounded).toFixed(4)),
            updatedAt,
            fetchedAt: new Date(now).toISOString(),
            provider: provider.name,
            nextRefreshInSec: Math.floor(RATE_TTL_MS / 1000),
            source: 'live',
          });
          return;
        }
      } catch {
        clearTimeout(timer);
      }
    }

    const fallbackRate = cachedRate?.rate ?? FALLBACK_TWD_TO_PHP;
    res.json({
      rate: fallbackRate,
      inverseRate: Number((1 / fallbackRate).toFixed(4)),
      updatedAt: cachedRate?.updatedAt ?? new Date(now).toISOString(),
      fetchedAt: cachedRate ? new Date(cachedRate.fetchedAtMs).toISOString() : new Date(now).toISOString(),
      provider: cachedRate?.provider ?? 'Fallback',
      nextRefreshInSec: 60,
      source: cachedRate ? 'cached' : 'fallback',
    });
  });

  // Extract actual remittance branch rate from an uploaded screenshot or pasted text
  app.post('/api/rates/extract', async (req, res) => {
    const body = req.body as { text?: unknown; imageBase64?: unknown; mimeType?: unknown };
    const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 600) : '';
    const rawMime = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const rawBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';

    if (!text && !rawBase64) {
      res.status(400).json({ error: 'Provide a rate screenshot or paste a rate message.' });
      return;
    }

    const ALLOWED_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (rawBase64) {
      if (!ALLOWED_MIMES.has(rawMime)) {
        res.status(400).json({ error: 'Upload a JPG, PNG, or WebP screenshot.' });
        return;
      }
      if (rawBase64.length > 5_500_000 || !/^[A-Za-z0-9+/=\s]+$/.test(rawBase64)) {
        res.status(400).json({ error: 'Invalid image payload or file exceeds 4 MB.' });
        return;
      }
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Screenshot reader needs GEMINI_API_KEY configured on the server. Paste text or enter the rate manually.',
      });
      return;
    }

    try {
      const promptText =
        'Read this Taiwan-to-Philippines (NTD/TWD to PHP) remittance rate post, receipt, or app screenshot. Extract the exchange rate expressed as PHP per 1 NTD (for example 1.9250). If the image shows PHP per 1000 NTD or an inverse quote (1 PHP = X NTD), convert it carefully to PHP per 1 NTD. Also extract the service fee in NTD if visible (0 if explicitly free, otherwise null). Set branchName only if clearly visible. Set note to a brief label like "Screenshot read" or "App quote".' +
        (text ? `\n\nText: ${text}` : '');

      const inputContent = rawBase64
        ? [
            { type: 'text' as const, text: promptText },
            {
              type: 'image' as const,
              data: rawBase64.replace(/\s+/g, ''),
              mime_type: rawMime as 'image/jpeg' | 'image/png' | 'image/webp',
            },
          ]
        : promptText;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction:
          'You extract exact Taiwan NTD to Philippines PHP remittance exchange rates from images or text. Never invent numbers: return null if a value is not clearly present.',
        input: inputContent,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              rate: { type: ['number', 'null'], description: 'PHP received per 1 NTD (e.g. 1.925).' },
              feeNtd: { type: ['number', 'null'], description: 'Service fee in NTD, if visible.' },
              branchName: { type: ['string', 'null'], description: 'Provider or branch name, if visible.' },
              note: { type: ['string', 'null'], description: 'Brief label summarizing the source.' },
            },
            required: ['rate', 'feeNtd', 'branchName', 'note'],
          },
        },
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({ error: 'Could not read a rate from that input. Try a clearer image or enter manually.' });
        return;
      }

      const parsed = JSON.parse(rawOutput) as {
        rate?: unknown;
        feeNtd?: unknown;
        branchName?: unknown;
        note?: unknown;
      };

      const rateVal =
        typeof parsed.rate === 'number' && Number.isFinite(parsed.rate) && parsed.rate > 0.5 && parsed.rate < 10
          ? Number(parsed.rate.toFixed(4))
          : null;
      const feeVal =
        typeof parsed.feeNtd === 'number' &&
        Number.isFinite(parsed.feeNtd) &&
        parsed.feeNtd >= 0 &&
        parsed.feeNtd <= 5000
          ? Math.round(parsed.feeNtd)
          : null;
      const branchName =
        typeof parsed.branchName === 'string'
          ? parsed.branchName.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || null
          : null;
      const note =
        typeof parsed.note === 'string'
          ? parsed.note.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Screenshot read'
          : 'Screenshot read';

      if (rateVal === null) {
        res.status(422).json({
          error: 'No valid NTD → PHP rate was found in that image. Try cropping closer to the rate number.',
        });
        return;
      }

      res.json({ rate: rateVal, feeNtd: feeVal, branchName, note });
    } catch {
      res.status(502).json({ error: 'Unable to read the rate image right now. Enter the rate manually.' });
    }
  });

  // ---- Phone OTP Endpoints (5-minute validity, salted scrypt hash, SMS-only via Twilio) ----
  app.get('/api/auth/otp/status', (_req, res) => {
    res.json(getTwilioReadiness());
  });

  app.post('/api/auth/otp/send', async (req, res) => {
    const phone = normalizeE164Server((req.body as { phone?: unknown })?.phone);
    if (!phone) {
      res.status(400).json({ error: 'Enter a valid international phone number (e.g. +886967109481).' });
      return;
    }

    const twilio = getTwilioConfig();
    if (!twilio) {
      const readiness = getTwilioReadiness();
      const missing: string[] = [];
      if (!readiness.accountSidReady) missing.push('TWILIO_ACCOUNT_SID (34 chars starting with AC)');
      if (!readiness.authTokenReady) missing.push('TWILIO_AUTH_TOKEN (32-char token)');
      if (!readiness.fromNumberReady) missing.push('TWILIO_FROM_NUMBER (+country code number or MG... service ID)');
      res.status(503).json({
        error: `Real SMS delivery needs valid Twilio credentials in AI Studio Secrets: ${missing.join(', ')}.`,
        readiness,
      });
      return;
    }

    const now = Date.now();
    // Prune expired records periodically
    for (const [key, rec] of otpStore.entries()) {
      if (rec.expiresAt < now - 60_000) otpStore.delete(key);
    }

    const existing = otpStore.get(phone);
    if (existing && now - existing.lastSentAt < OTP_RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt)) / 1000);
      res.status(429).json({
        error: `Please wait ${waitSeconds}s before requesting another OTP.`,
        retryAfterSeconds: waitSeconds,
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const salt = crypto.randomBytes(16).toString('hex');
    const hashHex = hashOtpCode(code, salt);

    if (!/^AC[a-f0-9]{32}$/i.test(twilio.sid)) {
      let reason = `Current value is ${twilio.sid.length} characters and does not match the AC + 32 hex character format.`;
      if (/^SK/i.test(twilio.sid)) {
        reason = 'It looks like a Twilio API Key (starts with "SK") instead of your Account SID (starts with "AC").';
      } else if (/^VA/i.test(twilio.sid)) {
        reason = 'It looks like a Twilio Verify Service SID (starts with "VA") instead of your Account SID (starts with "AC").';
      } else if (/^MG/i.test(twilio.sid)) {
        reason = 'It looks like a Messaging Service SID (starts with "MG"). Put that in TWILIO_FROM_NUMBER and use your "AC..." Account SID here.';
      } else if (/^[a-f0-9]{32}$/i.test(twilio.sid)) {
        reason = 'It looks like your 32-character Auth Token was pasted into TWILIO_ACCOUNT_SID by mistake. Swap them—Account SID starts with "AC" (34 characters).';
      } else if (/^\+?\d[\d\s\-()]{6,}$/.test(twilio.sid)) {
        reason = 'It looks like a phone number was pasted into TWILIO_ACCOUNT_SID. Put your phone number in TWILIO_FROM_NUMBER and your "AC..." Account SID here.';
      } else if (twilio.sid.includes('=')) {
        reason = 'Remove the "TWILIO_ACCOUNT_SID=" prefix from the secret value—paste only the AC... ID itself.';
      } else if (/^(your_|my_|placeholder|enter_|xxx)/i.test(twilio.sid)) {
        reason = 'It still looks like placeholder text instead of a real Twilio Account SID.';
      } else if (twilio.sid.startsWith('AC') && twilio.sid.length !== 34) {
        reason = `It starts with "AC" but is ${twilio.sid.length} characters instead of 34 (check for extra spaces or missing characters).`;
      }
      res.status(502).json({
        error: `Invalid TWILIO_ACCOUNT_SID: ${reason}`,
      });
      return;
    }

    try {
      const body = new URLSearchParams({
        To: phone,
        Body: `Your BridgeLedger one-time PIN is ${code}. It expires in 5 minutes. Do not share this code.`,
      });
      if (/^MG[a-f0-9]{32}$/i.test(twilio.from)) {
        body.set('MessagingServiceSid', twilio.from);
      } else {
        body.set('From', twilio.from.startsWith('+') ? twilio.from : `+${twilio.from.replace(/\D/g, '')}`);
      }
      const authHeader = Buffer.from(`${twilio.sid}:${twilio.token}`).toString('base64');
      const smsRes = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilio.sid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body,
        }
      );
      if (!smsRes.ok) {
        const errBody = await smsRes.text().catch(() => '');
        res.status(502).json({
          error: formatTwilioError(smsRes.status, errBody),
        });
        return;
      }
      otpStore.set(phone, {
        salt,
        hashHex,
        expiresAt: now + OTP_TTL_MS,
        lastSentAt: now,
        attempts: 0,
      });
      res.json({
        ok: true,
        mode: 'sms',
        phone,
        expiresInSeconds: 300,
        cooldownSeconds: 60,
      });
    } catch {
      res.status(502).json({
        error: 'Network error contacting Twilio SMS API. Please try again in a moment.',
      });
    }
  });

  app.post('/api/auth/otp/verify', (req, res) => {
    const body = req.body as { phone?: unknown; code?: unknown };
    const phone = normalizeE164Server(body?.phone);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';

    if (!phone || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Enter a valid phone number and 6-digit one-time PIN.' });
      return;
    }

    const record = otpStore.get(phone);
    if (!record) {
      res.status(400).json({ error: 'No active OTP found for this number. Please request a new code.' });
      return;
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(phone);
      res.status(400).json({ error: 'This one-time PIN has expired after 5 minutes. Request a new code.' });
      return;
    }

    if (record.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(phone);
      res.status(429).json({ error: 'Too many wrong attempts. Please request a new one-time PIN.' });
      return;
    }

    const candidateHash = hashOtpCode(code, record.salt);
    if (!timingSafeHexEqual(candidateHash, record.hashHex)) {
      record.attempts += 1;
      const remaining = OTP_MAX_ATTEMPTS - record.attempts;
      if (remaining <= 0) {
        otpStore.delete(phone);
        res.status(429).json({ error: 'Too many wrong attempts. Please request a new one-time PIN.' });
        return;
      }
      res.status(400).json({
        error: `Incorrect one-time PIN. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
      });
      return;
    }

    // Single-use OTP — immediately destroy record upon verification
    otpStore.delete(phone);
    const uid = buildPhoneUid(phone);
    const sessionProof = signPhoneProof(uid, phone);
    res.json({
      ok: true,
      uid,
      phone,
      sessionProof,
      verifiedAt: new Date().toISOString(),
    });
  });

  // Gemini AI Financial Assistant endpoint
  app.post('/api/ai/assistant', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured in Settings > Secrets. You can still use the instant offline Quick Parser below.',
      });
      return;
    }

    const { prompt, assistantName, context, history, includeAudio, lang } = req.body as {
      prompt?: string;
      assistantName?: string;
      includeAudio?: boolean;
      lang?: string;
      history?: Array<{ role?: string; text?: string }>;
      context?: {
        activeMonth?: string;
        exchangeRate?: number;
        ntdIncome?: number;
        ntdExpense?: number;
        ntdBudget?: number;
        phpVaultTotal?: number;
        phpExpense?: number;
        phpBudget?: number;
        goals?: Array<{ id: string; title: string; currency: string; current: number; target: number }>;
        pendingBills?: number;
      };
    };

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Please enter a message or transaction description.' });
      return;
    }

    const rawName = typeof assistantName === 'string'
      ? assistantName.replace(/[\r\n<>]/g, '').trim().slice(0, 24)
      : '';
    const safeAssistantName =
      rawName && rawName !== 'BudgetLedger AI' ? rawName : 'Devey';
    const trimmedPrompt = prompt.trim().slice(0, 1200);
    const todayIso = new Date().toISOString().slice(0, 10);

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter(
            (m): m is { role: 'user' | 'assistant'; text: string } =>
              Boolean(m) &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.text === 'string' &&
              m.text.trim().length > 0
          )
          .map((m) => ({
            role: m.role === 'assistant' ? safeAssistantName : 'User',
            text: m.text.trim().slice(0, 420),
          }))
      : [];

    const historyTranscript =
      safeHistory.length > 0
        ? `\nRecent conversation:\n${safeHistory.map((m) => `${m.role}: ${m.text}`).join('\n')}\n`
        : '';

    const systemInstruction = `Your name is "${safeAssistantName}". You are the user's friendly, upbeat, smart personal finance buddy living inside BudgetLedger — helping someone living in Taiwan (spending in NTD / NT$) and building savings in the Philippines (saving in PHP / ₱).
Today's date is ${todayIso}. Current exchange rate: 1 NTD = ${context?.exchangeRate ?? FALLBACK_TWD_TO_PHP} PHP.

Personality & Character (${safeAssistantName}):
- Cheerful, warm, supportive, slightly playful, and sharp with numbers — like a loyal best friend who happens to be great with money.
- Celebrate small wins naturally ("Nice move!", "Your jar's going to love that!", "Future you will thank you for that!").
- If the user writes in Taglish or Chinese, warmly match their vibe naturally.
- Remember the recent conversation context so follow-ups like "how about next month?" or "log that too" work seamlessly.
- Keep "reply" concise (1-2 short, natural spoken sentences under 28 words total so text and voice stay snappy and synchronized, no markdown asterisks or headings).
- When useful, end with a short warm follow-up question or practical next step.
- Always provide 2-3 short, tappable "suggestions" (under 6 words each) representing natural next replies or questions the user might tap.

Capabilities:
1. Extract financial actions from English, Tagalog/Taglish, or Chinese/mixed notes (including spoken voice transcripts):
   - "add_transaction": expense, income, or remittance (converting NTD -> PHP).
   - "add_task": bill reminder or financial to-do.
   - "add_goal_deposit": adding money to an existing savings goal (match goalId from context if mentioned).
2. Answer budgeting, remittance, and savings questions concisely using the user's real numbers provided in context.

Rules:
- If the user asks your name or greets you, introduce yourself warmly as ${safeAssistantName}.
- For categories use one of: Food & Dining, Transit & EasyCard, Rent & Utilities, School, Groceries, Shopping, Health & Insurance, Remittance, Salary & Bonus, Bank Interest, Family Support, Savings Vault, Leisure, Other.
- Only include items in "actions" when the user is explicitly asking to log, record, send, save, or set a reminder. If the user is only chatting or asking for advice, return an empty "actions" array.
- Amounts must be positive numbers. Currency must be "NTD" or "PHP".`;

    const contextSummary = context
      ? JSON.stringify({
          activeMonth: context.activeMonth,
          exchangeRate: context.exchangeRate,
          taiwanNTD: {
            income: context.ntdIncome,
            expense: context.ntdExpense,
            monthlyBudget: context.ntdBudget,
          },
          philippinesPHP: {
            vaultBalance: context.phpVaultTotal,
            monthlyExpense: context.phpExpense,
            monthlyBudget: context.phpBudget,
          },
          goals: context.goals ?? [],
          pendingBills: context.pendingBills ?? 0,
        })
      : '{}';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        system_instruction: systemInstruction,
        input: `User financial snapshot: ${contextSummary}${historyTranscript}\nUser message: ${trimmedPrompt}`,
        store: false,
        generation_config: {
          thinking_level: 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Warm, concise 1-3 sentence conversational response.',
              },
              suggestions: {
                type: 'array',
                description: '2-3 short follow-up prompt chips the user can tap next.',
                items: { type: 'string' },
              },
              actions: {
                type: 'array',
                description: 'Structured actions extracted from the user message, if any.',
                items: {
                  type: 'object',
                  properties: {
                    actionType: {
                      type: 'string',
                      enum: ['add_transaction', 'add_task', 'add_goal_deposit'],
                    },
                    title: { type: 'string' },
                    amount: { type: 'number' },
                    currency: { type: 'string', enum: ['NTD', 'PHP'] },
                    txType: { type: 'string', enum: ['expense', 'income', 'remittance'] },
                    category: { type: 'string' },
                    date: { type: 'string' },
                    dueDate: { type: 'string' },
                    priority: { type: 'string', enum: ['low', 'medium', 'high'] },
                    goalId: { type: 'string' },
                    note: { type: 'string' },
                  },
                  required: ['actionType', 'title', 'currency'],
                },
              },
            },
            required: ['reply', 'actions'],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: 'Gemini returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(raw);
      const suggestions = Array.isArray(parsed.suggestions)
        ? parsed.suggestions
            .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
            .slice(0, 3)
            .map((s: string) => s.trim().slice(0, 60))
        : [];
      const replyText =
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : 'Ready to review your entry.';

      // Generate Devey's gentle male voice right inside the same response so text and audio arrive synchronized
      let audioBase64: string | undefined;
      let audioMimeType: string | undefined;
      if (includeAudio) {
        try {
          const voice = await synthesizeDeveyVoice(replyText, lang, 12000);
          if (voice) {
            audioBase64 = voice.audioBase64;
            audioMimeType = voice.mimeType;
          }
        } catch (ttsErr) {
          console.warn('Devey TTS synthesis unavailable:', ttsErr instanceof Error ? ttsErr.message : ttsErr);
        }
      }

      res.json({
        reply: replyText,
        actions: Array.isArray(parsed.actions) ? parsed.actions : [],
        suggestions,
        ...(audioBase64 ? { audioBase64, audioMimeType } : {}),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected Gemini API error';
      const status =
        message.includes('403') || message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 502;
      res.status(status).json({
        error:
          status === 403
            ? 'Gemini API key permission denied. Check your key in Settings > Secrets.'
            : status === 429
              ? 'Gemini rate limit reached. Wait a moment or use the offline Quick Parser.'
              : `AI assistant error: ${message}`,
      });
    }
  });

  // Devey Gentle Male Voice TTS endpoint (gemini-3.8-flash-lite-tts, Charon)
  app.post('/api/ai/tts', async (req, res) => {
    if (!getAudioGeminiClient()) {
      res.status(503).json({ error: 'Voice service is unavailable without a configured Gemini API key.' });
      return;
    }

    const { text, lang } = req.body as { text?: string; lang?: string };
    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Please provide text to speak.' });
      return;
    }

    if (!cleanTextForTts(text)) {
      res.status(400).json({ error: 'Nothing to speak.' });
      return;
    }

    try {
      const result = await synthesizeDeveyVoice(text, lang, 12000);
      if (!result) {
        res.status(502).json({ error: 'No audio returned from voice generator.' });
        return;
      }

      res.json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        voice: DEVEY_TTS_VOICE,
        model: DEVEY_TTS_MODEL,
        ...(result.cached ? { cached: true } : {}),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Voice generation failed';
      const status =
        message.includes('403') || message.includes('PERMISSION_DENIED')
          ? 403
          : message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
            ? 429
            : message === 'TTS_TIMEOUT'
              ? 504
              : 502;
      res.status(status).json({ error: `TTS error: ${message}` });
    }
  });

  // Voice transcription fallback for browsers where Web Speech API is blocked or unsupported
  app.post('/api/ai/transcribe', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'Voice transcription is unavailable without a configured Gemini API key.' });
      return;
    }

    const { audioBase64, mimeType, lang } = req.body as {
      audioBase64?: string;
      mimeType?: string;
      lang?: string;
    };
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Missing recorded audio.' });
      return;
    }
    if (audioBase64.length > 7_000_000) {
      res.status(413).json({ error: 'Audio clip is too long. Please keep voice messages shorter.' });
      return;
    }

    const cleanMime = (typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm');
    const allowedMimes = new Set([
      'audio/webm',
      'audio/mp4',
      'audio/ogg',
      'audio/wav',
      'audio/mpeg',
      'audio/mp3',
      'audio/m4a',
      'audio/aac',
    ]);
    const safeMime = allowedMimes.has(cleanMime) ? cleanMime : 'audio/webm';
    const langHint =
      lang === 'zh-TW'
        ? 'Traditional Chinese (Taiwan), or mixed English/Chinese if spoken'
        : lang === 'en-PH'
          ? 'English or Taglish (Philippine English/Tagalog)'
          : 'English, Taglish, or Traditional Chinese matching what was spoken';

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: [
          {
            type: 'text',
            text: `Transcribe the exact spoken words from this audio clip (${langHint}). Return ONLY the plain transcript text with no quotes, labels, or commentary. If there is only silence or noise, return an empty string.`,
          },
          {
            type: 'audio',
            data: audioBase64,
            mime_type: safeMime,
          },
        ],
        store: false,
        generation_config: {
          thinking_level: 'minimal',
        },
      });
      const textOut = interaction.output_text?.trim() ?? '';
      res.json({ transcript: textOut });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Transcription failed';
      res.status(502).json({ error: `Could not transcribe audio: ${message}` });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    // In sandboxed dev mode HMR WebSockets are disabled; serve a lightweight
    // no-socket /@vite/client shim before Vite's middleware so CSS injection
    // and import.meta.hot exports keep working without WebSocket errors.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + hash;
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('version.json') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`BridgeLedger server listening on http://0.0.0.0:${PORT}`);
  });
  // Support slow mobile uploads of 360p-4K videos up to 1 GB
  server.requestTimeout = 20 * 60 * 1000;
  server.headersTimeout = 65 * 1000;
}

createServer();
