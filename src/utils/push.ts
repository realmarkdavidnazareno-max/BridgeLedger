import type { SocialMediaType, TabId } from '../types';

export interface PushSubscriptionKeys {
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: PushSubscriptionKeys;
}

export interface CircleMessagePushInput {
  kind: 'dm' | 'forum';
  senderName: string;
  previewText?: string;
  mediaType?: SocialMediaType;
  fileName?: string;
  convId?: string;
  forumId?: string;
  forumName?: string;
}

export interface WebPushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  kind: 'dm' | 'forum' | 'test';
  convId?: string;
  forumId?: string;
}

const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

function sanitizePlainText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function sanitizeSafeThreadId(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return SAFE_ID_RE.test(trimmed) ? trimmed : '';
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const cleaned = base64String.trim();
  const padding = '='.repeat((4 - (cleaned.length % 4)) % 4);
  const base64 = (cleaned + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isBlockedPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]'
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const [, aStr, bStr] = ipv4Match;
    const a = Number(aStr);
    const b = Number(bStr);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return true;
    }
  }
  return false;
}

export function isValidPushEndpointUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (!parsed.hostname || isBlockedPrivateHost(parsed.hostname)) return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

export function isValidPushSubscriptionPayload(raw: unknown): raw is PushSubscriptionPayload {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  if (!isValidPushEndpointUrl(candidate.endpoint)) return false;
  if (
    candidate.expirationTime !== undefined &&
    candidate.expirationTime !== null &&
    (typeof candidate.expirationTime !== 'number' || !Number.isFinite(candidate.expirationTime))
  ) {
    return false;
  }
  if (!candidate.keys || typeof candidate.keys !== 'object') return false;
  const keys = candidate.keys as Record<string, unknown>;
  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = typeof keys.auth === 'string' ? keys.auth.trim() : '';
  const keyFormatRe = /^[A-Za-z0-9+/_=-]+$/;
  if (p256dh.length < 20 || p256dh.length > 256 || !keyFormatRe.test(p256dh)) return false;
  if (auth.length < 10 || auth.length > 128 || !keyFormatRe.test(auth)) return false;
  return true;
}

export function formatPushMessageSnippet(input: {
  previewText?: string;
  mediaType?: SocialMediaType;
  fileName?: string;
}): string {
  const cleanText = sanitizePlainText(input.previewText, 120);
  if (cleanText) return cleanText;
  switch (input.mediaType) {
    case 'image':
      return 'Sent a photo';
    case 'video':
      return 'Sent a video';
    case 'sticker':
      return 'Sent a sticker';
    case 'file': {
      const safeFile = sanitizePlainText(input.fileName, 60);
      return safeFile ? `Sent file: ${safeFile}` : 'Sent an attachment';
    }
    default:
      return 'Sent you a message in Corridor Circle';
  }
}

export function buildCircleMessagePushPayload(
  input: CircleMessagePushInput
): WebPushNotificationPayload {
  const senderName = sanitizePlainText(input.senderName, 40) || 'Someone';
  const snippet = formatPushMessageSnippet({
    previewText: input.previewText,
    mediaType: input.mediaType,
    fileName: input.fileName,
  });

  if (input.kind === 'forum') {
    const forumId = sanitizeSafeThreadId(input.forumId);
    const forumName = sanitizePlainText(input.forumName, 48) || 'Group Forum';
    const params = new URLSearchParams({
      tab: 'community',
      subTab: 'messages',
    });
    if (forumId) {
      params.set('forumId', forumId);
    }
    return {
      title: `${senderName} in ${forumName}`.slice(0, 80),
      body: snippet,
      url: `/?${params.toString()}`,
      tag: forumId ? `cc-forum-${forumId}` : 'cc-forum-msg',
      kind: 'forum',
      ...(forumId ? { forumId } : {}),
    };
  }

  const convId = sanitizeSafeThreadId(input.convId);
  const params = new URLSearchParams({
    tab: 'community',
    subTab: 'messages',
  });
  if (convId) {
    params.set('convId', convId);
  }
  return {
    title: `New message from ${senderName}`.slice(0, 80),
    body: snippet,
    url: `/?${params.toString()}`,
    tag: convId ? `cc-dm-${convId}` : 'cc-dm-msg',
    kind: 'dm',
    ...(convId ? { convId } : {}),
  };
}

