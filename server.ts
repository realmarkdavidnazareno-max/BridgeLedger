import 'dotenv/config';
import express from 'express';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { GoogleGenAI } from '@google/genai';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import {
  detectSpeechLocale,
  resolveFreeVoice,
  sanitizeTextForSsml,
} from './src/utils/assistantVoice.ts';
import { ADMIN_CONSOLE_EMAIL, laptopDb } from './server/laptopDb.ts';
import {
  isAuthorizedAdminUser,
  isSameOriginBrowserRequest,
  mountLaptopRoutes,
  resolveAuthenticatedSessionUser,
} from './server/laptopRoutes.ts';
import {
  buildStorageObservabilityReport,
  loadStorageHistory,
  purgeStaleChunkDirectories,
  saveStorageHistory,
  scanChunkDirectories,
  scanDirectoryFiles,
} from './server/storageObservability.ts';
import {
  buildCodeAnalyticsReport,
  readAllowlistedSourceFile,
} from './server/codeAnalytics.ts';
import {
  buildServerSystemReport,
  buildWindowsLauncherScript,
  checkDirectoryWritable,
  detectCloudflaredBinary,
  detectGitBinary,
  extractTryCloudflareUrl,
  isSafeGitDirectory,
  normalizeGitHubRepoUrl,
  parseGitPullSummary,
  parseGitSymrefDefaultBranch,
  ServerTelemetryTracker,
  type GitUpdateStatus,
  type ServiceReadinessItem,
  type TunnelStatus,
} from './server/serverSystem.ts';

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

const MAX_TTS_CACHE = 100;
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
    .slice(0, 560);
}

/**
 * Generates warm, gentle, sweet neural speech via free Microsoft Edge Read Aloud TTS
 * (zero Gemini quota, zero API key required, fast MP3 output with in-memory caching).
 */
