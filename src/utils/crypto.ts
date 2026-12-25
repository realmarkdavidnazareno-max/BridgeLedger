/**
 * Client-side AES-256-GCM encryption helpers built on the standard Web Crypto API.
 * Used for:
 *  1. Password-protected encrypted backup exports (.blenc.json) via PBKDF2-SHA256.
 *  2. At-rest encryption for locally stored per-phone workspaces using a non-extractable
 *     device CryptoKey kept in IndexedDB.
 */

export interface EncryptedEnvelope {
  blenc: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256' | 'DEVICE-KEY';
  iterations?: number;
  salt?: string; // base64
  iv: string; // base64 (12 bytes)
  ct: string; // base64 ciphertext + GCM auth tag
}

const DEFAULT_ITERATIONS = 150_000;
const KEYSTORE_DB = 'bl_keystore_v1';
const KEYSTORE_STORE = 'keys';
const DEVICE_KEY_ID = 'local-workspace-v1';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function isWebCryptoAvailable(): boolean {
  return typeof globalThis !== 'undefined' && Boolean(globalThis.crypto?.subtle);
}

export async function deriveAesKeyFromPassphrase(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = DEFAULT_ITERATIONS
): Promise<CryptoKey> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters.');
  }
  const encoder = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return globalThis.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptWithPassphrase(
  plaintext: string,
  passphrase: string
): Promise<EncryptedEnvelope> {
  if (!isWebCryptoAvailable()) {
    throw new Error('Encryption is unavailable in this browser.');
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKeyFromPassphrase(passphrase, salt, DEFAULT_ITERATIONS);
  const ctBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    new TextEncoder().encode(plaintext)
  );
  return {
    blenc: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: DEFAULT_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ctBuf)),
  };
}

export function isEncryptedEnvelope(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText) as Partial<EncryptedEnvelope>;
    return (
      parsed !== null &&
      typeof parsed === 'object' &&
      parsed.blenc === 1 &&
      parsed.alg === 'AES-256-GCM' &&
      typeof parsed.iv === 'string' &&
      typeof parsed.ct === 'string'
    );
  } catch {
    return false;
  }
}

export async function decryptWithPassphrase(
  envelopeOrJson: EncryptedEnvelope | string,
  passphrase: string
): Promise<string> {
  if (!isWebCryptoAvailable()) {
    throw new Error('Encryption is unavailable in this browser.');
  }
  const env: EncryptedEnvelope =
    typeof envelopeOrJson === 'string'
      ? (JSON.parse(envelopeOrJson) as EncryptedEnvelope)
      : envelopeOrJson;

  if (env?.blenc !== 1 || env.alg !== 'AES-256-GCM' || env.kdf !== 'PBKDF2-SHA256') {
    throw new Error('Unsupported or invalid encrypted backup file.');
  }
  if (!env.salt || !env.iv || !env.ct) {
    throw new Error('Encrypted backup file is incomplete or corrupted.');
  }

  const iterations =
    typeof env.iterations === 'number' && env.iterations >= 10_000 && env.iterations <= 1_000_000
      ? env.iterations
      : DEFAULT_ITERATIONS;

  const salt = base64ToBytes(env.salt);
  const iv = base64ToBytes(env.iv);
  const ct = base64ToBytes(env.ct);
  const key = await deriveAesKeyFromPassphrase(passphrase, salt, iterations);

  try {
    const plainBuf = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ct)
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    throw new Error('Wrong passphrase or corrupted backup file.');
  }
}

export async function encryptTextWithKey(key: CryptoKey, plaintext: string): Promise<EncryptedEnvelope> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ctBuf = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    new TextEncoder().encode(plaintext)
  );
  return {
    blenc: 1,
    alg: 'AES-256-GCM',
    kdf: 'DEVICE-KEY',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ctBuf)),
  };
}

export async function decryptTextWithKey(
  key: CryptoKey,
  envelope: EncryptedEnvelope
): Promise<string> {
  const iv = base64ToBytes(envelope.iv);
  const ct = base64ToBytes(envelope.ct);
  const plainBuf = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ct)
  );
  return new TextDecoder().decode(plainBuf);
}

function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(KEYSTORE_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEYSTORE_STORE)) {
        db.createObjectStore(KEYSTORE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let cachedDeviceKeyPromise: Promise<CryptoKey | null> | null = null;

/**
 * Returns a non-extractable AES-256-GCM device key stored in IndexedDB.
 * Returns null if Web Crypto or IndexedDB is unavailable (e.g., restricted private browsing).
 */
export function getOrCreateDeviceKey(): Promise<CryptoKey | null> {
  if (cachedDeviceKeyPromise) return cachedDeviceKeyPromise;
  cachedDeviceKeyPromise = (async () => {
    if (
      typeof window === 'undefined' ||
      !isWebCryptoAvailable() ||
      typeof indexedDB === 'undefined'
    ) {
      return null;
    }
    try {
      const db = await openKeystoreDb();
      const existing = await new Promise<CryptoKey | undefined>((resolve, reject) => {
        const tx = db.transaction(KEYSTORE_STORE, 'readonly');
        const req = tx.objectStore(KEYSTORE_STORE).get(DEVICE_KEY_ID);
        req.onsuccess = () => resolve(req.result as CryptoKey | undefined);
        req.onerror = () => reject(req.error);
      });
      if (existing) {
        db.close();
        return existing;
      }

      const generated = await globalThis.crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false, // non-extractable so raw key bytes cannot be read by scripts
        ['encrypt', 'decrypt']
      );
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(KEYSTORE_STORE, 'readwrite');
        tx.objectStore(KEYSTORE_STORE).put(generated, DEVICE_KEY_ID);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return generated;
    } catch {
      return null;
    }
  })();
  return cachedDeviceKeyPromise;
}
