import { auth } from './firebase';
import { apiFetch, getFirebaseBearerToken, subscribeDbTopic, type Unsubscribe } from './laptopClient';
import { notifyCircleMessagePush } from './pushNotifications';
import type {
  ChatThemeId,
  GroupForum,
  GroupForumMessage,
  PostComment,
  SocialBoardStyle,
  SocialCollageLayout,
  SocialConversation,
  SocialDispatchTag,
  SocialLocationTag,
  SocialMediaType,
  SocialMessage,
  SocialPost,
  SocialPostKind,
  SocialProfile,
  SocialReportReason,
  UserProfileData,
} from '../types';
import {
  clampDisplayName,
  compressImageToDataUrl,
  DAYLIFE_TTL_MS,
  formatSocialHandle,
  GROUP_FORUM_LIMITS,
  isSafeAudioUrl,
  isSafeCoverPhotoUrl,
  isSafeMediaUrl,
  isSafeSocialPhotoUrl,
  MAX_MENTIONS_PER_ITEM,
  normalizeGroupForumMembers,
  probeVideoResolution,
  sanitizeBoardStyle,
  sanitizeChatTheme,
  sanitizeDispatchTag,
  sanitizeLocationTag,
  sanitizePostKind,
  SOCIAL_LIMITS,
  stripFileExtension,
  truncateForLastMessage,
  validateVideoResolution,
} from '../utils/social';
import {
  formatUploadHttpError,
  normalizeVideoUploadMime,
  SUPPORTED_VIDEO_MIMES,
} from '../utils/videoUpload';
import {
  computePerPhotoCharBudget,
  estimateCollageFirestoreChars,
  MAX_COLLAGE_PHOTOS,
  MAX_COLLAGE_TOTAL_CHARS,
  sanitizeCollageLayout,
} from '../utils/collage';

function normalizeUploadMime(file: File): string {
  const raw = (file.type || '').split(';')[0].trim().toLowerCase();
  if (raw === 'image/jpg') return 'image/jpeg';
  const normalizedVideo = normalizeVideoUploadMime(raw, file.name || '');
  if (normalizedVideo) return normalizedVideo;
  if (raw && raw !== 'application/octet-stream') return raw;
  const lower = (file.name || '').toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.m4v')) return 'video/x-m4v';
  if (lower.endsWith('.3gp') || lower.endsWith('.3g2')) return 'video/3gpp';
  if (lower.endsWith('.mkv')) return 'video/x-matroska';
  if (lower.endsWith('.avi')) return 'video/x-msvideo';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.aac')) return 'audio/aac';
  if (lower.endsWith('.flac')) return 'audio/flac';
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.ppt')) return 'application/vnd.ms-powerpoint';
  if (lower.endsWith('.docx')) return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.pptx')) return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  return '';
}

function safePublicPhoto(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  return isSafeSocialPhotoUrl(trimmed) ? trimmed : '';
}

function safeCoverPhoto(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  return isSafeCoverPhotoUrl(trimmed) ? trimmed : '';
}

// =========================================================================
// SOCIAL PROFILES & FOLLOW GRAPH
// =========================================================================

export async function ensureMySocialProfile(
  _uid: string,
  profile: UserProfileData,
  fallbackDisplayName?: string
): Promise<SocialProfile> {
  const data = await apiFetch<{ profile: SocialProfile }>('/api/db/social/profile/ensure', {
    method: 'POST',
    body: JSON.stringify({ profile, fallbackName: fallbackDisplayName }),
  });
  return data.profile;
}

export async function updateMySocialProfile(
  _uid: string,
  patch: {
    displayName?: string;
    username?: string;
    bio?: string;
    locationTag?: SocialLocationTag;
    photoUrl?: string;
    coverPhotoUrl?: string;
    boardStyle?: SocialBoardStyle;
    avatarPreset?: string;
  }
): Promise<void> {
  const update: Record<string, unknown> = {};
  if (patch.displayName !== undefined) update.displayName = clampDisplayName(patch.displayName);
  if (patch.username !== undefined) update.username = formatSocialHandle(patch.username);
  if (patch.bio !== undefined) update.bio = patch.bio.trim().slice(0, SOCIAL_LIMITS.bioMax);
  if (patch.locationTag !== undefined) update.locationTag = sanitizeLocationTag(patch.locationTag);
  if (patch.photoUrl !== undefined) update.photoUrl = safePublicPhoto(patch.photoUrl);
  if (patch.coverPhotoUrl !== undefined) update.coverPhotoUrl = safeCoverPhoto(patch.coverPhotoUrl);
  if (patch.boardStyle !== undefined) update.boardStyle = sanitizeBoardStyle(patch.boardStyle);
  if (patch.avatarPreset !== undefined) update.avatarPreset = patch.avatarPreset.slice(0, 30);

  await apiFetch('/api/db/social/profile', {
    method: 'PATCH',
    body: JSON.stringify(update),
  });
}

export async function uploadProfilePhotoFile(
  file: File,
  kind: 'avatar' | 'cover'
): Promise<string> {
  const mime = normalizeUploadMime(file);
  const isImage = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
  if (!isImage) {
    throw new Error('Please choose a JPG, PNG, or WebP image.');
  }
  if (file.size <= 0) {
    throw new Error('Selected image file is empty.');
  }

  const maxDim = kind === 'avatar' ? 480 : 1440;
  const maxChars = kind === 'avatar' ? SOCIAL_LIMITS.photoUrlMax : SOCIAL_LIMITS.coverPhotoUrlMax;
  const validator = kind === 'avatar' ? isSafeSocialPhotoUrl : isSafeCoverPhotoUrl;

  if (file.size <= 15 * 1024 * 1024) {
    try {
      const compressed = await compressImageToDataUrl(
        file,
        maxDim,
        kind === 'avatar' ? 0.78 : 0.76,
        maxChars
      );
      if (validator(compressed)) {
        return compressed;
      }
    } catch {
      // Fall through to laptop server upload
    }
  }

  const uploaded = await uploadSocialMediaFile(file);
  if (uploaded.mediaType !== 'image' || !validator(uploaded.mediaUrl)) {
    throw new Error('Could not save that image. Try a smaller JPG or PNG.');
  }
  return uploaded.mediaUrl;
}

export async function listSocialProfiles(maxCount = 60): Promise<SocialProfile[]> {
  const data = await apiFetch<{ profiles: SocialProfile[] }>(
    `/api/db/social/profiles?limit=${encodeURIComponent(String(maxCount))}`
  );
  return (data.profiles || []).sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function fetchProfilesByIds(uids: ReadonlyArray<string>): Promise<SocialProfile[]> {
  const unique = Array.from(new Set(uids.map((id) => id.trim()).filter(Boolean))).slice(0, 40);
  if (unique.length === 0) return [];
  const results = await Promise.allSettled(
    unique.map((uid) =>
      apiFetch<{ profile: SocialProfile | null }>(`/api/db/social/profiles/${encodeURIComponent(uid)}`)
    )
  );
  const profiles: SocialProfile[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled' && res.value.profile) {
      profiles.push(res.value.profile);
    }
  }
  return profiles;
}

