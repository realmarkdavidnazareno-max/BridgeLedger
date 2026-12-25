import type { AppState, UserProfileData } from '../types';
import {
  decryptTextWithKey,
  encryptTextWithKey,
  getOrCreateDeviceKey,
  isEncryptedEnvelope,
  type EncryptedEnvelope,
} from '../utils/crypto';
import { createEmptyAppState } from '../utils/finance';

export interface LocalPhoneWorkspace {
  uid: string;
  phone: string;
  state: AppState;
  profile: UserProfileData;
}

const KEY_PREFIX = 'bridgeledger_phone_ws_v1_';
const ACTIVE_SESSION_KEY = 'bridgeledger_active_phone_session_v1';

function buildFreshWorkspace(
  uid: string,
  phone: string,
  preferredUsername?: string,
  preferredDisplayName?: string
): LocalPhoneWorkspace {
  const cleanUsername = (preferredUsername || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 30);
  const fallbackUsername =
    cleanUsername.length >= 3 ? cleanUsername : `user_${uid.replace(/[^a-z0-9]/gi, '').slice(-6)}`;
  const cleanDisplayName = (preferredDisplayName || '').trim().slice(0, 60);

  return {
    uid,
    phone,
    state: createEmptyAppState(),
    profile: {
      displayName: cleanDisplayName || cleanUsername || phone || 'User',
      username: fallbackUsername,
      email: '',
      phoneNumber: phone,
      photoUrl: '',
      avatarPreset: 'emerald',
      lockEnabled: false,
      biometricEnabled: false,
    },
  };
}

function parseWorkspace(uid: string, phone: string, jsonText: string): LocalPhoneWorkspace | null {
  try {
    const parsed = JSON.parse(jsonText) as Partial<LocalPhoneWorkspace>;
    if (parsed.state && parsed.profile) {
      return {
        uid,
        phone,
        state: parsed.state,
        profile: {
          ...parsed.profile,
          phoneNumber: parsed.profile.phoneNumber || phone,
        },
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function loadLocalPhoneWorkspace(
  uid: string,
  phone: string,
  preferredUsername?: string,
  preferredDisplayName?: string
): LocalPhoneWorkspace {
  const key = `${KEY_PREFIX}${uid}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw && !isEncryptedEnvelope(raw)) {
      const parsed = parseWorkspace(uid, phone, raw);
      if (parsed) return parsed;
    }
  } catch {
    // Fallback to fresh workspace
  }
  return buildFreshWorkspace(uid, phone, preferredUsername, preferredDisplayName);
}

/**
 * Loads the local per-user workspace, transparently decrypting AES-256-GCM records
 * created with the device keystore key and seamlessly migrating legacy plaintext records.
 */
export async function loadLocalPhoneWorkspaceEncrypted(
  uid: string,
  phone: string,
  preferredUsername?: string,
  preferredDisplayName?: string
): Promise<{ workspace: LocalPhoneWorkspace; encrypted: boolean; loadFailed?: boolean }> {
  const key = `${KEY_PREFIX}${uid}`;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    // Storage inaccessible — return fresh in-memory workspace without writing
    return {
      workspace: buildFreshWorkspace(uid, phone, preferredUsername, preferredDisplayName),
      encrypted: false,
      loadFailed: true,
    };
  }

  const deviceKey = await getOrCreateDeviceKey();
  if (raw !== null) {
    try {
      if (isEncryptedEnvelope(raw)) {
        if (deviceKey) {
          const envelope = JSON.parse(raw) as EncryptedEnvelope;
          const plain = await decryptTextWithKey(deviceKey, envelope);
          const parsed = parseWorkspace(uid, phone, plain);
          if (parsed) return { workspace: parsed, encrypted: true };
        }
      } else {
        const parsed = parseWorkspace(uid, phone, raw);
        if (parsed) {
          const didEncrypt = await saveLocalPhoneWorkspaceEncrypted(parsed);
          return { workspace: parsed, encrypted: didEncrypt };
        }
      }
    } catch {
      // Fall through without overwriting the existing stored blob!
    }
    // Existing record could not be decoded/decrypted — NEVER overwrite it with empty data.
    return {
      workspace: buildFreshWorkspace(uid, phone, preferredUsername, preferredDisplayName),
      encrypted: isEncryptedEnvelope(raw),
      loadFailed: true,
    };
  }

  const fresh = buildFreshWorkspace(uid, phone, preferredUsername, preferredDisplayName);
  const didEncrypt = await saveLocalPhoneWorkspaceEncrypted(fresh);
  return { workspace: fresh, encrypted: didEncrypt };
}

export function saveLocalPhoneWorkspace(ws: LocalPhoneWorkspace): void {
  try {
    localStorage.setItem(`${KEY_PREFIX}${ws.uid}`, JSON.stringify(ws));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Saves the local per-phone workspace encrypted at rest with AES-256-GCM when Web Crypto
 * and IndexedDB are available; gracefully falls back to JSON storage otherwise.
 */
export async function saveLocalPhoneWorkspaceEncrypted(ws: LocalPhoneWorkspace): Promise<boolean> {
  const storageKey = `${KEY_PREFIX}${ws.uid}`;
  const jsonText = JSON.stringify(ws);
  const deviceKey = await getOrCreateDeviceKey();
  if (deviceKey) {
    try {
      const envelope = await encryptTextWithKey(deviceKey, jsonText);
      localStorage.setItem(storageKey, JSON.stringify(envelope));
      return true;
    } catch {
      // Fall back below
    }
  }
  saveLocalPhoneWorkspace(ws);
  return false;
}

export function saveActivePhoneSession(uid: string, phone: string): void {
  try {
    sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify({ uid, phone }));
  } catch {
    // Ignore
  }
}

export function loadActivePhoneSession(): { uid: string; phone: string } | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { uid?: unknown; phone?: unknown };
    if (typeof parsed.uid === 'string' && typeof parsed.phone === 'string' && parsed.uid && parsed.phone) {
      return { uid: parsed.uid, phone: parsed.phone };
    }
    return null;
  } catch {
    return null;
  }
}

export function clearActivePhoneSession(): void {
  try {
    sessionStorage.removeItem(ACTIVE_SESSION_KEY);
  } catch {
    // Ignore
  }
}
