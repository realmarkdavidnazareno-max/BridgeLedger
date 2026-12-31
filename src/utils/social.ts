import type {
  ChatThemeId,
  GroupedDaylifeAuthor,
  SocialBoardStyle,
  SocialConversation,
  SocialDispatchTag,
  SocialLocationTag,
  SocialMediaType,
  SocialMessage,
  SocialPost,
  SocialPostKind,
  SocialProfile,
} from '../types';
import { isValidStickerUrl } from './chatStickers';

export const DAYLIFE_TTL_MS = 24 * 60 * 60 * 1000;

export function sanitizePostKind(raw: unknown): SocialPostKind {
  if (raw === 'daylife' || raw === 'reel') return raw;
  return 'post';
}

export function getPostKind(post: Pick<SocialPost, 'postKind'>): SocialPostKind {
  return sanitizePostKind(post.postKind);
}

export function getDaylifeExpiresAtMs(
  post: Pick<SocialPost, 'createdAtMs' | 'expiresAtMs'>
): number {
  if (typeof post.expiresAtMs === 'number' && Number.isFinite(post.expiresAtMs) && post.expiresAtMs > 0) {
    return post.expiresAtMs;
  }
  return (post.createdAtMs || 0) + DAYLIFE_TTL_MS;
}

export function isDaylifeExpired(
  post: Pick<SocialPost, 'createdAtMs' | 'expiresAtMs'>,
  nowMs: number = Date.now()
): boolean {
  return nowMs >= getDaylifeExpiresAtMs(post);
}

export function formatDaylifeRemainingTime(
  post: Pick<SocialPost, 'createdAtMs' | 'expiresAtMs'>,
  nowMs: number = Date.now()
): string {
  const remainingMs = getDaylifeExpiresAtMs(post) - nowMs;
  if (remainingMs <= 0) return 'Archived';
  const totalMins = Math.floor(remainingMs / 60_000);
  if (totalMins < 1) return '<1m left';
  const hours = Math.floor(totalMins / 60);
  if (hours >= 1) return `${hours}h left`;
  return `${totalMins}m left`;
}

export const SOCIAL_LIMITS = {
  displayNameMax: 80,
  usernameMax: 30,
  bioMax: 240,
  captionMax: 1500,
  commentMax: 500,
  messageMax: 1500,
  lastMessageMax: 240,
  fileNameMax: 140,
  photoUrlMax: 120000,
  coverPhotoUrlMax: 350000,
  mediaUrlMax: 350000,
  audioUrlMax: 512,
  audioTitleMax: 100,
  uploadChunkBytes: 4 * 1024 * 1024, // 4 MB chunks allow unlimited MB uploads safely
  maxUploadBytes: null as number | null,
  maxVideoUploadBytes: null as number | null,
  maxAudioUploadBytes: null as number | null,
  maxFileUploadBytes: null as number | null,
  minVideoShortEdge: 360,
  maxVideoShortEdge: 2160,
} as const;

const USERNAME_SANITIZE_RE = /[^a-z0-9._-]+/g;
const LOCAL_IMAGE_MEDIA_RE = /^\/api\/social\/media\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp|gif)$/i;
const LOCAL_VIDEO_MEDIA_RE = /^\/api\/social\/media\/[a-zA-Z0-9._-]+\.(mp4|webm|mov|m4v|3gp|mkv)$/i;
const LOCAL_AUDIO_MEDIA_RE = /^\/api\/social\/media\/[a-zA-Z0-9._-]+\.(mp3|m4a|wav|ogg|aac|flac)$/i;
const LOCAL_FILE_MEDIA_RE = /^\/api\/social\/media\/[a-zA-Z0-9._-]+\.(pdf|txt|csv|doc|docx|xls|xlsx|ppt|pptx|zip)$/i;
const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export function orderConversationParticipants(uidA: string, uidB: string): [string, string] {
  const a = uidA.trim();
  const b = uidB.trim();
  if (!a || !b) {
    throw new Error('Both participant user IDs are required.');
  }
  if (a === b) {
    throw new Error('Cannot start a conversation with yourself.');
  }
  return a < b ? [a, b] : [b, a];
}

export function buildConversationId(uidA: string, uidB: string): string {
  const [first, second] = orderConversationParticipants(uidA, uidB);
  return `${first}__${second}`;
}

export function isMutualFriend(
  followingIds: ReadonlySet<string>,
  followerIds: ReadonlySet<string>,
  targetUid: string
): boolean {
  if (!targetUid) return false;
  return followingIds.has(targetUid) && followerIds.has(targetUid);
}

export function formatSocialHandle(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/\s+/g, '.')
    .replace(USERNAME_SANITIZE_RE, '')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, SOCIAL_LIMITS.usernameMax);
}

export type FriendRelation = 'none' | 'requested' | 'incoming' | 'friends';

export function getFriendRelation(
  followingIds: ReadonlySet<string>,
  followerIds: ReadonlySet<string>,
  targetUid: string
): FriendRelation {
  if (!targetUid) return 'none';
  const iFollow = followingIds.has(targetUid);
  const followsMe = followerIds.has(targetUid);
  if (iFollow && followsMe) return 'friends';
  if (iFollow) return 'requested';
  if (followsMe) return 'incoming';
  return 'none';
}

export function sanitizeBoardStyle(raw: string | undefined): SocialBoardStyle {
  return raw === 'transparent' ? 'transparent' : 'banner';
}

export function sanitizeLocationTag(raw: string | undefined): SocialLocationTag {
  if (raw === 'PH' || raw === 'TW' || raw === 'TW-PH') return raw;
  return '';
}

export function isSafeSocialPhotoUrl(url: string | undefined): boolean {
  if (!url) return true;
  if (url.length > SOCIAL_LIMITS.photoUrlMax) return false;
  if (url === '') return true;
  if (isSafeHttpsUrl(url)) return true;
  if (LOCAL_IMAGE_MEDIA_RE.test(url)) return true;
  return IMAGE_DATA_URL_RE.test(url);
}