export async function fetchProfileSocialCounts(
  uids: ReadonlyArray<string>
): Promise<Record<string, { followersCount: number; followingCount: number }>> {
  const unique = Array.from(new Set(uids.map((id) => id.trim()).filter(Boolean))).slice(0, 30);
  const counts: Record<string, { followersCount: number; followingCount: number }> = {};
  if (unique.length === 0) return counts;

  await Promise.allSettled(
    unique.map(async (uid) => {
      const res = await apiFetch<{ followersCount: number; followingCount: number }>(
        `/api/db/social/follows/${encodeURIComponent(uid)}/counts`
      );
      counts[uid] = {
        followersCount: res.followersCount || 0,
        followingCount: res.followingCount || 0,
      };
    })
  );
  return counts;
}

export async function fetchUserFollowGraph(
  uid: string
): Promise<{ followingIds: Set<string>; followerIds: Set<string> }> {
  if (!uid) return { followingIds: new Set(), followerIds: new Set() };
  try {
    const data = await apiFetch<{
      following: Array<{ uid: string }>;
      followers: Array<{ uid: string }>;
    }>(`/api/db/social/follows?uid=${encodeURIComponent(uid)}`);
    return {
      followingIds: new Set((data.following || []).map((e) => e.uid)),
      followerIds: new Set((data.followers || []).map((e) => e.uid)),
    };
  } catch {
    return { followingIds: new Set(), followerIds: new Set() };
  }
}

