import type { User } from 'firebase/auth';
import { auth } from './firebase';
import type { SocialMediaType } from '../types';
import {
  isValidPushSubscriptionPayload,
  needsIosHomeScreenInstallForPush,
  urlBase64ToUint8Array,
  type PushSubscriptionPayload,
} from '../utils/push';

export type BackgroundPushStatus =
  | 'idle'
  | 'syncing'
  | 'active'
  | 'unsupported'
  | 'ios-install';

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const matchMediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone
  );
  return matchMediaStandalone || iosStandalone;
}

export function detectBackgroundPushSupport(): {
  supported: boolean;
  iosNeedsInstall: boolean;
} {
  if (typeof navigator === 'undefined') {
    return { supported: false, iosNeedsInstall: false };
  }
  const iosNeedsInstall = needsIosHomeScreenInstallForPush(
    navigator.userAgent || '',
    isStandalonePwa()
  );
  return {
    supported: isWebPushSupported(),
    iosNeedsInstall,
  };
}

export async function ensureServiceWorkerRegistered(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (existing) return existing;
    const swUrl = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';
    return await navigator.serviceWorker.register(swUrl, {
      scope: '/',
      type: 'classic',
    });
  } catch {
    return null;
  }
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await ensureServiceWorkerRegistered();
    if (existing?.active) return existing;
    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<null>((resolve) =>
      window.setTimeout(() => resolve(null), 4000)
    );
    const resolved = await Promise.race([readyPromise, timeoutPromise]);
    return resolved ?? existing ?? null;
  } catch {
    return null;
  }
}

function serializeSubscription(sub: PushSubscription | null): PushSubscriptionPayload | null {
  if (!sub) return null;
  const raw = sub.toJSON() as unknown;
  return isValidPushSubscriptionPayload(raw) ? raw : null;
}

async function fetchWithFirebaseToken(
  user: User,
  url: string,
  init: Omit<RequestInit, 'headers'> & { headers?: Record<string, string> }
): Promise<Response> {
  let token = await user.getIdToken(false);
  let resp = await fetch(url, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (resp.status === 401) {
    token = await user.getIdToken(true);
    resp = await fetch(url, {
      ...init,
      headers: {
        ...(init.headers ?? {}),
        Authorization: `Bearer ${token}`,
      },
    });
  }
  return resp;
}

export async function syncCirclePushSubscription(
  user: User,
  corridorEnabled: boolean
): Promise<{
  ok: boolean;
  status: 'synced' | 'disabled' | 'permission-required' | 'unsupported' | 'failed';
}> {
  if (!isWebPushSupported()) {
    return { ok: false, status: 'unsupported' };
  }

  const reg = await getReadyServiceWorkerRegistration();
  if (!reg?.pushManager) {
    return { ok: false, status: 'unsupported' };
  }

  let existingSub: PushSubscription | null = null;
  try {
    existingSub = await reg.pushManager.getSubscription();
  } catch {
    return { ok: false, status: 'failed' };
  }

  if (Notification.permission !== 'granted') {
    if (!corridorEnabled && existingSub) {
      const payload = serializeSubscription(existingSub);
      if (payload) {
        await fetchWithFirebaseToken(user, '/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: payload.endpoint }),
        }).catch(() => undefined);
      }
      return { ok: true, status: 'disabled' };
    }
    return { ok: false, status: 'permission-required' };
  }

  let activeSub = existingSub;
  if (!activeSub && corridorEnabled) {
    try {
      const keyRes = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
      if (!keyRes.ok) return { ok: false, status: 'failed' };
      const keyData = (await keyRes.json()) as { publicKey?: unknown };
      if (typeof keyData.publicKey !== 'string' || !keyData.publicKey.trim()) {
        return { ok: false, status: 'failed' };
      }
      const applicationServerKey = urlBase64ToUint8Array(keyData.publicKey.trim());
      try {
        activeSub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      } catch (err) {
        // Retry once if an older VAPID subscription exists in browser storage
        if (err instanceof DOMException && err.name === 'InvalidStateError') {
          const stale = await reg.pushManager.getSubscription();
          if (stale) await stale.unsubscribe().catch(() => false);
          activeSub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey,
          });
        } else {
          return { ok: false, status: 'failed' };
        }
      }
    } catch {
      return { ok: false, status: 'failed' };
    }
  }

  const serialized = serializeSubscription(activeSub);
  if (!serialized) {
    return { ok: false, status: corridorEnabled ? 'failed' : 'disabled' };
  }

  try {
    const resp = await fetchWithFirebaseToken(user, '/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: serialized,
        corridorEnabled,
      }),
    });
    if (!resp.ok) {
      return { ok: false, status: 'failed' };
    }
    return { ok: true, status: corridorEnabled ? 'synced' : 'disabled' };
  } catch {
    return { ok: false, status: 'failed' };
  }
}

export async function sendBackgroundPushTest(user: User): Promise<{
  ok: boolean;
  delivered: number;
  error?: string;
}> {
  if (!isWebPushSupported()) {
    return { ok: false, delivered: 0, error: 'Background push is unsupported in this browser.' };
  }
  const syncRes = await syncCirclePushSubscription(user, true);
  if (!syncRes.ok) {
    return { ok: false, delivered: 0, error: 'Could not register this device for push alerts.' };
  }
  const reg = await getReadyServiceWorkerRegistration();
  const sub = reg?.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
  const serialized = serializeSubscription(sub);

  try {
    const resp = await fetchWithFirebaseToken(user, '/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(serialized ? { subscription: serialized } : {}),
    });
    const parsed = (await resp.json().catch(() => ({}))) as {
      delivered?: number;
      error?: string;
    };
    if (!resp.ok) {
      return {
        ok: false,
        delivered: 0,
        error: parsed.error || 'Could not send background push test.',
      };
    }
    return {
      ok: true,
      delivered: typeof parsed.delivered === 'number' ? parsed.delivered : 0,
    };
  } catch {
    return { ok: false, delivered: 0, error: 'Network error testing background push.' };
  }
}

export async function unsubscribeCurrentDevicePush(user: User | null): Promise<void> {
  if (!user || !isWebPushSupported()) return;
  try {
    const reg = await getReadyServiceWorkerRegistration();
    const sub = reg?.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
    const serialized = serializeSubscription(sub);
    if (!serialized) return;
    await fetchWithFirebaseToken(user, '/api/push/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: serialized.endpoint }),
    }).catch(() => undefined);
  } catch {
    // Non-blocking on sign-out
  }
}

export async function notifyCircleMessagePush(input: {
  recipientUids: ReadonlyArray<string>;
  kind: 'dm' | 'forum';
  senderName: string;
  previewText?: string;
  mediaType?: SocialMediaType;
  fileName?: string;
  convId?: string;
  forumId?: string;
  forumName?: string;
}): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser) return;
  const targets = Array.from(
    new Set(input.recipientUids.map((id) => id.trim()).filter((id) => id && id !== currentUser.uid))
  ).slice(0, 25);
  if (targets.length === 0) return;

  try {
    await fetchWithFirebaseToken(currentUser, '/api/push/notify-circle-message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipientUids: targets,
        kind: input.kind,
        senderName: input.senderName,
        previewText: input.previewText,
        mediaType: input.mediaType,
        fileName: input.fileName,
        convId: input.convId,
        forumId: input.forumId,
        forumName: input.forumName,
      }),
    });
  } catch {
    // Non-blocking: Firestore message delivery succeeds independently of push dispatch
  }
}