export function isSafeCoverPhotoUrl(url: string | undefined): boolean {
  if (!url) return true;
  if (url.length > SOCIAL_LIMITS.coverPhotoUrlMax) return false;
  if (url === '') return true;
  if (isSafeHttpsUrl(url)) return true;
  if (LOCAL_IMAGE_MEDIA_RE.test(url)) return true;
  return IMAGE_DATA_URL_RE.test(url);
}

export function isWallVisitorPost(post: SocialPost): boolean {
  return Boolean(post.wallOwnerId && post.wallOwnerId !== post.ownerId);
}

export function getWallPosts(
  posts: ReadonlyArray<SocialPost>,
  wallOwnerUid: string
): SocialPost[] {
  if (!wallOwnerUid) return [];
  return posts
    .filter((post) => {
      // Strictly keep Daylife and Reels off Board posts/chronicle
      if (getPostKind(post) !== 'post') return false;
      if (post.wallOwnerId) {
        return post.wallOwnerId === wallOwnerUid;
      }
      return post.ownerId === wallOwnerUid;
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function getWallReels(
  posts: ReadonlyArray<SocialPost>,
  ownerUid: string
): SocialPost[] {
  if (!ownerUid) return [];
  return posts
    .filter((post) => post.ownerId === ownerUid && isReelPost(post))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function isSafeHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSafeMediaUrl(url: string, mediaType: SocialMediaType): boolean {
  if (url.length > SOCIAL_LIMITS.mediaUrlMax) return false;
  if (mediaType === 'none') return url === '';
  if (mediaType === 'image') {
    return (
      isSafeHttpsUrl(url) ||
      LOCAL_IMAGE_MEDIA_RE.test(url) ||
      IMAGE_DATA_URL_RE.test(url)
    );
  }
  if (mediaType === 'video') {
    return isSafeHttpsUrl(url) || LOCAL_VIDEO_MEDIA_RE.test(url);
  }
  if (mediaType === 'file') {
    return isSafeHttpsUrl(url) || LOCAL_FILE_MEDIA_RE.test(url);
  }
  if (mediaType === 'sticker') {
    return isValidStickerUrl(url);
  }
  return false;
}

export function truncateForLastMessage(text: string, mediaType: SocialMediaType): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean) return clean.slice(0, SOCIAL_LIMITS.lastMessageMax);
  if (mediaType === 'image') return 'Sent a photo';
  if (mediaType === 'video') return 'Sent a video';
  if (mediaType === 'file') return 'Sent a file';
  if (mediaType === 'sticker') return 'Sent a sticker';
  return '';
}

export type SocialFeedFilter = 'all' | 'friends' | 'following' | 'mine';

export function filterFeedPosts(
  posts: ReadonlyArray<SocialPost>,
  filter: SocialFeedFilter,
  myUid: string,
  followingIds: ReadonlySet<string>,
  followerIds: ReadonlySet<string>
): SocialPost[] {
  const filtered = posts.filter((post) => {
    // Strictly keep Daylife and Reels separate from regular Feed posts
    if (getPostKind(post) !== 'post') return false;
    switch (filter) {
      case 'mine':
        return post.ownerId === myUid;
      case 'following':
        return post.ownerId === myUid || followingIds.has(post.ownerId);
      case 'friends':
        return post.ownerId === myUid || isMutualFriend(followingIds, followerIds, post.ownerId);
      case 'all':
      default:
        return true;
    }
  });
  return [...filtered].sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function isReelPost(
  post: Pick<SocialPost, 'postKind' | 'mediaType' | 'mediaUrl'>
): boolean {
  if (getPostKind(post) !== 'reel') return false;
  if (post.mediaType === 'video') {
    return isSafeMediaUrl(post.mediaUrl, 'video');
  }
  if (post.mediaType === 'image') {
    return isSafeMediaUrl(post.mediaUrl, 'image');
  }
  return false;
}

export function filterReelPosts(
  posts: ReadonlyArray<SocialPost>,
  filter: SocialFeedFilter,
  myUid: string,
  followingIds: ReadonlySet<string>,
  followerIds: ReadonlySet<string>
): SocialPost[] {
  const filtered = posts.filter((post) => {
    if (!isReelPost(post)) return false;
    switch (filter) {
      case 'mine':
        return post.ownerId === myUid;
      case 'following':
        return post.ownerId === myUid || followingIds.has(post.ownerId);
      case 'friends':
        return post.ownerId === myUid || isMutualFriend(followingIds, followerIds, post.ownerId);
      case 'all':
      default:
        return true;
    }
  });
  return [...filtered].sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export type PeopleFilter = 'discover' | 'requests' | 'friends' | 'following' | 'followers';

export function filterSocialProfiles(
  profiles: ReadonlyArray<SocialProfile>,
  filter: PeopleFilter,
  queryText: string,
  myUid: string,
  followingIds: ReadonlySet<string>,
  followerIds: ReadonlySet<string>
): SocialProfile[] {
  const q = queryText.trim().toLowerCase().replace(/^@+/, '');
  return profiles.filter((p) => {
    if (p.uid === myUid) return false;
    if (filter === 'requests' && getFriendRelation(followingIds, followerIds, p.uid) !== 'incoming') return false;
    if (filter === 'friends' && !isMutualFriend(followingIds, followerIds, p.uid)) return false;
    if (filter === 'following' && !followingIds.has(p.uid)) return false;
    if (filter === 'followers' && !followerIds.has(p.uid)) return false;
    if (!q) return true;
    return (
      p.displayName.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q) ||
      (p.bio || '').toLowerCase().includes(q) ||
      (p.locationTag || '').toLowerCase().includes(q)
    );
  });
}

export function getOtherParticipant(
  conv: SocialConversation,
  myUid: string
): {
  uid: string;
  displayName: string;
  originalName: string;
  nickname: string;
  photoUrl?: string;
  avatarPreset?: string;
} {
  if (conv.participantA === myUid) {
    const nickname = (conv.nicknameB || '').trim();
    return {
      uid: conv.participantB,
      displayName: nickname || conv.participantBName,
      originalName: conv.participantBName,
      nickname,
      photoUrl: conv.participantBPhoto,
      avatarPreset: conv.participantBPreset,
    };
  }
  const nickname = (conv.nicknameA || '').trim();
  return {
    uid: conv.participantA,
    displayName: nickname || conv.participantAName,
    originalName: conv.participantAName,
    nickname,
    photoUrl: conv.participantAPhoto,
    avatarPreset: conv.participantAPreset,
  };
}

export function getConversationMyNickname(conv: SocialConversation, myUid: string): string {
  if (conv.participantA === myUid) return (conv.nicknameA || '').trim();
  return (conv.nicknameB || '').trim();
}

export function getConversationGhostState(
  conv: SocialConversation | null | undefined,
  myUid: string
): { ghostedByMe: boolean; ghostedByOther: boolean; isGhosted: boolean } {
  if (!conv || !myUid) {
    return { ghostedByMe: false, ghostedByOther: false, isGhosted: false };
  }
  const iAmA = conv.participantA === myUid;
  const ghostedByMe = Boolean(iAmA ? conv.ghostedByA : conv.ghostedByB);
  const ghostedByOther = Boolean(iAmA ? conv.ghostedByB : conv.ghostedByA);
  return {
    ghostedByMe,
    ghostedByOther,
    isGhosted: ghostedByMe || ghostedByOther,
  };
}

export interface ChatThemeConfig {
  id: ChatThemeId;
  label: string;
  swatchClass: string;
  canvasClass: string;
  myBubbleClass: string;
  otherBubbleClass: string;
  timestampClass: string;
  isDarkCanvas: boolean;
}

export const CHAT_THEMES: Record<ChatThemeId, ChatThemeConfig> = {
  default: {
    id: 'default',
    label: 'Warm Ivory',
    swatchClass: 'from-amber-100 via-stone-100 to-teal-100',
    canvasClass: 'bg-transparent',
    myBubbleClass: 'bl-accent-btn text-white',
    otherBubbleClass: 'bl-card-inset text-slate-900 dark:text-slate-100',
    timestampClass: 'text-slate-400',
    isDarkCanvas: false,
  },
  ocean: {
    id: 'ocean',
    label: 'Ocean Breeze',
    swatchClass: 'from-sky-400 via-cyan-500 to-blue-600',
    canvasClass:
      'bg-gradient-to-br from-sky-50 via-cyan-50/80 to-blue-100/70 dark:from-sky-950/60 dark:via-cyan-950/50 dark:to-slate-950',
    myBubbleClass: 'bg-gradient-to-br from-sky-600 to-blue-600 text-white shadow-sm',
    otherBubbleClass:
      'bg-white/90 dark:bg-slate-900/85 text-slate-900 dark:text-slate-100 border border-sky-200/70 dark:border-sky-800/40 shadow-xs',
    timestampClass: 'text-sky-700/70 dark:text-sky-300/70',
    isDarkCanvas: false,
  },
  sunset: {
    id: 'sunset',
    label: 'Golden Sunset',
    swatchClass: 'from-rose-400 via-orange-400 to-amber-400',
    canvasClass:
      'bg-gradient-to-br from-rose-50 via-orange-50/80 to-amber-100/60 dark:from-rose-950/55 dark:via-orange-950/45 dark:to-slate-950',
    myBubbleClass: 'bg-gradient-to-br from-rose-500 via-orange-500 to-amber-500 text-white shadow-sm',
    otherBubbleClass:
      'bg-white/90 dark:bg-slate-900/85 text-slate-900 dark:text-slate-100 border border-orange-200/70 dark:border-orange-800/40 shadow-xs',
    timestampClass: 'text-orange-700/70 dark:text-amber-300/70',
    isDarkCanvas: false,
  },
  emerald: {
    id: 'emerald',
    label: 'Matcha Jade',
    swatchClass: 'from-emerald-400 via-teal-500 to-green-600',
    canvasClass:
      'bg-gradient-to-br from-emerald-50 via-teal-50/80 to-lime-50/70 dark:from-emerald-950/55 dark:via-teal-950/45 dark:to-slate-950',
    myBubbleClass: 'bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-sm',
    otherBubbleClass:
      'bg-white/90 dark:bg-slate-900/85 text-slate-900 dark:text-slate-100 border border-emerald-200/70 dark:border-emerald-800/40 shadow-xs',
    timestampClass: 'text-emerald-800/65 dark:text-emerald-300/70',
    isDarkCanvas: false,
  },
  lavender: {
    id: 'lavender',
    label: 'Soft Lilac',
    swatchClass: 'from-violet-400 via-purple-500 to-fuchsia-500',
    canvasClass:
      'bg-gradient-to-br from-violet-50 via-purple-50/80 to-fuchsia-50/70 dark:from-violet-950/55 dark:via-purple-950/45 dark:to-slate-950',
    myBubbleClass: 'bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-sm',
    otherBubbleClass:
      'bg-white/90 dark:bg-slate-900/85 text-slate-900 dark:text-slate-100 border border-violet-200/70 dark:border-violet-800/40 shadow-xs',
    timestampClass: 'text-violet-700/70 dark:text-violet-300/70',
    isDarkCanvas: false,
  },
  midnight: {
    id: 'midnight',
    label: 'Midnight Slate',
    swatchClass: 'from-slate-700 via-indigo-900 to-slate-950',
    canvasClass: 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950',
    myBubbleClass: 'bg-gradient-to-br from-indigo-500 to-sky-500 text-white shadow-sm',
    otherBubbleClass: 'bg-slate-800/90 text-slate-100 border border-white/10 shadow-xs',
    timestampClass: 'text-slate-400',
    isDarkCanvas: true,
  },
};

export const CHAT_THEME_LIST: ChatThemeConfig[] = [
  CHAT_THEMES.default,
  CHAT_THEMES.ocean,
  CHAT_THEMES.sunset,
  CHAT_THEMES.emerald,
  CHAT_THEMES.lavender,
  CHAT_THEMES.midnight,
];

export function sanitizeChatTheme(raw: unknown): ChatThemeId {
  if (
    raw === 'ocean' ||
    raw === 'sunset' ||
    raw === 'emerald' ||
    raw === 'lavender' ||
    raw === 'midnight'
  ) {
    return raw;
  }
  return 'default';
}

export function formatRelativeSocialTime(timestampMs: number, nowMs = Date.now()): string {
  if (!timestampMs || Number.isNaN(timestampMs)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  const d = new Date(timestampMs);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function clampDisplayName(raw: string, fallback = 'Member'): string {
  const clean = raw.trim().replace(/\s+/g, ' ').slice(0, SOCIAL_LIMITS.displayNameMax);
  return clean || fallback;
}

export function buildVideoEmbedOrDirectType(rawUrl: string): { kind: 'direct' | 'invalid'; url: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) return { kind: 'invalid', url: '' };
  if (isSafeMediaUrl(trimmed, 'video')) {
    return { kind: 'direct', url: trimmed };
  }
  return { kind: 'invalid', url: '' };
}

/**
 * Browser helper: downscales and compresses an uploaded image file to a safe
 * JPEG/WebP data URL well within Firestore's document validation limit.
 */
export async function compressImageToDataUrl(
  file: File,
  maxDimension = 1280,
  quality = 0.78,
  maxChars: number = SOCIAL_LIMITS.mediaUrlMax
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not supported on this device.');
    ctx.drawImage(img, 0, 0, width, height);

    let result = canvas.toDataURL('image/webp', quality);
    if (!result.startsWith('data:image/webp;base64,') || result.length > maxChars) {
      result = canvas.toDataURL('image/jpeg', quality);
    }
    const attempts: Array<{ scale: number; q: number }> = [
      { scale: 0.72, q: 0.7 },
      { scale: 0.55, q: 0.62 },
      { scale: 0.4, q: 0.55 },
      { scale: 0.3, q: 0.48 },
    ];
    for (const step of attempts) {
      if (result.length <= maxChars) break;
      const tighterCanvas = document.createElement('canvas');
      const w2 = Math.max(1, Math.round(width * step.scale));
      const h2 = Math.max(1, Math.round(height * step.scale));
      tighterCanvas.width = w2;
      tighterCanvas.height = h2;
      const ctx2 = tighterCanvas.getContext('2d');
      if (ctx2) {
        ctx2.drawImage(img, 0, 0, w2, h2);
        result = tighterCanvas.toDataURL('image/jpeg', step.q);
      }
    }
    return result;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Math.round(bytes)} B`;
}

export function getVideoResolutionLabel(width: number, height: number): string {
  const shortEdge = Math.min(Math.round(width), Math.round(height));
  if (shortEdge >= 2160) return '4K';
  if (shortEdge >= 1440) return '1440p';
  if (shortEdge >= 1080) return '1080p';
  if (shortEdge >= 720) return '720p';
  if (shortEdge >= 480) return '480p';
  if (shortEdge >= 360) return '360p';
  return `${shortEdge}p`;
}

export function validateVideoResolution(
  width: number,
  height: number
): { ok: true; shortEdge: number; label: string } | { ok: false; message: string } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return { ok: true, shortEdge: 0, label: '' };
  }
  const w = Math.round(width);
  const h = Math.round(height);
  const shortEdge = Math.min(w, h);
  return { ok: true, shortEdge, label: getVideoResolutionLabel(w, h) };
}

export async function probeVideoResolution(
  file: File,
  timeoutMs = 5000
): Promise<{ width: number; height: number } | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number } | null>((resolve) => {
      const video = document.createElement('video');
      let settled = false;
      const done = (result: { width: number; height: number } | null) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.onloadedmetadata = null;
        video.onerror = null;
        video.removeAttribute('src');
        video.load();
        resolve(result);
      };
      const timer = window.setTimeout(() => done(null), timeoutMs);
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.onloadedmetadata = () => {
        const width = video.videoWidth || 0;
        const height = video.videoHeight || 0;
        done(width > 0 && height > 0 ? { width, height } : null);
      };
      video.onerror = () => done(null);
      video.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isSafeAudioUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > SOCIAL_LIMITS.audioUrlMax) return false;
  if (LOCAL_AUDIO_MEDIA_RE.test(trimmed)) return true;
  return isSafeHttpsUrl(trimmed);
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function stripFileExtension(filename: string): string {
  const base = (filename || '').replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim();
  return base.slice(0, SOCIAL_LIMITS.audioTitleMax);
}

/**
 * RFC 9110 single byte-range parser supporting:
 *   bytes=START-END, bytes=START-, and suffix bytes=-SUFFIX (critical for MP4 moov tail probes).
 */
export function parseByteRange(
  rangeHeader: string | undefined,
  totalSize: number
): { start: number; end: number } | 'invalid' | null {
  if (!rangeHeader) return null;
  if (!Number.isFinite(totalSize) || totalSize <= 0) return 'invalid';
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
  if (!match) return 'invalid';
  const rawStart = match[1];
  const rawEnd = match[2];
  if (!rawStart && !rawEnd) return 'invalid';

  // Suffix range: bytes=-N requests the last N bytes
  if (!rawStart && rawEnd) {
    const suffix = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return 'invalid';
    const start = Math.max(0, totalSize - suffix);
    return { start, end: totalSize - 1 };
  }

  const start = Number.parseInt(rawStart, 10);
  if (!Number.isFinite(start) || start < 0 || start >= totalSize) return 'invalid';
  if (!rawEnd) {
    return { start, end: totalSize - 1 };
  }
  const end = Number.parseInt(rawEnd, 10);
  if (!Number.isFinite(end) || end < start) return 'invalid';
  return { start, end: Math.min(end, totalSize - 1) };
}

/** Appends #t=0.001 so Safari and mobile Chrome decode and display the first video frame instead of a black box. */
export function appendVideoPreviewFragment(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed || trimmed.includes('#')) return trimmed;
  return `${trimmed}#t=0.001`;
}

export function isLocalSocialMediaUrl(url: string): boolean {
  return (url || '').trim().startsWith('/api/social/media/');
}

export function buildVideoRetrySrc(
  src: string,
  attemptStep: number,
  cacheBustToken = 0
): string {
  const clean = (src || '').trim();
  if (!clean) return '';
  if (attemptStep <= 0) {
    return appendVideoPreviewFragment(clean);
  }
  if (attemptStep === 1) {
    return clean;
  }
  if (isLocalSocialMediaUrl(clean) && cacheBustToken > 0) {
    const sep = clean.includes('?') ? '&' : '?';
    return `${clean}${sep}r=${cacheBustToken}`;
  }
  return clean;
}

export interface VideoPlaybackErrorDiagnosis {
  reason: 'missing' | 'external' | 'format';
  title: string;
  detail: string;
  canRetry: boolean;
}

export function classifyVideoPlaybackError(params: {
  src: string;
  headStatus?: number | null;
  mediaErrorCode?: number | null;
}): VideoPlaybackErrorDiagnosis {
  const clean = (params.src || '').trim();
  if (
    isLocalSocialMediaUrl(clean) &&
    (params.headStatus === 404 || params.headStatus === 410)
  ) {
    return {
      reason: 'missing',
      title: 'Video no longer available',
      detail:
        'This clip came from an earlier server session that has since reset. Upload a new video to share it again.',
      canRetry: false,
    };
  }
  if (isSafeHttpsUrl(clean)) {
    return {
      reason: 'external',
      title: "This video couldn't be played",
      detail:
        'The link may not point directly to an MP4/WebM file, or the format isn’t supported on this browser.',
      canRetry: true,
    };
  }
  if (params.mediaErrorCode === 2) {
    return {
      reason: 'format',
      title: 'Connection interrupted',
      detail:
        'The video stream paused before loading. Tap Retry to resume streaming.',
      canRetry: true,
    };
  }
  return {
    reason: 'format',
    title: "This video couldn't be played",
    detail:
      'Your connection refreshed or this video format isn’t supported on this browser. Tap Retry to reload.',
    canRetry: true,
  };
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

/** Converts a standard YouTube watch/short/share link into a privacy-enhanced embed URL, or null otherwise. */
export function getYouTubeEmbedUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl || !isSafeHttpsUrl(rawUrl)) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v') || '';
      } else if (
        parsed.pathname.startsWith('/shorts/') ||
        parsed.pathname.startsWith('/embed/')
      ) {
        videoId = parsed.pathname.split('/').filter(Boolean)[1] || '';
      }
    }
    if (!YOUTUBE_ID_RE.test(videoId)) return null;
    return `https://www.youtube-nocookie.com/embed/${videoId}`;
  } catch {
    return null;
  }
}