export function subscribeFollowEdges(
  uid: string,
  onChange: (edges: { following: Set<string>; followers: Set<string> }) => void
): Unsubscribe {
  if (!uid) {
    onChange({ following: new Set(), followers: new Set() });
    return () => {};
  }
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{
        following: Array<{ uid: string }>;
        followers: Array<{ uid: string }>;
      }>(`/api/db/social/follows?uid=${encodeURIComponent(uid)}`);
      if (cancelled) return;
      onChange({
        following: new Set((data.following || []).map((e) => e.uid)),
        followers: new Set((data.followers || []).map((e) => e.uid)),
      });
    } catch {
      // Ignore transient errors
    }
  };
  void load();
  const unsub = subscribeDbTopic(['social:follows'], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function followUser(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  await apiFetch(`/api/db/social/follows/${encodeURIComponent(targetUid)}`, {
    method: 'POST',
  });
}

export async function unfollowUser(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  await apiFetch(`/api/db/social/follows/${encodeURIComponent(targetUid)}`, {
    method: 'DELETE',
  });
}

export async function declineFriendRequest(myUid: string, requesterUid: string): Promise<void> {
  if (!myUid || !requesterUid || myUid === requesterUid) return;
  await apiFetch(`/api/db/social/followers/${encodeURIComponent(requesterUid)}`, {
    method: 'DELETE',
  });
}

// =========================================================================
// POSTS, DAYLIFE & REELS
// =========================================================================

export function subscribeSocialPosts(onPosts: (posts: SocialPost[]) => void): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ posts: SocialPost[] }>('/api/db/social/posts?limit=80');
      if (!cancelled) onPosts(data.posts || []);
    } catch {
      // Ignore transient errors
    }
  };
  void load();
  const unsub = subscribeDbTopic(['social:posts'], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function fetchLatestSocialPosts(maxCount = 60): Promise<SocialPost[]> {
  const bounded = Math.max(10, Math.min(80, maxCount));
  const data = await apiFetch<{ posts: SocialPost[] }>(
    `/api/db/social/posts?limit=${encodeURIComponent(String(bounded))}`
  );
  return data.posts || [];
}

export function subscribeMyDaylifePosts(
  myUid: string,
  onPosts: (posts: SocialPost[]) => void
): Unsubscribe {
  if (!myUid) {
    onPosts([]);
    return () => {};
  }
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ posts: SocialPost[] }>(
        `/api/db/social/posts?ownerId=${encodeURIComponent(myUid)}&limit=80`
      );
      if (cancelled) return;
      const mapped = (data.posts || [])
        .filter((post) => post.postKind === 'daylife')
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onPosts(mapped);
    } catch {
      // Ignore transient errors
    }
  };
  void load();
  const unsub = subscribeDbTopic(['social:posts'], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function renewDaylifePost(postId: string): Promise<void> {
  if (!postId) return;
  await apiFetch(`/api/db/social/posts/${encodeURIComponent(postId)}/renew`, {
    method: 'POST',
  });
}

// =========================================================================
// MEDIA & FILE UPLOADS (LAPTOP DISK SERVER)
// =========================================================================

export interface UploadSocialMediaOptions {
  onProgress?: (
    percent: number,
    loadedBytes: number,
    totalBytes: number,
    stage?: 'uploading' | 'optimizing'
  ) => void;
  signal?: AbortSignal;
}

class HttpUploadStatusError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function sendXhrUpload(params: {
  url: string;
  headers: Record<string, string>;
  body: Blob | string;
  timeoutMs: number;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    if (params.signal?.aborted) {
      reject(new Error('Upload cancelled.'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('POST', params.url, true);
    xhr.withCredentials = true;
    for (const [k, v] of Object.entries(params.headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.timeout = params.timeoutMs;

    const handleAbort = () => xhr.abort();
    params.signal?.addEventListener('abort', handleAbort, { once: true });
    const cleanup = () => {
      params.signal?.removeEventListener('abort', handleAbort);
    };

    xhr.upload.onprogress = (event) => {
      if (!params.onProgress) return;
      const fallbackTotal = typeof params.body === 'string' ? params.body.length : params.body.size;
      const total = event.lengthComputable && event.total > 0 ? event.total : fallbackTotal;
      params.onProgress(event.loaded, total);
    };

    xhr.onload = () => {
      cleanup();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
      } catch {
        // Leave empty
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed);
      } else {
        const msg = formatUploadHttpError(
          xhr.status,
          typeof parsed.error === 'string' ? parsed.error : undefined,
          'Upload failed. Please try again.'
        );
        reject(new HttpUploadStatusError(xhr.status, msg));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error('Network error during upload. Check your connection and try again.'));
    };

    xhr.ontimeout = () => {
      cleanup();
      reject(new Error('Upload timed out. Please try on a stronger connection.'));
    };

    xhr.onabort = () => {
      cleanup();
      reject(new Error('Upload cancelled.'));
    };

    xhr.send(params.body);
  });
}

async function uploadFileResilient(
  file: Blob,
  mime: string,
  options?: UploadSocialMediaOptions
): Promise<{ url: string; mediaType?: string; sizeBytes?: number }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in with Google to upload.');
  }
  const chunkThreshold = SOCIAL_LIMITS.uploadChunkBytes; // 4 MB
  const isVideoMime = SUPPORTED_VIDEO_MIMES.has(mime);

  const pollVideoJob = async (
    jobId: string
  ): Promise<{ url: string; mediaType?: string; sizeBytes?: number }> => {
    const deadline = Date.now() + 15 * 60 * 1000;
    let transientErrors = 0;
    options?.onProgress?.(99, file.size, file.size, 'optimizing');

    while (Date.now() < deadline) {
      if (options?.signal?.aborted) {
        throw new Error('Upload cancelled.');
      }
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, 1200);
        const onAbort = () => {
          window.clearTimeout(timer);
          reject(new Error('Upload cancelled.'));
        };
        options?.signal?.addEventListener('abort', onAbort, { once: true });
      });

      try {
        const statusToken = await getFirebaseBearerToken();
        const resp = await fetch(`/api/social/upload/status/${encodeURIComponent(jobId)}`, {
          method: 'GET',
          credentials: 'include',
          headers: statusToken ? { Authorization: `Bearer ${statusToken}` } : undefined,
          signal: options?.signal,
        });
        const statusRes = (await resp.json().catch(() => ({}))) as {
          status?: 'processing' | 'ready' | 'failed';
          url?: string;
          mediaType?: string;
          sizeBytes?: number;
          error?: string;
        };
        if (!resp.ok) {
          throw new HttpUploadStatusError(
            resp.status,
            formatUploadHttpError(
              resp.status,
              statusRes.error,
              'Could not check video optimization progress.'
            )
          );
        }

        transientErrors = 0;
        if (statusRes.status === 'ready' && statusRes.url) {
          options?.onProgress?.(100, file.size, file.size, 'uploading');
          return {
            url: statusRes.url,
            mediaType: statusRes.mediaType || 'video',
            sizeBytes: statusRes.sizeBytes ?? file.size,
          };
        }
        if (statusRes.status === 'failed') {
          throw new Error(
            statusRes.error || 'Could not optimize video for web playback. Please try another clip.'
          );
        }
        options?.onProgress?.(99, file.size, file.size, 'optimizing');
      } catch (err) {
        if (options?.signal?.aborted) throw new Error('Upload cancelled.');
        if (
          err instanceof HttpUploadStatusError &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 401 &&
          err.status !== 429
        ) {
          throw err;
        }
        if (
          err instanceof Error &&
          !(err instanceof HttpUploadStatusError) &&
          !err.message.toLowerCase().includes('fetch') &&
          !err.message.toLowerCase().includes('network')
        ) {
          throw err;
        }
        transientErrors += 1;
        if (transientErrors >= 6) {
          throw err instanceof Error
            ? err
            : new Error('Connection lost while optimizing video. Please try again.');
        }
      }
    }
    throw new Error('Video optimization took too long. Please try a shorter clip.');
  };

  // Single-request path for smaller non-video files (<= 4 MB)
  if (!isVideoMime && file.size <= chunkThreshold) {
    const uploadToken = await getFirebaseBearerToken();
    const res = await sendXhrUpload({
      url: '/api/social/upload-media',
      headers: {
        'Content-Type': mime,
        ...(uploadToken ? { Authorization: `Bearer ${uploadToken}` } : {}),
      },
      body: file,
      timeoutMs: 10 * 60 * 1000,
      signal: options?.signal,
      onProgress: (loaded, total) => {
        if (!options?.onProgress) return;
        const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
        options.onProgress(pct, loaded, total, 'uploading');
      },
    });
    if (res.status === 'processing' && typeof res.jobId === 'string' && res.jobId) {
      return pollVideoJob(res.jobId);
    }
    return {
      url: typeof res.url === 'string' ? res.url : '',
      mediaType: typeof res.mediaType === 'string' ? res.mediaType : undefined,
      sizeBytes: typeof res.sizeBytes === 'number' ? res.sizeBytes : file.size,
    };
  }

  // Chunked upload directly to Laptop Database media storage
  const initToken = await getFirebaseBearerToken();
  const initResp = await fetch('/api/social/upload/init', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(initToken ? { Authorization: `Bearer ${initToken}` } : {}),
    },
    body: JSON.stringify({ mimeType: mime, totalSize: file.size }),
    signal: options?.signal,
  });
  const initParsed = (await initResp.json().catch(() => ({}))) as {
    uploadId?: string;
    chunkSize?: number;
    error?: string;
  };
  if (!initResp.ok || !initParsed.uploadId) {
    throw new HttpUploadStatusError(
      initResp.status,
      formatUploadHttpError(initResp.status, initParsed.error, 'Could not start upload.')
    );
  }

  const chunkSize = Math.min(Math.max(initParsed.chunkSize || chunkThreshold, 512 * 1024), chunkThreshold);
  let offset = 0;

  while (offset < file.size) {
    if (options?.signal?.aborted) {
      throw new Error('Upload cancelled.');
    }
    const end = Math.min(offset + chunkSize, file.size);
    const slice = file.slice(offset, end);

    let lastErr: unknown;
    let uploadedChunk = false;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const chunkToken = await getFirebaseBearerToken();
        await sendXhrUpload({
          url: '/api/social/upload/chunk',
          headers: {
            'Content-Type': 'application/octet-stream',
            'x-upload-id': initParsed.uploadId,
            'x-chunk-offset': String(offset),
            ...(chunkToken ? { Authorization: `Bearer ${chunkToken}` } : {}),
          },
          body: slice,
          timeoutMs: 5 * 60 * 1000,
          signal: options?.signal,
          onProgress: (loadedInChunk) => {
            if (!options?.onProgress) return;
            const overall = Math.min(file.size, offset + loadedInChunk);
            const pct = Math.min(99, Math.round((overall / file.size) * 100));
            options.onProgress(pct, overall, file.size, 'uploading');
          },
        });
        uploadedChunk = true;
        break;
      } catch (err) {
        lastErr = err;
        if (options?.signal?.aborted) throw new Error('Upload cancelled.');
        if (
          err instanceof HttpUploadStatusError &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 401 &&
          err.status !== 429
        ) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      }
    }

    if (!uploadedChunk) {
      throw lastErr instanceof Error ? lastErr : new Error('Chunk upload failed.');
    }
    offset = end;
  }

  if (isVideoMime) {
    options?.onProgress?.(99, file.size, file.size, 'optimizing');
  }

  const completeToken = await getFirebaseBearerToken();
  const completeResp = await fetch('/api/social/upload/complete', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(completeToken ? { Authorization: `Bearer ${completeToken}` } : {}),
    },
    body: JSON.stringify({ uploadId: initParsed.uploadId }),
    signal: options?.signal,
  });
  const completeRes = (await completeResp.json().catch(() => ({}))) as {
    status?: 'processing' | 'ready';
    jobId?: string;
    url?: string;
    mediaType?: string;
    sizeBytes?: number;
    error?: string;
  };
  if (!completeResp.ok) {
    throw new HttpUploadStatusError(
      completeResp.status,
      formatUploadHttpError(completeResp.status, completeRes.error, 'Could not finalize upload.')
    );
  }

  if (completeRes.status === 'processing' && completeRes.jobId) {
    return pollVideoJob(completeRes.jobId);
  }
  if (!completeRes.url) {
    throw new HttpUploadStatusError(
      completeResp.status,
      formatUploadHttpError(completeResp.status, completeRes.error, 'Could not finalize upload.')
    );
  }

  options?.onProgress?.(100, file.size, file.size, 'uploading');
  return {
    url: completeRes.url,
    mediaType: completeRes.mediaType,
    sizeBytes: completeRes.sizeBytes ?? file.size,
  };
}