export type CommunityDeepLinkSubTab = 'feed' | 'wall' | 'friends' | 'messages' | 'notifications';

export interface CommunityDeepLink {
  tab: TabId;
  subTab?: CommunityDeepLinkSubTab;
  convId?: string;
  forumId?: string;
}

const ALLOWED_TABS: ReadonlySet<TabId> = new Set([
  'overview',
  'ledger',
  'history',
  'calendar',
  'remittances',
  'tasks',
  'goals',
  'couples365',
  'journal',
  'markets',
  'community',
  'calculator',
]);

const ALLOWED_SUB_TABS: ReadonlySet<CommunityDeepLinkSubTab> = new Set([
  'feed',
  'wall',
  'friends',
  'messages',
  'notifications',
]);

export function parseCommunityDeepLinkFromSearch(search: string): CommunityDeepLink {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const rawTab = params.get('tab') as TabId | null;
  const tab: TabId = rawTab && ALLOWED_TABS.has(rawTab) ? rawTab : 'overview';
  const rawSubTab = params.get('subTab') as CommunityDeepLinkSubTab | null;
  const subTab = rawSubTab && ALLOWED_SUB_TABS.has(rawSubTab) ? rawSubTab : undefined;
  const convId = sanitizeSafeThreadId(params.get('convId'));
  const forumId = sanitizeSafeThreadId(params.get('forumId'));

  return {
    tab,
    ...(subTab ? { subTab } : {}),
    ...(convId ? { convId } : {}),
    ...(forumId ? { forumId } : {}),
  };
}

export function needsIosHomeScreenInstallForPush(
  userAgent: string,
  isStandalone: boolean
): boolean {
  if (isStandalone) return false;
  const isIosDevice = /iPad|iPhone|iPod/i.test(userAgent);
  return isIosDevice;
}

const PLACEHOLDER_VALUE_RE = /^(my_|your_|placeholder|enter_|xxx|change_me|replace_|sample_|dummy)/i;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function normalizeVapidKey(raw: unknown, expectedByteLength: 32 | 65): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!trimmed || PLACEHOLDER_VALUE_RE.test(trimmed)) return null;

  let bytes: Uint8Array | null = null;
  const hexLen = expectedByteLength * 2;
  if (trimmed.length === hexLen && /^[0-9a-fA-F]+$/.test(trimmed)) {
    bytes = new Uint8Array(expectedByteLength);
    for (let i = 0; i < expectedByteLength; i += 1) {
      bytes[i] = Number.parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }
  } else if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed)) {
    const unpadded = trimmed.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    if (unpadded.length % 4 === 1) return null;
    const padded = unpadded + '='.repeat((4 - (unpadded.length % 4)) % 4);
    try {
      const binary = atob(padded);
      if (binary.length !== expectedByteLength) return null;
      bytes = new Uint8Array(expectedByteLength);
      for (let i = 0; i < expectedByteLength; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
    } catch {
      return null;
    }
  }

  if (!bytes || bytes.length !== expectedByteLength) return null;
  if (expectedByteLength === 65 && bytes[0] !== 0x04) return null;
  if (expectedByteLength === 32 && bytes.every((b) => b === 0)) return null;

  return bytesToBase64Url(bytes);
}

export function normalizeVapidSubject(
  raw: unknown,
  fallback = 'mailto:support@budgetledger.app'
): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!trimmed || PLACEHOLDER_VALUE_RE.test(trimmed)) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'mailto:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    // Fall through to default subject
  }
  return fallback;
}