/** Returns true when a post is explicitly a Daylife item with valid photo or video media. */
export function isDaylifePost(
  post: Pick<SocialPost, 'postKind' | 'mediaType' | 'mediaUrl' | 'audioUrl'>
): boolean {
  if (getPostKind(post) !== 'daylife') return false;
  if (post.mediaType === 'image') {
    return isSafeMediaUrl(post.mediaUrl, 'image');
  }
  if (post.mediaType === 'video') {
    return isSafeMediaUrl(post.mediaUrl, 'video');
  }
  return false;
}

/** Returns active (unexpired, within 24 hours) Daylife items sorted newest-first. */
export function extractActiveDaylifePosts(
  posts: ReadonlyArray<SocialPost>,
  nowMs: number = Date.now()
): SocialPost[] {
  return posts
    .filter((post) => isDaylifePost(post) && !isDaylifeExpired(post, nowMs))
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

/** Backward-compatible alias returning active (24h) Daylife items sorted newest-first. */
export function extractDaylifePosts(
  posts: ReadonlyArray<SocialPost>,
  nowMs: number = Date.now()
): SocialPost[] {
  return extractActiveDaylifePosts(posts, nowMs);
}

/** Returns expired (>24h) Daylife items belonging privately to the specified owner for their Archive. */
export function extractArchivedDaylifePosts(
  posts: ReadonlyArray<SocialPost>,
  ownerUid: string,
  nowMs: number = Date.now()
): SocialPost[] {
  if (!ownerUid) return [];
  return posts
    .filter(
      (post) =>
        post.ownerId === ownerUid &&
        isDaylifePost(post) &&
        isDaylifeExpired(post, nowMs)
    )
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

/** Clamps Daylife slide navigation within [0, total - 1], returning -1 if empty. */
export function getNextDaylifeIndex(currentIndex: number, delta: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0) return -1;
  const base = Number.isFinite(currentIndex) ? Math.trunc(currentIndex) : 0;
  const step = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  return Math.min(Math.max(base + step, 0), total - 1);
}

const HTTPS_URL_IN_TEXT_RE = /https:\/\/[^\s<>"'`]+/gi;

function trimTrailingUrlPunctuation(raw: string): string {
  return raw.replace(/[.,!?;:)\]]+$/, '');
}