export async function uploadSocialMediaFile(
  file: File,
  options?: UploadSocialMediaOptions
): Promise<{
  mediaType: 'image' | 'video';
  mediaUrl: string;
  sizeBytes?: number;
  resolutionLabel?: string;
}> {
  const mime = normalizeUploadMime(file);
  const isImage = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
  const isVideo = SUPPORTED_VIDEO_MIMES.has(mime);
  if (!isImage && !isVideo) {
    throw new Error(
      'Unsupported format. Please choose JPG, PNG, WebP, MP4, MOV, WebM, M4V, 3GP, MKV, AVI, MPEG, OGV, FLV, TS, or WMV.'
    );
  }
  if (file.size <= 0) {
    throw new Error('Selected file is empty.');
  }

  let resolutionLabel = '';
  if (isVideo) {
    const probed = await probeVideoResolution(file);
    if (probed) {
      const check = validateVideoResolution(probed.width, probed.height);
      if (check.ok) {
        resolutionLabel = check.label;
      }
    }
  }

  if (isImage && file.size <= 15 * 1024 * 1024) {
    try {
      const normalizedFile = file.type ? file : new File([file], file.name || 'photo.jpg', { type: mime });
      const dataUrl = await compressImageToDataUrl(normalizedFile, 1280, 0.78);
      if (isSafeMediaUrl(dataUrl, 'image')) {
        return { mediaType: 'image', mediaUrl: dataUrl, sizeBytes: file.size };
      }
    } catch {
      // Fall through to laptop server upload
    }
  }

  const uploaded = await uploadFileResilient(file, mime, options);
  const resolvedMediaType: 'image' | 'video' =
    uploaded.mediaType === 'video' || isVideo ? 'video' : 'image';
  if (!uploaded.url || !isSafeMediaUrl(uploaded.url, resolvedMediaType)) {
    throw new Error('Media upload failed. Please try again.');
  }
  return {
    mediaType: resolvedMediaType,
    mediaUrl: uploaded.url,
    sizeBytes: uploaded.sizeBytes ?? file.size,
    resolutionLabel,
  };
}

async function recompressDataUrlWithinBudget(
  dataUrl: string,
  maxChars: number
): Promise<string> {
  if (!dataUrl.startsWith('data:image/') || dataUrl.length <= maxChars) {
    return dataUrl;
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = dataUrl;
    });
    const steps: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 960, quality: 0.72 },
      { maxDim: 800, quality: 0.66 },
      { maxDim: 680, quality: 0.6 },
      { maxDim: 560, quality: 0.54 },
      { maxDim: 460, quality: 0.48 },
    ];
    let best = dataUrl;
    for (const step of steps) {
      const scale = Math.min(1, step.maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
      const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.drawImage(img, 0, 0, w, h);
      let candidate = canvas.toDataURL('image/webp', step.quality);
      if (!candidate.startsWith('data:image/webp;base64,') || candidate.length > maxChars) {
        candidate = canvas.toDataURL('image/jpeg', step.quality);
      }
      if (candidate.length < best.length) best = candidate;
      if (best.length <= maxChars) return best;
    }
    return best;
  } catch {
    return dataUrl;
  }
}

export async function uploadCollagePhotoFiles(
  files: ReadonlyArray<File>,
  existingUrls: ReadonlyArray<string> = [],
  options?: {
    onProgress?: (completed: number, total: number) => void;
    signal?: AbortSignal;
    maxPhotos?: number;
  }
): Promise<string[]> {
  const maxPhotos =
    typeof options?.maxPhotos === 'number' && options.maxPhotos > 0
      ? Math.min(options.maxPhotos, MAX_COLLAGE_PHOTOS)
      : MAX_COLLAGE_PHOTOS;
  const remainingSlots = Math.max(0, maxPhotos - existingUrls.length);
  if (remainingSlots === 0) {
    throw new Error(`You can add up to ${maxPhotos} photos at once.`);
  }
  const picked = files.slice(0, remainingSlots);
  if (picked.length === 0) return existingUrls.slice();

  const totalCount = existingUrls.length + picked.length;
  const perPhotoBudget = computePerPhotoCharBudget(totalCount);
  const maxDimension = totalCount >= 6 ? 960 : totalCount >= 3 ? 1080 : 1280;
  const initialQuality = totalCount >= 6 ? 0.72 : 0.76;

  const rebalancedExisting: string[] = [];
  for (const url of existingUrls) {
    if (options?.signal?.aborted) throw new Error('Upload cancelled.');
    rebalancedExisting.push(await recompressDataUrlWithinBudget(url, perPhotoBudget));
  }

  const uploadedUrls: string[] = [];
  for (let i = 0; i < picked.length; i += 1) {
    if (options?.signal?.aborted) throw new Error('Upload cancelled.');
    const file = picked[i];
    const mime = normalizeUploadMime(file);
    const isImage = mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp';
    if (!isImage) {
      throw new Error('Collages support JPG, PNG, and WebP photos.');
    }
    if (file.size <= 0) {
      throw new Error('One of the selected photo files is empty.');
    }

    let photoUrl = '';
    if (file.size <= 15 * 1024 * 1024) {
      try {
        const normalizedFile = file.type
          ? file
          : new File([file], file.name || `photo-${i + 1}.jpg`, { type: mime });
        const compressed = await compressImageToDataUrl(
          normalizedFile,
          maxDimension,
          initialQuality,
          perPhotoBudget
        );
        if (isSafeMediaUrl(compressed, 'image')) {
          photoUrl = compressed;
        }
      } catch {
        // Fall through to laptop server upload
      }
    }

    if (!photoUrl) {
      const uploaded = await uploadFileResilient(file, mime, { signal: options?.signal });
      if (!uploaded.url || !isSafeMediaUrl(uploaded.url, 'image')) {
        throw new Error('Could not upload one of the selected photos. Please try again.');
      }
      photoUrl = uploaded.url;
    }

    uploadedUrls.push(photoUrl);
    options?.onProgress?.(i + 1, picked.length);
  }

  const combined = [...rebalancedExisting, ...uploadedUrls].slice(0, maxPhotos);
  if (estimateCollageFirestoreChars(combined) > MAX_COLLAGE_TOTAL_CHARS) {
    const tightBudget = computePerPhotoCharBudget(combined.length);
    const tightened: string[] = [];
    for (const url of combined) {
      tightened.push(await recompressDataUrlWithinBudget(url, tightBudget));
    }
    return tightened;
  }
  return combined;
}

export async function uploadSocialAudioFile(
  file: File,
  options?: UploadSocialMediaOptions
): Promise<{ audioUrl: string; audioTitle: string; sizeBytes: number }> {
  const mime = normalizeUploadMime(file);
  const allowed = [
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/x-m4a',
    'audio/m4a',
    'audio/wav',
    'audio/x-wav',
    'audio/wave',
    'audio/ogg',
    'audio/aac',
    'audio/flac',
  ];
  if (!allowed.includes(mime)) {
    throw new Error('Unsupported song format. Please choose MP3, M4A, WAV, OGG, AAC, or FLAC.');
  }
  if (file.size <= 0) {
    throw new Error('Selected song file is empty.');
  }

  const uploaded = await uploadFileResilient(file, mime, options);
  if (!uploaded.url || !isSafeAudioUrl(uploaded.url)) {
    throw new Error('Song upload failed. Please try again.');
  }
  return {
    audioUrl: uploaded.url,
    audioTitle: stripFileExtension(file.name) || 'Attached song',
    sizeBytes: uploaded.sizeBytes ?? file.size,
  };
}

