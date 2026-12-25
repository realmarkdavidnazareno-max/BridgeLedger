import type { RememberedAccount } from '../types';

export const OTP_TTL_SECONDS = 300; // Strictly 5 minutes
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
const PIN_PBKDF2_ITERATIONS = 100_000;
const REMEMBERED_ACCOUNT_KEY = 'bridgeledger_last_account_v1';
const DEVICE_LOCK_PREFIX = 'bridgeledger_lock_meta_v1_';

export const COUNTRY_CODES = [
  { code: '+63', label: 'PH (+63)', placeholder: '917 123 4567' },
  { code: '+886', label: 'TW (+886)', placeholder: '912 345 678' },
  { code: '+1', label: 'US/CA (+1)', placeholder: '415 555 0199' },
  { code: '+65', label: 'SG (+65)', placeholder: '8123 4567' },
  { code: '+81', label: 'JP (+81)', placeholder: '90 1234 5678' },
  { code: '+852', label: 'HK (+852)', placeholder: '5123 4567' },
] as const;

export const AVATAR_PRESETS = [
  { id: 'sky', label: 'Ocean', className: 'bg-gradient-to-br from-sky-500 to-blue-600' },
  { id: 'emerald', label: 'Forest', className: 'bg-gradient-to-br from-emerald-500 to-teal-600' },
  { id: 'amber', label: 'Sunset', className: 'bg-gradient-to-br from-amber-500 to-orange-600' },
  { id: 'violet', label: 'Twilight', className: 'bg-gradient-to-br from-violet-500 to-indigo-600' },
  { id: 'rose', label: 'Coral', className: 'bg-gradient-to-br from-rose-500 to-pink-600' },
  { id: 'slate', label: 'Graphite', className: 'bg-gradient-to-br from-slate-600 to-slate-800' },
] as const;

export function getAvatarPresetClass(presetId?: string): string {
  return AVATAR_PRESETS.find((p) => p.id === presetId)?.className ?? AVATAR_PRESETS[0].className;
}

export function isSafeAvatarUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !raw.trim()) return false;
  const val = raw.trim();
  if (val.startsWith('https://')) {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(val) && val.length <= 100_000) {
    return true;
  }
  return false;
}

export function validateUsername(raw: string): { ok: boolean; normalized: string; error?: string } {
  const cleaned = raw.trim().replace(/^@+/, '').toLowerCase();
  if (cleaned.length < 3) {
    return { ok: false, normalized: cleaned, error: 'Username must be at least 3 characters.' };
  }
  if (cleaned.length > 30) {
    return { ok: false, normalized: cleaned, error: 'Username must be 30 characters or fewer.' };
  }
  if (!/^[a-z0-9._-]+$/.test(cleaned)) {
    return {
      ok: false,
      normalized: cleaned,
      error: 'Use only lowercase letters, numbers, dots, hyphens, or underscores.',
    };
  }
  return { ok: true, normalized: cleaned };
}

export function validatePinFormat(pin: string): { ok: boolean; error?: string } {
  if (!/^\d{4,6}$/.test(pin)) {
    return { ok: false, error: 'PIN must be 4 to 6 digits (numbers only).' };
  }
  return { ok: true };
}

export function normalizePhoneE164(countryCode: string, localNumber: string): string | null {
  const cc = countryCode.trim().startsWith('+')
    ? `+${countryCode.replace(/\D/g, '')}`
    : `+${countryCode.replace(/\D/g, '')}`;
  let digits = localNumber.replace(/\D/g, '');
  if (!digits || cc.length < 2) return null;
  // Strip common leading trunk zero for PH (+63 0917...) and TW (+886 0912...)
  if ((cc === '+63' || cc === '+886' || cc === '+81') && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  const full = `${cc}${digits}`;
  if (!/^\+[1-9]\d{7,14}$/.test(full)) {
    return null;
  }
  return full;
}

export function formatCountdown(secondsLeft: number): string {
  const safe = Math.max(0, Math.floor(secondsLeft));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function hashPin(pin: string, existingSaltB64?: string): Promise<{ hash: string; salt: string }> {
  const encoder = new TextEncoder();
  const saltBytes = existingSaltB64
    ? base64ToBytes(existingSaltB64)
    : crypto.getRandomValues(new Uint8Array(16));
  const salt = existingSaltB64 ?? bytesToBase64(saltBytes);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes as BufferSource,
      iterations: PIN_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return {
    hash: bytesToBase64(new Uint8Array(derivedBits)),
    salt,
  };
}

export async function verifyPinHash(pin: string, storedHash: string, storedSalt: string): Promise<boolean> {
  if (!storedHash || !storedSalt) return false;
  const { hash } = await hashPin(pin, storedSalt);
  if (hash.length !== storedHash.length) return false;
  // Constant-time comparison
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) {
    diff |= hash.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}

export interface BiometricStatus {
  supported: boolean;
  available: boolean;
  inIframe: boolean;
  policyBlocked: boolean;
  reason?: string;
}

function checkIsInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function checkPermissionsPolicyAllowed(feature: string): boolean | null {
  try {
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
      featurePolicy?: { allowsFeature?: (name: string) => boolean };
    };
    const policy = doc.permissionsPolicy ?? doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      return policy.allowsFeature(feature);
    }
    return null;
  } catch {
    return null;
  }
}