/** Extracts all unique, valid https:// links from a message string. */
export function extractHttpsUrlsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(HTTPS_URL_IN_TEXT_RE) || [];
  const results: string[] = [];
  const seen = new Set<string>();
  for (const raw of matches) {
    const cleaned = trimTrailingUrlPunctuation(raw);
    if (cleaned && isSafeHttpsUrl(cleaned) && !seen.has(cleaned)) {
      seen.add(cleaned);
      results.push(cleaned);
    }
  }
  return results;
}

/** Splits message text into plain segments and safe clickable https:// links. */
export function splitTextWithLinks(
  text: string
): Array<{ type: 'text' | 'link'; value: string }> {
  if (!text) return [];
  const out: Array<{ type: 'text' | 'link'; value: string }> = [];
  let lastIdx = 0;
  const re = new RegExp(HTTPS_URL_IN_TEXT_RE.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[0];
    const clean = trimTrailingUrlPunctuation(raw);
    if (!isSafeHttpsUrl(clean)) continue;
    if (m.index > lastIdx) {
      out.push({ type: 'text', value: text.slice(lastIdx, m.index) });
    }
    out.push({ type: 'link', value: clean });
    lastIdx = m.index + clean.length;
  }
  if (lastIdx < text.length) {
    out.push({ type: 'text', value: text.slice(lastIdx) });
  }
  return out.length > 0 ? out : [{ type: 'text', value: text }];
}

