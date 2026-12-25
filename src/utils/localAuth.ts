import { validateUsername } from './security';

export const LOCAL_ACCOUNTS_KEY = 'bridgeledger_local_accounts_v1';
export const ACTIVE_LOCAL_SESSION_KEY = 'bridgeledger_active_local_session_v1';
export const PASSWORD_PBKDF2_ITERATIONS = 150_000;
export const MAX_PASSWORD_ATTEMPTS = 5;
export const PASSWORD_LOCKOUT_SECONDS = 30;
export const MIN_PASSWORD_LENGTH = 6;
export const MAX_PASSWORD_LENGTH = 128;

export type LocalCredentialProvider = 'local' | 'google' | 'phone';

export interface LocalAccountRecord {
  uid: string;
  username: string;
  displayName: string;
  email?: string;
  linkedProvider?: LocalCredentialProvider;
  passwordHash: string;
  passwordSalt: string;
  iterations: number;
  createdAt: string;
  updatedAt: string;
  failedAttempts: number;
  lockedUntil: number; // epoch ms, 0 when unlocked
}

export interface LocalAccountPublic {
  uid: string;
  username: string;
  displayName: string;
  email?: string;
  linkedProvider: LocalCredentialProvider;
  createdAt: string;
}

export interface LocalSession {
  uid: string;
  username: string;
  displayName: string;
  email?: string;
  linkedProvider?: LocalCredentialProvider;
}