export async function createSocialPost(
  author: SocialProfile,
  captionRaw: string,
  mediaType: SocialMediaType,
  mediaUrlRaw: string,
  wallTarget?: { uid: string; displayName: string },
  audio?: { url: string; title?: string },
  extra?: {
    dispatchTag?: SocialDispatchTag;
    mentionedUids?: ReadonlyArray<string>;
    postKind?: SocialPostKind;
    expiresAtMs?: number;
    mediaUrls?: ReadonlyArray<string>;
    collageLayout?: SocialCollageLayout;
  }
): Promise<string> {
  const caption = captionRaw.trim().slice(0, SOCIAL_LIMITS.captionMax);
  const rawCollageUrls =
    mediaType === 'image' && Array.isArray(extra?.mediaUrls)
      ? extra.mediaUrls
          .map((u) => (typeof u === 'string' ? u.trim() : ''))
          .filter((u) => u.length > 0)
          .slice(0, MAX_COLLAGE_PHOTOS)
      : [];
  const isCollage = mediaType === 'image' && rawCollageUrls.length > 1;
  const mediaUrl =
    mediaType === 'none' ? '' : isCollage ? rawCollageUrls[0] : mediaUrlRaw.trim();
  const collageLayout = isCollage ? sanitizeCollageLayout(extra?.collageLayout) : undefined;
  const audioUrl = audio?.url?.trim() || '';
  const audioTitle = (audio?.title || '').trim().slice(0, SOCIAL_LIMITS.audioTitleMax);
  const dispatchTag = sanitizeDispatchTag(extra?.dispatchTag);
  const postKind = sanitizePostKind(extra?.postKind);
  const mentionedUids = Array.isArray(extra?.mentionedUids)
    ? Array.from(new Set(extra.mentionedUids.map((id) => id.trim()).filter(Boolean))).slice(
        0,
        MAX_MENTIONS_PER_ITEM
      )
    : [];

  if (postKind === 'daylife' && mediaType !== 'image' && mediaType !== 'video') {
    throw new Error('Attach a photo or video before sharing to Daylife.');
  }
  if (postKind === 'reel' && mediaType !== 'image' && mediaType !== 'video') {
    throw new Error('Attach a video or photo before sharing a Reel.');
  }
  if (!caption && mediaType === 'none') {
    throw new Error('Write something or attach a photo/video before posting.');
  }
  if (!isSafeMediaUrl(mediaUrl, mediaType)) {
    throw new Error('That media URL is not allowed. Use an uploaded file or a secure https:// link.');
  }
  if (isCollage) {
    for (const u of rawCollageUrls) {
      if (!isSafeMediaUrl(u, 'image')) {
        throw new Error('One of the collage photo URLs is not allowed.');
      }
    }
  }
  if (audioUrl && !isSafeAudioUrl(audioUrl)) {
    throw new Error('That song URL is not allowed. Use an uploaded audio file or a secure https:// link.');
  }

  const postData: Record<string, unknown> = {
    authorName: clampDisplayName(author.displayName),
    authorUsername: formatSocialHandle(author.username),
    authorPhotoUrl: safePublicPhoto(author.photoUrl),
    authorPreset: (author.avatarPreset || 'sky').slice(0, 30),
    caption,
    mediaType,
    mediaUrl,
    postKind,
  };
  if (isCollage) {
    postData.mediaUrls = rawCollageUrls;
    postData.collageLayout = collageLayout;
  }
  if (postKind === 'daylife') {
    postData.expiresAtMs =
      typeof extra?.expiresAtMs === 'number' && Number.isFinite(extra.expiresAtMs) && extra.expiresAtMs > 0
        ? extra.expiresAtMs
        : Date.now() + DAYLIFE_TTL_MS;
  }
  if (dispatchTag) postData.dispatchTag = dispatchTag;
  if (mentionedUids.length > 0) postData.mentionedUids = mentionedUids;
  if (audioUrl) {
    postData.audioUrl = audioUrl;
    if (audioTitle) postData.audioTitle = audioTitle;
  }
  if (postKind !== 'daylife' && wallTarget && wallTarget.uid && wallTarget.uid !== author.uid) {
    postData.wallOwnerId = wallTarget.uid;
    postData.wallOwnerName = clampDisplayName(wallTarget.displayName);
  }

  const res = await apiFetch<{ post: SocialPost }>('/api/db/social/posts', {
    method: 'POST',
    body: JSON.stringify(postData),
  });
  return res.post.id;
}

export async function spreadSocialPost(
  author: SocialProfile,
  originalPost: SocialPost
): Promise<string> {
  const originId = originalPost.spreadFromId || originalPost.id;
  const originName = clampDisplayName(originalPost.spreadFromAuthorName || originalPost.authorName);
  const originUsername = formatSocialHandle(
    originalPost.spreadFromAuthorUsername || originalPost.authorUsername
  );
  const dispatchTag = sanitizeDispatchTag(originalPost.dispatchTag);
  const collageUrls =
    originalPost.mediaType === 'image' && Array.isArray(originalPost.mediaUrls)
      ? originalPost.mediaUrls
          .filter((u) => typeof u === 'string' && isSafeMediaUrl(u, 'image'))
          .slice(0, MAX_COLLAGE_PHOTOS)
      : [];
  const hasCollage = collageUrls.length > 1;
  const mediaUrl =
    originalPost.mediaType === 'none'
      ? ''
      : hasCollage
        ? collageUrls[0]
        : originalPost.mediaUrl;

  if (!originalPost.caption.trim() && originalPost.mediaType === 'none') {
    throw new Error('Cannot spread an empty post.');
  }
  if (!isSafeMediaUrl(mediaUrl, originalPost.mediaType)) {
    throw new Error('This post contains unsupported media and cannot be spread.');
  }

  const postData: Record<string, unknown> = {
    authorName: clampDisplayName(author.displayName),
    authorUsername: formatSocialHandle(author.username),
    authorPhotoUrl: safePublicPhoto(author.photoUrl),
    authorPreset: (author.avatarPreset || 'sky').slice(0, 30),
    caption: originalPost.caption.trim().slice(0, SOCIAL_LIMITS.captionMax),
    mediaType: originalPost.mediaType,
    mediaUrl,
    postKind: 'post',
    spreadFromId: originId,
    spreadFromAuthorName: originName,
    spreadFromAuthorUsername: originUsername,
  };
  if (hasCollage) {
    postData.mediaUrls = collageUrls;
    postData.collageLayout = sanitizeCollageLayout(originalPost.collageLayout);
  }
  if (dispatchTag) postData.dispatchTag = dispatchTag;
  if (originalPost.audioUrl && isSafeAudioUrl(originalPost.audioUrl)) {
    postData.audioUrl = originalPost.audioUrl;
    if (originalPost.audioTitle) {
      postData.audioTitle = originalPost.audioTitle.slice(0, SOCIAL_LIMITS.audioTitleMax);
    }
  }

  const res = await apiFetch<{ post: SocialPost }>('/api/db/social/posts', {
    method: 'POST',
    body: JSON.stringify(postData),
  });
  return res.post.id;
}

