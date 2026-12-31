import type { User } from 'firebase/auth';
import { auth } from './firebase';

export type Unsubscribe = () => void;

export interface AppAuthUser {
  uid: string;
  username: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  photoUrl: string;
  photoURL?: string;
  avatarPreset: string;
  role: 'admin' | 'member';
  emailVerified: boolean;
  createdAtMs: number;
}

export interface RememberedServerAccount {
  uid: string;
  username: string;
  displayName: string;
  avatarPreset: string;
  photoUrl: string;
  role: 'admin' | 'member';
  lastLoginAtMs: number;
}

export interface LaptopStorageInfo {
  engine: 'laptop-disk';
  persistent: true;
  hybridMode?: boolean;
  authEngine?: string;
  personalEngine?: string;
  communityEngine?: string;
  dbDir: string;
  fileCount: number;
  totalBytes: number;
  diskFreeBytes?: number | null;
  diskTotalBytes?: number | null;
  hasAdmin: boolean;
  accountCount: number;
}

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  constructor(status: number, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export async function getFirebaseBearerToken(): Promise<string | null> {
  const currentUser = auth.currentUser;
  if (!currentUser) return null;
  try {
    return await currentUser.getIdToken();
  } catch {
    return null;
  }
}

export async function syncFirebaseSession(user: User | null): Promise<void> {
  if (!user) {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // Non-blocking on sign-out or offline
    }
    closeRealtimeStream();
    return;
  }
  try {
    const idToken = await user.getIdToken();
    await apiFetch('/api/auth/firebase-session', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ idToken }),
    });
  } catch {
    // Fallback: apiFetch also attaches Firebase Bearer token per request
  }
}

export async function apiFetch<T = unknown>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (init.body && typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Authorization') && auth.currentUser) {
    const token = await getFirebaseBearerToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  const resp = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });
  const text = await resp.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = {};
    }
  }
  if (!resp.ok) {
    const errMsg =
      typeof parsed.error === 'string' && parsed.error
        ? parsed.error
        : `Request failed (${resp.status})`;
    const retryAfter =
      typeof parsed.retryAfterSeconds === 'number' ? parsed.retryAfterSeconds : undefined;
    throw new ApiError(resp.status, errMsg, retryAfter);
  }
  return parsed as T;
}

export function normalizeAppAuthUser(raw: AppAuthUser | null | undefined): AppAuthUser | null {
  if (!raw || !raw.uid) return null;
  return {
    ...raw,
    photoURL: raw.photoUrl || raw.photoURL || '',
    photoUrl: raw.photoUrl || raw.photoURL || '',
  };
}

// =========================================================================
// SESSION & SERVER AUTH HELPERS
// =========================================================================

export async function fetchStorageInfo(): Promise<LaptopStorageInfo> {
  return apiFetch<LaptopStorageInfo>('/api/auth/storage-info');
}

export async function fetchServerAccounts(): Promise<{
  accounts: RememberedServerAccount[];
  hasAdmin: boolean;
}> {
  return apiFetch<{ accounts: RememberedServerAccount[]; hasAdmin: boolean }>('/api/auth/accounts');
}

export async function fetchAuthSession(): Promise<{
  user: AppAuthUser | null;
  hasAdmin: boolean;
}> {
  const data = await apiFetch<{ user: AppAuthUser | null; hasAdmin: boolean }>('/api/auth/me');
  return {
    user: normalizeAppAuthUser(data.user),
    hasAdmin: Boolean(data.hasAdmin),
  };
}

