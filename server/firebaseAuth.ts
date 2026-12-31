import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ADMIN_CONSOLE_EMAIL,
  clampStr,
  isSafeStoredUrl,
  sanitizeDbId,
  type LaptopAuthUserPublic,
} from './laptopDb.ts';

interface FirebaseConfigFile {
  projectId?: string;
}

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedProjectId: string | null = null;

export function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as FirebaseConfigFile;
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        cachedProjectId = parsed.projectId.trim();
        return cachedProjectId;
      }
    }
  } catch {
    // Fall through to env
  }
  const envId = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
  cachedProjectId = envId;
  return cachedProjectId;
}

let certCache: { certs: Record<string, string>; expiresAtMs: number } | null = null;
let inflightCertsPromise: Promise<Record<string, string>> | null = null;

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match) return 3600;
  const sec = Number.parseInt(match[1], 10);
  return Number.isFinite(sec) && sec > 30 ? Math.min(sec, 86400) : 3600;
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && now < certCache.expiresAtMs) {
    return certCache.certs;
  }
  if (!forceRefresh && inflightCertsPromise) {
    return inflightCertsPromise;
  }

  inflightCertsPromise = (async () => {
    try {
      const resp = await fetch(FIREBASE_CERTS_URL, {
        headers: { Accept: 'application/json' },
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as Record<string, unknown>;
      const validCerts: Record<string, string> = {};
      for (const [kid, pem] of Object.entries(data)) {
        if (typeof pem === 'string' && pem.includes('BEGIN CERTIFICATE')) {
          validCerts[kid] = pem;
        }
      }
      const maxAgeSec = parseMaxAgeSeconds(resp.headers.get('cache-control'));
      certCache = {
        certs: validCerts,
        expiresAtMs: Date.now() + maxAgeSec * 1000,
      };
      return validCerts;
    } catch {
      return certCache?.certs ?? {};
    } finally {
      inflightCertsPromise = null;
    }
  })();

  return inflightCertsPromise;
}

interface FirebaseJwtHeader {
  alg?: unknown;
  kid?: unknown;
  typ?: unknown;
}

interface FirebaseJwtPayload {
  aud?: unknown;
  iss?: unknown;
  sub?: unknown;
  user_id?: unknown;
  exp?: unknown;
  iat?: unknown;
  auth_time?: unknown;
  email?: unknown;
  email_verified?: unknown;
  phone_number?: unknown;
  name?: unknown;
  picture?: unknown;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function deriveSafeUsername(email: string, uid: string): string {
  const localPart = email.split('@')[0] || '';
  const cleaned = localPart.toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 22);
  if (cleaned.length >= 3) return cleaned;
  return `member_${uid.slice(0, 6).toLowerCase()}`;
}

/**
 * Verifies a Firebase Auth ID token (RS256) against Google's public x509 certificates
 * and enforces aud, iss, expiration, subject, and verified email/phone claims.
 */
export async function verifyFirebaseIdToken(
  idToken: string | undefined | null
): Promise<LaptopAuthUserPublic | null> {
  if (!idToken || typeof idToken !== 'string') return null;
  const trimmed = idToken.trim();
  if (!trimmed || trimmed.length > 16_384) return null;

  const parts = trimmed.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  const projectId = getFirebaseProjectId();
  if (!projectId) return null;

  const header = decodeBase64UrlJson<FirebaseJwtHeader>(headerB64);
  if (!header || header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid.trim()) {
    return null;
  }

  const payload = decodeBase64UrlJson<FirebaseJwtPayload>(payloadB64);
  if (!payload) return null;

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId || payload.iss !== expectedIssuer) {
    return null;
  }
  if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9._-]{1,128}$/.test(payload.sub)) {
    return null;
  }
  if (
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp) ||
    payload.exp <= nowSec - 30
  ) {
    return null;
  }
  if (
    typeof payload.iat !== 'number' ||
    !Number.isFinite(payload.iat) ||
    payload.iat > nowSec + 300
  ) {
    return null;
  }
  if (
    typeof payload.auth_time !== 'number' ||
    !Number.isFinite(payload.auth_time) ||
    payload.auth_time > nowSec + 300
  ) {
    return null;
  }

  const email = typeof payload.email === 'string' ? clampStr(payload.email, 254).toLowerCase() : '';
  const emailVerified = Boolean(payload.email_verified);
  const phoneNumber =
    typeof payload.phone_number === 'string' ? clampStr(payload.phone_number, 32) : '';

  if (!emailVerified && !phoneNumber) {
    return null;
  }

  const kid = header.kid.trim();
  let certs = await fetchGooglePublicCerts(false);
  let pem = certs[kid];
  if (!pem) {
    certs = await fetchGooglePublicCerts(true);
    pem = certs[kid];
  }
  if (!pem) return null;

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64, 'base64url');
    if (!verifier.verify(pem, sigBuf)) {
      return null;
    }
  } catch {
    return null;
  }

  const uid = sanitizeDbId(payload.sub, 'fb');
  if (uid !== payload.sub) return null;

  const isAdmin = email === ADMIN_CONSOLE_EMAIL && emailVerified;
  const displayName =
    (typeof payload.name === 'string' && clampStr(payload.name, 120)) ||
    (email ? email.split('@')[0] : 'Member');
  const photoUrl = isSafeStoredUrl(payload.picture);

  return {
    uid,
    username: deriveSafeUsername(email, uid),
    displayName,
    email,
    phoneNumber,
    photoUrl,
    avatarPreset: 'sky',
    role: isAdmin ? 'admin' : 'member',
    emailVerified,
    createdAtMs: Math.round(payload.auth_time * 1000),
  };
}