export async function submitSocialReport(
  reporterUid: string,
  params: {
    targetType: 'post' | 'user';
    targetId: string;
    targetUserId?: string;
    reason: SocialReportReason;
    details?: string;
  }
): Promise<void> {
  if (!reporterUid || !params.targetId) {
    throw new Error('Missing report details.');
  }
  await apiFetch('/api/db/social/reports', {
    method: 'POST',
    body: JSON.stringify({
      targetType: params.targetType,
      targetId: params.targetId,
      targetUserId: params.targetUserId,
      reason: params.reason,
      details: (params.details || '').trim().slice(0, 500),
    }),
  });
}

export async function deleteSocialPost(postId: string): Promise<void> {
  await apiFetch(`/api/db/social/posts/${encodeURIComponent(postId)}`, {
    method: 'DELETE',
  });
}

export function subscribePostLikes(
  postId: string,
  onChange: (likerIds: Set<string>) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ likes: Array<{ uid: string }> }>(
        `/api/db/social/posts/${encodeURIComponent(postId)}/interactions`
      );
      if (!cancelled) {
        onChange(new Set((data.likes || []).map((l) => l.uid)));
      }
    } catch {
      // Ignore transient errors
    }
  };
  void load();
  const unsub = subscribeDbTopic([`social:post:${postId}`], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function togglePostLike(
  postId: string,
  _myUid: string,
  _currentlyLiked: boolean
): Promise<void> {
  await apiFetch(`/api/db/social/posts/${encodeURIComponent(postId)}/like`, {
    method: 'POST',
  });
}

export async function fetchPostCommentCount(postId: string): Promise<number> {
  if (!postId) return 0;
  try {
    const data = await apiFetch<{ comments: PostComment[] }>(
      `/api/db/social/posts/${encodeURIComponent(postId)}/interactions`
    );
    return (data.comments || []).length;
  } catch {
    return 0;
  }
}

export function subscribePostComments(
  postId: string,
  onComments: (comments: PostComment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ comments: PostComment[] }>(
        `/api/db/social/posts/${encodeURIComponent(postId)}/interactions`
      );
      if (!cancelled) onComments(data.comments || []);
    } catch (err) {
      if (!cancelled && onError) {
        onError(err instanceof Error ? err : new Error('Could not load comments.'));
      }
    }
  };
  void load();
  const unsub = subscribeDbTopic([`social:post:${postId}`], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function addPostComment(
  postId: string,
  _author: SocialProfile,
  textRaw: string,
  options?: { mentionedUids?: ReadonlyArray<string>; replyToName?: string }
): Promise<void> {
  const text = textRaw.trim().slice(0, SOCIAL_LIMITS.commentMax);
  if (!text) return;
  const mentionedUids = Array.isArray(options?.mentionedUids)
    ? Array.from(new Set(options.mentionedUids.map((id) => id.trim()).filter(Boolean))).slice(
        0,
        MAX_MENTIONS_PER_ITEM
      )
    : [];
  const replyToName = (options?.replyToName || '').trim().slice(0, SOCIAL_LIMITS.displayNameMax);

  await apiFetch(`/api/db/social/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({
      text,
      mentionedUids: mentionedUids.length > 0 ? mentionedUids : undefined,
      replyToName: replyToName || undefined,
    }),
  });
}

export async function deletePostComment(postId: string, commentId: string): Promise<void> {
  await apiFetch(
    `/api/db/social/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
    { method: 'DELETE' }
  );
}

// =========================================================================
// DIRECT MESSAGES
// =========================================================================

export function subscribeMyConversations(
  myUid: string,
  onConversations: (conversations: SocialConversation[]) => void
): Unsubscribe {
  if (!myUid) {
    onConversations([]);
    return () => {};
  }
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ conversations: SocialConversation[] }>(
        '/api/db/social/conversations'
      );
      if (!cancelled) onConversations(data.conversations || []);
    } catch {
      // Ignore transient errors
    }
  };
  void load();
  const unsub = subscribeDbTopic(['social:convs'], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function openOrCreateConversation(
  me: SocialProfile,
  other: SocialProfile,
  existingConversations: ReadonlyArray<SocialConversation>
): Promise<SocialConversation> {
  const existing = existingConversations.find(
    (c) =>
      (c.participantA === me.uid && c.participantB === other.uid) ||
      (c.participantB === me.uid && c.participantA === other.uid)
  );
  if (existing) return existing;

  const data = await apiFetch<{ conversation: SocialConversation }>(
    '/api/db/social/conversations/open',
    {
      method: 'POST',
      body: JSON.stringify({ me, otherUid: other.uid, other }),
    }
  );
  return data.conversation;
}

export function subscribeMessages(
  convId: string,
  onMessages: (messages: SocialMessage[]) => void
): Unsubscribe {
  if (!convId) {
    onMessages([]);
    return () => {};
  }
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ messages: SocialMessage[] }>(
        `/api/db/social/conversations/${encodeURIComponent(convId)}/messages`
      );
      if (!cancelled) onMessages(data.messages || []);
    } catch {
      // Ignore transient errors
    }
  };
  void load();
  const unsub = subscribeDbTopic([`dm:${convId}`, 'social:convs'], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function uploadSocialAttachmentFile(
  file: File,
  options?: UploadSocialMediaOptions
): Promise<{ mediaType: 'file'; mediaUrl: string; fileName: string; fileSize: number }> {
  const mime = normalizeUploadMime(file);
  const allowed = [
    'application/pdf',
    'text/plain',
    'text/csv',
    'application/zip',
    'application/x-zip-compressed',
    'application/msword',
    'application/vnd.ms-excel',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ];
  if (!allowed.includes(mime)) {
    throw new Error('Unsupported file type. Choose PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, CSV, or ZIP.');
  }
  if (file.size <= 0) {
    throw new Error('Selected file is empty.');
  }

  const uploaded = await uploadFileResilient(file, mime, options);
  if (!uploaded.url || !isSafeMediaUrl(uploaded.url, 'file')) {
    throw new Error('File upload failed.');
  }
  return {
    mediaType: 'file',
    mediaUrl: uploaded.url,
    fileName: (file.name || 'Attachment').trim().slice(0, SOCIAL_LIMITS.fileNameMax),
    fileSize: uploaded.sizeBytes ?? file.size,
  };
}

export async function sendChatMessage(
  conv: SocialConversation,
  sender: SocialProfile,
  textRaw: string,
  mediaType: SocialMediaType = 'none',
  mediaUrlRaw = '',
  fileMeta?: { fileName?: string; fileSize?: number }
): Promise<void> {
  const text = textRaw.trim().slice(0, SOCIAL_LIMITS.messageMax);
  const mediaUrl = mediaType === 'none' ? '' : mediaUrlRaw.trim();
  if (!text && mediaType === 'none') return;
  if (!isSafeMediaUrl(mediaUrl, mediaType)) {
    throw new Error('Invalid media attachment.');
  }

  await apiFetch(`/api/db/social/conversations/${encodeURIComponent(conv.id)}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      text,
      mediaType,
      mediaUrl,
      fileName:
        mediaType === 'file' && fileMeta?.fileName
          ? fileMeta.fileName.trim().slice(0, SOCIAL_LIMITS.fileNameMax)
          : undefined,
      fileSize:
        mediaType === 'file' && typeof fileMeta?.fileSize === 'number'
          ? Math.round(fileMeta.fileSize)
          : undefined,
    }),
  });

  const recipientUid = sender.uid === conv.participantA ? conv.participantB : conv.participantA;
  if (recipientUid) {
    void notifyCircleMessagePush({
      recipientUids: [recipientUid],
      kind: 'dm',
      senderName: clampDisplayName(sender.displayName),
      previewText: text,
      mediaType,
      fileName: fileMeta?.fileName,
      convId: conv.id,
    });
  }
}

export async function editChatMessage(
  conv: SocialConversation,
  message: SocialMessage,
  nextTextRaw: string
): Promise<void> {
  const nextText = nextTextRaw.trim().slice(0, SOCIAL_LIMITS.messageMax);
  if (!nextText && message.mediaType === 'none') {
    throw new Error('Edited message cannot be empty.');
  }
  await apiFetch(
    `/api/db/social/conversations/${encodeURIComponent(conv.id)}/messages/${encodeURIComponent(message.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ text: nextText }),
    }
  );
}