export interface ChatSharedLinkItem {
  id: string;
  messageId: string;
  url: string;
  host: string;
  ownerId: string;
  createdAtMs: number;
}

/** Partitions conversation messages into Photos/Videos, Files, and Shared Links (newest first). */
export function partitionConversationArtifacts(messages: ReadonlyArray<SocialMessage>): {
  photosAndVideos: SocialMessage[];
  files: SocialMessage[];
  links: ChatSharedLinkItem[];
} {
  const photosAndVideos: SocialMessage[] = [];
  const files: SocialMessage[] = [];
  const links: ChatSharedLinkItem[] = [];

  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (
      (msg.mediaType === 'image' || msg.mediaType === 'video') &&
      isSafeMediaUrl(msg.mediaUrl, msg.mediaType)
    ) {
      photosAndVideos.push(msg);
    } else if (msg.mediaType === 'file' && isSafeMediaUrl(msg.mediaUrl, 'file')) {
      files.push(msg);
    }
    if (msg.text) {
      const urls = extractHttpsUrlsFromText(msg.text);
      urls.forEach((url, idx) => {
        let host = url;
        try {
          host = new URL(url).hostname.replace(/^www\./, '');
        } catch {
          // Keep full url
        }
        links.push({
          id: `${msg.id}:${idx}`,
          messageId: msg.id,
          url,
          host,
          ownerId: msg.ownerId,
          createdAtMs: msg.createdAtMs,
        });
      });
    }
  }

  return { photosAndVideos, files, links };
}