export async function getBiometricStatus(): Promise<BiometricStatus> {
  if (typeof window === 'undefined' || !window.isSecureContext) {
    return {
      supported: false,
      available: false,
      inIframe: false,
      policyBlocked: false,
      reason: 'Biometric lock requires a secure HTTPS connection.',
    };
  }

  const inIframe = checkIsInIframe();
  const createAllowed = checkPermissionsPolicyAllowed('publickey-credentials-create');
  const getAllowed = checkPermissionsPolicyAllowed('publickey-credentials-get');
  const policyBlocked = createAllowed === false || getAllowed === false;

  if (!('PublicKeyCredential' in window)) {
    return {
      supported: false,
      available: false,
      inIframe,
      policyBlocked,
      reason: 'This browser does not support WebAuthn fingerprint or face unlock.',
    };
  }

  if (policyBlocked) {
    return {
      supported: true,
      available: false,
      inIframe,
      policyBlocked: true,
      reason: inIframe
        ? 'Embedded previews block fingerprint and Face ID prompts for security. Open BudgetLedger in a new browser tab to use biometrics, or use your Security PIN here.'
        : 'This browser policy blocks biometric passkeys on this page. Use your Security PIN instead.',
    };
  }

  let available = false;
  try {
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
  } catch {
    available = false;
  }

  if (!available) {
    return {
      supported: true,
      available: false,
      inIframe,
      policyBlocked: false,
      reason:
        'No built-in fingerprint, Face ID, or Windows Hello sensor is active on this device. You can use a Security PIN instead.',
    };
  }

  return {
    supported: true,
    available: true,
    inIframe,
    policyBlocked: false,
  };
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  const status = await getBiometricStatus();
  return status.available;
}

export function formatBiometricError(err: unknown, status?: BiometricStatus): string {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name)
      : '';
  const message = err instanceof Error ? err.message : String(err ?? '');
  const lower = message.toLowerCase();

  if (
    status?.policyBlocked ||
    lower.includes('permissions policy') ||
    lower.includes('publickey-credentials') ||
    lower.includes('not enabled in this document') ||
    (name === 'NotAllowedError' && status?.inIframe)
  ) {
    return 'Embedded previews block Fingerprint / Face ID prompts for security. Open BudgetLedger directly in a new tab (top-level window) to use biometric lock, or use your Security PIN here.';
  }
  if (name === 'SecurityError') {
    return 'Biometric passkeys are blocked on this domain or connection. Open the app over HTTPS in a standalone tab.';
  }
  if (name === 'InvalidStateError') {
    return 'A biometric credential is already registered on this device.';
  }
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return 'No built-in Face Scan, Fingerprint, or Windows Hello response was received. Make sure Face ID / Windows Hello is enabled in your device settings (or tap Re-register Biometric on this device) — or use your Security PIN instead.';
  }
  return message || 'Biometric verification failed on this device.';
}

type WebAuthnHint = 'security-key' | 'client-device' | 'hybrid';