export async function deleteChatMessage(
  conv: SocialConversation,
  messageId: string
): Promise<void> {
  await apiFetch(
    `/api/db/social/conversations/${encodeURIComponent(conv.id)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' }
  );
}

export async function updateConversationTheme(convId: string, theme: ChatThemeId): Promise<void> {
  await apiFetch(`/api/db/social/conversations/${encodeURIComponent(convId)}/settings`, {
    method: 'PATCH',
    body: JSON.stringify({ chatTheme: sanitizeChatTheme(theme) }),
  });
}

export async function updateConversationNicknames(
  conv: SocialConversation,
  nextNicknames: { nicknameA: string; nicknameB: string }
): Promise<void> {
  await apiFetch(`/api/db/social/conversations/${encodeURIComponent(conv.id)}/settings`, {
    method: 'PATCH',
    body: JSON.stringify({
      nicknameA: nextNicknames.nicknameA.trim().slice(0, SOCIAL_LIMITS.displayNameMax),
      nicknameB: nextNicknames.nicknameB.trim().slice(0, SOCIAL_LIMITS.displayNameMax),
    }),
  });
}

export async function pinConversationMessage(
  convId: string,
  msg: SocialMessage | null
): Promise<void> {
  if (!msg) {
    await apiFetch(`/api/db/social/conversations/${encodeURIComponent(convId)}/settings`, {
      method: 'PATCH',
      body: JSON.stringify({ pinMessage: { id: null } }),
    });
    return;
  }
  const preview =
    msg.text.trim() ||
    (msg.mediaType === 'file' && msg.fileName
      ? msg.fileName
      : truncateForLastMessage('', msg.mediaType));
  await apiFetch(`/api/db/social/conversations/${encodeURIComponent(convId)}/settings`, {
    method: 'PATCH',
    body: JSON.stringify({
      pinMessage: {
        id: msg.id.slice(0, 128),
        text: preview.slice(0, SOCIAL_LIMITS.lastMessageMax),
        mediaType: msg.mediaType,
        senderId: msg.ownerId.slice(0, 128),
      },
    }),
  });
}

export async function toggleConversationGhost(
  conv: SocialConversation,
  myUid: string,
  ghost: boolean
): Promise<void> {
  if (myUid !== conv.participantA && myUid !== conv.participantB) {
    throw new Error('Only conversation participants can change Ghost status.');
  }
  await apiFetch(`/api/db/social/conversations/${encodeURIComponent(conv.id)}/settings`, {
    method: 'PATCH',
    body: JSON.stringify({ ghosted: ghost }),
  });
}

export function subscribeSocialPostActivity(
  watchedPosts: ReadonlyArray<Pick<SocialPost, 'id' | 'caption' | 'ownerId' | 'authorName'>>,
  myUid: string,
  onActivity: (activity: {
    likes: Array<{
      id: string;
      postId: string;
      postOwnerUid: string;
      postOwnerName: string;
      postCaption: string;
      likerUid: string;
      createdAtMs: number;
    }>;
    comments: Array<{
      id: string;
      postId: string;
      postOwnerUid: string;
      postOwnerName: string;
      postCaption: string;
      authorUid: string;
      authorName: string;
      authorUsername?: string;
      authorPhotoUrl?: string;
      authorPreset?: string;
      text: string;
      mentionedUids?: string[];
      createdAtMs: number;
    }>;
  }) => void
): Unsubscribe {
  const watched = watchedPosts.slice(0, 14);
  if (!myUid || watched.length === 0) {
    onActivity({ likes: [], comments: [] });
    return () => {};
  }

  const byId = new Map(watched.map((p) => [p.id, p]));
  const postIds = watched.map((p) => p.id);
  let cancelled = false;

  const load = async () => {
    try {
      const data = await apiFetch<{
        likes: Array<{
          id: string;
          postId: string;
          actorUid: string;
          actorName: string;
          actorPhotoUrl?: string;
          createdAtMs: number;
        }>;
        comments: Array<{
          id: string;
          postId: string;
          actorUid: string;
          actorName: string;
          actorPhotoUrl?: string;
          text: string;
          replyToName?: string;
          createdAtMs: number;
        }>;
      }>('/api/db/social/posts/activity', {
        method: 'POST',
        body: JSON.stringify({ postIds }),
      });
      if (cancelled) return;

      const likes = (data.likes || [])
        .filter((l) => l.actorUid !== myUid)
        .map((l) => {
          const post = byId.get(l.postId);
          return {
            id: l.id,
            postId: l.postId,
            postOwnerUid: post?.ownerId || '',
            postOwnerName: post?.authorName || 'Member',
            postCaption: post?.caption || '',
            likerUid: l.actorUid,
            createdAtMs: l.createdAtMs,
          };
        });

      const comments = (data.comments || [])
        .filter((c) => c.actorUid !== myUid)
        .map((c) => {
          const post = byId.get(c.postId);
          return {
            id: c.id,
            postId: c.postId,
            postOwnerUid: post?.ownerId || '',
            postOwnerName: post?.authorName || 'Member',
            postCaption: post?.caption || '',
            authorUid: c.actorUid,
            authorName: c.actorName,
            authorPhotoUrl: c.actorPhotoUrl,
            text: c.text,
            createdAtMs: c.createdAtMs,
          };
        });

      onActivity({ likes, comments });
    } catch {
      // Ignore transient errors
    }
  };

  void load();
  const unsub = subscribeDbTopic(['social:posts', 'social:post:*'], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

// =========================================================================
// GROUP FORUMS
// =========================================================================

export function subscribeMyGroupForums(
  myUid: string,
  onForums: (forums: GroupForum[]) => void
): Unsubscribe {
  if (!myUid) {
    onForums([]);
    return () => {};
  }
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ forums: GroupForum[] }>('/api/db/social/forums');
      if (!cancelled) onForums(data.forums || []);
    } catch {
      // Ignore transient errors
    }
  };
  void load();
  const unsub = subscribeDbTopic(['social:forums'], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function createGroupForum(
  creator: SocialProfile,
  input: { name: string; topic?: string; memberIds: ReadonlyArray<string> }
): Promise<GroupForum> {
  const name = input.name.trim().slice(0, GROUP_FORUM_LIMITS.nameMax);
  if (!name) {
    throw new Error('Enter a Group Forum name.');
  }
  const topic = (input.topic || '').trim().slice(0, GROUP_FORUM_LIMITS.topicMax);
  const memberIds = normalizeGroupForumMembers(creator.uid, input.memberIds);
  if (memberIds.length < GROUP_FORUM_LIMITS.minMembers) {
    throw new Error('Select at least 1 other member for a Group Forum.');
  }

  const data = await apiFetch<{ forum: GroupForum }>('/api/db/social/forums', {
    method: 'POST',
    body: JSON.stringify({
      name,
      topic,
      memberIds,
      creatorName: clampDisplayName(creator.displayName),
    }),
  });
  return data.forum;
}

export function subscribeGroupForumMessages(
  forumId: string,
  onMessages: (messages: GroupForumMessage[]) => void
): Unsubscribe {
  if (!forumId) {
    onMessages([]);
    return () => {};
  }
  let cancelled = false;
  const load = async () => {
    try {
      const data = await apiFetch<{ messages: GroupForumMessage[] }>(
        `/api/db/social/forums/${encodeURIComponent(forumId)}/messages`
      );
      if (!cancelled) onMessages(data.messages || []);
    } catch {
      // Ignore transient errors
    }
  };
  void load();
  const unsub = subscribeDbTopic([`forum:${forumId}`, 'social:forums'], () => void load(), {
    onReconnect: () => void load(),
  });
  return () => {
    cancelled = true;
    unsub();
  };
}

export async function sendGroupForumMessage(
  forum: GroupForum,
  sender: SocialProfile,
  textRaw: string,
  mediaType: SocialMediaType = 'none',
  mediaUrlRaw = '',
  fileMeta?: { fileName?: string; fileSize?: number }
): Promise<void> {
  const text = textRaw.trim().slice(0, SOCIAL_LIMITS.messageMax);
  const mediaUrl = mediaType === 'none' ? '' : mediaUrlRaw.trim();
  if (!text && mediaType === 'none') return;
  if (!isSafeMediaUrl(mediaUrl, mediaType)) {
    throw new Error('Invalid media attachment.');
  }

  const senderName = clampDisplayName(sender.displayName);
  await apiFetch(`/api/db/social/forums/${encodeURIComponent(forum.id)}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      senderName,
      senderPhotoUrl: safePublicPhoto(sender.photoUrl),
      senderPreset: (sender.avatarPreset || 'sky').slice(0, 30),
      text,
      mediaType,
      mediaUrl,
      fileName:
        mediaType === 'file' && fileMeta?.fileName
          ? fileMeta.fileName.trim().slice(0, SOCIAL_LIMITS.fileNameMax)
          : undefined,
      fileSize:
        mediaType === 'file' && typeof fileMeta?.fileSize === 'number'
          ? Math.round(fileMeta.fileSize)
          : undefined,
    }),
  });

  const recipientUids = forum.memberIds.filter((id) => id && id !== sender.uid);
  if (recipientUids.length > 0) {
    void notifyCircleMessagePush({
      recipientUids,
      kind: 'forum',
      senderName,
      previewText: text,
      mediaType,
      fileName: fileMeta?.fileName,
      forumId: forum.id,
      forumName: forum.name,
    });
  }
}