/**
 * Groups Daylife items by author so multiple Daylife posts from the same user
 * appear as one combined card in the strip and play sequentially in the viewer.
 */
export function groupDaylifeByAuthor(
  posts: ReadonlyArray<SocialPost>,
  nowMs: number = Date.now()
): GroupedDaylifeAuthor[] {
  const valid = extractActiveDaylifePosts(posts, nowMs);
  const byAuthor = new Map<string, GroupedDaylifeAuthor>();

  for (const post of valid) {
    const key = post.ownerId || post.id;
    const existing = byAuthor.get(key);
    if (!existing) {
      byAuthor.set(key, {
        authorId: post.ownerId,
        authorName: post.authorName,
        authorUsername: post.authorUsername,
        authorPhotoUrl: post.authorPhotoUrl,
        authorPreset: post.authorPreset,
        latestCreatedAtMs: post.createdAtMs,
        posts: [post],
      });
    } else {
      existing.posts.push(post);
      if (post.createdAtMs > existing.latestCreatedAtMs) {
        existing.latestCreatedAtMs = post.createdAtMs;
        existing.authorName = post.authorName;
        existing.authorUsername = post.authorUsername;
        existing.authorPhotoUrl = post.authorPhotoUrl;
        existing.authorPreset = post.authorPreset;
      }
    }
  }

  return Array.from(byAuthor.values()).sort(
    (a, b) => b.latestCreatedAtMs - a.latestCreatedAtMs
  );
}

/** Flattens grouped Daylife authors into contiguous author slide sequences. */
export function flattenGroupedDaylifePosts(
  groups: ReadonlyArray<GroupedDaylifeAuthor>
): SocialPost[] {
  const flattened: SocialPost[] = [];
  for (const group of groups) {
    flattened.push(...group.posts);
  }
  return flattened;
}

export interface ProfileRelationshipStats {
  friendsCount: number;
  followersCount: number;
  followingCount: number;
  familiarFriendsCount: number;
  familiarFriendIds: string[];
}

/**
 * Computes friends, followers, following, and mutual ("familiar") friends
 * between the signed-in member and a visited profile.
 */
export function computeProfileRelationshipStats(params: {
  myUid: string;
  myFollowingIds: ReadonlySet<string>;
  myFollowerIds: ReadonlySet<string>;
  targetUid: string;
  targetFollowingIds: ReadonlySet<string>;
  targetFollowerIds: ReadonlySet<string>;
}): ProfileRelationshipStats {
  const {
    myUid,
    myFollowingIds,
    myFollowerIds,
    targetUid,
    targetFollowingIds,
    targetFollowerIds,
  } = params;

  let friendsCount = 0;
  const familiarFriendIds: string[] = [];

  targetFollowingIds.forEach((uid) => {
    if (uid === targetUid) return;
    if (targetFollowerIds.has(uid)) {
      friendsCount += 1;
      if (
        uid !== myUid &&
        isMutualFriend(myFollowingIds, myFollowerIds, uid)
      ) {
        familiarFriendIds.push(uid);
      }
    }
  });

  return {
    friendsCount,
    followersCount: targetFollowerIds.size,
    followingCount: targetFollowingIds.size,
    familiarFriendsCount: familiarFriendIds.length,
    familiarFriendIds,
  };
}

export const COMMUNITY_SWIPE_TABS = ['feed', 'wall', 'friends', 'messages'] as const;
export type CommunitySwipeTab = (typeof COMMUNITY_SWIPE_TABS)[number];

/**
 * Determines the next Community tab from a horizontal touch-swipe delta,
 * requiring a clear horizontal intent so vertical scrolling stays unaffected.
 */