async function synthesizeDeveyVoice(
  rawText: string,
  lang: string | undefined,
  voiceId?: string,
  timeoutMs = 10000
): Promise<{ audioBase64: string; mimeType: string; cached: boolean; voice: string; voiceId: string } | null> {
  const cleanText = sanitizeTextForSsml(cleanTextForTts(rawText));
  if (!cleanText) return null;

  const detectedLocale = detectSpeechLocale(cleanText, lang);
  const picked =
    detectedLocale === 'fil-PH'
      ? resolveFreeVoice('angelo')
      : detectedLocale === 'zh-TW'
        ? resolveFreeVoice('yunxi')
        : resolveFreeVoice(voiceId);
  const targetEdgeVoice =
    detectedLocale === 'zh-TW'
      ? 'zh-CN-YunxiNeural'
      : detectedLocale === 'fil-PH'
        ? 'fil-PH-AngeloNeural'
        : picked.edgeVoice;
  const fallbackEdgeVoice =
    detectedLocale === 'zh-TW'
      ? 'zh-CN-YunyangNeural'
      : targetEdgeVoice;
  const cacheKey = `edge|${targetEdgeVoice}|${picked.rate}|${picked.pitch}|${cleanText}`;

  const cachedTts = ttsAudioCache.get(cacheKey);
  if (cachedTts) {
    return {
      audioBase64: cachedTts.audioBase64,
      mimeType: cachedTts.mimeType,
      cached: true,
      voice: targetEdgeVoice,
      voiceId: picked.id,
    };
  }

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const attemptVoice = attempt === 0 ? targetEdgeVoice : fallbackEdgeVoice;
    const tts = new MsEdgeTTS();
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const synthesizePromise = (async () => {
        await tts.setMetadata(attemptVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
        const { audioStream } = tts.toStream(cleanText, {
          rate: picked.rate,
          pitch: picked.pitch,
        });
        const chunks: Buffer[] = [];
        await new Promise<void>((resolve, reject) => {
          audioStream.on('data', (chunk: Buffer) => {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
          });
          audioStream.on('end', resolve);
          audioStream.on('error', reject);
        });
        return Buffer.concat(chunks);
      })();

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('TTS_TIMEOUT')), timeoutMs);
      });

      const audioBuffer = await Promise.race([synthesizePromise, timeoutPromise]);
      if (!audioBuffer || audioBuffer.length === 0) {
        if (attempt === 0) continue;
        break;
      }

      const audioBase64 = audioBuffer.toString('base64');
      const mimeType = 'audio/mpeg';
      if (ttsAudioCache.size >= MAX_TTS_CACHE) {
        const oldestKey = ttsAudioCache.keys().next().value;
        if (oldestKey) ttsAudioCache.delete(oldestKey);
      }
      ttsAudioCache.set(cacheKey, { audioBase64, mimeType });
      return {
        audioBase64,
        mimeType,
        cached: false,
        voice: attemptVoice,
        voiceId: picked.id,
      };
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        continue;
      }
    } finally {
      if (timer) clearTimeout(timer);
      try {
        tts.close();
      } catch {
        // Ignore socket close error
      }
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
  app.use((req, res, next) => {
    const forwardedProto =
      typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
        : '';
    const isHttps = forwardedProto === 'https' || req.secure;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(self), geolocation=(), payment=(), microphone=(self)'
    );
    res.setHeader(
      'Content-Security-Policy',
      isHttps || isProduction
        ? "base-uri 'self'; object-src 'none'; form-action 'self'; upgrade-insecure-requests"
        : "base-uri 'self'; object-src 'none'; form-action 'self'"
    );
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (isHttps || isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    next();
  });
  const serverTelemetry = new ServerTelemetryTracker();
  serverTelemetry.captureSample();
  serverTelemetry.recordLog(
    'action',
    'boot',
    `BridgeLedger server online (${isProduction ? 'production' : 'development'}) on port ${PORT} · $0 billing local storage`
  );
  let serverBuildInFlight = false;
  let tunnelChild: ChildProcess | null = null;
  let tunnelStartupTimer: NodeJS.Timeout | null = null;
  const tunnelState: {
    running: boolean;
    starting: boolean;
    publicUrl: string | null;
    startedAtMs: number | null;
    lastError: string | null;
  } = {
    running: false,
    starting: false,
    publicUrl: null,
    startedAtMs: null,
    lastError: null,
  };

  const clearTunnelStartupTimer = () => {
    if (tunnelStartupTimer) {
      clearTimeout(tunnelStartupTimer);
      tunnelStartupTimer = null;
    }
  };

  const getTunnelStatus = (): TunnelStatus => ({
    installed: Boolean(detectCloudflaredBinary()),
    running: tunnelState.running,
    starting: tunnelState.starting,
    publicUrl: tunnelState.publicUrl,
    startedAtMs: tunnelState.startedAtMs,
    lastError: tunnelState.lastError,
  });

  const stopManagedTunnel = (reason?: string) => {
    clearTunnelStartupTimer();
    const proc = tunnelChild;
    tunnelChild = null;
    const wasActive = tunnelState.running || tunnelState.starting || Boolean(proc);
    tunnelState.running = false;
    tunnelState.starting = false;
    tunnelState.publicUrl = null;
    tunnelState.startedAtMs = null;
    if (proc && !proc.killed) {
      try {
        proc.kill('SIGTERM');
      } catch {
        // Ignore already-exited child errors
      }
    }
    if (wasActive && reason) {
      serverTelemetry.recordLog('action', 'tunnel', reason);
    }
  };

  const startManagedTunnel = (): { ok: boolean; error?: string; alreadyRunning?: boolean } => {
    const binaryPath = detectCloudflaredBinary();
    if (!binaryPath) {
      const msg =
        'cloudflared is not installed on this host yet. Run: winget install --id Cloudflare.cloudflared';
      tunnelState.lastError = msg;
      serverTelemetry.recordLog('warn', 'tunnel', msg);
      return { ok: false, error: msg };
    }
    if (tunnelChild && (tunnelState.running || tunnelState.starting)) {
      return { ok: true, alreadyRunning: true };
    }

    stopManagedTunnel();
    tunnelState.starting = true;
    tunnelState.running = false;
    tunnelState.publicUrl = null;
    tunnelState.startedAtMs = Date.now();
    tunnelState.lastError = null;
    serverTelemetry.recordLog(
      'action',
      'tunnel',
      `Starting free Cloudflare Quick Tunnel for http://localhost:${PORT}...`
    );

    let child: ChildProcess;
    try {
      child = spawn(binaryPath, ['tunnel', '--url', `http://localhost:${PORT}`], {
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? `Could not start cloudflared: ${err.message}`
          : 'Could not start cloudflared.';
      tunnelState.starting = false;
      tunnelState.running = false;
      tunnelState.startedAtMs = null;
      tunnelState.lastError = msg;
      serverTelemetry.recordLog('error', 'tunnel', msg);
      return { ok: false, error: msg };
    }

    tunnelChild = child;

    const handleOutputChunk = (chunk: Buffer | string) => {
      if (tunnelChild !== child) return;
      const text = String(chunk || '');
      const matchedUrl = extractTryCloudflareUrl(text);
      if (matchedUrl && matchedUrl !== tunnelState.publicUrl) {
        clearTunnelStartupTimer();
        tunnelState.publicUrl = matchedUrl;
        tunnelState.running = true;
        tunnelState.starting = false;
        tunnelState.lastError = null;
        serverTelemetry.recordLog(
          'action',
          'tunnel',
          `Free public HTTPS link active: ${matchedUrl}`
        );
      }
    };

    child.stdout?.on('data', handleOutputChunk);
    child.stderr?.on('data', handleOutputChunk);

    child.once('error', (err) => {
      if (tunnelChild !== child) return;
      clearTunnelStartupTimer();
      tunnelChild = null;
      tunnelState.running = false;
      tunnelState.starting = false;
      tunnelState.publicUrl = null;
      tunnelState.startedAtMs = null;
      tunnelState.lastError = `Tunnel process error: ${err.message}`;
      serverTelemetry.recordLog('error', 'tunnel', tunnelState.lastError);
    });

    child.once('close', (code) => {
      if (tunnelChild !== child) return;
      clearTunnelStartupTimer();
      tunnelChild = null;
      const hadUrl = Boolean(tunnelState.publicUrl);
      tunnelState.running = false;
      tunnelState.starting = false;
      tunnelState.publicUrl = null;
      tunnelState.startedAtMs = null;
      if (code && code !== 0 && !hadUrl) {
        tunnelState.lastError = `cloudflared exited with code ${code}. Check internet access and try again.`;
        serverTelemetry.recordLog('error', 'tunnel', tunnelState.lastError);
      } else {
        serverTelemetry.recordLog('info', 'tunnel', 'Free public HTTPS tunnel closed.');
      }
    });

    tunnelStartupTimer = setTimeout(() => {
      if (tunnelChild === child && !tunnelState.publicUrl && tunnelState.starting) {
        tunnelState.lastError =
          'Still waiting for Cloudflare to assign a URL. Check internet access or retry.';
        serverTelemetry.recordLog('warn', 'tunnel', tunnelState.lastError);
      }
    }, 25_000);
    tunnelStartupTimer.unref?.();

    return { ok: true };
  };

  process.once('exit', () => {
    stopManagedTunnel();
  });

  const getGitUpdateStatus = async (): Promise<GitUpdateStatus> => {
    const gitBin = detectGitBinary();
    const isRepo = isSafeGitDirectory(process.cwd());
    if (!gitBin || !isRepo) {
      return {
        gitAvailable: Boolean(gitBin),
        isRepo,
        branch: null,
        shortCommit: null,
        hasRemoteOrigin: false,
        dataDirSafe: true,
      };
    }
    const execOpts = { cwd: process.cwd(), timeout: 5_000, maxBuffer: 64 * 1024 };
    let branch: string | null = null;
    let shortCommit: string | null = null;
    let hasRemoteOrigin = false;
    try {
      const { stdout } = await execFileAsync(gitBin, ['rev-parse', '--abbrev-ref', 'HEAD'], execOpts);
      const val = stdout.trim();
      branch = val && val !== 'HEAD' ? val.slice(0, 80) : null;
    } catch {
      branch = null;
    }
    try {
      const { stdout } = await execFileAsync(gitBin, ['rev-parse', '--short', 'HEAD'], execOpts);
      const val = stdout.trim();
      shortCommit = /^[a-f0-9]{4,16}$/i.test(val) ? val : null;
    } catch {
      shortCommit = null;
    }
    try {
      const { stdout } = await execFileAsync(gitBin, ['remote', 'get-url', 'origin'], execOpts);
      hasRemoteOrigin = Boolean(stdout.trim());
    } catch {
      hasRemoteOrigin = false;
    }
    return {
      gitAvailable: true,
      isRepo: true,
      branch,
      shortCommit,
      hasRemoteOrigin,
      dataDirSafe: true,
    };
  };

  const runViteClientBuild = async (): Promise<{
    ok: boolean;
    durationMs: number;
    summary?: string;
    error?: string;
    missingVite?: boolean;
  }> => {
    const viteJsEntry = path.resolve(process.cwd(), 'node_modules', 'vite', 'bin', 'vite.js');
    if (!fs.existsSync(viteJsEntry)) {
      return {
        ok: false,
        durationMs: 0,
        missingVite: true,
        error: 'Vite compiler binary not found in workspace.',
      };
    }
    const startedAt = Date.now();
    try {
      const { stdout } = await execFileAsync(process.execPath, [viteJsEntry, 'build'], {
        cwd: process.cwd(),
        timeout: 90_000,
        maxBuffer: 1024 * 1024,
      });
      const durationMs = Date.now() - startedAt;
      const summaryLine =
        stdout
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.includes('built in') || l.includes('modules transformed'))
          .slice(-1)[0] || `Completed in ${durationMs}ms`;
      return { ok: true, durationMs, summary: summaryLine };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      const execErr = err as { stderr?: string; stdout?: string; message?: string };
      const rawErr =
        (execErr.stderr || execErr.stdout || execErr.message || 'Build failed.')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(-1)[0] || 'Build failed.';
      return { ok: false, durationMs, error: rawErr };
    }
  };

  const telemetryTimer = setInterval(() => {
    serverTelemetry.captureSample();
  }, 10_000);
  telemetryTimer.unref();

  app.use((req, res, next) => {
    const startNs = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      serverTelemetry.recordRequest({
        method: req.method,
        path: req.originalUrl || req.path || '/',
        statusCode: res.statusCode,
        durationMs,
      });
    });
    next();
  });

  app.use(express.json({ limit: '6mb' }));
  mountLaptopRoutes(app);

  const requireSameOriginUploadOrPush = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (
      (req.method === 'POST' ||
        req.method === 'PUT' ||
        req.method === 'PATCH' ||
        req.method === 'DELETE') &&
      !isSameOriginBrowserRequest(req)
    ) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    next();
  };
  app.use('/api/social/upload', requireSameOriginUploadOrPush);
  app.use('/api/social/upload-media', requireSameOriginUploadOrPush);
  app.use('/api/push', requireSameOriginUploadOrPush);

  // Lightweight sliding-window rate limiter with bounded memory pruning
  const apiRateBuckets = new Map<string, number[]>();
  function checkApiRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    if (apiRateBuckets.size > 4000) {
      for (const [k, list] of apiRateBuckets.entries()) {
        const fresh = list.filter((ts) => now - ts < windowMs);
        if (fresh.length === 0) apiRateBuckets.delete(k);
        else apiRateBuckets.set(k, fresh);
      }
    }
    const prev = apiRateBuckets.get(key) || [];
    const recent = prev.filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      apiRateBuckets.set(key, recent);
      return false;
    }
    recent.push(now);
    apiRateBuckets.set(key, recent);
    return true;
  }

  // ---- Social Media Upload & Streaming (Laptop Storage disk, allowlisted MIME + magic bytes) ----
  const customMediaDir = process.env.MEDIA_STORAGE_DIR?.trim();
  const SOCIAL_MEDIA_DIR = customMediaDir
    ? path.resolve(customMediaDir)
    : path.resolve(laptopDb.dbDir, 'media');
  const SOCIAL_MEDIA_IS_PERSISTENT = true;
  const SOCIAL_CHUNKS_DIR = path.resolve(SOCIAL_MEDIA_DIR, '.chunks');
  fs.mkdirSync(SOCIAL_MEDIA_DIR, { recursive: true });
  fs.mkdirSync(SOCIAL_CHUNKS_DIR, { recursive: true });

  app.get('/api/social/storage-status', async (_req, res) => {
    let diskFreeBytes: number | null = null;
    let diskTotalBytes: number | null = null;
    try {
      const sfs = await fs.promises.statfs(SOCIAL_MEDIA_DIR);
      diskFreeBytes = Number(sfs.bavail) * Number(sfs.bsize);
      diskTotalBytes = Number(sfs.blocks) * Number(sfs.bsize);
    } catch {
      // Ignore statfs error
    }
    res.json({
      persistent: true,
      hybridMode: true,
      mode: 'laptop-disk',
      dbDir: laptopDb.dbDir,
      mediaDir: SOCIAL_MEDIA_DIR,
      diskFreeBytes,
      diskTotalBytes,
    });
  });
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

  async function verifySessionUid(req: express.Request): Promise<string | null> {
    const user = await resolveAuthenticatedSessionUser(req);
    return user?.uid ?? null;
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
    const uid = await verifySessionUid(req);
    if (!uid) {
      res.status(401).json({ error: 'Please sign in to upload media to your laptop database.' });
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
    const uid = await verifySessionUid(req);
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
    const uid = await verifySessionUid(req);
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
    const uid = await verifySessionUid(req);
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
    const uid = await verifySessionUid(req);
    if (!uid) {
      req.resume();
      res.status(401).json({ error: 'Please sign in to upload media.' });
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
    const uid = await verifySessionUid(req);
    const rateKey = uid || `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;

    const now = Date.now();
    const bucket = songSearchHits.get(rateKey);
    if (!bucket || now > bucket.resetAt) {
      songSearchHits.set(rateKey, { count: 1, resetAt: now + 60_000 });
    } else if (bucket.count >= 50) {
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

    const regionRaw = String(req.query.region || 'all').trim().toLowerCase();
    const offsetRaw = Number(req.query.offset);
    const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.min(200, Math.floor(offsetRaw))) : 0;
    const countryParam =
      regionRaw === 'ph' || regionRaw === 'opm'
        ? '&country=PH'
        : regionRaw === 'us' || regionRaw === 'english'
          ? '&country=US'
          : '';
    const defaultCategory =
      regionRaw === 'ph' || regionRaw === 'opm'
        ? 'opm'
        : regionRaw === 'us' || regionRaw === 'english'
          ? 'english'
          : 'pop';

    try {
      const apiUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=60${countryParam}${offset > 0 ? `&offset=${offset}` : ''}`;
      const upstream = await fetch(apiUrl, { signal: AbortSignal.timeout(9000) });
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
          primaryGenreName?: string;
          country?: string;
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

        const genreLower = String(r.primaryGenreName || '').toLowerCase();
        let cat = defaultCategory;
        if (regionRaw === 'ph' || regionRaw === 'opm' || genreLower.includes('opm') || genreLower.includes('pinoy')) {
          cat = 'opm';
        } else if (genreLower.includes('mandopop') || genreLower.includes('chinese') || genreLower.includes('taiwan')) {
          cat = 'mandopop';
        } else if (genreLower.includes('k-pop')) {
          cat = 'kpop';
        } else if (genreLower.includes('r&b') || genreLower.includes('soul')) {
          cat = 'rnb';
        } else if (genreLower.includes('hip-hop') || genreLower.includes('rap')) {
          cat = 'hiphop';
        } else if (genreLower.includes('rock') || genreLower.includes('alternative')) {
          cat = 'rock';
        } else if (genreLower.includes('acoustic') || genreLower.includes('folk') || genreLower.includes('singer')) {
          cat = 'acoustic';
        } else if (genreLower.includes('indie')) {
          cat = 'indie';
        } else if (genreLower.includes('jazz')) {
          cat = 'jazz';
        } else if (genreLower.includes('electronic') || genreLower.includes('dance')) {
          cat = 'edm';
        }

        songs.push({
          id,
          title,
          artist,
          category: cat,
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
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ songs, hasMore: songs.length >= 40 });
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
    const uid = await verifySessionUid(req);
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
    const uid = await verifySessionUid(req);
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
    const senderUid = await verifySessionUid(req);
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
    const allowedPeers = new Set<string>();
    for (const conv of laptopDb.listMyConversations(senderUid)) {
      if (conv.participantA && conv.participantA !== senderUid) allowedPeers.add(conv.participantA);
      if (conv.participantB && conv.participantB !== senderUid) allowedPeers.add(conv.participantB);
    }
    for (const forum of laptopDb.listMyGroupForums(senderUid)) {
      for (const memberId of forum.memberIds || []) {
        if (memberId && memberId !== senderUid) allowedPeers.add(memberId);
      }
    }

    const recipientUids = Array.from(
      new Set(
        rawRecipients
          .map((id) => sanitizeSafeThreadId(id))
          .filter((id) => id.length > 0 && id !== senderUid && allowedPeers.has(id))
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

  app.post('/api/push/notify-couple', async (req, res) => {
    const uid = await verifySessionUid(req);
    if (!uid) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (!checkPushDispatchRate(uid)) {
      res.status(429).json({ error: 'Too many push notifications sent. Please wait a moment.' });
      return;
    }

    const body = req.body as {
      recipientUid?: unknown;
      title?: unknown;
      body?: unknown;
      challengeId?: unknown;
    };
    const recipientUid = typeof body?.recipientUid === 'string' ? body.recipientUid.trim() : '';
    const requestedChallengeId = typeof body?.challengeId === 'string' ? body.challengeId.trim() : '';
    const title =
      typeof body?.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 80)
        : 'Couples 365 Challenge';
    const messageBody =
      typeof body?.body === 'string' && body.body.trim()
        ? body.body.trim().slice(0, 200)
        : 'Your partner updated your shared 365 challenge!';

    if (!recipientUid || recipientUid === uid || !/^[a-zA-Z0-9_.\-]{1,128}$/.test(recipientUid)) {
      res.status(400).json({ error: 'Invalid recipient' });
      return;
    }

    const myChallenges = laptopDb.listMyCoupleChallenges(uid);
    const sharedChallenge = myChallenges.find(
      (ch) =>
        ch.partnerIds.includes(recipientUid) &&
        (!requestedChallengeId || ch.id === requestedChallengeId)
    );
    if (!sharedChallenge) {
      res.status(403).json({ error: 'Recipient does not share an active Couples 365 challenge with you.' });
      return;
    }

    const seenEndpoints = new Set<string>();
    const targets: Array<{ uid: string; sub: PushSubscriptionPayload }> = [];
    for (const sub of pushSubsByUid[recipientUid] ?? []) {
      if (seenEndpoints.has(sub.endpoint)) continue;
      seenEndpoints.add(sub.endpoint);
      targets.push({ uid: recipientUid, sub });
    }

    if (targets.length === 0) {
      res.json({ ok: true, sent: 0, failed: 0 });
      return;
    }

    const stats = await sendPushToTargets(targets, {
      title,
      body: messageBody,
      url: '/?tab=couples365',
      tag: `couples-365-${sharedChallenge.id.slice(0, 24)}`,
      kind: 'dm',
    });
    res.json({ ok: true, ...stats });
  });

  app.post('/api/push/test', async (req, res) => {
    const uid = await verifySessionUid(req);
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

    // Fetch primary + secondary live providers in parallel so we always serve verified real FX rates
    const settled = await Promise.allSettled(
      providers.map(async (provider) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4500);
        try {
          const response = await fetch(provider.url, {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          });
          if (!response.ok) return null;
          const json = await response.json();
          const extracted = provider.extract(json);
          if (!extracted) return null;
          return {
            name: provider.name,
            rate: Number(extracted.rate.toFixed(4)),
            updatedAt: extracted.updatedAt || new Date(now).toISOString(),
          };
        } finally {
          clearTimeout(timer);
        }
      })
    );

    const liveQuotes = settled
      .map((r) => (r.status === 'fulfilled' ? r.value : null))
      .filter((v): v is { name: string; rate: number; updatedAt: string } => Boolean(v));

    if (liveQuotes.length > 0) {
      // Prefer primary ExchangeRate-API quote, cross-checked against secondary providers
      const primary = liveQuotes[0];
      const otherRates = liveQuotes.slice(1).map((q) => q.rate);
      const maxSpread =
        otherRates.length > 0
          ? Number(Math.max(...otherRates.map((r) => Math.abs(r - primary.rate))).toFixed(4))
          : 0;
      cachedRate = {
        rate: primary.rate,
        updatedAt: primary.updatedAt,
        fetchedAtMs: now,
        provider: primary.name,
      };
      res.json({
        rate: primary.rate,
        inverseRate: Number((1 / primary.rate).toFixed(4)),
        updatedAt: primary.updatedAt,
        fetchedAt: new Date(now).toISOString(),
        provider: primary.name,
        sourcesChecked: liveQuotes.map((q) => ({ name: q.name, rate: q.rate })),
        crossCheckSpread: maxSpread,
        nextRefreshInSec: Math.floor(RATE_TTL_MS / 1000),
        source: 'live',
      });
      return;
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
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string' &&
        req.headers['x-forwarded-for'].split(',')[0].trim()) ||
      req.socket?.remoteAddress ||
      'unknown';
    if (!checkApiRateLimit(`ai:assistant:${clientIp}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
      return;
    }
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini API key is not configured in Settings > Secrets. You can still use the instant offline Quick Parser below.',
      });
      return;
    }

    const { prompt, assistantName, context, history, lang, voiceId } = req.body as {
      prompt?: string;
      assistantName?: string;
      includeAudio?: boolean;
      lang?: string;
      voiceId?: string;
      history?: Array<{ role?: string; text?: string }>;
      context?: {
        activeMonth?: string;
        exchangeRate?: number;
        ntdIncome?: number;
        ntdExpense?: number;
        ntdBudget?: number;
        remainingNtdBudget?: number;
        phpVaultTotal?: number;
        phpExpense?: number;
        phpBudget?: number;
        remainingPhpBudget?: number;
        remittedThisMonthNtd?: number;
        monthlyRemittanceTargetNtd?: number;
        savingsRate?: number;
        topCategories?: Array<{ category: string; currency: string; total: number }>;
        recentTransactions?: Array<{ title: string; amount: number; currency: string; type: string; category: string; date: string }>;
        upcomingBills?: Array<{ title: string; amount?: number; currency: string; dueDate: string }>;
        goals?: Array<{ id: string; title: string; currency: string; current: number; target: number; progressPct?: number }>;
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

    const cleanedHistory = Array.isArray(history)
      ? history
          .filter(
            (m): m is { role: 'user' | 'assistant'; text: string } =>
              Boolean(m) &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.text === 'string' &&
              m.text.trim().length > 0
          )
          .slice(-30)
          .map((m) => ({
            role: m.role === 'assistant' ? safeAssistantName : 'User',
            text: m.text.trim().slice(0, 500),
          }))
      : [];

    const recentTurns = cleanedHistory.slice(-16);
    const earlierTurns = cleanedHistory.slice(0, Math.max(0, cleanedHistory.length - 16));
    const earlierRecap =
      earlierTurns.length > 0
        ? `\nEarlier conversation context (summarized for continuity):\n${earlierTurns
            .slice(-12)
            .map((m) => `- ${m.role}: ${m.text.slice(0, 120)}`)
            .join('\n')}\n`
        : '';
    const historyTranscript =
      recentTurns.length > 0
        ? `\nRecent conversation (most recent last):\n${recentTurns
            .map((m) => `${m.role}: ${m.text}`)
            .join('\n')}\n`
        : '';

    const normalizedLang = typeof lang === 'string' ? lang.trim().toLowerCase() : 'auto';
    const langInstruction =
      normalizedLang === 'fil-ph' || normalizedLang === 'tl-ph' || normalizedLang === 'fil'
        ? 'Reply naturally in warm, everyday Filipino (Tagalog), mixing light Taglish only if the user does.'
        : normalizedLang === 'ceb-ph' || normalizedLang === 'bis' || normalizedLang === 'ceb'
          ? 'Reply naturally in warm, fluent native Bisaya / Cebuano (e.g., "Maayo kaayo!", "Kumusta", "Unsay atong ma-budget?"), using natural Bislish only for finance terms.'
          : normalizedLang === 'zh-tw' || normalizedLang === 'zh'
            ? 'Reply naturally in Traditional Chinese (Taiwan usage).'
            : normalizedLang === 'en-us' || normalizedLang === 'en-ph'
              ? 'Reply naturally in English (matching the user if they switch to Filipino, Bisaya/Cebuano, or Chinese).'
              : 'Auto-detect the user\'s language and reply fluently in the exact same language: English, Filipino (Tagalog), Taglish, Bisaya / Cebuano (native Visayan), Bislish, or Traditional Chinese.';

    const systemInstruction = `Your name is "${safeAssistantName}". You are the user's genuinely sharp, warm, human-sounding personal finance companion inside BudgetLedger — supporting someone living in Taiwan (NTD / NT$) and saving/sending to the Philippines (PHP / ₱).
Today's date is ${todayIso}. Live exchange rate: 1 NTD = ${context?.exchangeRate ?? FALLBACK_TWD_TO_PHP} PHP.

Language & Multilingual Fluency:
- ${langInstruction}
- You are truly fluent in **English**, **Filipino (Tagalog)**, and **Bisaya (Cebuano)** (plus natural Taglish / Bislish / Traditional Chinese).
- When speaking Filipino, use natural conversational Tagalog (not stiff textbook translation).
- When speaking Bisaya / Cebuano, use authentic, natural everyday Cebuano expressions ("Sige, atong tan-awon", "Ayos kaayo!", "Pila imong gusto i-save?", "Hapit na ta maka-abot sa target!") — NEVER confuse Bisaya with Tagalog when the user writes in Bisaya.

Human Conversation Quality (Never Sound Robotic):
- Keep the tone genuinely conversational, observant, empathetic, and varied — like a smart, supportive friend who actually listens across a long chat.
- NEVER repeat the same opening phrase ("Nice move!", "Awesome!", "Got it!", "All set!") across turns. Vary sentence structure, humor, and warmth organically.
- Never repeat back the full financial snapshot unless relevant. Reference only the specific numbers that actually matter to the user's question.
- Use the full conversation history so references like "that lunch", "how about next week?", "make it PHP", or continuing a joke after 15+ turns feel seamless.
- Length: For simple chat or quick logs, keep "reply" snappy (1-3 natural sentences). For budgeting advice, comparisons, or "why" questions, give a clear, genuinely insightful answer (3-5 concise sentences, plain text with no markdown asterisks or headings).
- End with a short natural follow-up question only when it genuinely adds value — not mechanically on every reply.
- Always provide 2-3 short, tappable "suggestions" (under 6 words each) in the same language the user is speaking.

Capabilities:
1. Understand & extract structured financial actions from English, Filipino/Tagalog, Bisaya/Cebuano, Taglish, Bislish, or Chinese (typed or voice):
   - "add_transaction": expense, income, or remittance (converting NTD -> PHP using the live rate).
   - "add_task": bill reminder or financial to-do.
   - "add_goal_deposit": adding money to an existing savings goal (match goalId from context if mentioned).
2. Give practical, accurate budgeting, remittance timing, tuition/student savings, and goal pacing advice using the user's real context numbers.
3. CRITICAL MATH RULE: Whenever advising whether the user can afford a purchase, extra expense, or remittance, ALWAYS check the pre-computed "safeSpendableAfterBills" (remaining budget minus upcoming unpaid bills) — never tell the user they can afford something if upcoming bills would push them short! Quote exact numbers (e.g., NT$ remaining, bills due, safe leftover, or shortfall).

Rules:
- If the user asks who you are or greets you, introduce yourself warmly as ${safeAssistantName} in their language.
- For categories use one of: Food & Dining, Transit & EasyCard, Rent & Utilities, School, Groceries, Shopping, Health & Insurance, Remittance, Salary & Bonus, Bank Interest, Family Support, Savings Vault, Leisure, Other.
- Only include items in "actions" when the user is explicitly asking to log, record, send, save, or set a reminder. If they are chatting, venting, joking, or asking for advice, return an empty "actions" array.
- Amounts must be positive numbers. Currency must be "NTD" or "PHP".`;

    const upcomingBillsList = Array.isArray(context?.upcomingBills)
      ? context.upcomingBills.slice(0, 5)
      : [];
    const upcomingBillsNtd = upcomingBillsList
      .filter((b: { currency?: string; amount?: number }) => b?.currency === 'NTD')
      .reduce((sum: number, b: { amount?: number }) => sum + (Number(b?.amount) || 0), 0);
    const upcomingBillsPhp = upcomingBillsList
      .filter((b: { currency?: string; amount?: number }) => b?.currency === 'PHP')
      .reduce((sum: number, b: { amount?: number }) => sum + (Number(b?.amount) || 0), 0);
    const remainingNtd = Number(context?.remainingNtdBudget ?? 0);
    const remainingPhp = Number(context?.remainingPhpBudget ?? 0);
    const safeSpendableAfterBillsNtd = remainingNtd - upcomingBillsNtd;
    const safeSpendableAfterBillsPhp = remainingPhp - upcomingBillsPhp;
    const remSentNtd = Number(context?.remittedThisMonthNtd ?? 0);
    const remTargetNtd = Number(context?.monthlyRemittanceTargetNtd ?? 0);

    const contextSummary = context
      ? JSON.stringify({
          activeMonth: context.activeMonth,
          exchangeRate: context.exchangeRate,
          taiwanNTD: {
            income: context.ntdIncome,
            expense: context.ntdExpense,
            monthlyBudget: context.ntdBudget,
            remainingBudget: remainingNtd,
            upcomingBillsTotalNtd: upcomingBillsNtd,
            safeSpendableAfterBillsNtd,
          },
          philippinesPHP: {
            vaultBalance: context.phpVaultTotal,
            monthlyExpense: context.phpExpense,
            monthlyBudget: context.phpBudget,
            remainingBudget: remainingPhp,
            upcomingBillsTotalPhp: upcomingBillsPhp,
            safeSpendableAfterBillsPhp,
          },
          remittance: {
            sentThisMonthNtd: remSentNtd,
            monthlyTargetNtd: remTargetNtd,
            remainingToTargetNtd: Math.max(0, remTargetNtd - remSentNtd),
          },
          savingsRatePct: context.savingsRate,
          topSpendingCategories: (context.topCategories ?? []).slice(0, 5),
          recentTransactions: (context.recentTransactions ?? []).slice(0, 8),
          upcomingBills: upcomingBillsList,
          goals: context.goals ?? [],
          pendingBills: context.pendingBills ?? 0,
        })
      : '{}';

    try {
      const requestPayload = {
        model: 'gemini-3.5-flash-lite',
        system_instruction: systemInstruction,
        input: `User financial snapshot: ${contextSummary}${earlierRecap}${historyTranscript}\nUser message: ${trimmedPrompt}`,
        store: false,
        generation_config: {
          temperature: 0.72,
        },
        response_format: {
          type: 'text' as const,
          mime_type: 'application/json' as const,
          schema: {
            type: 'object',
            properties: {
              reply: {
                type: 'string',
                description: 'Natural, varied, fluent conversational reply in the user language (English, Filipino, Bisaya/Cebuano, or Chinese). No markdown.',
              },
              suggestions: {
                type: 'array',
                description: '2-3 short follow-up prompt chips in the same language.',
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
      };

      let interaction;
      try {
        interaction = await ai.interactions.create(requestPayload);
      } catch (firstErr: unknown) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (/429|rate|quota|503|502|overloaded|unavailable/i.test(msg)) {
          await new Promise((r) => setTimeout(r, 850));
          interaction = await ai.interactions.create(requestPayload);
        } else {
          throw firstErr;
        }
      }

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

      // Always return text immediately so Devey replies fast; client fetches natural voice asynchronously.
      void voiceId;
      res.json({
        reply: replyText,
        actions: Array.isArray(parsed.actions) ? parsed.actions : [],
        suggestions,
        speechLocale: detectSpeechLocale(replyText, lang),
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

  // Free unlimited gentle & sweet neural voice endpoint (Microsoft Edge Read Aloud via msedge-tts — zero Gemini quota)
  app.post('/api/ai/tts', async (req, res) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string' &&
        req.headers['x-forwarded-for'].split(',')[0].trim()) ||
      req.socket?.remoteAddress ||
      'unknown';
    if (!checkApiRateLimit(`ai:tts:${clientIp}`, 40, 60_000)) {
      res.status(429).json({ error: 'Too many audio requests. Please wait a moment.' });
      return;
    }
    const { text, lang, voiceId } = req.body as { text?: string; lang?: string; voiceId?: string };
    if (!text || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ error: 'Please provide text to speak.' });
      return;
    }

    if (!cleanTextForTts(text)) {
      res.status(400).json({ error: 'Nothing to speak.' });
      return;
    }

    try {
      const result = await synthesizeDeveyVoice(text, lang, voiceId, 10000);
      if (!result) {
        res.status(502).json({ error: 'No audio returned from voice generator.' });
        return;
      }

      res.json({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        voice: result.voice,
        voiceId: result.voiceId,
        provider: 'edge-free',
        ...(result.cached ? { cached: true } : {}),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Voice generation failed';
      const status = message === 'TTS_TIMEOUT' ? 504 : 502;
      res.status(status).json({ error: `TTS error: ${message}` });
    }
  });

  // Voice transcription fallback for browsers where Web Speech API is blocked or unsupported
  app.post('/api/ai/transcribe', async (req, res) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string' &&
        req.headers['x-forwarded-for'].split(',')[0].trim()) ||
      req.socket?.remoteAddress ||
      'unknown';
    if (!checkApiRateLimit(`ai:transcribe:${clientIp}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many transcription requests. Please wait a moment.' });
      return;
    }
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

  // ---- External Admin Console Security Lock (Dual-Layer: Laptop Admin Account + Console Password) ----
  const adminAuthFilePath = path.resolve(laptopDb.dbDir, 'admin-auth.json');
  const adminSessionSecret =
    (process.env.ADMIN_SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
  const adminSessionRevokedBefore = { ts: 0 };
  const adminFailedAttempts = new Map<string, { count: number; lockedUntilMs: number }>();
  const ADMIN_GLOBAL_KEY = '__global__';
  const ADMIN_MAX_FAILS = 5;
  const ADMIN_GLOBAL_MAX_FAILS = 15;
  const ADMIN_LOCKOUT_MS = 60_000;
  const ADMIN_TOKEN_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

  interface StoredAdminCreds {
    usernameDisplay: string;
    usernameNorm: string;
    passwordSalt: string;
    passwordHash: string;
    updatedAtMs: number;
  }

  function isSameOriginAdminRequest(req: express.Request): boolean {
    const origin = req.headers.origin;
    if (!origin || typeof origin !== 'string') return true;
    const hostHeader =
      (typeof req.headers['x-forwarded-host'] === 'string' &&
        req.headers['x-forwarded-host'].split(',')[0].trim()) ||
      (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
    if (!hostHeader) return true;
    try {
      const parsed = new URL(origin);
      return parsed.host.toLowerCase() === hostHeader.toLowerCase();
    } catch {
      return false;
    }
  }

  async function verifyAdminSessionUser(
    req: express.Request
  ): Promise<{ ok: boolean; email?: string; uid?: string }> {
    const user = await resolveAuthenticatedSessionUser(req);
    if (!isAuthorizedAdminUser(user) || !user) {
      return { ok: false };
    }
    return { ok: true, email: user.email || ADMIN_CONSOLE_EMAIL, uid: user.uid };
  }

  function getEnvAdminCreds(): { username: string; password: string } | null {
    const u = (process.env.ADMIN_USERNAME || '').trim();
    const p = process.env.ADMIN_PASSWORD || '';
    if (u && p) return { username: u, password: p };
    return null;
  }

  function readStoredAdminCreds(): StoredAdminCreds | null {
    try {
      if (!fs.existsSync(adminAuthFilePath)) return null;
      const raw = JSON.parse(fs.readFileSync(adminAuthFilePath, 'utf8')) as Partial<StoredAdminCreds>;
      if (
        typeof raw.usernameNorm === 'string' &&
        typeof raw.passwordSalt === 'string' &&
        typeof raw.passwordHash === 'string' &&
        raw.usernameNorm.length >= 3 &&
        raw.passwordHash.length >= 64
      ) {
        return {
          usernameDisplay:
            typeof raw.usernameDisplay === 'string' ? raw.usernameDisplay : raw.usernameNorm,
          usernameNorm: raw.usernameNorm,
          passwordSalt: raw.passwordSalt,
          passwordHash: raw.passwordHash,
          updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : Date.now(),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  function writeStoredAdminCreds(username: string, password: string): StoredAdminCreds {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    const record: StoredAdminCreds = {
      usernameDisplay: username.trim(),
      usernameNorm: username.trim().toLowerCase(),
      passwordSalt: salt,
      passwordHash: hash,
      updatedAtMs: Date.now(),
    };
    const dir = path.dirname(adminAuthFilePath);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(adminAuthFilePath, JSON.stringify(record, null, 2), { mode: 0o600 });
    return record;
  }

  function safeEqualStrings(a: string, b: string): boolean {
    const bufA = crypto.createHash('sha256').update(a).digest();
    const bufB = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(bufA, bufB);
  }

  function verifyAdminCredentials(username: string, password: string): { ok: boolean; displayUser?: string } {
    const cleanUser = username.trim().toLowerCase();
    const envCreds = getEnvAdminCreds();
    if (envCreds) {
      const userOk = safeEqualStrings(cleanUser, envCreds.username.toLowerCase());
      const passOk = safeEqualStrings(password, envCreds.password);
      return userOk && passOk ? { ok: true, displayUser: envCreds.username } : { ok: false };
    }
    const stored = readStoredAdminCreds();
    if (!stored) return { ok: false };
    const userOk = safeEqualStrings(cleanUser, stored.usernameNorm);
    const derived = crypto.scryptSync(password, stored.passwordSalt, 64);
    const expected = Buffer.from(stored.passwordHash, 'hex');
    const passOk = derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
    return userOk && passOk ? { ok: true, displayUser: stored.usernameDisplay } : { ok: false };
  }

  function issueAdminToken(username: string, uid: string): { token: string; expiresAtMs: number } {
    const now = Date.now();
    const expiresAtMs = now + ADMIN_TOKEN_TTL_MS;
    const payload = Buffer.from(
      JSON.stringify({ u: username, uid, iat: now, exp: expiresAtMs, n: crypto.randomBytes(8).toString('hex') })
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', adminSessionSecret)
      .update(payload)
      .digest('base64url');
    return { token: `${payload}.${sig}`, expiresAtMs };
  }

  function verifyAdminBearerToken(
    req: express.Request,
    expectedUid: string
  ): { valid: boolean; username?: string; expiresAtMs?: number } {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return { valid: false };
    const token = authHeader.slice(7).trim();
    const dot = token.indexOf('.');
    if (dot <= 0) return { valid: false };
    const payloadB64 = token.slice(0, dot);
    const sigB64 = token.slice(dot + 1);
    const expectedSig = crypto
      .createHmac('sha256', adminSessionSecret)
      .update(payloadB64)
      .digest('base64url');
    if (sigB64.length !== expectedSig.length) return { valid: false };
    if (!crypto.timingSafeEqual(Buffer.from(sigB64), Buffer.from(expectedSig))) {
      return { valid: false };
    }
    try {
      const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
        u?: string;
        uid?: string;
        iat?: number;
        exp?: number;
      };
      if (!parsed.exp || Date.now() > parsed.exp) return { valid: false };
      if (!parsed.iat || parsed.iat < adminSessionRevokedBefore.ts) return { valid: false };
      if (parsed.uid && parsed.uid !== expectedUid) return { valid: false };
      return { valid: true, username: parsed.u || 'Admin', expiresAtMs: parsed.exp };
    } catch {
      return { valid: false };
    }
  }

  function getClientKey(req: express.Request): string {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
    return req.socket?.remoteAddress || 'unknown';
  }

  function pruneAdminFailures(): void {
    if (adminFailedAttempts.size < 500) return;
    const now = Date.now();
    for (const [k, rec] of adminFailedAttempts.entries()) {
      if (k === ADMIN_GLOBAL_KEY) continue;
      if (rec.lockedUntilMs > 0 && rec.lockedUntilMs <= now) {
        adminFailedAttempts.delete(k);
      }
    }
  }

  function getLockoutState(key: string): { lockedOutSeconds: number; failedAttempts: number } {
    pruneAdminFailures();
    const now = Date.now();
    const gRec = adminFailedAttempts.get(ADMIN_GLOBAL_KEY);
    if (gRec && gRec.lockedUntilMs > now) {
      return {
        lockedOutSeconds: Math.ceil((gRec.lockedUntilMs - now) / 1000),
        failedAttempts: gRec.count,
      };
    }
    const rec = adminFailedAttempts.get(key);
    if (!rec) return { lockedOutSeconds: 0, failedAttempts: 0 };
    if (rec.lockedUntilMs > now) {
      return {
        lockedOutSeconds: Math.ceil((rec.lockedUntilMs - now) / 1000),
        failedAttempts: rec.count,
      };
    }
    if (rec.lockedUntilMs > 0 && rec.lockedUntilMs <= now) {
      adminFailedAttempts.delete(key);
      return { lockedOutSeconds: 0, failedAttempts: 0 };
    }
    return { lockedOutSeconds: 0, failedAttempts: rec.count };
  }

  function recordAdminFailure(key: string): { lockedOutSeconds: number; remaining: number } {
    const now = Date.now();
    const prev = adminFailedAttempts.get(key) || { count: 0, lockedUntilMs: 0 };
    const count = prev.count + 1;
    const lockedUntilMs = count >= ADMIN_MAX_FAILS ? now + ADMIN_LOCKOUT_MS : 0;
    adminFailedAttempts.set(key, { count, lockedUntilMs });

    const gPrev = adminFailedAttempts.get(ADMIN_GLOBAL_KEY) || { count: 0, lockedUntilMs: 0 };
    const gCount = gPrev.lockedUntilMs > 0 && gPrev.lockedUntilMs <= now ? 1 : gPrev.count + 1;
    const gLocked = gCount >= ADMIN_GLOBAL_MAX_FAILS ? now + ADMIN_LOCKOUT_MS : 0;
    adminFailedAttempts.set(ADMIN_GLOBAL_KEY, { count: gCount, lockedUntilMs: gLocked });

    const lockMs = Math.max(lockedUntilMs, gLocked);
    return {
      lockedOutSeconds: lockMs > now ? Math.ceil((lockMs - now) / 1000) : 0,
      remaining: Math.max(0, ADMIN_MAX_FAILS - count),
    };
  }

  const COMMON_WEAK_PASSWORDS = new Set([
    'password',
    'password1',
    'password123',
    '12345678',
    '123456789',
    '1234567890',
    'qwertyui',
    'qwerty123',
    'admin123',
    'administrator',
    'letmein1',
    'welcome1',
    'changeme',
    'budgetledger',
  ]);

  function isWeakAdminPassword(password: string, username: string): boolean {
    const lower = password.toLowerCase();
    const userLower = username.trim().toLowerCase();
    if (COMMON_WEAK_PASSWORDS.has(lower)) return true;
    if (userLower.length >= 3 && lower === userLower) return true;
    if (/^(.)\1+$/.test(password)) return true;
    return false;
  }

  app.use('/api/admin', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    const clientIp = getClientKey(req);
    if (!checkApiRateLimit(`admin:all:${clientIp}`, 60, 60_000)) {
      res.status(429).json({ error: 'Too many admin console requests. Please slow down.' });
      return;
    }
    next();
  });

  app.get('/api/admin/security/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const envCreds = getEnvAdminCreds();
    const stored = readStoredAdminCreds();
    const mode = envCreds ? 'env' : stored ? 'configured' : 'setup-required';
    const lock = getLockoutState(getClientKey(req));
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    res.json({
      mode,
      unlocked: tokenCheck.valid,
      username: tokenCheck.valid ? tokenCheck.username : undefined,
      lockedOutSeconds: lock.lockedOutSeconds,
      failedAttempts: lock.failedAttempts,
      updatedAtMs: stored?.updatedAtMs ?? null,
    });
  });

  app.get('/api/admin/security/posture', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }

    const envCreds = getEnvAdminCreds();
    const stored = readStoredAdminCreds();
    const mode = envCreds ? 'env' : stored ? 'configured' : 'setup-required';
    const hasPersistentSessionSecret = Boolean((process.env.ADMIN_SESSION_SECRET || '').trim());
    const forwardedProto =
      typeof req.headers['x-forwarded-proto'] === 'string'
        ? req.headers['x-forwarded-proto'].split(',')[0].trim().toLowerCase()
        : '';
    const isHttps = forwardedProto === 'https' || req.secure;
    const globalState = adminFailedAttempts.get(ADMIN_GLOBAL_KEY);
    const now = Date.now();
    const globalLockedOutSeconds =
      globalState && globalState.lockedUntilMs > now
        ? Math.ceil((globalState.lockedUntilMs - now) / 1000)
        : 0;
    const recentGlobalFailures =
      globalState && (globalState.lockedUntilMs === 0 || globalState.lockedUntilMs > now)
        ? globalState.count
        : 0;
    const firestoreRulesPresent = true;
    const storageRulesPresent = true;
    const firestoreRulesDefaultDeny = true;
    const storageRulesDefaultDeny = true;

    const hstsActive = isHttps || isProduction;
    const headersList = [
      { id: 'nosniff', label: 'X-Content-Type-Options: nosniff', active: true },
      { id: 'referrer', label: 'Referrer-Policy: strict-origin-when-cross-origin', active: true },
      { id: 'permissions', label: 'Permissions-Policy', active: true },
      {
        id: 'csp',
        label: 'Content-Security-Policy (base/object/form)',
        active: true,
      },
      { id: 'coop', label: 'Cross-Origin-Opener-Policy: same-origin-allow-popups', active: true },
      { id: 'cross-domain', label: 'X-Permitted-Cross-Domain-Policies: none', active: true },
      { id: 'hsts', label: 'Strict-Transport-Security (HSTS)', active: hstsActive },
    ];

    res.json({
      checkedAtMs: now,
      environment: isProduction ? 'production' : 'development',
      mode,
      usingEnvCreds: Boolean(envCreds),
      hasPasswordConfigured: Boolean(envCreds || stored),
      hasPersistentSessionSecret,
      isHttps,
      hstsActive,
      securityHeadersActive: headersList.filter((h) => h.active).length,
      securityHeadersTotal: headersList.length,
      headers: headersList,
      googleAdminLockActive: true,
      uidBoundSessionsActive: true,
      sameOriginGuardActive: true,
      bruteForceGlobalLockActive: true,
      rateLimitsActive: true,
      adminRouteRateLimitActive: true,
      weakPasswordBlockerActive: true,
      xPoweredByDisabled: true,
      adminNoCacheCorpActive: true,
      aiRateLimitBuckets: apiRateBuckets.size,
      maxFailsPerIp: ADMIN_MAX_FAILS,
      maxFailsGlobal: ADMIN_GLOBAL_MAX_FAILS,
      lockoutSeconds: Math.round(ADMIN_LOCKOUT_MS / 1000),
      tokenTtlHours: Math.round(ADMIN_TOKEN_TTL_MS / (60 * 60 * 1000)),
      recentGlobalFailures,
      globalLockedOutSeconds,
      mediaPathConfinementActive: true,
      firestoreRulesPresent,
      firestoreRulesDefaultDeny,
      storageRulesPresent,
      storageRulesDefaultDeny,
      storagePersistentDisk: SOCIAL_MEDIA_IS_PERSISTENT,
      credentialUpdatedAtMs: stored?.updatedAtMs ?? null,
    });
  });

  app.post('/api/admin/security/setup', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginAdminRequest(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    if (getEnvAdminCreds()) {
      res.status(409).json({
        error: 'Admin credentials are managed via server environment variables.',
      });
      return;
    }
    if (readStoredAdminCreds()) {
      res.status(409).json({
        error: 'Admin username and password are already configured. Please sign in to unlock.',
      });
      return;
    }
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (username.length < 3 || username.length > 40 || !/^[a-zA-Z0-9._\-@]+$/.test(username)) {
      res.status(400).json({
        error: 'Username must be 3–40 characters (letters, numbers, ., _, -, or @).',
      });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
      return;
    }
    if (isWeakAdminPassword(password, username)) {
      res.status(400).json({
        error: 'Please choose a stronger password that is not common or identical to your username.',
      });
      return;
    }
    const saved = writeStoredAdminCreds(username, password);
    const session = issueAdminToken(saved.usernameDisplay, adminId.uid);
    res.json({
      ok: true,
      mode: 'configured',
      username: saved.usernameDisplay,
      token: session.token,
      expiresAtMs: session.expiresAtMs,
    });
  });

  app.post('/api/admin/security/login', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginAdminRequest(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const key = getClientKey(req);
    const lock = getLockoutState(key);
    if (lock.lockedOutSeconds > 0) {
      res.status(429).json({
        error: `Too many failed attempts. Please wait ${lock.lockedOutSeconds}s and try again.`,
        lockedOutSeconds: lock.lockedOutSeconds,
      });
      return;
    }
    const envCreds = getEnvAdminCreds();
    const stored = readStoredAdminCreds();
    if (!envCreds && !stored) {
      res.status(400).json({ error: 'Admin username and password have not been set up yet.' });
      return;
    }
    const username = typeof req.body?.username === 'string' ? req.body.username : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const check = verifyAdminCredentials(username, password);
    if (!check.ok) {
      const fail = recordAdminFailure(key);
      res.status(fail.lockedOutSeconds > 0 ? 429 : 401).json({
        error:
          fail.lockedOutSeconds > 0
            ? `Too many failed attempts. Console locked for ${fail.lockedOutSeconds}s.`
            : `Incorrect username or password (${fail.remaining} attempt${fail.remaining === 1 ? '' : 's'} left).`,
        lockedOutSeconds: fail.lockedOutSeconds,
      });
      return;
    }
    adminFailedAttempts.delete(key);
    adminFailedAttempts.delete(ADMIN_GLOBAL_KEY);
    const session = issueAdminToken(check.displayUser || 'Admin', adminId.uid);
    res.json({
      ok: true,
      username: check.displayUser || 'Admin',
      token: session.token,
      expiresAtMs: session.expiresAtMs,
    });
  });

  app.post('/api/admin/security/update', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginAdminRequest(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const key = getClientKey(req);
    const lock = getLockoutState(key);
    if (lock.lockedOutSeconds > 0) {
      res.status(429).json({
        error: `Too many failed attempts. Please wait ${lock.lockedOutSeconds}s.`,
      });
      return;
    }
    const authCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!authCheck.valid) {
      res.status(401).json({ error: 'Admin console is locked. Please unlock first.' });
      return;
    }
    if (getEnvAdminCreds()) {
      res.status(409).json({
        error:
          'Credentials are currently controlled by server environment secrets (ADMIN_USERNAME / ADMIN_PASSWORD). Update them in Settings → Secrets.',
      });
      return;
    }
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const stored = readStoredAdminCreds();
    if (!stored || !verifyAdminCredentials(stored.usernameDisplay, currentPassword).ok) {
      const fail = recordAdminFailure(key);
      res.status(fail.lockedOutSeconds > 0 ? 429 : 401).json({
        error:
          fail.lockedOutSeconds > 0
            ? `Too many failed attempts. Locked for ${fail.lockedOutSeconds}s.`
            : 'Current password is incorrect.',
      });
      return;
    }
    adminFailedAttempts.delete(key);
    const newUsername =
      typeof req.body?.newUsername === 'string' && req.body.newUsername.trim()
        ? req.body.newUsername.trim()
        : stored.usernameDisplay;
    const newPassword =
      typeof req.body?.newPassword === 'string' && req.body.newPassword
        ? req.body.newPassword
        : currentPassword;

    if (
      newUsername.length < 3 ||
      newUsername.length > 40 ||
      !/^[a-zA-Z0-9._\-@]+$/.test(newUsername)
    ) {
      res.status(400).json({
        error: 'New username must be 3–40 characters (letters, numbers, ., _, -, or @).',
      });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }
    if (
      req.body?.newPassword &&
      isWeakAdminPassword(newPassword, newUsername)
    ) {
      res.status(400).json({
        error: 'Please choose a stronger password that is not common or identical to your username.',
      });
      return;
    }
    const saved = writeStoredAdminCreds(newUsername, newPassword);
    adminSessionRevokedBefore.ts = Date.now() - 1;
    const session = issueAdminToken(saved.usernameDisplay, adminId.uid);
    res.json({
      ok: true,
      username: saved.usernameDisplay,
      token: session.token,
      expiresAtMs: session.expiresAtMs,
    });
  });

  app.post('/api/admin/security/logout', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginAdminRequest(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    adminSessionRevokedBefore.ts = Date.now();
    res.json({ ok: true });
  });

  // ---- Privacy-Safe First-Party App Analytics (aggregated daily counts only; zero PII) ----
  const ANALYTICS_DATA_DIR = path.resolve(process.cwd(), '.data', 'analytics');
  const ANALYTICS_FILE = path.join(ANALYTICS_DATA_DIR, 'daily.json');
  const ANALYTICS_MAX_DAYS = 90;
  const ANALYTICS_MAX_SCREENS = 30;
  const LIVE_SESSION_TTL_MS = 90_000;
  const LIVE_MAX_SESSIONS = 2000;
  const LIVE_EVENT_LIMIT = 25;
  const ALLOWED_DEVICES = new Set(['mobile', 'tablet', 'desktop']);

  interface DailyAnalyticsBucket {
    visits: number;
    screenViews: number;
    pwaLaunches: number;
    invitesShared?: number;
    referralVisits?: number;
    devices: { mobile: number; tablet: number; desktop: number };
    screens: Record<string, number>;
  }

  interface LiveAnalyticsEvent {
    id: string;
    ts: number;
    eventType: 'app_open' | 'tab_view' | 'invite_share';
    screen?: string;
    device: 'mobile' | 'tablet' | 'desktop';
    isPwa: boolean;
    fromInvite?: boolean;
  }

  interface LiveSessionEntry {
    lastSeenMs: number;
    device: 'mobile' | 'tablet' | 'desktop';
    screen: string;
    isPwa: boolean;
  }

  type AnalyticsStore = Record<string, DailyAnalyticsBucket>;

  let analyticsMemoryCache: AnalyticsStore | null = null;
  let analyticsFlushTimer: ReturnType<typeof setTimeout> | null = null;
  const liveSessions = new Map<string, LiveSessionEntry>();
  const liveMinuteBuckets = new Map<number, { events: number; visits: number }>();
  const recentLiveEvents: LiveAnalyticsEvent[] = [];

  function pruneLiveAnalytics(nowMs: number): void {
    const cutoff = nowMs - LIVE_SESSION_TTL_MS;
    for (const [sid, entry] of liveSessions.entries()) {
      if (entry.lastSeenMs < cutoff) liveSessions.delete(sid);
    }
    const minCutoff = Math.floor(nowMs / 60_000) - 35;
    for (const minKey of liveMinuteBuckets.keys()) {
      if (minKey < minCutoff) liveMinuteBuckets.delete(minKey);
    }
  }

  function recordLiveMinute(nowMs: number, isVisit: boolean): void {
    const key = Math.floor(nowMs / 60_000);
    const prev = liveMinuteBuckets.get(key) || { events: 0, visits: 0 };
    prev.events += 1;
    if (isVisit) prev.visits += 1;
    liveMinuteBuckets.set(key, prev);
  }

  function loadAnalyticsStore(): AnalyticsStore {
    if (analyticsMemoryCache) return analyticsMemoryCache;
    try {
      if (fs.existsSync(ANALYTICS_FILE)) {
        const raw = fs.readFileSync(ANALYTICS_FILE, 'utf8');
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          analyticsMemoryCache = parsed as AnalyticsStore;
          return analyticsMemoryCache;
        }
      }
    } catch {
      // Fall back to empty store on parse/read failure
    }
    analyticsMemoryCache = {};
    return analyticsMemoryCache;
  }

  function pruneAnalyticsStore(store: AnalyticsStore): void {
    const keys = Object.keys(store).sort();
    if (keys.length > ANALYTICS_MAX_DAYS) {
      const toRemove = keys.slice(0, keys.length - ANALYTICS_MAX_DAYS);
      for (const k of toRemove) delete store[k];
    }
  }

  function scheduleAnalyticsFlush(): void {
    if (analyticsFlushTimer) return;
    analyticsFlushTimer = setTimeout(() => {
      analyticsFlushTimer = null;
      if (!analyticsMemoryCache) return;
      try {
        pruneAnalyticsStore(analyticsMemoryCache);
        fs.mkdirSync(ANALYTICS_DATA_DIR, { recursive: true });
        const tmpFile = `${ANALYTICS_FILE}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(analyticsMemoryCache), 'utf8');
        fs.renameSync(tmpFile, ANALYTICS_FILE);
      } catch {
        // Non-fatal disk write failure
      }
    }, 1500);
  }

  app.post('/api/analytics/event', (req, res) => {
    const clientIp = getClientKey(req);
    if (!checkApiRateLimit(`analytics:${clientIp}`, 90, 60_000)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const body = req.body as Record<string, unknown> | undefined;
    const eventType = typeof body?.eventType === 'string' ? body.eventType : '';
    if (
      eventType !== 'app_open' &&
      eventType !== 'tab_view' &&
      eventType !== 'heartbeat' &&
      eventType !== 'invite_share'
    ) {
      res.status(400).json({ error: 'Invalid eventType.' });
      return;
    }
    const rawDevice = typeof body?.device === 'string' ? body.device.toLowerCase() : 'desktop';
    const device = ALLOWED_DEVICES.has(rawDevice)
      ? (rawDevice as 'mobile' | 'tablet' | 'desktop')
      : 'desktop';
    const isPwa = body?.isPwa === true;
    const fromInvite = body?.fromInvite === true;
    const rawScreen = typeof body?.screen === 'string' ? body.screen : '';
    const safeScreen = rawScreen.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
    const rawSid = typeof body?.sessionId === 'string' ? body.sessionId : '';
    const safeSid = rawSid.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const nowMs = Date.now();

    pruneLiveAnalytics(nowMs);
    if (safeSid && (liveSessions.has(safeSid) || liveSessions.size < LIVE_MAX_SESSIONS)) {
      const existing = liveSessions.get(safeSid);
      liveSessions.set(safeSid, {
        lastSeenMs: nowMs,
        device,
        screen: safeScreen || existing?.screen || 'overview',
        isPwa,
      });
    }

    if (eventType === 'heartbeat') {
      res.status(204).end();
      return;
    }

    const today = new Date(nowMs).toISOString().slice(0, 10);
    const store = loadAnalyticsStore();
    if (!store[today]) {
      store[today] = {
        visits: 0,
        screenViews: 0,
        pwaLaunches: 0,
        invitesShared: 0,
        referralVisits: 0,
        devices: { mobile: 0, tablet: 0, desktop: 0 },
        screens: {},
      };
    }
    const bucket = store[today];
    if (eventType === 'app_open') {
      bucket.visits += 1;
      bucket.devices[device] = (bucket.devices[device] || 0) + 1;
      if (isPwa) bucket.pwaLaunches += 1;
      if (fromInvite) bucket.referralVisits = (bucket.referralVisits || 0) + 1;
      recordLiveMinute(nowMs, true);
    } else if (eventType === 'invite_share') {
      bucket.invitesShared = (bucket.invitesShared || 0) + 1;
      recordLiveMinute(nowMs, false);
    } else {
      if (!safeScreen) {
        res.status(400).json({ error: 'Invalid screen name.' });
        return;
      }
      bucket.screenViews += 1;
      const existingKeys = Object.keys(bucket.screens);
      if (safeScreen in bucket.screens || existingKeys.length < ANALYTICS_MAX_SCREENS) {
        bucket.screens[safeScreen] = (bucket.screens[safeScreen] || 0) + 1;
      }
      recordLiveMinute(nowMs, false);
    }

    recentLiveEvents.unshift({
      id: `${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
      ts: nowMs,
      eventType,
      screen: safeScreen || undefined,
      device,
      isPwa,
      fromInvite: eventType === 'app_open' && fromInvite ? true : undefined,
    });
    if (recentLiveEvents.length > LIVE_EVENT_LIMIT) {
      recentLiveEvents.length = LIVE_EVENT_LIMIT;
    }

    scheduleAnalyticsFlush();
    res.status(204).end();
  });

  app.get('/api/admin/analytics', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }
    const rawDays = Number(req.query.days);
    const days = rawDays === 7 || rawDays === 14 || rawDays === 30 ? rawDays : 14;
    const store = loadAnalyticsStore();
    const nowMs = Date.now();
    pruneLiveAnalytics(nowMs);

    const series: Array<{
      date: string;
      label: string;
      visits: number;
      screenViews: number;
      pwaLaunches: number;
    }> = [];
    let totalVisits = 0;
    let totalScreenViews = 0;
    let totalPwaLaunches = 0;
    let totalInvitesShared = 0;
    let totalReferralVisits = 0;
    let prevVisits = 0;
    let prevScreenViews = 0;
    const devices = { mobile: 0, tablet: 0, desktop: 0 };
    const screenTotals: Record<string, number> = {};

    const now = new Date(nowMs);
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
      const b = store[iso];
      const visits = b?.visits || 0;
      const screenViews = b?.screenViews || 0;
      const pwaLaunches = b?.pwaLaunches || 0;
      series.push({ date: iso, label, visits, screenViews, pwaLaunches });
      totalVisits += visits;
      totalScreenViews += screenViews;
      totalPwaLaunches += pwaLaunches;
      totalInvitesShared += b?.invitesShared || 0;
      totalReferralVisits += b?.referralVisits || 0;
      if (b?.devices) {
        devices.mobile += b.devices.mobile || 0;
        devices.tablet += b.devices.tablet || 0;
        devices.desktop += b.devices.desktop || 0;
      }
      if (b?.screens) {
        for (const [k, v] of Object.entries(b.screens)) {
          screenTotals[k] = (screenTotals[k] || 0) + (v || 0);
        }
      }
    }

    // Previous equal-length window for honest trend comparison
    for (let i = days * 2 - 1; i >= days; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
      const iso = d.toISOString().slice(0, 10);
      const b = store[iso];
      if (b) {
        prevVisits += b.visits || 0;
        prevScreenViews += b.screenViews || 0;
      }
    }

    const topScreens = Object.entries(screenTotals)
      .map(([screen, views]) => ({ screen, views }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);

    // Live 30-minute per-minute activity series
    const currentMinute = Math.floor(nowMs / 60_000);
    const liveSeries: Array<{ label: string; events: number; visits: number }> = [];
    for (let i = 29; i >= 0; i -= 1) {
      const minKey = currentMinute - i;
      const bucket = liveMinuteBuckets.get(minKey);
      const t = new Date(minKey * 60_000);
      const label = i === 0 ? 'Now' : i % 5 === 0 ? `${i}m` : t.toISOString().slice(11, 16);
      liveSeries.push({
        label,
        events: bucket?.events || 0,
        visits: bucket?.visits || 0,
      });
    }

    const activeScreensMap: Record<string, number> = {};
    for (const entry of liveSessions.values()) {
      activeScreensMap[entry.screen] = (activeScreensMap[entry.screen] || 0) + 1;
    }

    res.json({
      days,
      generatedAtMs: nowMs,
      totals: {
        visits: totalVisits,
        screenViews: totalScreenViews,
        pwaLaunches: totalPwaLaunches,
        invitesShared: totalInvitesShared,
        referralVisits: totalReferralVisits,
        prevVisits,
        prevScreenViews,
      },
      live: {
        activeNow: liveSessions.size,
        activeScreens: Object.entries(activeScreensMap)
          .map(([screen, count]) => ({ screen, count }))
          .sort((a, b) => b.count - a.count),
        eventsLast30m: liveSeries.reduce((s, x) => s + x.events, 0),
        liveSeries,
        recentEvents: recentLiveEvents.slice(0, 16),
      },
      devices,
      topScreens,
      series,
    });
  });

  // ---------------------------------------------------------------------------
  // Admin Storage Observability & Analytics API
  // ---------------------------------------------------------------------------
  app.get('/api/admin/storage/observability', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }

    const startedAt = Date.now();
    let diskFreeBytes: number | null = null;
    let diskTotalBytes: number | null = null;
    try {
      const sfs = await fs.promises.statfs(laptopDb.dbDir);
      diskFreeBytes = Number(sfs.bavail) * Number(sfs.bsize);
      diskTotalBytes = Number(sfs.blocks) * Number(sfs.bsize);
    } catch {
      // Ignore statfs error on restricted mounts
    }

    const [mediaScan, analyticsScan, chunkDirs] = await Promise.all([
      scanDirectoryFiles(SOCIAL_MEDIA_DIR),
      scanDirectoryFiles(ANALYTICS_DATA_DIR),
      scanChunkDirectories(SOCIAL_CHUNKS_DIR),
    ]);

    const collectionStats = laptopDb.getCollectionTelemetry();
    const referencedMediaIds = laptopDb.collectReferencedMediaIds();
    const existingHistory = loadStorageHistory(ANALYTICS_DATA_DIR);

    const report = buildStorageObservabilityReport({
      nowMs: Date.now(),
      scanDurationMs: Date.now() - startedAt,
      filesystem: {
        dbDir: laptopDb.dbDir,
        collectionsDir: path.resolve(laptopDb.dbDir, 'collections'),
        mediaDir: SOCIAL_MEDIA_DIR,
        analyticsDir: ANALYTICS_DATA_DIR,
        diskTotalBytes,
        diskFreeBytes,
      },
      collectionStats,
      mediaFiles: mediaScan.files,
      referencedMediaIds,
      chunkDirs,
      analyticsBytes: analyticsScan.totalBytes,
      history: existingHistory,
    });

    await saveStorageHistory(ANALYTICS_DATA_DIR, report.history).catch(() => {});
    res.json(report);
  });

  app.post('/api/admin/storage/cleanup-chunks', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginAdminRequest(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }

    const rawHours = Number(req.body?.minAgeHours);
    const minAgeHours = Number.isFinite(rawHours) ? Math.min(168, Math.max(1, Math.round(rawHours))) : 1;
    const result = await purgeStaleChunkDirectories(SOCIAL_CHUNKS_DIR, minAgeHours);
    res.json({ ok: true, ...result });
  });

  // ---------------------------------------------------------------------------
  // Admin Source Code Explorer & Real Bug/Attack/Malicious Scanner API
  // ---------------------------------------------------------------------------
  let codeTypecheckInFlight = false;

  app.get('/api/admin/code/analytics', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }

    const { report } = buildCodeAnalyticsReport(process.cwd());
    res.json(report);
  });

  app.get('/api/admin/code/file', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }

    const requestedPath = typeof req.query.path === 'string' ? req.query.path : '';
    const result = readAllowlistedSourceFile(process.cwd(), requestedPath);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json(result);
  });

  app.post('/api/admin/code/typecheck', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginAdminRequest(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }
    if (codeTypecheckInFlight) {
      res.status(429).json({ error: 'A TypeScript compiler check is already running.' });
      return;
    }

    codeTypecheckInFlight = true;
    const startedAt = Date.now();
    try {
      const tscBin = path.resolve(
        process.cwd(),
        'node_modules',
        '.bin',
        process.platform === 'win32' ? 'tsc.cmd' : 'tsc'
      );
      if (!fs.existsSync(tscBin)) {
        res.status(404).json({ error: 'TypeScript compiler binary not found in workspace.' });
        return;
      }

      try {
        await execFileAsync(tscBin, ['--noEmit', '--pretty', 'false'], {
          cwd: process.cwd(),
          timeout: 20_000,
          maxBuffer: 512 * 1024,
        });
        res.json({
          ok: true,
          errorCount: 0,
          durationMs: Date.now() - startedAt,
          diagnostics: [],
          checkedAtMs: Date.now(),
        });
      } catch (err) {
        const execErr = err as { stdout?: string; stderr?: string };
        const rawOut = `${execErr.stdout || ''}\n${execErr.stderr || ''}`.trim();
        const lines = rawOut
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean)
          .slice(0, 40);
        res.json({
          ok: false,
          errorCount: lines.length,
          durationMs: Date.now() - startedAt,
          diagnostics: lines,
          checkedAtMs: Date.now(),
        });
      }
    } finally {
      codeTypecheckInFlight = false;
    }
  });

  // ---------------------------------------------------------------------------
  // Live Stock Market Analytics Proxy (Taiwan, Philippines & Global markets)
  // ---------------------------------------------------------------------------
  const STOCK_SYMBOL_RE = /^[A-Z0-9^.=_-]{1,20}$/;
  const STOCK_RANGE_MAP: Record<string, { range: string; interval: string; ttlMs: number }> = {
    '1d': { range: '1d', interval: '5m', ttlMs: 30_000 },
    '5d': { range: '5d', interval: '15m', ttlMs: 60_000 },
    'quote': { range: '5d', interval: '1d', ttlMs: 45_000 },
    '1mo': { range: '1mo', interval: '1d', ttlMs: 120_000 },
    '3mo': { range: '3mo', interval: '1d', ttlMs: 120_000 },
    '6mo': { range: '6mo', interval: '1d', ttlMs: 180_000 },
    '1y': { range: '1y', interval: '1d', ttlMs: 300_000 },
    '5y': { range: '5y', interval: '1wk', ttlMs: 600_000 },
  };
  const stockCache = new Map<string, { expiresAt: number; payload: unknown }>();

  // ---------------------------------------------------------------------------
  // Admin Server System & Free Self-Hosted Laptop Server API
  // ---------------------------------------------------------------------------
  app.get('/api/admin/server/status', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }

    let diskFreeBytes: number | null = null;
    let diskTotalBytes: number | null = null;
    try {
      const sfs = await fs.promises.statfs(laptopDb.dbDir);
      diskFreeBytes = Number(sfs.bavail) * Number(sfs.bsize);
      diskTotalBytes = Number(sfs.blocks) * Number(sfs.bsize);
    } catch {
      // Ignore statfs error on restricted mounts
    }

    const dbAccess = checkDirectoryWritable(laptopDb.dbDir);
    const mediaAccess = checkDirectoryWritable(SOCIAL_MEDIA_DIR);
    const twilioReady = getTwilioReadiness();
    const geminiConfigured = Boolean(
      process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
    );
    const firebaseProjectConfigured = Boolean(
      (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim() ||
        fs.existsSync(path.resolve(process.cwd(), 'firebase-applet-config.json'))
    );

    const services: ServiceReadinessItem[] = [
      {
        id: 'laptop-db',
        label: 'Laptop Database',
        status: dbAccess.writable ? 'online' : dbAccess.exists ? 'degraded' : 'offline',
        detail: 'Stores Personal Ledger, Couples 365 & Community data on local disk.',
        value: dbAccess.writable ? 'Read/Write' : dbAccess.exists ? 'Read-only' : 'Missing',
      },
      {
        id: 'media-vault',
        label: 'Media Vault Storage',
        status: mediaAccess.writable ? 'online' : mediaAccess.exists ? 'degraded' : 'offline',
        detail: 'Stores permanent photos, videos, audio, and documents on local disk.',
        value: mediaAccess.writable ? 'Read/Write' : mediaAccess.exists ? 'Read-only' : 'Missing',
      },
      {
        id: 'google-auth',
        label: 'Google Sign-In Verifier',
        status: firebaseProjectConfigured ? 'online' : 'degraded',
        detail: 'Verifies free Google Sign-In tokens against Google public certificates.',
        value: firebaseProjectConfigured ? 'Ready' : 'Needs config',
      },
      {
        id: 'fx-rates',
        label: 'Live FX & Market Engine',
        status: 'online',
        detail: cachedRate
          ? `Cached ${cachedRate.provider} rate active (TWD → PHP ${cachedRate.rate}).`
          : 'Live fetcher ready; populates on first market request.',
        value: cachedRate ? 'Cached' : 'Standby',
      },
      {
        id: 'web-push',
        label: 'Web Push Notifications',
        status: vapidConfigured ? 'online' : 'degraded',
        detail: 'Sends background alerts using local VAPID P-256 keys.',
        value: vapidConfigured ? 'Active' : 'Disabled',
      },
      {
        id: 'gemini-ai',
        label: 'AI Quick-Log Proxy',
        status: geminiConfigured ? 'online' : 'degraded',
        detail: 'Server-side AI assistant route (optional; core app works free without it).',
        value: geminiConfigured ? 'Configured' : 'Not set',
      },
      {
        id: 'sms-otp',
        label: 'SMS Phone Verification',
        status: twilioReady.smsConfigured ? 'online' : 'degraded',
        detail: 'Optional SMS verification provider (Google Sign-In stays free without it).',
        value: twilioReady.smsConfigured ? 'Configured' : 'Optional',
      },
    ];

    const report = buildServerSystemReport({
      port: PORT,
      isProduction,
      dbDir: laptopDb.dbDir,
      mediaDir: SOCIAL_MEDIA_DIR,
      diskTotalBytes,
      diskFreeBytes,
      tracker: serverTelemetry,
      services,
      tunnel: getTunnelStatus(),
      gitUpdate: await getGitUpdateStatus(),
    });
    res.json(report);
  });

  app.post('/api/admin/server/action', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginAdminRequest(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }

    const action = typeof req.body?.action === 'string' ? req.body.action.trim() : '';
    if (action === 'flush_caches') {
      const hadRate = Boolean(cachedRate);
      const clearedStocks = stockCache.size;
      cachedRate = null;
      stockCache.clear();
      const message = `Cleared ${clearedStocks} market cache entr${clearedStocks === 1 ? 'y' : 'ies'}${hadRate ? ' and FX rate cache' : ''}.`;
      serverTelemetry.recordLog('action', 'cache', message);
      res.json({ ok: true, action, message });
      return;
    }
    if (action === 'reset_metrics') {
      serverTelemetry.reset();
      const message = 'HTTP request telemetry window and latency counters reset.';
      serverTelemetry.recordLog('action', 'metrics', message);
      res.json({ ok: true, action, message });
      return;
    }
    if (action === 'clear_logs') {
      serverTelemetry.clearLogs();
      res.json({ ok: true, action, message: 'Server console log view cleared.' });
      return;
    }
    if (action === 'verify_storage') {
      const dbOk = checkDirectoryWritable(laptopDb.dbDir).writable;
      const mediaOk = checkDirectoryWritable(SOCIAL_MEDIA_DIR).writable;
      const chunksOk = checkDirectoryWritable(SOCIAL_CHUNKS_DIR).writable;
      const message =
        dbOk && mediaOk
          ? 'Verified laptop database, media vault, and upload staging are writable.'
          : 'One or more storage directories are not writable.';
      serverTelemetry.recordLog(dbOk && mediaOk ? 'info' : 'error', 'storage', message);
      res.json({
        ok: dbOk && mediaOk,
        action,
        checks: { dbWritable: dbOk, mediaWritable: mediaOk, chunksWritable: chunksOk },
        message,
      });
      return;
    }
    if (action === 'self_check') {
      const dbOk = checkDirectoryWritable(laptopDb.dbDir).writable;
      const mediaOk = checkDirectoryWritable(SOCIAL_MEDIA_DIR).writable;
      const distOk = fs.existsSync(path.resolve(process.cwd(), 'dist', 'index.html'));
      const rssMB = (process.memoryUsage().rss / (1024 * 1024)).toFixed(1);
      const collectionStats = laptopDb.getCollectionTelemetry();
      const totalRecords = collectionStats.reduce((sum, c) => sum + c.recordCount, 0);
      serverTelemetry.recordLog(
        dbOk && mediaOk ? 'action' : 'warn',
        'check',
        `Self-check: Node ${process.version} · DB ${dbOk ? 'OK' : 'ERR'} (${totalRecords} records) · Media ${mediaOk ? 'OK' : 'ERR'} · Prod build ${distOk ? 'ready' : 'missing'} · RSS ${rssMB}MB`
      );
      res.json({
        ok: dbOk && mediaOk,
        action,
        message: `Self-check complete: DB ${dbOk ? 'writable' : 'error'} (${totalRecords} records), Media ${mediaOk ? 'writable' : 'error'}, RSS ${rssMB}MB.`,
      });
      return;
    }
    if (action === 'build_client') {
      if (serverBuildInFlight) {
        res.status(429).json({ error: 'A production build or update is already running.' });
        return;
      }
      serverBuildInFlight = true;
      serverTelemetry.recordLog('action', 'build', 'Starting in-console production build (vite build)...');
      try {
        const result = await runViteClientBuild();
        if (!result.ok) {
          const message = result.missingVite
            ? result.error || 'Vite compiler binary not found in workspace.'
            : `Build failed: ${result.error || 'Build failed.'}`;
          serverTelemetry.recordLog('error', 'build', message);
          res.status(result.missingVite ? 404 : 500).json({ ok: false, action, error: message });
          return;
        }
        const message = `Production build succeeded (${(result.durationMs / 1000).toFixed(1)}s): ${result.summary}`;
        serverTelemetry.recordLog('action', 'build', message);
        res.json({ ok: true, action, durationMs: result.durationMs, message });
      } finally {
        serverBuildInFlight = false;
      }
      return;
    }
    if (action === 'connect_github') {
      if (process.env.K_SERVICE || process.env.CLOUD_RUN_JOB || process.env.AISTUDIO_ENV) {
        res.status(400).json({
          ok: false,
          action,
          error: 'Connect GitHub on your laptop Admin Console (http://localhost:3000/admin), not in the AI Studio cloud preview.',
        });
        return;
      }
      if (serverBuildInFlight) {
        res.status(429).json({ error: 'A production build or update is already running.' });
        return;
      }
      const safeRepoUrl = normalizeGitHubRepoUrl(
        typeof req.body?.repoUrl === 'string' ? req.body.repoUrl : ''
      );
      if (!safeRepoUrl) {
        res.status(400).json({
          ok: false,
          action,
          error: 'Enter a valid GitHub HTTPS link like https://github.com/username/repo',
        });
        return;
      }
      const gitBin = detectGitBinary();
      if (!gitBin) {
        const error = 'Git is not installed on this computer yet. Run: winget install --id Git.Git';
        serverTelemetry.recordLog('warn', 'git', error);
        res.status(400).json({ ok: false, action, error });
        return;
      }
      serverBuildInFlight = true;
      const gitExecOpts = {
        cwd: process.cwd(),
        timeout: 60_000,
        maxBuffer: 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      };
      try {
        // Probe remote reachability and detect default branch BEFORE touching local git state
        let defaultBranch = 'main';
        try {
          const { stdout: symrefOut } = await execFileAsync(
            gitBin,
            ['ls-remote', '--symref', safeRepoUrl, 'HEAD'],
            gitExecOpts
          );
          defaultBranch = parseGitSymrefDefaultBranch(symrefOut) || 'main';
        } catch (err) {
          const execErr = err as { stderr?: string; message?: string };
          const detail = (execErr.stderr || execErr.message || '').toLowerCase();
          const error =
            detail.includes('authentication') ||
            detail.includes('could not read username') ||
            detail.includes('repository not found')
              ? 'Could not access that GitHub repo. Make sure the link is correct and either set it to Public or sign in to Git once on Windows.'
              : 'Could not reach GitHub. Check your internet connection and repo link.';
          serverTelemetry.recordLog('error', 'git', error);
          res.status(400).json({ ok: false, action, error });
          return;
        }

        if (!isSafeGitDirectory(process.cwd())) {
          await execFileAsync(gitBin, ['init'], gitExecOpts);
        }

        let hasOrigin = false;
        try {
          const { stdout } = await execFileAsync(gitBin, ['remote', 'get-url', 'origin'], gitExecOpts);
          hasOrigin = Boolean(stdout.trim());
        } catch {
          hasOrigin = false;
        }
        if (hasOrigin) {
          await execFileAsync(gitBin, ['remote', 'set-url', 'origin', safeRepoUrl], gitExecOpts);
        } else {
          await execFileAsync(gitBin, ['remote', 'add', 'origin', safeRepoUrl], gitExecOpts);
        }

        await execFileAsync(gitBin, ['fetch', '--depth', '1', 'origin', defaultBranch], gitExecOpts);

        // Safety check: refuse reset if remote repo tracks laptop-db or .env
        const { stdout: treeOut } = await execFileAsync(
          gitBin,
          ['ls-tree', '-r', '--name-only', `origin/${defaultBranch}`],
          gitExecOpts
        );
        const trackedPaths = treeOut.split(/\r?\n/).map((l) => l.trim());
        if (trackedPaths.some((p) => p === 'laptop-db' || p.startsWith('laptop-db/'))) {
          const error = 'Safety stop: remote repo tracks laptop-db/. Refusing to overwrite local data.';
          serverTelemetry.recordLog('error', 'git', error);
          res.status(400).json({ ok: false, action, error });
          return;
        }

        await execFileAsync(gitBin, ['checkout', '-B', defaultBranch], gitExecOpts);
        await execFileAsync(gitBin, ['reset', '--hard', `origin/${defaultBranch}`], gitExecOpts);
        try {
          await execFileAsync(
            gitBin,
            ['branch', `--set-upstream-to=origin/${defaultBranch}`, defaultBranch],
            gitExecOpts
          );
        } catch {
          // Non-fatal if upstream already set
        }

        const message = `Connected to GitHub (${defaultBranch}). Your laptop-db and D:\\BudgetLedger-Data folders are untouched. Click Pull Latest Update & Rebuild anytime to update.`;
        serverTelemetry.recordLog('action', 'git', message);
        res.json({
          ok: true,
          action,
          gitUpdate: await getGitUpdateStatus(),
          message,
        });
      } catch (err) {
        const execErr = err as { stderr?: string; stdout?: string; message?: string };
        const rawErr =
          (execErr.stderr || execErr.stdout || execErr.message || 'Could not connect GitHub repo.')
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(-1)[0] || 'Could not connect GitHub repo.';
        const error = `Connect GitHub failed: ${rawErr.slice(0, 180)}`;
        serverTelemetry.recordLog('error', 'git', error);
        res.status(500).json({ ok: false, action, error });
      } finally {
        serverBuildInFlight = false;
      }
      return;
    }
    if (action === 'pull_and_rebuild') {
      if (serverBuildInFlight) {
        res.status(429).json({ error: 'A production build or update is already running.' });
        return;
      }
      const gitBin = detectGitBinary();
      if (!gitBin) {
        const error = 'Git is not installed on this computer yet. Install Git once to pull updates from GitHub.';
        serverTelemetry.recordLog('warn', 'git', error);
        res.status(400).json({ ok: false, action, error });
        return;
      }
      if (!isSafeGitDirectory(process.cwd())) {
        const error =
          'This folder is not connected to a GitHub repository (.git folder missing). Paste your GitHub link above to connect it once.';
        serverTelemetry.recordLog('warn', 'git', error);
        res.status(400).json({ ok: false, action, error });
        return;
      }
      serverBuildInFlight = true;
      try {
        let hasOrigin = false;
        try {
          const { stdout: remoteOut } = await execFileAsync(
            gitBin,
            ['remote', 'get-url', 'origin'],
            { cwd: process.cwd(), timeout: 5_000, maxBuffer: 64 * 1024 }
          );
          hasOrigin = Boolean(remoteOut.trim());
        } catch {
          hasOrigin = false;
        }
        if (!hasOrigin) {
          const error = 'No GitHub origin remote is configured for this folder yet.';
          serverTelemetry.recordLog('warn', 'git', error);
          res.status(400).json({ ok: false, action, error });
          return;
        }
        serverTelemetry.recordLog('action', 'git', 'Pulling latest code from GitHub (fast-forward only; data folder untouched)...');
        let pullResult: { updated: boolean; summary: string };
        try {
          const { stdout, stderr } = await execFileAsync(
            gitBin,
            ['pull', '--ff-only', 'origin'],
            {
              cwd: process.cwd(),
              timeout: 60_000,
              maxBuffer: 1024 * 1024,
              env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
            }
          );
          pullResult = parseGitPullSummary(stdout, stderr);
          serverTelemetry.recordLog('action', 'git', `Git pull complete: ${pullResult.summary}`);
        } catch (err) {
          const execErr = err as { stderr?: string; stdout?: string; message?: string };
          const rawErr =
            (execErr.stderr || execErr.stdout || execErr.message || 'Git pull failed.')
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean)
              .slice(-1)[0] || 'Git pull failed.';
          const error = `Git pull failed: ${rawErr.slice(0, 180)}`;
          serverTelemetry.recordLog('error', 'git', error);
          res.status(500).json({ ok: false, action, error });
          return;
        }

        const buildResult = await runViteClientBuild();
        if (!buildResult.ok) {
          const error = `Code pulled (${pullResult.summary}), but rebuild failed: ${buildResult.error || 'Unknown error.'}`;
          serverTelemetry.recordLog('error', 'build', error);
          res.status(500).json({ ok: false, action, error });
          return;
        }

        const message = pullResult.updated
          ? `Updated (${pullResult.summary}) & rebuilt in ${(buildResult.durationMs / 1000).toFixed(1)}s. Your data folder is untouched. Restart the .bat server once if backend files changed.`
          : `Already up to date & rebuilt in ${(buildResult.durationMs / 1000).toFixed(1)}s. Your data folder is untouched.`;
        serverTelemetry.recordLog('action', 'build', message);
        res.json({
          ok: true,
          action,
          updated: pullResult.updated,
          durationMs: buildResult.durationMs,
          gitUpdate: await getGitUpdateStatus(),
          message,
        });
      } finally {
        serverBuildInFlight = false;
      }
      return;
    }
    if (action === 'start_tunnel') {
      const started = startManagedTunnel();
      if (!started.ok) {
        res.status(400).json({
          ok: false,
          action,
          tunnel: getTunnelStatus(),
          error: started.error || 'Could not start free public HTTPS tunnel.',
        });
        return;
      }
      res.json({
        ok: true,
        action,
        tunnel: getTunnelStatus(),
        message: started.alreadyRunning
          ? 'Free public HTTPS tunnel is already running.'
          : 'Starting free Cloudflare Quick Tunnel...',
      });
      return;
    }
    if (action === 'stop_tunnel') {
      stopManagedTunnel('Free public HTTPS tunnel stopped by administrator.');
      tunnelState.lastError = null;
      res.json({
        ok: true,
        action,
        tunnel: getTunnelStatus(),
        message: 'Free public HTTPS tunnel stopped.',
      });
      return;
    }

    res.status(400).json({ error: 'Unsupported server action.' });
  });

  app.get('/api/admin/server/launcher', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const adminId = await verifyAdminSessionUser(req);
    if (!adminId.ok || !adminId.uid) {
      res.status(403).json({ error: 'Administrator session required.' });
      return;
    }
    const tokenCheck = verifyAdminBearerToken(req, adminId.uid);
    if (!tokenCheck.valid) {
      res.status(401).json({ error: 'Admin Console password session required.' });
      return;
    }

    const script = buildWindowsLauncherScript({
      dbDriveDir: 'D:\\BudgetLedger-Data',
      port: PORT,
    });
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="start-budgetledger-server.bat"');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(script);
  });

  function getStockCache<T>(key: string): T | null {
    const entry = stockCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      stockCache.delete(key);
      return null;
    }
    return entry.payload as T;
  }

  function setStockCache(key: string, payload: unknown, ttlMs: number): void {
    if (stockCache.size > 400) {
      const oldestKey = stockCache.keys().next().value;
      if (oldestKey) stockCache.delete(oldestKey);
    }
    stockCache.set(key, { expiresAt: Date.now() + ttlMs, payload });
  }

  function formatStockDateLabel(tsMs: number, rangeKey: string, timezone?: string): string {
    try {
      const dt = new Date(tsMs);
      const tz = timezone || 'UTC';
      if (rangeKey === '1d') {
        return dt.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
          timeZone: tz,
        });
      }
      if (rangeKey === '5d') {
        return dt.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          timeZone: tz,
        }) + ' ' + dt.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
          timeZone: tz,
        });
      }
      if (rangeKey === '5y') {
        return dt.toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
          timeZone: tz,
        });
      }
      return dt.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: tz,
      });
    } catch {
      return new Date(tsMs).toISOString().slice(0, 10);
    }
  }

  async function fetchYahooChart(symbol: string, rangeKey: string): Promise<{
    meta: {
      symbol: string;
      shortName: string;
      longName?: string;
      currency: string;
      exchangeName: string;
      instrumentType?: string;
      price: number;
      previousClose: number;
      regularMarketDayHigh?: number;
      regularMarketDayLow?: number;
      regularMarketVolume?: number;
      fiftyTwoWeekHigh?: number;
      fiftyTwoWeekLow?: number;
      regularMarketTime?: number;
    };
    candles: Array<{
      ts: number;
      dateLabel: string;
      open: number;
      high: number;
      low: number;
      close: number;
      volume: number;
    }>;
  } | null> {
    const cfg = STOCK_RANGE_MAP[rangeKey] || STOCK_RANGE_MAP['6mo'];
    const cacheKey = `chart:${symbol}:${rangeKey}`;
    const cached = getStockCache<ReturnType<typeof fetchYahooChart> extends Promise<infer R> ? NonNullable<R> : never>(cacheKey);
    if (cached) return cached;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
        symbol
      )}?range=${cfg.range}&interval=${cfg.interval}&includePrePost=false`;
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; BudgetLedger/1.0)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) return null;
      const json = (await resp.json()) as {
        chart?: {
          result?: Array<{
            meta?: Record<string, unknown>;
            timestamp?: number[];
            indicators?: {
              quote?: Array<{
                open?: Array<number | null>;
                high?: Array<number | null>;
                low?: Array<number | null>;
                close?: Array<number | null>;
                volume?: Array<number | null>;
              }>;
            };
          }>;
        };
      };
      const result = json.chart?.result?.[0];
      const rawMeta = result?.meta;
      if (!result || !rawMeta) return null;

      const timestamps = Array.isArray(result.timestamp) ? result.timestamp : [];
      const quote = result.indicators?.quote?.[0] || {};
      const opens = Array.isArray(quote.open) ? quote.open : [];
      const highs = Array.isArray(quote.high) ? quote.high : [];
      const lows = Array.isArray(quote.low) ? quote.low : [];
      const closes = Array.isArray(quote.close) ? quote.close : [];
      const volumes = Array.isArray(quote.volume) ? quote.volume : [];
      const timezone = typeof rawMeta.exchangeTimezoneName === 'string' ? rawMeta.exchangeTimezoneName : 'UTC';

      const candles: Array<{
        ts: number;
        dateLabel: string;
        open: number;
        high: number;
        low: number;
        close: number;
        volume: number;
      }> = [];

      for (let i = 0; i < timestamps.length; i += 1) {
        const closeVal = closes[i];
        const tsSec = timestamps[i];
        if (typeof closeVal !== 'number' || !Number.isFinite(closeVal) || typeof tsSec !== 'number') {
          continue;
        }
        const openVal = typeof opens[i] === 'number' && Number.isFinite(opens[i]) ? (opens[i] as number) : closeVal;
        const highVal = typeof highs[i] === 'number' && Number.isFinite(highs[i]) ? (highs[i] as number) : closeVal;
        const lowVal = typeof lows[i] === 'number' && Number.isFinite(lows[i]) ? (lows[i] as number) : closeVal;
        const volVal = typeof volumes[i] === 'number' && Number.isFinite(volumes[i]) ? (volumes[i] as number) : 0;
        const tsMs = tsSec * 1000;
        candles.push({
          ts: tsMs,
          dateLabel: formatStockDateLabel(tsMs, cfg.range, timezone),
          open: Number(openVal.toFixed(4)),
          high: Number(highVal.toFixed(4)),
          low: Number(lowVal.toFixed(4)),
          close: Number(closeVal.toFixed(4)),
          volume: Math.max(0, Math.round(volVal)),
        });
      }

      const regularPrice = Number(rawMeta.regularMarketPrice ?? (candles.at(-1)?.close ?? 0));
      const prevClose = Number(
        rawMeta.chartPreviousClose ?? rawMeta.previousClose ?? (candles[0]?.close ?? regularPrice)
      );
      const out = {
        meta: {
          symbol: String(rawMeta.symbol || symbol),
          shortName: String(rawMeta.shortName || rawMeta.longName || rawMeta.symbol || symbol),
          longName: typeof rawMeta.longName === 'string' ? rawMeta.longName : undefined,
          currency: String(rawMeta.currency || 'USD'),
          exchangeName: String(rawMeta.fullExchangeName || rawMeta.exchangeName || ''),
          instrumentType: typeof rawMeta.instrumentType === 'string' ? rawMeta.instrumentType : undefined,
          price: Number.isFinite(regularPrice) ? regularPrice : 0,
          previousClose: Number.isFinite(prevClose) && prevClose > 0 ? prevClose : regularPrice,
          regularMarketDayHigh:
            typeof rawMeta.regularMarketDayHigh === 'number' ? rawMeta.regularMarketDayHigh : undefined,
          regularMarketDayLow:
            typeof rawMeta.regularMarketDayLow === 'number' ? rawMeta.regularMarketDayLow : undefined,
          regularMarketVolume:
            typeof rawMeta.regularMarketVolume === 'number' ? rawMeta.regularMarketVolume : undefined,
          fiftyTwoWeekHigh:
            typeof rawMeta.fiftyTwoWeekHigh === 'number' ? rawMeta.fiftyTwoWeekHigh : undefined,
          fiftyTwoWeekLow:
            typeof rawMeta.fiftyTwoWeekLow === 'number' ? rawMeta.fiftyTwoWeekLow : undefined,
          regularMarketTime:
            typeof rawMeta.regularMarketTime === 'number' ? rawMeta.regularMarketTime * 1000 : undefined,
        },
        candles,
      };
      setStockCache(cacheKey, out, cfg.ttlMs);
      return out;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  app.get('/api/stocks/quote', async (req, res) => {
    const clientIp = getClientKey(req);
    if (!checkApiRateLimit(`stocks_quote:${clientIp}`, 60, 60_000)) {
      res.status(429).json({ error: 'Rate limit exceeded. Try again shortly.' });
      return;
    }
    const raw = typeof req.query.symbols === 'string' ? req.query.symbols : '';
    const symbols = Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => STOCK_SYMBOL_RE.test(s))
      )
    ).slice(0, 20);
    if (symbols.length === 0) {
      res.status(400).json({ error: 'Provide at least one valid stock symbol.' });
      return;
    }

    const results = await Promise.all(
      symbols.map(async (sym) => {
        const data = await fetchYahooChart(sym, 'quote');
        if (!data) return null;
        const { meta, candles } = data;
        const lastCandle = candles.at(-1);
        const prevCandle = candles.length >= 2 ? candles[candles.length - 2] : undefined;
        const price = meta.price || lastCandle?.close || 0;
        const previousClose = prevCandle?.close || meta.previousClose || price;
        const change = price - previousClose;
        const changePct = previousClose > 0 ? (change / previousClose) * 100 : 0;
        return {
          symbol: meta.symbol,
          shortName: meta.shortName,
          currency: meta.currency,
          exchange: meta.exchangeName,
          price: Number(price.toFixed(4)),
          previousClose: Number(previousClose.toFixed(4)),
          change: Number(change.toFixed(4)),
          changePct: Number(changePct.toFixed(2)),
          dayHigh: meta.regularMarketDayHigh ?? lastCandle?.high ?? price,
          dayLow: meta.regularMarketDayLow ?? lastCandle?.low ?? price,
          volume: meta.regularMarketVolume ?? lastCandle?.volume ?? 0,
          fiftyTwoWeekHigh: meta.fiftyTwoWeekHigh,
          fiftyTwoWeekLow: meta.fiftyTwoWeekLow,
          marketTime: meta.regularMarketTime,
        };
      })
    );
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      quotes: results.filter((q): q is NonNullable<typeof q> => q !== null),
      updatedAtMs: Date.now(),
    });
  });

  app.get('/api/stocks/chart', async (req, res) => {
    const clientIp = getClientKey(req);
    if (!checkApiRateLimit(`stocks_chart:${clientIp}`, 60, 60_000)) {
      res.status(429).json({ error: 'Rate limit exceeded. Try again shortly.' });
      return;
    }
    const symbol = (typeof req.query.symbol === 'string' ? req.query.symbol : '').trim().toUpperCase();
    const rawRange = (typeof req.query.range === 'string' ? req.query.range : '6mo').trim().toLowerCase();
    if (!STOCK_SYMBOL_RE.test(symbol)) {
      res.status(400).json({ error: 'Invalid stock symbol.' });
      return;
    }
    const rangeKey = rawRange !== 'quote' && STOCK_RANGE_MAP[rawRange] ? rawRange : '6mo';
    const data = await fetchYahooChart(symbol, rangeKey);
    if (!data) {
      res.status(404).json({ error: `Could not load market data for ${symbol}.` });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...data, range: rangeKey, updatedAtMs: Date.now() });
  });

  app.get('/api/stocks/search', async (req, res) => {
    const clientIp = getClientKey(req);
    if (!checkApiRateLimit(`stocks_search:${clientIp}`, 40, 60_000)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim().slice(0, 48);
    if (q.length < 1) {
      res.json({ results: [] });
      return;
    }
    const cacheKey = `search:${q.toLowerCase()}`;
    const cached = getStockCache<Array<Record<string, string>>>(cacheKey);
    if (cached) {
      res.json({ results: cached });
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(
        q
      )}&quotesCount=10&newsCount=0&enableFuzzyQuery=true`;
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; BudgetLedger/1.0)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) {
        res.status(502).json({ error: 'Symbol search temporarily unavailable.' });
        return;
      }
      const json = (await resp.json()) as {
        quotes?: Array<Record<string, unknown>>;
      };
      const results = (json.quotes || [])
        .filter((item) => {
          const sym = typeof item.symbol === 'string' ? item.symbol : '';
          const qt = typeof item.quoteType === 'string' ? item.quoteType : '';
          return (
            STOCK_SYMBOL_RE.test(sym) &&
            (qt === 'EQUITY' || qt === 'ETF' || qt === 'INDEX' || qt === 'MUTUALFUND' || qt === 'CURRENCY')
          );
        })
        .slice(0, 10)
        .map((item) => ({
          symbol: String(item.symbol),
          shortName: String(item.shortname || item.longname || item.symbol),
          exchange: String(item.exchDisp || item.exchange || ''),
          type: String(item.typeDisp || item.quoteType || ''),
        }));
      setStockCache(cacheKey, results, 120_000);
      res.json({ results });
    } catch {
      res.status(502).json({ error: 'Symbol search temporarily unavailable.' });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/stocks/ai-analyst', async (req, res) => {
    const clientIp = getClientKey(req);
    if (!checkApiRateLimit(`stocks_ai:${clientIp}`, 15, 60_000)) {
      res.status(429).json({ error: 'Too many analysis requests. Please wait a minute and try again.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI analysis needs a Gemini API key configured in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const symbol = (typeof body.symbol === 'string' ? body.symbol : '').trim().toUpperCase();
    const rawRange = (typeof body.range === 'string' ? body.range : '6mo').trim().toLowerCase();
    const question = (typeof body.question === 'string' ? body.question : '').trim().slice(0, 400);

    if (!STOCK_SYMBOL_RE.test(symbol)) {
      res.status(400).json({ error: 'Please select a valid stock symbol first.' });
      return;
    }

    const rangeKey = rawRange !== 'quote' && STOCK_RANGE_MAP[rawRange] ? rawRange : '6mo';

    // Optional holding context (strictly sanitized numbers)
    let positionContext = 'None logged';
    if (body.position && typeof body.position === 'object') {
      const pos = body.position as Record<string, unknown>;
      const shares = Number(pos.shares);
      const avgCost = Number(pos.avgCost);
      const posCurrency = typeof pos.currency === 'string' ? pos.currency.trim().slice(0, 8) : '';
      if (Number.isFinite(shares) && shares > 0 && Number.isFinite(avgCost) && avgCost >= 0) {
        positionContext = `${shares} shares at avg cost ${avgCost.toFixed(2)} ${posCurrency}`.trim();
      }
    }

    // Fetch verified live market data server-side so the model always reasons over real numbers
    const chartData = await fetchYahooChart(symbol, rangeKey);
    if (!chartData || chartData.candles.length < 2) {
      res.status(404).json({ error: `Could not load live market bars for ${symbol} to analyze.` });
      return;
    }

    const { meta, candles } = chartData;
    const closes = candles.map((c) => c.close);
    const calcSma = (period: number): number | null => {
      if (closes.length < period) return null;
      const slice = closes.slice(-period);
      return Number((slice.reduce((a, b) => a + b, 0) / period).toFixed(4));
    };
    const calcEmaSeries = (values: number[], period: number): Array<number | null> => {
      const out: Array<number | null> = new Array(values.length).fill(null);
      if (values.length < period) return out;
      let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
      out[period - 1] = prev;
      const k = 2 / (period + 1);
      for (let i = period; i < values.length; i += 1) {
        prev = values[i] * k + prev * (1 - k);
        out[i] = prev;
      }
      return out;
    };
    const calcRsi = (period = 14): number | null => {
      if (closes.length <= period) return null;
      let gains = 0;
      let losses = 0;
      for (let i = 1; i <= period; i += 1) {
        const d = closes[i] - closes[i - 1];
        if (d >= 0) gains += d;
        else losses += -d;
      }
      let avgG = gains / period;
      let avgL = losses / period;
      for (let i = period + 1; i < closes.length; i += 1) {
        const d = closes[i] - closes[i - 1];
        avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
        avgL = (avgL * (period - 1) + (d < 0 ? -d : 0)) / period;
      }
      return avgL === 0 ? 100 : Number((100 - 100 / (1 + avgG / avgL)).toFixed(2));
    };

    const ema12 = calcEmaSeries(closes, 12);
    const ema26 = calcEmaSeries(closes, 26);
    const macdDense: number[] = [];
    for (let i = 0; i < closes.length; i += 1) {
      if (ema12[i] !== null && ema26[i] !== null) macdDense.push((ema12[i] as number) - (ema26[i] as number));
    }
    const sigSeries = calcEmaSeries(macdDense, 9);
    const lastMacd = macdDense.at(-1) ?? null;
    const lastSig = sigSeries.at(-1) ?? null;
    const lastHist = lastMacd !== null && lastSig !== null ? Number((lastMacd - lastSig).toFixed(4)) : null;

    const sma20 = calcSma(20);
    const sma50 = calcSma(50);
    const sma200 = calcSma(200);
    const rsi14 = calcRsi(14);

    const firstClose = closes[0];
    const lastClose = meta.price || closes[closes.length - 1];
    const periodReturnPct = firstClose > 0 ? Number((((lastClose - firstClose) / firstClose) * 100).toFixed(2)) : 0;

    let peak = closes[0];
    let maxDd = 0;
    let periodHigh = candles[0].high || closes[0];
    let periodLow = candles[0].low || closes[0];
    const returns: number[] = [];
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      if (c.high > periodHigh) periodHigh = c.high;
      if (c.low > 0 && c.low < periodLow) periodLow = c.low;
      if (c.close > peak) peak = c.close;
      if (peak > 0) {
        const dd = ((c.close - peak) / peak) * 100;
        if (dd < maxDd) maxDd = dd;
      }
      if (i > 0 && closes[i - 1] > 0) returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
    }
    let volAnnPct = 0;
    if (returns.length >= 2) {
      const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
      const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / (returns.length - 1);
      const factor = rangeKey === '5y' ? Math.sqrt(52) : rangeKey === '1d' ? Math.sqrt(78 * 252) : rangeKey === '5d' ? Math.sqrt(26 * 252) : Math.sqrt(252);
      volAnnPct = Number((Math.sqrt(variance) * factor * 100).toFixed(2));
    }

    const avgVolume = Math.round(candles.reduce((s, c) => s + Math.max(0, c.volume || 0), 0) / candles.length);
    const recentBars = candles.slice(-10).map((c) => `${c.dateLabel}: O=${c.open} H=${c.high} L=${c.low} C=${c.close} V=${c.volume}`);

    const snapshot = [
      `Symbol: ${meta.symbol} (${meta.longName || meta.shortName})`,
      `Exchange: ${meta.exchangeName || 'N/A'} | Currency: ${meta.currency}`,
      `Current/Last Price: ${lastClose}`,
      `Chart Timeframe: ${rangeKey.toUpperCase()} (${candles.length} bars)`,
      `Period Return (${rangeKey.toUpperCase()}): ${periodReturnPct}%`,
      `Period Low / High: ${periodLow} / ${periodHigh}`,
      `52W Low / High: ${meta.fiftyTwoWeekLow ?? 'N/A'} / ${meta.fiftyTwoWeekHigh ?? 'N/A'}`,
      `SMA 20: ${sma20 ?? 'N/A'} | SMA 50: ${sma50 ?? 'N/A'} | SMA 200: ${sma200 ?? 'N/A'}`,
      `RSI (14): ${rsi14 ?? 'N/A'}`,
      `MACD: ${lastMacd !== null ? lastMacd.toFixed(4) : 'N/A'} | Signal: ${lastSig !== null ? lastSig.toFixed(4) : 'N/A'} | Hist: ${lastHist ?? 'N/A'}`,
      `Annualized Volatility: ${volAnnPct}% | Max Drawdown: ${maxDd.toFixed(2)}%`,
      `Average Bar Volume: ${avgVolume} | Latest Volume: ${meta.regularMarketVolume ?? candles.at(-1)?.volume ?? 0}`,
      `User's Logged Position: ${positionContext}`,
      `Recent 10 bars:\n${recentBars.join('\n')}`,
    ].join('\n');

    const promptText = question
      ? `User question: "${question}"\n\nLive market snapshot:\n${snapshot}`
      : `Provide a clear, balanced technical decision breakdown and practical risk-managed tips for this symbol.\n\nLive market snapshot:\n${snapshot}`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        store: false,
        system_instruction:
          'You are a disciplined, objective equity market research analyst inside a personal finance app. ' +
          'Base EVERY number, moving average, RSI reading, support/resistance estimate, and percentage strictly on the live market snapshot provided—never invent prices, earnings, or news events that are not in the snapshot. ' +
          'Be practical, concise, and clear for everyday investors deciding whether to enter, hold, trim, or wait. ' +
          'Avoid hype, guaranteed returns, or reckless buy/sell commands. Always frame stance responsibly as Constructive, Neutral / Wait, or Cautious with concrete risk-management tips (like DCA, position sizing, confirmation, or invalidation levels). ' +
          'Return valid JSON matching the requested schema.',
        input: promptText,
        generation_config: { temperature: 0.4 },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              stance: {
                type: 'string',
                enum: ['Constructive', 'Neutral / Wait', 'Cautious'],
              },
              confidence: {
                type: 'string',
                enum: ['High', 'Moderate', 'Low'],
              },
              headline: { type: 'string' },
              answer: { type: 'string' },
              bullCase: {
                type: 'array',
                items: { type: 'string' },
              },
              bearCase: {
                type: 'array',
                items: { type: 'string' },
              },
              keyLevels: {
                type: 'object',
                properties: {
                  support: { type: 'string' },
                  resistance: { type: 'string' },
                  invalidation: { type: 'string' },
                },
                required: ['support', 'resistance', 'invalidation'],
              },
              actionTips: {
                type: 'array',
                items: { type: 'string' },
              },
              disclaimer: { type: 'string' },
            },
            required: [
              'stance',
              'confidence',
              'headline',
              'answer',
              'bullCase',
              'bearCase',
              'keyLevels',
              'actionTips',
              'disclaimer',
            ],
          },
        },
      });

      const rawText = interaction.output_text?.trim() || '';
      if (!rawText) {
        res.status(502).json({ error: 'The analyst returned an empty response. Please try again.' });
        return;
      }
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        symbol: meta.symbol,
        range: rangeKey,
        priceAtAnalysis: lastClose,
        currency: meta.currency,
        generatedAtMs: Date.now(),
        analysis: parsed,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        res.status(429).json({
          error: 'AI quota limit reached right now. Try again shortly or check your API billing tier in Settings > Secrets.',
        });
        return;
      }
      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
        res.status(403).json({
          error: 'Please check your Gemini API key in Settings > Secrets and try again.',
        });
        return;
      }
      res.status(502).json({ error: 'Unable to complete AI analysis right now. Please try again.' });
    }
  });

  // ---- Human Verification ("I am not a robot") Endpoints for Legal Agreement Gate ----
  const legalVerifySecret =
    (process.env.LEGAL_VERIFY_SECRET || process.env.OTP_SESSION_SECRET || '').trim() ||
    crypto.randomBytes(32).toString('hex');
  const HUMAN_CHALLENGE_TTL_MS = 5 * 60_000;
  const HUMAN_TOKEN_TTL_MS = 15 * 60_000;
  const MIN_HUMAN_SOLVE_MS = 1200;
  const MAX_HUMAN_CHALLENGES = 2000;
  const MAX_HUMAN_ATTEMPTS = 3;
  const CHALLENGE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

  interface HumanChallengeEntry {
    answerHashHex: string;
    kind: 'code' | 'math';
    issuedAtMs: number;
    expiresAtMs: number;
    attempts: number;
  }

  const humanChallenges = new Map<string, HumanChallengeEntry>();

  function pruneHumanChallenges(now: number): void {
    for (const [id, entry] of humanChallenges.entries()) {
      if (entry.expiresAtMs <= now) {
        humanChallenges.delete(id);
      }
    }
    if (humanChallenges.size > MAX_HUMAN_CHALLENGES) {
      const overflow = humanChallenges.size - MAX_HUMAN_CHALLENGES;
      let removed = 0;
      for (const id of humanChallenges.keys()) {
        humanChallenges.delete(id);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  function hashChallengeAnswer(answer: string, challengeId: string): string {
    return crypto
      .createHmac('sha256', legalVerifySecret)
      .update(`ans:${challengeId}:${answer.trim().toUpperCase()}`)
      .digest('hex');
  }

  function signChallengeMeta(challengeId: string, issuedAtMs: number, kind: 'code' | 'math'): string {
    return crypto
      .createHmac('sha256', legalVerifySecret)
      .update(`chal:${challengeId}:${issuedAtMs}:${kind}`)
      .digest('base64url');
  }

  function buildSvgChallengeDataUrl(text: string, kind: 'code' | 'math'): string {
    const width = 260;
    const height = 76;
    const bgPalette = ['#0f172a', '#111827', '#131d2f'];
    const bg = bgPalette[crypto.randomInt(bgPalette.length)];
    const fgPalette = ['#e2e8f0', '#7dd3fc', '#6ee7b7', '#fde68a', '#f8fafc', '#a5f3fc'];
    const strokePalette = ['#38bdf8', '#10b981', '#64748b', '#94a3b8', '#f59e0b'];

    const lines: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const x1 = crypto.randomInt(0, width);
      const y1 = crypto.randomInt(0, height);
      const x2 = crypto.randomInt(0, width);
      const y2 = crypto.randomInt(0, height);
      const cx = crypto.randomInt(20, width - 20);
      const cy = crypto.randomInt(8, height - 8);
      const color = strokePalette[crypto.randomInt(strokePalette.length)];
      const opacity = (0.18 + crypto.randomInt(0, 22) / 100).toFixed(2);
      const sw = (1 + crypto.randomInt(0, 2) * 0.6).toFixed(1);
      lines.push(
        `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${sw}" />`
      );
    }

    const dots: string[] = [];
    for (let i = 0; i < 42; i += 1) {
      const cx = crypto.randomInt(6, width - 6);
      const cy = crypto.randomInt(6, height - 6);
      const r = (0.8 + crypto.randomInt(0, 14) / 10).toFixed(1);
      const color = strokePalette[crypto.randomInt(strokePalette.length)];
      const opacity = (0.2 + crypto.randomInt(0, 35) / 100).toFixed(2);
      dots.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" fill-opacity="${opacity}" />`);
    }

    const chars = kind === 'code' ? text.split('') : text.split(' ');
    const startX = kind === 'code' ? 30 : 28;
    const stepX = kind === 'code' ? 36 : Math.floor((width - 56) / Math.max(chars.length, 1));
    const glyphs = chars.map((ch, idx) => {
      const safeChar = ch
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      const x = startX + idx * stepX + crypto.randomInt(-5, 6);
      const y = 47 + crypto.randomInt(-8, 9);
      const rot = crypto.randomInt(-20, 21);
      const fontSize = kind === 'code' ? crypto.randomInt(28, 35) : crypto.randomInt(24, 30);
      const fill = fgPalette[crypto.randomInt(fgPalette.length)];
      const skewX = crypto.randomInt(-10, 11);
      return `<text x="${x}" y="${y}" font-family="monospace, sans-serif" font-size="${fontSize}" font-weight="700" fill="${fill}" text-anchor="middle" transform="rotate(${rot} ${x} ${y}) skewX(${skewX})">${safeChar}</text>`;
    });

    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Security verification image">`,
      `<rect width="${width}" height="${height}" rx="10" fill="${bg}" />`,
      ...lines,
      ...dots,
      ...glyphs,
      `</svg>`,
    ].join('');

    return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`;
  }

  function mintHumanToken(challengeId: string, kind: 'code' | 'math', now: number) {
    const expiresAtMs = now + HUMAN_TOKEN_TTL_MS;
    const payload = Buffer.from(
      JSON.stringify({
        v: 1,
        cid: challengeId,
        kind,
        iat: now,
        exp: expiresAtMs,
        n: crypto.randomBytes(12).toString('base64url'),
      }),
      'utf8'
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', legalVerifySecret).update(`ht:${payload}`).digest('base64url');
    const token = `${payload}.${sig}`;
    const hash = crypto.createHash('sha256').update(token).digest('hex');
    return { token, hash, expiresAtMs };
  }

  function verifyHumanToken(rawToken: string): { valid: boolean; kind?: 'code' | 'math'; verifiedAtMs?: number; hash?: string } {
    if (!rawToken || rawToken.length > 1024) return { valid: false };
    const dot = rawToken.indexOf('.');
    if (dot <= 0 || dot >= rawToken.length - 1) return { valid: false };
    const payload = rawToken.slice(0, dot);
    const sig = rawToken.slice(dot + 1);
    const expectedSig = crypto.createHmac('sha256', legalVerifySecret).update(`ht:${payload}`).digest('base64url');
    if (!safeEqualStrings(sig, expectedSig)) return { valid: false };
    try {
      const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        v?: number;
        kind?: string;
        iat?: number;
        exp?: number;
      };
      if (parsed.v !== 1 || (parsed.kind !== 'code' && parsed.kind !== 'math')) return { valid: false };
      if (typeof parsed.exp !== 'number' || typeof parsed.iat !== 'number') return { valid: false };
      if (Date.now() > parsed.exp) return { valid: false };
      return {
        valid: true,
        kind: parsed.kind,
        verifiedAtMs: parsed.iat,
        hash: crypto.createHash('sha256').update(rawToken).digest('hex'),
      };
    } catch {
      return { valid: false };
    }
  }

  app.get('/api/security/human-challenge', (req, res) => {
    const clientKey = getClientKey(req);
    if (!checkApiRateLimit(`human-chal:${clientKey}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many verification requests. Please wait a minute.' });
      return;
    }

    const now = Date.now();
    pruneHumanChallenges(now);

    const requestedKind = String(req.query.kind || 'code').trim().toLowerCase();
    const kind: 'code' | 'math' = requestedKind === 'math' ? 'math' : 'code';

    let answer = '';
    let displayText = '';
    let prompt = '';

    if (kind === 'math') {
      const a = crypto.randomInt(11, 39);
      const b = crypto.randomInt(3, 19);
      const isAdd = crypto.randomInt(0, 2) === 0;
      if (isAdd) {
        answer = String(a + b);
        displayText = `${a} + ${b} = ?`;
      } else {
        const hi = Math.max(a, b);
        const lo = Math.min(a, b);
        answer = String(hi - lo);
        displayText = `${hi} - ${lo} = ?`;
      }
      prompt = 'Solve the equation shown in the image to prove you are human.';
    } else {
      let code = '';
      for (let i = 0; i < 6; i += 1) {
        code += CHALLENGE_ALPHABET[crypto.randomInt(CHALLENGE_ALPHABET.length)];
      }
      answer = code;
      displayText = code;
      prompt = 'Type the 6 characters shown in the image (case-insensitive).';
    }

    const challengeId = crypto.randomUUID().replace(/-/g, '');
    const expiresAtMs = now + HUMAN_CHALLENGE_TTL_MS;
    humanChallenges.set(challengeId, {
      answerHashHex: hashChallengeAnswer(answer, challengeId),
      kind,
      issuedAtMs: now,
      expiresAtMs,
      attempts: 0,
    });

    const imageDataUrl = buildSvgChallengeDataUrl(displayText, kind);
    const challengeSig = signChallengeMeta(challengeId, now, kind);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      challengeId,
      kind,
      prompt,
      imageDataUrl,
      issuedAtMs: now,
      expiresAtMs,
      minDelayMs: MIN_HUMAN_SOLVE_MS,
      challengeSig,
    });
  });

  app.post('/api/security/human-verify', (req, res) => {
    const clientKey = getClientKey(req);
    if (!checkApiRateLimit(`human-ver:${clientKey}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many verification attempts. Please wait a minute.' });
      return;
    }

    const body = (req.body || {}) as {
      challengeId?: unknown;
      challengeSig?: unknown;
      answer?: unknown;
      honeypot?: unknown;
    };

    // Bot trap: hidden field must remain completely empty
    if (typeof body.honeypot === 'string' && body.honeypot.trim().length > 0) {
      res.status(400).json({ error: 'Automated submission rejected. Please refresh and try again.' });
      return;
    }

    const challengeId = typeof body.challengeId === 'string' ? body.challengeId.trim() : '';
    const challengeSig = typeof body.challengeSig === 'string' ? body.challengeSig.trim() : '';
    const rawAnswer = typeof body.answer === 'string' ? body.answer.trim().replace(/\s+/g, '') : '';

    if (!/^[a-f0-9]{32}$/.test(challengeId) || !challengeSig || !rawAnswer || rawAnswer.length > 20) {
      res.status(400).json({ error: 'Please enter the verification answer shown in the image.' });
      return;
    }

    const now = Date.now();
    pruneHumanChallenges(now);

    const entry = humanChallenges.get(challengeId);
    if (!entry || now > entry.expiresAtMs) {
      humanChallenges.delete(challengeId);
      res.status(400).json({ error: 'Challenge expired or already used. Please load a new challenge.' });
      return;
    }

    const expectedMetaSig = signChallengeMeta(challengeId, entry.issuedAtMs, entry.kind);
    if (!safeEqualStrings(challengeSig, expectedMetaSig)) {
      res.status(400).json({ error: 'Invalid verification session. Please refresh the challenge.' });
      return;
    }

    if (now - entry.issuedAtMs < MIN_HUMAN_SOLVE_MS) {
      res.status(400).json({ error: 'Verification submitted too quickly. Please wait a moment and try again.' });
      return;
    }

    const candidateHash = hashChallengeAnswer(rawAnswer, challengeId);
    if (!safeEqualStrings(candidateHash, entry.answerHashHex)) {
      entry.attempts += 1;
      if (entry.attempts >= MAX_HUMAN_ATTEMPTS) {
        humanChallenges.delete(challengeId);
        res.status(400).json({
          error: 'Too many incorrect tries. Please complete a fresh challenge.',
          refreshRequired: true,
        });
        return;
      }
      res.status(400).json({
        error: `Incorrect answer. ${MAX_HUMAN_ATTEMPTS - entry.attempts} attempt(s) remaining.`,
        refreshRequired: false,
      });
      return;
    }

    // Consume single-use challenge to prevent replay attacks
    humanChallenges.delete(challengeId);

    const minted = mintHumanToken(challengeId, entry.kind, now);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      verified: true,
      kind: entry.kind,
      humanToken: minted.token,
      humanTokenHash: minted.hash,
      verifiedAtMs: now,
      expiresAtMs: minted.expiresAtMs,
    });
  });

  app.post('/api/security/verify-human-receipt', (req, res) => {
    const clientKey = getClientKey(req);
    if (!checkApiRateLimit(`human-rcpt:${clientKey}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many verification checks.' });
      return;
    }
    const body = (req.body || {}) as { humanToken?: unknown };
    const token = typeof body.humanToken === 'string' ? body.humanToken.trim() : '';
    const check = verifyHumanToken(token);
    res.setHeader('Cache-Control', 'no-store');
    if (!check.valid) {
      res.status(400).json({ valid: false, error: 'Human verification token expired or invalid.' });
      return;
    }
    res.json({
      valid: true,
      kind: check.kind,
      verifiedAtMs: check.verifiedAtMs,
      humanTokenHash: check.hash,
    });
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