export async function editGroupForumMessage(
  forum: GroupForum,
  message: GroupForumMessage,
  nextTextRaw: string
): Promise<void> {
  const nextText = nextTextRaw.trim().slice(0, SOCIAL_LIMITS.messageMax);
  if (!nextText && message.mediaType === 'none') {
    throw new Error('Edited message cannot be empty.');
  }
  await apiFetch(
    `/api/db/social/forums/${encodeURIComponent(forum.id)}/messages/${encodeURIComponent(message.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ text: nextText }),
    }
  );
}

export async function deleteGroupForumMessage(
  forum: GroupForum,
  messageId: string
): Promise<void> {
  await apiFetch(
    `/api/db/social/forums/${encodeURIComponent(forum.id)}/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' }
  );
}

export async function updateGroupForumTheme(forumId: string, theme: ChatThemeId): Promise<void> {
  await apiFetch(`/api/db/social/forums/${encodeURIComponent(forumId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ chatTheme: sanitizeChatTheme(theme) }),
  });
}

export async function pinGroupForumMessage(
  forumId: string,
  msg: GroupForumMessage | null
): Promise<void> {
  if (!msg) {
    await apiFetch(`/api/db/social/forums/${encodeURIComponent(forumId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinMessage: { id: null } }),
    });
    return;
  }
  const preview =
    msg.text.trim() ||
    (msg.mediaType === 'file' && msg.fileName
      ? msg.fileName
      : truncateForLastMessage('', msg.mediaType));
  await apiFetch(`/api/db/social/forums/${encodeURIComponent(forumId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      pinMessage: {
        id: msg.id.slice(0, 128),
        text: `${msg.senderName}: ${preview}`.slice(0, SOCIAL_LIMITS.lastMessageMax),
        mediaType: msg.mediaType,
        senderId: msg.ownerId.slice(0, 128),
      },
    }),
  });
}

export async function updateGroupForumDetails(
  forumId: string,
  patch: { name: string; topic?: string }
): Promise<void> {
  const name = patch.name.trim().slice(0, GROUP_FORUM_LIMITS.nameMax);
  if (!name) {
    throw new Error('Group Forum name cannot be empty.');
  }
  const topic = (patch.topic || '').trim().slice(0, GROUP_FORUM_LIMITS.topicMax);
  await apiFetch(`/api/db/social/forums/${encodeURIComponent(forumId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name, topic }),
  });
}

export async function updateGroupForumMembers(
  forum: GroupForum,
  nextMemberIds: ReadonlyArray<string>
): Promise<void> {
  const normalized = normalizeGroupForumMembers(forum.ownerId, nextMemberIds);
  if (normalized.length < GROUP_FORUM_LIMITS.minMembers) {
    throw new Error('A Group Forum needs at least 2 members.');
  }
  await apiFetch(`/api/db/social/forums/${encodeURIComponent(forum.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ memberIds: normalized }),
  });
}

export async function leaveGroupForum(forum: GroupForum, myUid: string): Promise<void> {
  if (forum.ownerId === myUid) {
    throw new Error('Forum creator cannot leave; you can delete this Group Forum instead.');
  }
  const remaining = forum.memberIds.filter((id) => id !== myUid);
  if (remaining.length < GROUP_FORUM_LIMITS.minMembers) {
    throw new Error('At least 2 members must remain in a Group Forum.');
  }
  await apiFetch(`/api/db/social/forums/${encodeURIComponent(forum.id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ leaveSelf: true }),
  });
}

export async function deleteGroupForum(forumId: string): Promise<void> {
  await apiFetch(`/api/db/social/forums/${encodeURIComponent(forumId)}`, {
    method: 'DELETE',
  });
}