export function getCommunitySwipeTarget(
  currentTab: string,
  deltaX: number,
  deltaY: number,
  minDistance = 68
): { target: CommunitySwipeTab; direction: 'next' | 'prev' } | null {
  const currentIdx = COMMUNITY_SWIPE_TABS.indexOf(currentTab as CommunitySwipeTab);
  if (currentIdx === -1) return null;
  if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) return null;
  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);
  if (absX < minDistance || absX <= absY * 1.35) return null;

  if (deltaX < 0) {
    if (currentIdx >= COMMUNITY_SWIPE_TABS.length - 1) return null;
    return { target: COMMUNITY_SWIPE_TABS[currentIdx + 1], direction: 'next' };
  }
  if (currentIdx <= 0) return null;
  return { target: COMMUNITY_SWIPE_TABS[currentIdx - 1], direction: 'prev' };
}

export const GROUP_FORUM_LIMITS = {
  nameMax: 80,
  topicMax: 160,
  minMembers: 2,
  maxMembers: 30,
} as const;

/** Normalizes Group Forum members, keeping the owner first and capping at 30 unique members. */
export function normalizeGroupForumMembers(
  ownerUid: string,
  memberUids: ReadonlyArray<string>
): string[] {
  const cleanOwner = ownerUid.trim();
  const seen = new Set<string>();
  const out: string[] = [];
  if (cleanOwner) {
    seen.add(cleanOwner);
    out.push(cleanOwner);
  }
  for (const raw of memberUids) {
    const uid = raw.trim();
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    out.push(uid);
    if (out.length >= GROUP_FORUM_LIMITS.maxMembers) break;
  }
  return out;
}

export const MAX_MENTIONS_PER_ITEM = 10;

export const SOCIAL_DISPATCH_TAGS: ReadonlyArray<{
  id: SocialDispatchTag;
  label: string;
  badgeText: string;
  tintClass: string;
}> = [
  {
    id: '',
    label: 'General',
    badgeText: 'Dispatch',
    tintClass: 'bg-slate-500/10 text-slate-600 dark:text-slate-300',
  },
  {
    id: 'life',
    label: 'Daily Life',
    badgeText: 'Daily Life',
    tintClass: 'bg-amber-500/14 text-amber-700 dark:text-amber-300',
  },
  {
    id: 'tip',
    label: 'Saver Tip',
    badgeText: 'Saver Tip',
    tintClass: 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300',
  },
  {
    id: 'milestone',
    label: 'Milestone',
    badgeText: 'Milestone',
    tintClass: 'bg-sky-500/14 text-sky-700 dark:text-sky-300',
  },
  {
    id: 'food',
    label: 'Food Spot',
    badgeText: 'Food Spot',
    tintClass: 'bg-rose-500/14 text-rose-700 dark:text-rose-300',
  },
  {
    id: 'music',
    label: 'Music & Vibes',
    badgeText: 'Music Vibes',
    tintClass: 'bg-violet-500/14 text-violet-700 dark:text-violet-300',
  },
];

export function sanitizeDispatchTag(raw: unknown): SocialDispatchTag {
  if (
    raw === 'life' ||
    raw === 'tip' ||
    raw === 'milestone' ||
    raw === 'food' ||
    raw === 'music'
  ) {
    return raw;
  }
  return '';
}

export function getDispatchTagMeta(tag: SocialDispatchTag | undefined) {
  const clean = sanitizeDispatchTag(tag);
  return SOCIAL_DISPATCH_TAGS.find((item) => item.id === clean) || SOCIAL_DISPATCH_TAGS[0];
}

export interface MentionQueryMatch {
  start: number;
  end: number;
  query: string;
}

/**
 * Finds an active @mention trigger right before the caret (ignoring emails like a@b.com).
 */