export async function registerBiometricCredential(
  uid: string,
  username: string,
  displayName: string
): Promise<string> {
  const status = await getBiometricStatus();
  if (!status.available) {
    throw new Error(status.reason || 'Biometric unlock is unavailable on this device.');
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userIdBytes = new TextEncoder().encode(uid).slice(0, 64);

  // `hints: ['client-device']` (WebAuthn Level 3) + `authenticatorAttachment: 'platform'`
  // keeps Chromium/Edge/Safari on the built-in Face Scan / Touch ID / Windows Hello sensor
  // instead of displaying a cross-device QR code prompt.
  const creationOptions = {
    publicKey: {
      challenge,
      rp: {
        name: 'BudgetLedger',
        id: window.location.hostname,
      },
      user: {
        id: userIdBytes,
        name: username || displayName || uid,
        displayName: displayName || username || 'BudgetLedger User',
      },
      pubKeyCredParams: [
        { alg: -7, type: 'public-key' }, // ES256
        { alg: -257, type: 'public-key' }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        userVerification: 'required',
        residentKey: 'preferred',
      },
      hints: ['client-device'] as WebAuthnHint[],
      timeout: 60_000,
    },
  } as CredentialCreationOptions;

  const credential = (await navigator.credentials.create(creationOptions)) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Biometric setup was cancelled.');
  }
  return bytesToBase64(new Uint8Array(credential.rawId));
}

export async function verifyBiometricCredential(credentialIdB64: string): Promise<boolean> {
  const status = await getBiometricStatus();
  if (!status.available) {
    throw new Error(status.reason || 'Biometric unlock is unavailable on this device.');
  }

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const rawId = base64ToBytes(credentialIdB64);

  // Enforce `transports: ['internal']` + `hints: ['client-device']` so browsers invoke
  // this device's built-in Face Scan / Touch ID / Windows Hello directly instead of a QR code.
  const requestOptions = {
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: [
        {
          id: rawId as BufferSource,
          type: 'public-key',
          transports: ['internal'] as AuthenticatorTransport[],
        },
      ],
      hints: ['client-device'] as WebAuthnHint[],
      userVerification: 'required',
      timeout: 60_000,
    },
  } as CredentialRequestOptions;

  const assertion = await navigator.credentials.get(requestOptions);

  return Boolean(assertion);
}

/**
 * Resizes an uploaded image file to a small square JPEG data URL (<= ~50KB)
 * to strip metadata/scripts and keep Firestore documents well within limits.
 */
export async function compressAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select an image file (JPG, PNG, or WebP).');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Image must be smaller than 5 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid image file.'));
    image.src = dataUrl;
  });

  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable in this browser.');

  // Center crop to square
  const minSide = Math.min(img.width, img.height);
  const sx = (img.width - minSide) / 2;
  const sy = (img.height - minSide) / 2;
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

  const compressed = canvas.toDataURL('image/jpeg', 0.8);
  if (compressed.length > 90_000) {
    return canvas.toDataURL('image/jpeg', 0.6);
  }
  return compressed;
}

export function saveRememberedAccount(account: RememberedAccount): void {
  try {
    localStorage.setItem(REMEMBERED_ACCOUNT_KEY, JSON.stringify(account));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRememberedAccount(): RememberedAccount | null {
  try {
    const raw = localStorage.getItem(REMEMBERED_ACCOUNT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedAccount>;
    if (typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return {
      uid: parsed.uid,
      displayName: typeof parsed.displayName === 'string' ? parsed.displayName : 'User',
      username: typeof parsed.username === 'string' ? parsed.username : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      phoneNumber: typeof parsed.phoneNumber === 'string' ? parsed.phoneNumber : '',
      photoUrl: isSafeAvatarUrl(parsed.photoUrl) ? parsed.photoUrl : '',
      avatarPreset: typeof parsed.avatarPreset === 'string' ? parsed.avatarPreset : 'sky',
      hasPin: Boolean(parsed.hasPin),
      hasBiometric: Boolean(parsed.hasBiometric),
      provider:
        parsed.provider === 'local'
          ? 'local'
          : parsed.provider === 'phone'
            ? 'phone'
            : 'google',
      lastLoginAt: typeof parsed.lastLoginAt === 'string' ? parsed.lastLoginAt : '',
    };
  } catch {
    return null;
  }
}

export function clearRememberedAccount(): void {
  try {
    localStorage.removeItem(REMEMBERED_ACCOUNT_KEY);
  } catch {
    // Ignore
  }
}

export function saveDeviceLockCache(
  uid: string,
  meta: { lockEnabled: boolean; pinHash?: string; pinSalt?: string; biometricEnabled: boolean; biometricCredentialId?: string }
): void {
  try {
    localStorage.setItem(`${DEVICE_LOCK_PREFIX}${uid}`, JSON.stringify(meta));
  } catch {
    // Ignore
  }
}

export function loadDeviceLockCache(uid: string): {
  lockEnabled: boolean;
  pinHash?: string;
  pinSalt?: string;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
} | null {
  try {
    const raw = localStorage.getItem(`${DEVICE_LOCK_PREFIX}${uid}`);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