export async function registerServerAccount(input: {
  username: string;
  password: string;
  displayName?: string;
  email?: string;
}): Promise<AppAuthUser> {
  const data = await apiFetch<{ user: AppAuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const user = normalizeAppAuthUser(data.user);
  if (!user) throw new Error('Account registration returned empty user.');
  return user;
}

export async function claimFirstAdminAccount(input: {
  username: string;
  password: string;
  displayName?: string;
}): Promise<AppAuthUser> {
  const data = await apiFetch<{ user: AppAuthUser }>('/api/auth/claim-admin', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const user = normalizeAppAuthUser(data.user);
  if (!user) throw new Error('Admin claim returned empty user.');
  return user;
}

export async function loginServerAccount(input: {
  username: string;
  password: string;
}): Promise<AppAuthUser> {
  const data = await apiFetch<{ user: AppAuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  const user = normalizeAppAuthUser(data.user);
  if (!user) throw new Error('Sign in returned empty user.');
  return user;
}

export async function logoutServerAccount(): Promise<void> {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  closeRealtimeStream();
}

export async function changeServerPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await apiFetch('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

// =========================================================================
// REAL-TIME SSE CLIENT (/api/db/stream)
// =========================================================================

export interface DbStreamChangeEvent {
  topic: string;
  action: 'upsert' | 'delete' | 'sync';
  id?: string;
  ts: number;
}

interface StreamSubscriber {
  topics: string[] | '*';
  onNotify: (event: DbStreamChangeEvent) => void;
  onReconnect?: () => void;
}

let eventSource: EventSource | null = null;
let reconnectTimer: number | null = null;
let isStreamConnected = false;
let hasConnectedOnce = false;
const subscribers = new Set<StreamSubscriber>();

function matchesTopic(filter: string[] | '*', topic: string): boolean {
  if (filter === '*') return true;
  return filter.some((pattern) =>
    pattern.endsWith('*') ? topic.startsWith(pattern.slice(0, -1)) : topic === pattern
  );
}

function scheduleReconnect(): void {
  if (reconnectTimer !== null || subscribers.size === 0 || typeof window === 'undefined') return;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (subscribers.size > 0) {
      ensureRealtimeStream();
    }
  }, 3000);
}

export function ensureRealtimeStream(): void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  if (eventSource) return;

  try {
    const es = new EventSource('/api/db/stream', { withCredentials: true });
    eventSource = es;

    es.addEventListener('ready', () => {
      const wasReconnect = hasConnectedOnce;
      isStreamConnected = true;
      hasConnectedOnce = true;
      if (wasReconnect) {
        for (const sub of subscribers) {
          sub.onReconnect?.();
        }
      }
    });

    es.addEventListener('change', (rawEvent) => {
      try {
        const payload = JSON.parse((rawEvent as MessageEvent).data) as DbStreamChangeEvent;
        for (const sub of subscribers) {
          if (matchesTopic(sub.topics, payload.topic)) {
            sub.onNotify(payload);
          }
        }
      } catch {
        // Ignore malformed SSE payload
      }
    });

    es.onerror = () => {
      isStreamConnected = false;
      es.close();
      if (eventSource === es) {
        eventSource = null;
      }
      scheduleReconnect();
    };
  } catch {
    isStreamConnected = false;
    scheduleReconnect();
  }
}

export function closeRealtimeStream(): void {
  isStreamConnected = false;
  hasConnectedOnce = false;
  if (reconnectTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
}

export function subscribeDbTopic(
  topics: string[] | '*',
  onNotify: (event?: DbStreamChangeEvent) => void,
  options?: {
    onReconnect?: () => void;
    fallbackPollMs?: number;
  }
): Unsubscribe {
  const sub: StreamSubscriber = {
    topics,
    onNotify: (ev) => onNotify(ev),
    onReconnect: options?.onReconnect,
  };
  subscribers.add(sub);
  ensureRealtimeStream();

  const pollMs = options?.fallbackPollMs ?? 15_000;
  const fallbackTimer =
    typeof window !== 'undefined' && pollMs > 0
      ? window.setInterval(() => {
          if (!isStreamConnected) {
            onNotify();
          }
        }, pollMs)
      : null;

  return () => {
    subscribers.delete(sub);
    if (fallbackTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(fallbackTimer);
    }
    if (subscribers.size === 0) {
      closeRealtimeStream();
    }
  };
}