export function getActiveMentionQuery(
  text: string,
  cursorPos: number = text.length
): MentionQueryMatch | null {
  if (!text) return null;
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const slice = text.slice(0, safeCursor);
  const match = /(?:^|[\s([{"'])@([a-zA-Z0-9._-]{0,30})$/.exec(slice);
  if (!match) return null;
  const query = match[1] || '';
  const start = safeCursor - query.length - 1;
  if (start < 0 || text[start] !== '@') return null;
  return { start, end: safeCursor, query: query.toLowerCase() };
}

/**
 * Replaces the active @mention token with `@handle ` and computes the next caret offset.
 */
export function applyMentionSuggestion(
  text: string,
  range: { start: number; end: number },
  username: string
): { nextText: string; nextCursor: number } {
  const cleanHandle = formatSocialHandle(username);
  if (!cleanHandle) {
    return { nextText: text, nextCursor: range.end };
  }
  const before = text.slice(0, range.start);
  const after = text.slice(range.end);
  const insertion = `@${cleanHandle}${after.startsWith(' ') ? '' : ' '}`;
  const nextText = `${before}${insertion}${after}`;
  const nextCursor = before.length + `@${cleanHandle} `.length;
  return { nextText, nextCursor };
}

const MENTION_TOKEN_RE = /(^|[\s([{"'])@([a-zA-Z0-9._-]{1,30})(?=$|[\s.,!?;:)\]}"'])/g;

/**
 * Extracts unique normalized @handles from plain text, capped at MAX_MENTIONS_PER_ITEM.
 */
export function extractMentionHandlesFromText(text: string): string[] {
  if (!text) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const re = new RegExp(MENTION_TOKEN_RE.source, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const clean = formatSocialHandle(m[2] || '');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
      if (out.length >= MAX_MENTIONS_PER_ITEM) break;
    }
  }
  return out;
}

/**
 * Resolves @handles in text to existing member UIDs (deduped, capped at 10).
 */
export function resolveMentionedUids(
  text: string,
  profiles: ReadonlyArray<Pick<SocialProfile, 'uid' | 'username'>>
): string[] {
  const handles = extractMentionHandlesFromText(text);
  if (handles.length === 0 || profiles.length === 0) return [];
  const handleToUid = new Map<string, string>();
  for (const profile of profiles) {
    const clean = formatSocialHandle(profile.username);
    if (clean && profile.uid && !handleToUid.has(clean)) {
      handleToUid.set(clean, profile.uid);
    }
  }
  const uids: string[] = [];
  const seen = new Set<string>();
  for (const h of handles) {
    const uid = handleToUid.get(h);
    if (uid && !seen.has(uid)) {
      seen.add(uid);
      uids.push(uid);
      if (uids.length >= MAX_MENTIONS_PER_ITEM) break;
    }
  }
  return uids;
}

/**
 * Ranks and filters profiles for @mention autocomplete, prioritizing mutual friends first.
 */
export function filterMentionCandidates(
  profiles: ReadonlyArray<SocialProfile>,
  query: string,
  myUid: string,
  followingIds: ReadonlySet<string> = new Set(),
  followerIds: ReadonlySet<string> = new Set(),
  limitCount = 6
): SocialProfile[] {
  const q = query.trim().toLowerCase().replace(/^@+/, '');
  const eligible = profiles.filter((p) => {
    if (!p.uid || p.uid === myUid) return false;
    const handle = formatSocialHandle(p.username);
    if (!handle) return false;
    if (!q) return true;
    return (
      handle.includes(q) ||
      p.displayName.toLowerCase().includes(q)
    );
  });

  eligible.sort((a, b) => {
    const aFriend = isMutualFriend(followingIds, followerIds, a.uid) ? 2 : followingIds.has(a.uid) || followerIds.has(a.uid) ? 1 : 0;
    const bFriend = isMutualFriend(followingIds, followerIds, b.uid) ? 2 : followingIds.has(b.uid) || followerIds.has(b.uid) ? 1 : 0;
    if (aFriend !== bFriend) return bFriend - aFriend;
    return a.displayName.localeCompare(b.displayName);
  });

  return eligible.slice(0, limitCount);
}

export type RichSocialTextToken =
  | { type: 'text'; value: string }
  | { type: 'link'; value: string }
  | { type: 'mention'; value: string; handle: string };

/**
 * Splits post/comment text into plain text, safe https:// links, and @mention tokens.
 */
export function splitTextWithMentionsAndLinks(text: string): RichSocialTextToken[] {
  if (!text) return [];
  const linkSegments = splitTextWithLinks(text);
  const out: RichSocialTextToken[] = [];

  for (const seg of linkSegments) {
    if (seg.type === 'link') {
      out.push(seg);
      continue;
    }
    const raw = seg.value;
    let lastIdx = 0;
    const re = new RegExp(MENTION_TOKEN_RE.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = re.exec(raw)) !== null) {
      const prefix = m[1] || '';
      const rawHandle = m[2] || '';
      const cleanHandle = formatSocialHandle(rawHandle);
      const atStart = m.index + prefix.length;
      if (!cleanHandle) continue;
      if (atStart > lastIdx) {
        out.push({ type: 'text', value: raw.slice(lastIdx, atStart) });
      }
      out.push({
        type: 'mention',
        value: `@${rawHandle}`,
        handle: cleanHandle,
      });
      lastIdx = atStart + 1 + rawHandle.length;
    }
    if (lastIdx < raw.length) {
      out.push({ type: 'text', value: raw.slice(lastIdx) });
    }
  }

  return out.length > 0 ? out : [{ type: 'text', value: text }];
}

export function formatCompactSocialCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0';
  if (count < 1000) return String(Math.round(count));
  if (count < 10000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return `${Math.round(count / 1000)}K`;
}

export function isFullscreenMobileChatActive(
  subTab: string,
  activeConvId: string | null,
  activeForumId: string | null
): boolean {
  return subTab === 'messages' && Boolean(activeConvId || activeForumId);
}

export function buildChatThreadSyncOnEdit(params: {
  editedMessageId: string;
  editedMediaType: SocialMediaType;
  nextText: string;
  latestMessageId?: string;
  pinnedMessageId?: string;
}): {
  lastMessage?: string;
  pinnedMessageText?: string;
} {
  const preview = truncateForLastMessage(params.nextText, params.editedMediaType);
  const updates: { lastMessage?: string; pinnedMessageText?: string } = {};
  if (params.latestMessageId && params.latestMessageId === params.editedMessageId) {
    updates.lastMessage = preview;
  }
  if (params.pinnedMessageId && params.pinnedMessageId === params.editedMessageId) {
    updates.pinnedMessageText = preview.slice(0, SOCIAL_LIMITS.lastMessageMax);
  }
  return updates;
}

export function buildChatThreadSyncOnDelete(params: {
  deletedMessageId: string;
  pinnedMessageId?: string;
  remainingLatest?: {
    text: string;
    mediaType: SocialMediaType;
    ownerId: string;
    senderName?: string;
  } | null;
}): {
  lastMessage: string;
  lastSenderId?: string;
  lastSenderName?: string;
  pinnedMessageId?: string;
  pinnedMessageText?: string;
  pinnedMessageMediaType?: SocialMediaType;
  pinnedMessageSenderId?: string;
} {
  const updates: {
    lastMessage: string;
    lastSenderId?: string;
    lastSenderName?: string;
    pinnedMessageId?: string;
    pinnedMessageText?: string;
    pinnedMessageMediaType?: SocialMediaType;
    pinnedMessageSenderId?: string;
  } = params.remainingLatest
    ? {
        lastMessage: truncateForLastMessage(
          params.remainingLatest.text,
          params.remainingLatest.mediaType
        ),
        lastSenderId: params.remainingLatest.ownerId,
        ...(params.remainingLatest.senderName !== undefined
          ? { lastSenderName: params.remainingLatest.senderName.slice(0, SOCIAL_LIMITS.displayNameMax) }
          : {}),
      }
    : {
        lastMessage: '',
      };

  if (params.pinnedMessageId && params.pinnedMessageId === params.deletedMessageId) {
    updates.pinnedMessageId = '';
    updates.pinnedMessageText = '';
    updates.pinnedMessageMediaType = 'none';
    updates.pinnedMessageSenderId = '';
  }

  return updates;
}