export type AuthStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function getDefaultStorage(): AuthStorageLike | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function generateLocalUid(): string {
  const randBytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const hex = Array.from(randBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `local_${hex}`;
}

export function validatePassword(password: string): { ok: boolean; error?: string } {
  if (typeof password !== 'string' || password.length === 0) {
    return { ok: false, error: 'Please enter a password.' };
  }
  if (password.trim().length === 0) {
    return { ok: false, error: 'Password cannot be only spaces.' };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      error: `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
    };
  }
  return { ok: true };
}

export async function hashPassword(
  password: string,
  existingSaltB64?: string,
  iterations: number = PASSWORD_PBKDF2_ITERATIONS
): Promise<{ hash: string; salt: string; iterations: number }> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Secure password hashing is unavailable in this browser.');
  }

  const encoder = new TextEncoder();
  const saltBytes = existingSaltB64
    ? base64ToBytes(existingSaltB64)
    : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const salt = existingSaltB64 ?? bytesToBase64(saltBytes);

  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const safeIterations =
    Number.isFinite(iterations) && iterations >= 10_000 && iterations <= 1_000_000
      ? Math.floor(iterations)
      : PASSWORD_PBKDF2_ITERATIONS;

  const derivedBits = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations: safeIterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  return {
    hash: bytesToBase64(new Uint8Array(derivedBits)),
    salt,
    iterations: safeIterations,
  };
}

export async function verifyPasswordHash(
  password: string,
  storedHash: string,
  storedSalt: string,
  iterations: number = PASSWORD_PBKDF2_ITERATIONS
): Promise<boolean> {
  if (!storedHash || !storedSalt) return false;
  const { hash } = await hashPassword(password, storedSalt, iterations);
  if (hash.length !== storedHash.length) return false;
  // Constant-time comparison
  let diff = 0;
  for (let i = 0; i < hash.length; i += 1) {
    diff |= hash.charCodeAt(i) ^ storedHash.charCodeAt(i);
  }
  return diff === 0;
}

function readRegistry(storage: AuthStorageLike | null): LocalAccountRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is LocalAccountRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as LocalAccountRecord).uid === 'string' &&
        typeof (item as LocalAccountRecord).username === 'string' &&
        typeof (item as LocalAccountRecord).passwordHash === 'string' &&
        typeof (item as LocalAccountRecord).passwordSalt === 'string'
    );
  } catch {
    return [];
  }
}

function writeRegistry(storage: AuthStorageLike | null, accounts: LocalAccountRecord[]): boolean {
  if (!storage) return false;
  try {
    storage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
    return true;
  } catch {
    return false;
  }
}

function toPublicAccount(record: LocalAccountRecord): LocalAccountPublic {
  return {
    uid: record.uid,
    username: record.username,
    displayName: record.displayName || record.username,
    email: record.email || '',
    linkedProvider:
      record.linkedProvider === 'google' || record.linkedProvider === 'phone'
        ? record.linkedProvider
        : isLocalAccountUid(record.uid)
          ? 'local'
          : 'google',
    createdAt: record.createdAt,
  };
}

export function listLocalAccounts(storage?: AuthStorageLike | null): LocalAccountPublic[] {
  const store = storage === undefined ? getDefaultStorage() : storage;
  return readRegistry(store).map(toPublicAccount);
}

export function getLocalAccountByUid(
  uid: string,
  storage?: AuthStorageLike | null
): LocalAccountPublic | null {
  if (!uid) return null;
  const store = storage === undefined ? getDefaultStorage() : storage;
  const found = readRegistry(store).find((a) => a.uid === uid);
  return found ? toPublicAccount(found) : null;
}

export function getLocalAccountByUsername(
  username: string,
  storage?: AuthStorageLike | null
): LocalAccountPublic | null {
  const check = validateUsername(username);
  if (!check.ok) return null;
  const store = storage === undefined ? getDefaultStorage() : storage;
  const found = readRegistry(store).find((a) => a.username === check.normalized);
  return found ? toPublicAccount(found) : null;
}

export function hasLocalCredentialsForUid(
  uid: string | null | undefined,
  storage?: AuthStorageLike | null
): boolean {
  if (!uid) return false;
  return Boolean(getLocalAccountByUid(uid, storage));
}

export function hasAnyLocalAccount(storage?: AuthStorageLike | null): boolean {
  return listLocalAccounts(storage).length > 0;
}

export async function linkCredentialsToExistingAccount(
  input: {
    uid: string;
    username: string;
    password: string;
    displayName?: string;
    email?: string;
    provider: LocalCredentialProvider;
  },
  storage?: AuthStorageLike | null,
  options?: { iterations?: number; nowMs?: number }
): Promise<{ ok: true; account: LocalAccountPublic } | { ok: false; error: string }> {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) {
    return { ok: false, error: 'Device storage is unavailable. Cannot save offline login.' };
  }
  const cleanUid = (input.uid || '').trim();
  if (!cleanUid) {
    return { ok: false, error: 'Missing account identifier.' };
  }

  const userCheck = validateUsername(input.username);
  if (!userCheck.ok) {
    return { ok: false, error: userCheck.error || 'Please enter a valid username.' };
  }

  const passCheck = validatePassword(input.password);
  if (!passCheck.ok) {
    return { ok: false, error: passCheck.error || 'Please enter a valid password.' };
  }

  const accounts = readRegistry(store);
  const usernameTakenByOther = accounts.some(
    (a) => a.username === userCheck.normalized && a.uid !== cleanUid
  );
  if (usernameTakenByOther) {
    return {
      ok: false,
      error: `Username "@${userCheck.normalized}" is already used by another account on this device.`,
    };
  }

  const existingIdx = accounts.findIndex((a) => a.uid === cleanUid);
  const { hash, salt, iterations } = await hashPassword(
    input.password,
    undefined,
    options?.iterations ?? PASSWORD_PBKDF2_ITERATIONS
  );
  const nowIso = new Date(options?.nowMs ?? Date.now()).toISOString();
  const cleanDisplayName =
    (input.displayName || '').trim().slice(0, 60) ||
    (existingIdx >= 0 ? accounts[existingIdx].displayName : '') ||
    userCheck.normalized;
  const cleanEmail =
    (input.email || '').trim().slice(0, 254) ||
    (existingIdx >= 0 ? accounts[existingIdx].email || '' : '');

  const record: LocalAccountRecord = {
    uid: cleanUid,
    username: userCheck.normalized,
    displayName: cleanDisplayName,
    email: cleanEmail,
    linkedProvider: input.provider,
    passwordHash: hash,
    passwordSalt: salt,
    iterations,
    createdAt: existingIdx >= 0 ? accounts[existingIdx].createdAt : nowIso,
    updatedAt: nowIso,
    failedAttempts: 0,
    lockedUntil: 0,
  };

  const nextAccounts =
    existingIdx >= 0
      ? accounts.map((a, idx) => (idx === existingIdx ? record : a))
      : [...accounts, record];

  if (!writeRegistry(store, nextAccounts)) {
    return { ok: false, error: 'Could not save username and password on this device.' };
  }

  return { ok: true, account: toPublicAccount(record) };
}

export async function registerLocalAccount(
  input: { username: string; password: string; displayName?: string },
  storage?: AuthStorageLike | null,
  options?: { iterations?: number; nowMs?: number }
): Promise<{ ok: true; account: LocalAccountPublic } | { ok: false; error: string }> {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) {
    return { ok: false, error: 'Device storage is unavailable. Cannot create an offline account.' };
  }

  const userCheck = validateUsername(input.username);
  if (!userCheck.ok) {
    return { ok: false, error: userCheck.error || 'Please enter a valid username.' };
  }

  const passCheck = validatePassword(input.password);
  if (!passCheck.ok) {
    return { ok: false, error: passCheck.error || 'Please enter a valid password.' };
  }

  const accounts = readRegistry(store);
  if (accounts.some((a) => a.username === userCheck.normalized)) {
    return {
      ok: false,
      error: `Username "@${userCheck.normalized}" is already on this device. Switch to Sign In instead.`,
    };
  }

  const cleanDisplayName = (input.displayName || '').trim().slice(0, 60) || userCheck.normalized;
  const { hash, salt, iterations } = await hashPassword(
    input.password,
    undefined,
    options?.iterations ?? PASSWORD_PBKDF2_ITERATIONS
  );

  const nowIso = new Date(options?.nowMs ?? Date.now()).toISOString();
  const record: LocalAccountRecord = {
    uid: generateLocalUid(),
    username: userCheck.normalized,
    displayName: cleanDisplayName,
    email: '',
    linkedProvider: 'local',
    passwordHash: hash,
    passwordSalt: salt,
    iterations,
    createdAt: nowIso,
    updatedAt: nowIso,
    failedAttempts: 0,
    lockedUntil: 0,
  };

  if (!writeRegistry(store, [...accounts, record])) {
    return { ok: false, error: 'Could not save account to this device.' };
  }

  return { ok: true, account: toPublicAccount(record) };
}

export async function authenticateLocalAccount(
  input: { username: string; password: string },
  storage?: AuthStorageLike | null,
  nowMs: number = Date.now()
): Promise<
  | { ok: true; account: LocalAccountPublic }
  | { ok: false; error: string; retryAfterSeconds?: number }
> {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) {
    return { ok: false, error: 'Device storage is unavailable.' };
  }

  const userCheck = validateUsername(input.username);
  if (!userCheck.ok) {
    return { ok: false, error: userCheck.error || 'Please enter a valid username.' };
  }
  if (!input.password) {
    return { ok: false, error: 'Please enter your password.' };
  }

  const accounts = readRegistry(store);
  const idx = accounts.findIndex((a) => a.username === userCheck.normalized);
  if (idx === -1) {
    return {
      ok: false,
      error: `No offline account found for "@${userCheck.normalized}" on this device.`,
    };
  }

  const target = accounts[idx];
  if (target.lockedUntil && target.lockedUntil > nowMs) {
    const retryAfterSeconds = Math.max(1, Math.ceil((target.lockedUntil - nowMs) / 1000));
    return {
      ok: false,
      error: `Too many failed attempts. Try again in ${retryAfterSeconds}s.`,
      retryAfterSeconds,
    };
  }

  const matched = await verifyPasswordHash(
    input.password,
    target.passwordHash,
    target.passwordSalt,
    target.iterations || PASSWORD_PBKDF2_ITERATIONS
  );

  if (!matched) {
    const prevAttempts = target.lockedUntil > 0 && target.lockedUntil <= nowMs ? 0 : target.failedAttempts || 0;
    const nextAttempts = prevAttempts + 1;
    if (nextAttempts >= MAX_PASSWORD_ATTEMPTS) {
      const lockedUntil = nowMs + PASSWORD_LOCKOUT_SECONDS * 1000;
      accounts[idx] = { ...target, failedAttempts: 0, lockedUntil };
      writeRegistry(store, accounts);
      return {
        ok: false,
        error: `Too many failed attempts. Please wait ${PASSWORD_LOCKOUT_SECONDS}s before trying again.`,
        retryAfterSeconds: PASSWORD_LOCKOUT_SECONDS,
      };
    }
    const left = MAX_PASSWORD_ATTEMPTS - nextAttempts;
    accounts[idx] = { ...target, failedAttempts: nextAttempts, lockedUntil: 0 };
    writeRegistry(store, accounts);
    return {
      ok: false,
      error: `Incorrect password. ${left} attempt${left === 1 ? '' : 's'} left before cooldown.`,
    };
  }

  accounts[idx] = {
    ...target,
    failedAttempts: 0,
    lockedUntil: 0,
    updatedAt: new Date(nowMs).toISOString(),
  };
  writeRegistry(store, accounts);

  return { ok: true, account: toPublicAccount(accounts[idx]) };
}

export async function changeLocalAccountPassword(
  input: { uid: string; currentPassword: string; newPassword: string },
  storage?: AuthStorageLike | null,
  options?: { iterations?: number; nowMs?: number }
): Promise<{ ok: true } | { ok: false; error: string }> {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) {
    return { ok: false, error: 'Device storage is unavailable.' };
  }

  const passCheck = validatePassword(input.newPassword);
  if (!passCheck.ok) {
    return { ok: false, error: passCheck.error || 'Please choose a stronger password.' };
  }
  if (!input.currentPassword) {
    return { ok: false, error: 'Enter your current password first.' };
  }

  const accounts = readRegistry(store);
  const idx = accounts.findIndex((a) => a.uid === input.uid);
  if (idx === -1) {
    return { ok: false, error: 'Local account not found on this device.' };
  }

  const target = accounts[idx];
  const validCurrent = await verifyPasswordHash(
    input.currentPassword,
    target.passwordHash,
    target.passwordSalt,
    target.iterations || PASSWORD_PBKDF2_ITERATIONS
  );
  if (!validCurrent) {
    return { ok: false, error: 'Current password is incorrect.' };
  }

  const { hash, salt, iterations } = await hashPassword(
    input.newPassword,
    undefined,
    options?.iterations ?? target.iterations ?? PASSWORD_PBKDF2_ITERATIONS
  );
  accounts[idx] = {
    ...target,
    passwordHash: hash,
    passwordSalt: salt,
    iterations,
    failedAttempts: 0,
    lockedUntil: 0,
    updatedAt: new Date(options?.nowMs ?? Date.now()).toISOString(),
  };

  if (!writeRegistry(store, accounts)) {
    return { ok: false, error: 'Could not update password on this device.' };
  }

  return { ok: true };
}

export function saveActiveLocalSession(
  session: LocalSession,
  storage?: AuthStorageLike | null
): void {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return;
  try {
    store.setItem(ACTIVE_LOCAL_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveLocalSession(storage?: AuthStorageLike | null): LocalSession | null {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return null;
  try {
    const raw = store.getItem(ACTIVE_LOCAL_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalSession>;
    if (
      typeof parsed.uid === 'string' &&
      parsed.uid &&
      typeof parsed.username === 'string' &&
      parsed.username
    ) {
      return {
        uid: parsed.uid,
        username: parsed.username,
        displayName:
          typeof parsed.displayName === 'string' && parsed.displayName
            ? parsed.displayName
            : parsed.username,
        email: typeof parsed.email === 'string' ? parsed.email : '',
        linkedProvider:
          parsed.linkedProvider === 'google' || parsed.linkedProvider === 'phone'
            ? parsed.linkedProvider
            : 'local',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearActiveLocalSession(storage?: AuthStorageLike | null): void {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return;
  try {
    store.removeItem(ACTIVE_LOCAL_SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function isLocalAccountUid(uid?: string | null): boolean {
  return Boolean(uid && uid.startsWith('local_'));
}
