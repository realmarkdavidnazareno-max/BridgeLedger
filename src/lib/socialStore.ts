import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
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
  buildChatThreadSyncOnDelete,
  buildChatThreadSyncOnEdit,
  buildConversationId,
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
  orderConversationParticipants,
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

function toMs(raw: unknown): number {
  if (raw && typeof raw === 'object' && 'toMillis' in raw && typeof raw.toMillis === 'function') {
    return (raw as { toMillis: () => number }).toMillis();
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return Date.now();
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

function mapSocialProfile(id: string, data: Record<string, unknown>): SocialProfile {
  return {
    uid: id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : id,
    displayName: typeof data.displayName === 'string' ? data.displayName : 'Member',
    username: typeof data.username === 'string' ? data.username : '',
    bio: typeof data.bio === 'string' ? data.bio : '',
    photoUrl: typeof data.photoUrl === 'string' ? data.photoUrl : '',
    coverPhotoUrl: typeof data.coverPhotoUrl === 'string' ? data.coverPhotoUrl : '',
    boardStyle: sanitizeBoardStyle(typeof data.boardStyle === 'string' ? data.boardStyle : undefined),
    avatarPreset: typeof data.avatarPreset === 'string' ? data.avatarPreset : 'sky',
    locationTag: sanitizeLocationTag(typeof data.locationTag === 'string' ? data.locationTag : ''),
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

function normalizeMentionedUidsField(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const clean = raw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0 && item.length <= 128)
    .slice(0, MAX_MENTIONS_PER_ITEM);
  return clean.length > 0 ? clean : undefined;
}

function normalizeMediaUrlsField(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const clean = raw
    .filter((item): item is string => typeof item === 'string' && isSafeMediaUrl(item.trim(), 'image'))
    .map((item) => item.trim())
    .slice(0, MAX_COLLAGE_PHOTOS);
  return clean.length > 1 ? clean : undefined;
}

function mapSocialPost(id: string, data: Record<string, unknown>): SocialPost {
  const mediaType: SocialMediaType =
    data.mediaType === 'image' || data.mediaType === 'video' ? data.mediaType : 'none';
  const mediaUrls = mediaType === 'image' ? normalizeMediaUrlsField(data.mediaUrls) : undefined;
  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    authorName: typeof data.authorName === 'string' ? data.authorName : 'Member',
    authorUsername: typeof data.authorUsername === 'string' ? data.authorUsername : '',
    authorPhotoUrl: typeof data.authorPhotoUrl === 'string' ? data.authorPhotoUrl : '',
    authorPreset: typeof data.authorPreset === 'string' ? data.authorPreset : 'sky',
    caption: typeof data.caption === 'string' ? data.caption : '',
    mediaType,
    mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : '',
    mediaUrls,
    collageLayout: mediaUrls ? sanitizeCollageLayout(data.collageLayout) : undefined,
    audioUrl: typeof data.audioUrl === 'string' && data.audioUrl ? data.audioUrl : undefined,
    audioTitle: typeof data.audioTitle === 'string' && data.audioTitle ? data.audioTitle : undefined,
    dispatchTag: sanitizeDispatchTag(data.dispatchTag),
    postKind: sanitizePostKind(data.postKind),
    expiresAtMs:
      typeof data.expiresAtMs === 'number' && Number.isFinite(data.expiresAtMs)
        ? data.expiresAtMs
        : undefined,
    mentionedUids: normalizeMentionedUidsField(data.mentionedUids),
    wallOwnerId: typeof data.wallOwnerId === 'string' ? data.wallOwnerId : undefined,
    wallOwnerName: typeof data.wallOwnerName === 'string' ? data.wallOwnerName : undefined,
    spreadFromId: typeof data.spreadFromId === 'string' ? data.spreadFromId : undefined,
    spreadFromAuthorName:
      typeof data.spreadFromAuthorName === 'string' ? data.spreadFromAuthorName : undefined,
    spreadFromAuthorUsername:
      typeof data.spreadFromAuthorUsername === 'string' ? data.spreadFromAuthorUsername : undefined,
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

function mapPostComment(id: string, data: Record<string, unknown>): PostComment {
  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    authorName: typeof data.authorName === 'string' ? data.authorName : 'Member',
    authorUsername: typeof data.authorUsername === 'string' ? data.authorUsername : '',
    authorPhotoUrl: typeof data.authorPhotoUrl === 'string' ? data.authorPhotoUrl : '',
    authorPreset: typeof data.authorPreset === 'string' ? data.authorPreset : 'sky',
    text: typeof data.text === 'string' ? data.text : '',
    mentionedUids: normalizeMentionedUidsField(data.mentionedUids),
    replyToName:
      typeof data.replyToName === 'string' && data.replyToName.trim()
        ? data.replyToName.trim()
        : undefined,
    createdAtMs: toMs(data.createdAt),
  };
}

function mapConversation(id: string, data: Record<string, unknown>): SocialConversation {
  const pinnedMediaRaw = data.pinnedMessageMediaType;
  const pinnedMessageMediaType: SocialMediaType =
    pinnedMediaRaw === 'image' ||
    pinnedMediaRaw === 'video' ||
    pinnedMediaRaw === 'file' ||
    pinnedMediaRaw === 'sticker'
      ? pinnedMediaRaw
      : 'none';
  return {
    id,
    participantA: typeof data.participantA === 'string' ? data.participantA : '',
    participantB: typeof data.participantB === 'string' ? data.participantB : '',
    participantAName: typeof data.participantAName === 'string' ? data.participantAName : 'Member',
    participantBName: typeof data.participantBName === 'string' ? data.participantBName : 'Member',
    participantAPhoto: typeof data.participantAPhoto === 'string' ? data.participantAPhoto : '',
    participantBPhoto: typeof data.participantBPhoto === 'string' ? data.participantBPhoto : '',
    participantAPreset: typeof data.participantAPreset === 'string' ? data.participantAPreset : 'sky',
    participantBPreset: typeof data.participantBPreset === 'string' ? data.participantBPreset : 'sky',
    nicknameA: typeof data.nicknameA === 'string' ? data.nicknameA : undefined,
    nicknameB: typeof data.nicknameB === 'string' ? data.nicknameB : undefined,
    chatTheme: sanitizeChatTheme(data.chatTheme),
    pinnedMessageId: typeof data.pinnedMessageId === 'string' && data.pinnedMessageId ? data.pinnedMessageId : undefined,
    pinnedMessageText: typeof data.pinnedMessageText === 'string' ? data.pinnedMessageText : undefined,
    pinnedMessageMediaType,
    pinnedMessageSenderId: typeof data.pinnedMessageSenderId === 'string' ? data.pinnedMessageSenderId : undefined,
    ghostedByA: data.ghostedByA === true,
    ghostedByB: data.ghostedByB === true,
    lastMessage: typeof data.lastMessage === 'string' ? data.lastMessage : '',
    lastSenderId: typeof data.lastSenderId === 'string' ? data.lastSenderId : '',
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

function mapMessage(id: string, data: Record<string, unknown>): SocialMessage {
  const mediaType: SocialMediaType =
    data.mediaType === 'image' ||
    data.mediaType === 'video' ||
    data.mediaType === 'file' ||
    data.mediaType === 'sticker'
      ? data.mediaType
      : 'none';
  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    text: typeof data.text === 'string' ? data.text : '',
    mediaType,
    mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : '',
    fileName: typeof data.fileName === 'string' && data.fileName ? data.fileName : undefined,
    fileSize: typeof data.fileSize === 'number' && Number.isFinite(data.fileSize) ? data.fileSize : undefined,
    isEdited: data.isEdited === true,
    editedAtMs:
      typeof data.editedAtMs === 'number' && Number.isFinite(data.editedAtMs)
        ? data.editedAtMs
        : undefined,
    createdAtMs: toMs(data.createdAt),
  };
}

function mapGroupForum(id: string, data: Record<string, unknown>): GroupForum {
  const pinnedMediaRaw = data.pinnedMessageMediaType;
  const pinnedMessageMediaType: SocialMediaType =
    pinnedMediaRaw === 'image' ||
    pinnedMediaRaw === 'video' ||
    pinnedMediaRaw === 'file' ||
    pinnedMediaRaw === 'sticker'
      ? pinnedMediaRaw
      : 'none';
  const rawMembers = Array.isArray(data.memberIds) ? data.memberIds : [];
  const memberIds = rawMembers.filter((m): m is string => typeof m === 'string' && m.length > 0);
  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    name: typeof data.name === 'string' ? data.name : 'Group Forum',
    topic: typeof data.topic === 'string' ? data.topic : undefined,
    memberIds,
    chatTheme: sanitizeChatTheme(data.chatTheme),
    pinnedMessageId:
      typeof data.pinnedMessageId === 'string' && data.pinnedMessageId
        ? data.pinnedMessageId
        : undefined,
    pinnedMessageText: typeof data.pinnedMessageText === 'string' ? data.pinnedMessageText : undefined,
    pinnedMessageMediaType,
    pinnedMessageSenderId:
      typeof data.pinnedMessageSenderId === 'string' ? data.pinnedMessageSenderId : undefined,
    lastMessage: typeof data.lastMessage === 'string' ? data.lastMessage : '',
    lastSenderId: typeof data.lastSenderId === 'string' ? data.lastSenderId : '',
    lastSenderName: typeof data.lastSenderName === 'string' ? data.lastSenderName : undefined,
    createdAtMs: toMs(data.createdAt),
    updatedAtMs: toMs(data.updatedAt),
  };
}

function mapGroupForumMessage(id: string, data: Record<string, unknown>): GroupForumMessage {
  const mediaType: SocialMediaType =
    data.mediaType === 'image' ||
    data.mediaType === 'video' ||
    data.mediaType === 'file' ||
    data.mediaType === 'sticker'
      ? data.mediaType
      : 'none';
  return {
    id,
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : '',
    senderName: typeof data.senderName === 'string' ? data.senderName : 'Member',
    senderPhotoUrl: typeof data.senderPhotoUrl === 'string' ? data.senderPhotoUrl : '',
    senderPreset: typeof data.senderPreset === 'string' ? data.senderPreset : 'sky',
    text: typeof data.text === 'string' ? data.text : '',
    mediaType,
    mediaUrl: typeof data.mediaUrl === 'string' ? data.mediaUrl : '',
    fileName: typeof data.fileName === 'string' && data.fileName ? data.fileName : undefined,
    fileSize: typeof data.fileSize === 'number' && Number.isFinite(data.fileSize) ? data.fileSize : undefined,
    isEdited: data.isEdited === true,
    editedAtMs:
      typeof data.editedAtMs === 'number' && Number.isFinite(data.editedAtMs)
        ? data.editedAtMs
        : undefined,
    createdAtMs: toMs(data.createdAt),
  };
}

export async function ensureMySocialProfile(
  uid: string,
  profile: UserProfileData,
  fallbackDisplayName?: string
): Promise<SocialProfile> {
  const path = `socialProfiles/${uid}`;
  const ref = doc(db, 'socialProfiles', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return mapSocialProfile(snap.id, snap.data() as Record<string, unknown>);
    }
    const displayName = clampDisplayName(profile.displayName || fallbackDisplayName || 'Member');
    const handleSeed = profile.username || displayName || `user_${uid.slice(0, 6)}`;
    const username = formatSocialHandle(handleSeed) || `user${uid.slice(0, 6).toLowerCase()}`;
    const photoUrl = safePublicPhoto(profile.photoUrl);
    const payload = {
      ownerId: uid,
      displayName,
      username,
      bio: '',
      photoUrl,
      avatarPreset: (profile.avatarPreset || 'sky').slice(0, 30),
      locationTag: '' as SocialLocationTag,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    const now = Date.now();
    return {
      uid,
      ownerId: uid,
      displayName,
      username,
      bio: '',
      photoUrl,
      avatarPreset: payload.avatarPreset,
      locationTag: '',
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateMySocialProfile(
  uid: string,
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
  const path = `socialProfiles/${uid}`;
  const ref = doc(db, 'socialProfiles', uid);
  try {
    const update: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (patch.displayName !== undefined) {
      update.displayName = clampDisplayName(patch.displayName);
    }
    if (patch.username !== undefined) {
      update.username = formatSocialHandle(patch.username);
    }
    if (patch.bio !== undefined) {
      update.bio = patch.bio.trim().slice(0, SOCIAL_LIMITS.bioMax);
    }
    if (patch.locationTag !== undefined) {
      update.locationTag = sanitizeLocationTag(patch.locationTag);
    }
    if (patch.photoUrl !== undefined) {
      update.photoUrl = safePublicPhoto(patch.photoUrl);
    }
    if (patch.coverPhotoUrl !== undefined) {
      update.coverPhotoUrl = safeCoverPhoto(patch.coverPhotoUrl);
    }
    if (patch.boardStyle !== undefined) {
      update.boardStyle = sanitizeBoardStyle(patch.boardStyle);
    }
    if (patch.avatarPreset !== undefined) {
      update.avatarPreset = patch.avatarPreset.slice(0, 30);
    }
    await updateDoc(ref, update);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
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
      const compressed = await compressImageToDataUrl(file, maxDim, kind === 'avatar' ? 0.78 : 0.76, maxChars);
      if (validator(compressed)) {
        return compressed;
      }
    } catch {
      // Fall through to authenticated server upload
    }
  }

  const uploaded = await uploadSocialMediaFile(file);
  if (uploaded.mediaType !== 'image' || !validator(uploaded.mediaUrl)) {
    throw new Error('Could not save that image. Try a smaller JPG or PNG.');
  }
  return uploaded.mediaUrl;
}

export async function listSocialProfiles(maxCount = 60): Promise<SocialProfile[]> {
  const path = 'socialProfiles';
  try {
    const q = query(collection(db, 'socialProfiles'), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSocialProfile(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchProfilesByIds(uids: ReadonlyArray<string>): Promise<SocialProfile[]> {
  const unique = Array.from(new Set(uids.map((id) => id.trim()).filter(Boolean))).slice(0, 40);
  if (unique.length === 0) return [];
  const results = await Promise.allSettled(
    unique.map((uid) => getDoc(doc(db, 'socialProfiles', uid)))
  );
  const profiles: SocialProfile[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled' && res.value.exists()) {
      profiles.push(mapSocialProfile(res.value.id, res.value.data() as Record<string, unknown>));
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
      const [followersSnap, followingSnap] = await Promise.all([
        getCountFromServer(collection(db, 'socialProfiles', uid, 'followers')),
        getCountFromServer(collection(db, 'socialProfiles', uid, 'following')),
      ]);
      counts[uid] = {
        followersCount: followersSnap.data().count || 0,
        followingCount: followingSnap.data().count || 0,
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
    const [followingSnap, followersSnap] = await Promise.all([
      getDocs(query(collection(db, 'socialProfiles', uid, 'following'), limit(150))),
      getDocs(query(collection(db, 'socialProfiles', uid, 'followers'), limit(150))),
    ]);
    const followingIds = new Set<string>();
    const followerIds = new Set<string>();
    followingSnap.forEach((d) => followingIds.add(d.id));
    followersSnap.forEach((d) => followerIds.add(d.id));
    return { followingIds, followerIds };
  } catch {
    return { followingIds: new Set(), followerIds: new Set() };
  }
}

export function subscribeFollowEdges(
  uid: string,
  onChange: (edges: { following: Set<string>; followers: Set<string> }) => void
): Unsubscribe {
  const following = new Set<string>();
  const followers = new Set<string>();
  const emit = () => {
    onChange({
      following: new Set(following),
      followers: new Set(followers),
    });
  };

  const unsubFollowing = onSnapshot(
    query(collection(db, 'socialProfiles', uid, 'following'), limit(150)),
    (snap) => {
      following.clear();
      snap.forEach((d) => following.add(d.id));
      emit();
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `socialProfiles/${uid}/following`);
    }
  );

  const unsubFollowers = onSnapshot(
    query(collection(db, 'socialProfiles', uid, 'followers'), limit(150)),
    (snap) => {
      followers.clear();
      snap.forEach((d) => followers.add(d.id));
      emit();
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `socialProfiles/${uid}/followers`);
    }
  );

  return () => {
    unsubFollowing();
    unsubFollowers();
  };
}

export async function followUser(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  const batch = writeBatch(db);
  batch.set(doc(db, 'socialProfiles', myUid, 'following', targetUid), {
    ownerId: myUid,
    targetUserId: targetUid,
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, 'socialProfiles', targetUid, 'followers', myUid), {
    ownerId: myUid,
    targetUserId: targetUid,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `socialProfiles/${myUid}/following/${targetUid}`);
  }
}

export async function unfollowUser(myUid: string, targetUid: string): Promise<void> {
  if (!myUid || !targetUid || myUid === targetUid) return;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'socialProfiles', myUid, 'following', targetUid));
  batch.delete(doc(db, 'socialProfiles', targetUid, 'followers', myUid));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `socialProfiles/${myUid}/following/${targetUid}`);
  }
}

export async function declineFriendRequest(myUid: string, requesterUid: string): Promise<void> {
  if (!myUid || !requesterUid || myUid === requesterUid) return;
  const batch = writeBatch(db);
  batch.delete(doc(db, 'socialProfiles', myUid, 'followers', requesterUid));
  batch.delete(doc(db, 'socialProfiles', requesterUid, 'following', myUid));
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `socialProfiles/${myUid}/followers/${requesterUid}`);
  }
}

export function subscribeSocialPosts(onPosts: (posts: SocialPost[]) => void): Unsubscribe {
  const q = query(
    collection(db, 'socialPosts'),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      onPosts(snap.docs.map((d) => mapSocialPost(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'socialPosts');
    }
  );
}

/**
 * Subscribes to the signed-in user's own Daylife posts so expired (>24h) Daylife items
 * remain privately available in their Board Archive even after newer global posts arrive.
 */
export function subscribeMyDaylifePosts(
  myUid: string,
  onPosts: (posts: SocialPost[]) => void
): Unsubscribe {
  if (!myUid) {
    onPosts([]);
    return () => {};
  }
  const q = query(
    collection(db, 'socialPosts'),
    where('ownerId', '==', myUid),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const mapped = snap.docs
        .map((d) => mapSocialPost(d.id, d.data() as Record<string, unknown>))
        .filter((post) => post.postKind === 'daylife')
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onPosts(mapped);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `socialPosts?ownerId=${myUid}`);
    }
  );
}

export async function renewDaylifePost(postId: string): Promise<void> {
  if (!postId) return;
  try {
    await updateDoc(doc(db, 'socialPosts', postId), {
      expiresAtMs: Date.now() + DAYLIFE_TTL_MS,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `socialPosts/${postId}`);
  }
}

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

  const runWithTokenRetry = async <T>(fn: (token: string) => Promise<T>): Promise<T> => {
    let token = await currentUser.getIdToken(false);
    try {
      return await fn(token);
    } catch (err) {
      if (err instanceof HttpUploadStatusError && err.status === 401) {
        token = await currentUser.getIdToken(true);
        return await fn(token);
      }
      throw err;
    }
  };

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
        const statusRes = await runWithTokenRetry(async (token) => {
          const resp = await fetch(`/api/social/upload/status/${encodeURIComponent(jobId)}`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${token}` },
            signal: options?.signal,
          });
          const parsed = (await resp.json().catch(() => ({}))) as {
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
                parsed.error,
                'Could not check video optimization progress.'
              )
            );
          }
          return parsed;
        });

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
        if (err instanceof HttpUploadStatusError && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 429) {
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

  // Single-request path for smaller non-video files (<= 4 MB); ALL videos use chunked upload for proxy safety
  if (!isVideoMime && file.size <= chunkThreshold) {
    const res = await runWithTokenRetry((token) =>
      sendXhrUpload({
        url: '/api/social/upload-media',
        headers: {
          'Content-Type': mime,
          Authorization: `Bearer ${token}`,
        },
        body: file,
        timeoutMs: 10 * 60 * 1000,
        signal: options?.signal,
        onProgress: (loaded, total) => {
          if (!options?.onProgress) return;
          const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
          options.onProgress(pct, loaded, total, 'uploading');
        },
      })
    );
    if (res.status === 'processing' && typeof res.jobId === 'string' && res.jobId) {
      return pollVideoJob(res.jobId);
    }
    return {
      url: typeof res.url === 'string' ? res.url : '',
      mediaType: typeof res.mediaType === 'string' ? res.mediaType : undefined,
      sizeBytes: typeof res.sizeBytes === 'number' ? res.sizeBytes : file.size,
    };
  }

  // Unlimited MB chunked upload path (4 MB chunks stay safely below Cloud Run 32 MB proxy cap)
  const initRes = await runWithTokenRetry(async (token) => {
    const resp = await fetch('/api/social/upload/init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ mimeType: mime, totalSize: file.size }),
      signal: options?.signal,
    });
    const parsed = (await resp.json().catch(() => ({}))) as {
      uploadId?: string;
      chunkSize?: number;
      error?: string;
    };
    if (!resp.ok || !parsed.uploadId) {
      throw new HttpUploadStatusError(
        resp.status,
        formatUploadHttpError(resp.status, parsed.error, 'Could not start upload.')
      );
    }
    return { uploadId: parsed.uploadId, chunkSize: parsed.chunkSize || chunkThreshold };
  });

  const chunkSize = Math.min(Math.max(initRes.chunkSize, 512 * 1024), chunkThreshold);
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
        await runWithTokenRetry((token) =>
          sendXhrUpload({
            url: '/api/social/upload/chunk',
            headers: {
              'Content-Type': 'application/octet-stream',
              Authorization: `Bearer ${token}`,
              'x-upload-id': initRes.uploadId,
              'x-chunk-offset': String(offset),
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
          })
        );
        uploadedChunk = true;
        break;
      } catch (err) {
        lastErr = err;
        if (options?.signal?.aborted) throw new Error('Upload cancelled.');
        if (err instanceof HttpUploadStatusError && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 429) {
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

  const completeRes = await runWithTokenRetry(async (token) => {
    const resp = await fetch('/api/social/upload/complete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ uploadId: initRes.uploadId }),
      signal: options?.signal,
    });
    const parsed = (await resp.json().catch(() => ({}))) as {
      status?: 'processing' | 'ready';
      jobId?: string;
      url?: string;
      mediaType?: string;
      sizeBytes?: number;
      error?: string;
    };
    if (!resp.ok) {
      throw new HttpUploadStatusError(
        resp.status,
        formatUploadHttpError(resp.status, parsed.error, 'Could not finalize upload.')
      );
    }
    if (parsed.status === 'processing' && parsed.jobId) {
      return parsed;
    }
    if (!parsed.url) {
      throw new HttpUploadStatusError(
        resp.status,
        formatUploadHttpError(resp.status, parsed.error, 'Could not finalize upload.')
      );
    }
    return parsed;
  });

  if (completeRes.status === 'processing' && completeRes.jobId) {
    return pollVideoJob(completeRes.jobId);
  }

  options?.onProgress?.(100, file.size, file.size, 'uploading');
  return {
    url: completeRes.url || '',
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

  // Prefer lightweight compressed data URL for normal photos (<= 15 MB); stream larger files via chunked server upload
  if (isImage && file.size <= 15 * 1024 * 1024) {
    try {
      const normalizedFile = file.type ? file : new File([file], file.name || 'photo.jpg', { type: mime });
      const dataUrl = await compressImageToDataUrl(normalizedFile, 1280, 0.78);
      if (isSafeMediaUrl(dataUrl, 'image')) {
        return { mediaType: 'image', mediaUrl: dataUrl, sizeBytes: file.size };
      }
    } catch {
      // Fall through to server upload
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
      if (candidate.length < best.length) {
        best = candidate;
      }
      if (best.length <= maxChars) {
        return best;
      }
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
  }
): Promise<string[]> {
  const remainingSlots = Math.max(0, MAX_COLLAGE_PHOTOS - existingUrls.length);
  if (remainingSlots === 0) {
    throw new Error(`You can add up to ${MAX_COLLAGE_PHOTOS} photos in one collage.`);
  }
  const picked = files.slice(0, remainingSlots);
  if (picked.length === 0) return existingUrls.slice();

  const totalCount = existingUrls.length + picked.length;
  const perPhotoBudget = computePerPhotoCharBudget(totalCount);
  const maxDimension = totalCount >= 6 ? 960 : totalCount >= 3 ? 1080 : 1280;
  const initialQuality = totalCount >= 6 ? 0.72 : 0.76;

  // Rebalance existing data URLs if user started with 1 large photo and expanded into a multi-photo collage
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
        // Fall through to server upload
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

  const combined = [...rebalancedExisting, ...uploadedUrls].slice(0, MAX_COLLAGE_PHOTOS);
  // Final safety guard to keep combined Firestore document well below 1 MiB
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
    mediaType === 'none' ? '' : (isCollage ? rawCollageUrls[0] : mediaUrlRaw.trim());
  const collageLayout = isCollage ? sanitizeCollageLayout(extra?.collageLayout) : undefined;
  const audioUrl = audio?.url?.trim() || '';
  const audioTitle = (audio?.title || '').trim().slice(0, SOCIAL_LIMITS.audioTitleMax);
  const dispatchTag = sanitizeDispatchTag(extra?.dispatchTag);
  const postKind = sanitizePostKind(extra?.postKind);
  const mentionedUids = Array.isArray(extra?.mentionedUids)
    ? Array.from(new Set(extra.mentionedUids.map((id) => id.trim()).filter(Boolean))).slice(0, MAX_MENTIONS_PER_ITEM)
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

  const ref = doc(collection(db, 'socialPosts'));
  const postData: Record<string, unknown> = {
    ownerId: author.uid,
    authorName: clampDisplayName(author.displayName),
    authorUsername: formatSocialHandle(author.username),
    authorPhotoUrl: safePublicPhoto(author.photoUrl),
    authorPreset: (author.avatarPreset || 'sky').slice(0, 30),
    caption,
    mediaType,
    mediaUrl,
    postKind,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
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
  if (dispatchTag) {
    postData.dispatchTag = dispatchTag;
  }
  if (mentionedUids.length > 0) {
    postData.mentionedUids = mentionedUids;
  }
  if (audioUrl) {
    postData.audioUrl = audioUrl;
    if (audioTitle) postData.audioTitle = audioTitle;
  }
  if (postKind !== 'daylife' && wallTarget && wallTarget.uid && wallTarget.uid !== author.uid) {
    postData.wallOwnerId = wallTarget.uid;
    postData.wallOwnerName = clampDisplayName(wallTarget.displayName);
  }

  try {
    await setDoc(ref, postData);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `socialPosts/${ref.id}`);
  }
}

export async function spreadSocialPost(
  author: SocialProfile,
  originalPost: SocialPost
): Promise<string> {
  const ref = doc(collection(db, 'socialPosts'));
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
  const postData: Record<string, unknown> = {
    ownerId: author.uid,
    authorName: clampDisplayName(author.displayName),
    authorUsername: formatSocialHandle(author.username),
    authorPhotoUrl: safePublicPhoto(author.photoUrl),
    authorPreset: (author.avatarPreset || 'sky').slice(0, 30),
    caption: originalPost.caption.trim().slice(0, SOCIAL_LIMITS.captionMax),
    mediaType: originalPost.mediaType,
    mediaUrl:
      originalPost.mediaType === 'none'
        ? ''
        : hasCollage
          ? collageUrls[0]
          : originalPost.mediaUrl,
    postKind: 'post',
    spreadFromId: originId,
    spreadFromAuthorName: originName,
    spreadFromAuthorUsername: originUsername,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (hasCollage) {
    postData.mediaUrls = collageUrls;
    postData.collageLayout = sanitizeCollageLayout(originalPost.collageLayout);
  }
  if (dispatchTag) {
    postData.dispatchTag = dispatchTag;
  }
  if (originalPost.audioUrl && isSafeAudioUrl(originalPost.audioUrl)) {
    postData.audioUrl = originalPost.audioUrl;
    if (originalPost.audioTitle) {
      postData.audioTitle = originalPost.audioTitle.slice(0, SOCIAL_LIMITS.audioTitleMax);
    }
  }

  if (!postData.caption && originalPost.mediaType === 'none') {
    throw new Error('Cannot spread an empty post.');
  }
  if (!isSafeMediaUrl(String(postData.mediaUrl), originalPost.mediaType)) {
    throw new Error('This post contains unsupported media and cannot be spread.');
  }

  try {
    await setDoc(ref, postData);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `socialPosts/${ref.id}`);
  }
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
  const ref = doc(collection(db, 'socialReports'));
  const payload: Record<string, unknown> = {
    reporterId: reporterUid,
    targetType: params.targetType,
    targetId: params.targetId,
    reason: params.reason,
    createdAt: serverTimestamp(),
  };
  if (params.targetUserId) {
    payload.targetUserId = params.targetUserId;
  }
  const cleanDetails = (params.details || '').trim().slice(0, 500);
  if (cleanDetails) {
    payload.details = cleanDetails;
  }
  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `socialReports/${ref.id}`);
  }
}

export async function deleteSocialPost(postId: string): Promise<void> {
  const path = `socialPosts/${postId}`;
  try {
    await deleteDoc(doc(db, 'socialPosts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribePostLikes(
  postId: string,
  onChange: (likerIds: Set<string>) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'socialPosts', postId, 'likes'), limit(200)),
    (snap) => {
      const ids = new Set<string>();
      snap.forEach((d) => ids.add(d.id));
      onChange(ids);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `socialPosts/${postId}/likes`);
    }
  );
}

export async function togglePostLike(
  postId: string,
  myUid: string,
  currentlyLiked: boolean
): Promise<void> {
  const path = `socialPosts/${postId}/likes/${myUid}`;
  const ref = doc(db, 'socialPosts', postId, 'likes', myUid);
  try {
    if (currentlyLiked) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, {
        ownerId: myUid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, currentlyLiked ? OperationType.DELETE : OperationType.CREATE, path);
  }
}

export async function fetchPostCommentCount(postId: string): Promise<number> {
  if (!postId) return 0;
  try {
    const snap = await getCountFromServer(collection(db, 'socialPosts', postId, 'comments'));
    return snap.data().count || 0;
  } catch {
    return 0;
  }
}

export function subscribePostComments(
  postId: string,
  onComments: (comments: PostComment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'socialPosts', postId, 'comments'),
    orderBy('createdAt', 'asc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      onComments(snap.docs.map((d) => mapPostComment(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => {
      if (onError) {
        onError(err instanceof Error ? err : new Error('Could not load comments.'));
        return;
      }
      handleFirestoreError(err, OperationType.LIST, `socialPosts/${postId}/comments`);
    }
  );
}

export async function addPostComment(
  postId: string,
  author: SocialProfile,
  textRaw: string,
  options?: { mentionedUids?: ReadonlyArray<string>; replyToName?: string }
): Promise<void> {
  const text = textRaw.trim().slice(0, SOCIAL_LIMITS.commentMax);
  if (!text) return;
  const mentionedUids = Array.isArray(options?.mentionedUids)
    ? Array.from(new Set(options.mentionedUids.map((id) => id.trim()).filter(Boolean))).slice(0, MAX_MENTIONS_PER_ITEM)
    : [];
  const replyToName = (options?.replyToName || '').trim().slice(0, SOCIAL_LIMITS.displayNameMax);

  const ref = doc(collection(db, 'socialPosts', postId, 'comments'));
  const payload: Record<string, unknown> = {
    ownerId: author.uid,
    authorName: clampDisplayName(author.displayName),
    authorUsername: formatSocialHandle(author.username),
    authorPhotoUrl: safePublicPhoto(author.photoUrl),
    authorPreset: (author.avatarPreset || 'sky').slice(0, 30),
    text,
    createdAt: serverTimestamp(),
  };
  if (mentionedUids.length > 0) {
    payload.mentionedUids = mentionedUids;
  }
  if (replyToName) {
    payload.replyToName = replyToName;
  }

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `socialPosts/${postId}/comments/${ref.id}`);
  }
}

export async function deletePostComment(postId: string, commentId: string): Promise<void> {
  const path = `socialPosts/${postId}/comments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'socialPosts', postId, 'comments', commentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeMyConversations(
  myUid: string,
  onConversations: (conversations: SocialConversation[]) => void
): Unsubscribe {
  const mapA = new Map<string, SocialConversation>();
  const mapB = new Map<string, SocialConversation>();

  const emit = () => {
    const merged = new Map<string, SocialConversation>();
    mapA.forEach((v, k) => merged.set(k, v));
    mapB.forEach((v, k) => merged.set(k, v));
    onConversations(Array.from(merged.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs));
  };

  const unsubA = onSnapshot(
    query(collection(db, 'conversations'), where('participantA', '==', myUid), limit(40)),
    (snap) => {
      mapA.clear();
      snap.forEach((d) => mapA.set(d.id, mapConversation(d.id, d.data() as Record<string, unknown>)));
      emit();
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'conversations');
    }
  );

  const unsubB = onSnapshot(
    query(collection(db, 'conversations'), where('participantB', '==', myUid), limit(40)),
    (snap) => {
      mapB.clear();
      snap.forEach((d) => mapB.set(d.id, mapConversation(d.id, d.data() as Record<string, unknown>)));
      emit();
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'conversations');
    }
  );

  return () => {
    unsubA();
    unsubB();
  };
}

export async function openOrCreateConversation(
  me: SocialProfile,
  other: SocialProfile,
  existingConversations: ReadonlyArray<SocialConversation>
): Promise<SocialConversation> {
  const convId = buildConversationId(me.uid, other.uid);
  const existing = existingConversations.find((c) => c.id === convId);
  if (existing) return existing;

  const [participantA, participantB] = orderConversationParticipants(me.uid, other.uid);
  const profA = participantA === me.uid ? me : other;
  const profB = participantB === me.uid ? me : other;
  const payload = {
    participantA,
    participantB,
    participantAName: clampDisplayName(profA.displayName),
    participantBName: clampDisplayName(profB.displayName),
    participantAPhoto: safePublicPhoto(profA.photoUrl),
    participantBPhoto: safePublicPhoto(profB.photoUrl),
    participantAPreset: (profA.avatarPreset || 'sky').slice(0, 30),
    participantBPreset: (profB.avatarPreset || 'sky').slice(0, 30),
    lastMessage: '',
    lastSenderId: me.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'conversations', convId), payload);
  } catch {
    // If created concurrently by the other participant, fall through and read it
    try {
      const snap = await getDoc(doc(db, 'conversations', convId));
      if (snap.exists()) {
        return mapConversation(snap.id, snap.data() as Record<string, unknown>);
      }
    } catch (readErr) {
      handleFirestoreError(readErr, OperationType.GET, `conversations/${convId}`);
    }
  }

  const now = Date.now();
  return {
    id: convId,
    participantA,
    participantB,
    participantAName: payload.participantAName,
    participantBName: payload.participantBName,
    participantAPhoto: payload.participantAPhoto,
    participantBPhoto: payload.participantBPhoto,
    participantAPreset: payload.participantAPreset,
    participantBPreset: payload.participantBPreset,
    lastMessage: '',
    lastSenderId: me.uid,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function subscribeMessages(
  convId: string,
  onMessages: (messages: SocialMessage[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations', convId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onMessages(snap.docs.map((d) => mapMessage(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `conversations/${convId}/messages`);
    }
  );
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

  const msgRef = doc(collection(db, 'conversations', conv.id, 'messages'));
  const convRef = doc(db, 'conversations', conv.id);
  const isSenderA = sender.uid === conv.participantA;
  const senderPatch = isSenderA
    ? {
        participantAName: clampDisplayName(sender.displayName),
        participantAPhoto: safePublicPhoto(sender.photoUrl),
        participantAPreset: (sender.avatarPreset || 'sky').slice(0, 30),
      }
    : {
        participantBName: clampDisplayName(sender.displayName),
        participantBPhoto: safePublicPhoto(sender.photoUrl),
        participantBPreset: (sender.avatarPreset || 'sky').slice(0, 30),
      };

  const msgPayload: Record<string, unknown> = {
    ownerId: sender.uid,
    text,
    mediaType,
    mediaUrl,
    createdAt: serverTimestamp(),
  };
  if (mediaType === 'file') {
    if (fileMeta?.fileName) {
      msgPayload.fileName = fileMeta.fileName.trim().slice(0, SOCIAL_LIMITS.fileNameMax);
    }
    if (typeof fileMeta?.fileSize === 'number' && Number.isFinite(fileMeta.fileSize) && fileMeta.fileSize >= 0) {
      msgPayload.fileSize = Math.round(fileMeta.fileSize);
    }
  }

  const lastLabel =
    mediaType === 'file' && !text && fileMeta?.fileName
      ? `Sent file: ${fileMeta.fileName}`.slice(0, SOCIAL_LIMITS.lastMessageMax)
      : truncateForLastMessage(text, mediaType);

  const batch = writeBatch(db);
  batch.set(msgRef, msgPayload);
  batch.update(convRef, {
    ...senderPatch,
    lastMessage: lastLabel,
    lastSenderId: sender.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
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
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${conv.id}/messages/${msgRef.id}`);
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
  const path = `conversations/${conv.id}/messages/${message.id}`;
  try {
    await updateDoc(doc(db, 'conversations', conv.id, 'messages', message.id), {
      text: nextText,
      isEdited: true,
      editedAtMs: Date.now(),
    });
    const latestSnap = await getDocs(
      query(
        collection(db, 'conversations', conv.id, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(1)
      )
    );
    const latestDoc = latestSnap.docs[0];
    const parentPatch = buildChatThreadSyncOnEdit({
      editedMessageId: message.id,
      editedMediaType: message.mediaType,
      nextText,
      latestMessageId: latestDoc?.id,
      pinnedMessageId: conv.pinnedMessageId,
    });
    if (Object.keys(parentPatch).length > 0) {
      await updateDoc(doc(db, 'conversations', conv.id), parentPatch);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteChatMessage(
  conv: SocialConversation,
  messageId: string
): Promise<void> {
  const path = `conversations/${conv.id}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'conversations', conv.id, 'messages', messageId));
    const latestSnap = await getDocs(
      query(
        collection(db, 'conversations', conv.id, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(1)
      )
    );
    const latestDoc = latestSnap.docs[0];
    const remainingLatest = latestDoc
      ? mapMessage(latestDoc.id, latestDoc.data() as Record<string, unknown>)
      : null;
    const parentPatch = buildChatThreadSyncOnDelete({
      deletedMessageId: messageId,
      pinnedMessageId: conv.pinnedMessageId,
      remainingLatest: remainingLatest
        ? {
            text: remainingLatest.text,
            mediaType: remainingLatest.mediaType,
            ownerId: remainingLatest.ownerId,
          }
        : null,
    });
    await updateDoc(doc(db, 'conversations', conv.id), parentPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateConversationTheme(convId: string, theme: ChatThemeId): Promise<void> {
  const path = `conversations/${convId}`;
  try {
    await updateDoc(doc(db, 'conversations', convId), {
      chatTheme: sanitizeChatTheme(theme),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateConversationNicknames(
  conv: SocialConversation,
  nextNicknames: { nicknameA: string; nicknameB: string }
): Promise<void> {
  const path = `conversations/${conv.id}`;
  try {
    await updateDoc(doc(db, 'conversations', conv.id), {
      nicknameA: nextNicknames.nicknameA.trim().slice(0, SOCIAL_LIMITS.displayNameMax),
      nicknameB: nextNicknames.nicknameB.trim().slice(0, SOCIAL_LIMITS.displayNameMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function pinConversationMessage(
  convId: string,
  msg: SocialMessage | null
): Promise<void> {
  const path = `conversations/${convId}`;
  try {
    if (!msg) {
      await updateDoc(doc(db, 'conversations', convId), {
        pinnedMessageId: '',
        pinnedMessageText: '',
        pinnedMessageMediaType: 'none',
        pinnedMessageSenderId: '',
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const preview =
      msg.text.trim() ||
      (msg.mediaType === 'file' && msg.fileName ? msg.fileName : truncateForLastMessage('', msg.mediaType));
    await updateDoc(doc(db, 'conversations', convId), {
      pinnedMessageId: msg.id.slice(0, 128),
      pinnedMessageText: preview.slice(0, SOCIAL_LIMITS.lastMessageMax),
      pinnedMessageMediaType: msg.mediaType,
      pinnedMessageSenderId: msg.ownerId.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleConversationGhost(
  conv: SocialConversation,
  myUid: string,
  ghost: boolean
): Promise<void> {
  const path = `conversations/${conv.id}`;
  const isParticipantA = myUid === conv.participantA;
  const isParticipantB = myUid === conv.participantB;
  if (!isParticipantA && !isParticipantB) {
    throw new Error('Only conversation participants can change Ghost status.');
  }
  try {
    await updateDoc(
      doc(db, 'conversations', conv.id),
      isParticipantA
        ? { ghostedByA: ghost, updatedAt: serverTimestamp() }
        : { ghostedByB: ghost, updatedAt: serverTimestamp() }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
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

  const likesByPost = new Map<
    string,
    Array<{
      id: string;
      postId: string;
      postOwnerUid: string;
      postOwnerName: string;
      postCaption: string;
      likerUid: string;
      createdAtMs: number;
    }>
  >();
  const commentsByPost = new Map<
    string,
    Array<{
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
    }>
  >();

  const emit = () => {
    const likes = Array.from(likesByPost.values()).flat();
    const comments = Array.from(commentsByPost.values()).flat();
    onActivity({ likes, comments });
  };

  const unsubs: Unsubscribe[] = [];

  for (const post of watched) {
    const unsubLikes = onSnapshot(
      query(collection(db, 'socialPosts', post.id, 'likes'), limit(40)),
      (snap) => {
        const items: Array<{
          id: string;
          postId: string;
          postOwnerUid: string;
          postOwnerName: string;
          postCaption: string;
          likerUid: string;
          createdAtMs: number;
        }> = [];
        snap.forEach((d) => {
          const data = d.data() as Record<string, unknown>;
          const likerUid = typeof data.ownerId === 'string' ? data.ownerId : d.id;
          if (likerUid === myUid) return;
          items.push({
            id: `${post.id}:${d.id}`,
            postId: post.id,
            postOwnerUid: post.ownerId,
            postOwnerName: post.authorName,
            postCaption: post.caption,
            likerUid,
            createdAtMs: toMs(data.createdAt),
          });
        });
        likesByPost.set(post.id, items);
        emit();
      },
      () => {
        // Ignore transient per-post listener errors
      }
    );
    unsubs.push(unsubLikes);

    const unsubComments = onSnapshot(
      query(
        collection(db, 'socialPosts', post.id, 'comments'),
        orderBy('createdAt', 'desc'),
        limit(20)
      ),
      (snap) => {
        const items: Array<{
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
        }> = [];
        snap.forEach((d) => {
          const mapped = mapPostComment(d.id, d.data() as Record<string, unknown>);
          if (mapped.ownerId === myUid) return;
          items.push({
            id: mapped.id,
            postId: post.id,
            postOwnerUid: post.ownerId,
            postOwnerName: post.authorName,
            postCaption: post.caption,
            authorUid: mapped.ownerId,
            authorName: mapped.authorName,
            authorUsername: mapped.authorUsername,
            authorPhotoUrl: mapped.authorPhotoUrl,
            authorPreset: mapped.authorPreset,
            text: mapped.text,
            mentionedUids: mapped.mentionedUids,
            createdAtMs: mapped.createdAtMs,
          });
        });
        commentsByPost.set(post.id, items);
        emit();
      },
      () => {
        // Ignore transient per-post listener errors
      }
    );
    unsubs.push(unsubComments);
  }

  return () => {
    unsubs.forEach((fn) => fn());
  };
}

export function subscribeMyGroupForums(
  myUid: string,
  onForums: (forums: GroupForum[]) => void
): Unsubscribe {
  if (!myUid) {
    onForums([]);
    return () => {};
  }
  const q = query(
    collection(db, 'groupForums'),
    where('memberIds', 'array-contains', myUid),
    limit(40)
  );
  return onSnapshot(
    q,
    (snap) => {
      const next = snap.docs
        .map((d) => mapGroupForum(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onForums(next);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, 'groupForums');
    }
  );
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

  const ref = doc(collection(db, 'groupForums'));
  const senderName = clampDisplayName(creator.displayName);
  const payload = {
    ownerId: creator.uid,
    name,
    topic,
    memberIds,
    chatTheme: 'default' as ChatThemeId,
    lastMessage: `${senderName} created ${name}`.slice(0, SOCIAL_LIMITS.lastMessageMax),
    lastSenderId: creator.uid,
    lastSenderName: senderName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groupForums/${ref.id}`);
  }

  const now = Date.now();
  return {
    id: ref.id,
    ownerId: creator.uid,
    name,
    topic,
    memberIds,
    chatTheme: 'default',
    lastMessage: payload.lastMessage,
    lastSenderId: creator.uid,
    lastSenderName: senderName,
    createdAtMs: now,
    updatedAtMs: now,
  };
}

export function subscribeGroupForumMessages(
  forumId: string,
  onMessages: (messages: GroupForumMessage[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'groupForums', forumId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(120)
  );
  return onSnapshot(
    q,
    (snap) => {
      onMessages(snap.docs.map((d) => mapGroupForumMessage(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `groupForums/${forumId}/messages`);
    }
  );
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
  const msgRef = doc(collection(db, 'groupForums', forum.id, 'messages'));
  const forumRef = doc(db, 'groupForums', forum.id);

  const msgPayload: Record<string, unknown> = {
    ownerId: sender.uid,
    senderName,
    senderPhotoUrl: safePublicPhoto(sender.photoUrl),
    senderPreset: (sender.avatarPreset || 'sky').slice(0, 30),
    text,
    mediaType,
    mediaUrl,
    createdAt: serverTimestamp(),
  };
  if (mediaType === 'file') {
    if (fileMeta?.fileName) {
      msgPayload.fileName = fileMeta.fileName.trim().slice(0, SOCIAL_LIMITS.fileNameMax);
    }
    if (
      typeof fileMeta?.fileSize === 'number' &&
      Number.isFinite(fileMeta.fileSize) &&
      fileMeta.fileSize >= 0
    ) {
      msgPayload.fileSize = Math.round(fileMeta.fileSize);
    }
  }

  const rawLastLabel =
    mediaType === 'file' && !text && fileMeta?.fileName
      ? `Sent file: ${fileMeta.fileName}`
      : truncateForLastMessage(text, mediaType);
  const lastMessage = `${senderName}: ${rawLastLabel}`.slice(0, SOCIAL_LIMITS.lastMessageMax);

  const batch = writeBatch(db);
  batch.set(msgRef, msgPayload);
  batch.update(forumRef, {
    lastMessage,
    lastSenderId: sender.uid,
    lastSenderName: senderName,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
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
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `groupForums/${forum.id}/messages/${msgRef.id}`);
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
  const path = `groupForums/${forum.id}/messages/${message.id}`;
  try {
    await updateDoc(doc(db, 'groupForums', forum.id, 'messages', message.id), {
      text: nextText,
      isEdited: true,
      editedAtMs: Date.now(),
    });
    const latestSnap = await getDocs(
      query(
        collection(db, 'groupForums', forum.id, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(1)
      )
    );
    const latestDoc = latestSnap.docs[0];
    const baseSync = buildChatThreadSyncOnEdit({
      editedMessageId: message.id,
      editedMediaType: message.mediaType,
      nextText,
      latestMessageId: latestDoc?.id,
      pinnedMessageId: forum.pinnedMessageId,
    });
    const forumPatch: Record<string, unknown> = {};
    if (baseSync.lastMessage !== undefined) {
      forumPatch.lastMessage = `${message.senderName}: ${baseSync.lastMessage}`.slice(
        0,
        SOCIAL_LIMITS.lastMessageMax
      );
    }
    if (baseSync.pinnedMessageText !== undefined) {
      forumPatch.pinnedMessageText = `${message.senderName}: ${baseSync.pinnedMessageText}`.slice(
        0,
        SOCIAL_LIMITS.lastMessageMax
      );
    }
    if (Object.keys(forumPatch).length > 0) {
      await updateDoc(doc(db, 'groupForums', forum.id), forumPatch);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGroupForumMessage(
  forum: GroupForum,
  messageId: string
): Promise<void> {
  const path = `groupForums/${forum.id}/messages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'groupForums', forum.id, 'messages', messageId));
    const latestSnap = await getDocs(
      query(
        collection(db, 'groupForums', forum.id, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(1)
      )
    );
    const latestDoc = latestSnap.docs[0];
    const remainingLatest = latestDoc
      ? mapGroupForumMessage(latestDoc.id, latestDoc.data() as Record<string, unknown>)
      : null;
    const parentPatch = buildChatThreadSyncOnDelete({
      deletedMessageId: messageId,
      pinnedMessageId: forum.pinnedMessageId,
      remainingLatest: remainingLatest
        ? {
            text: remainingLatest.text,
            mediaType: remainingLatest.mediaType,
            ownerId: remainingLatest.ownerId,
            senderName: remainingLatest.senderName,
          }
        : null,
    });
    if (remainingLatest && parentPatch.lastMessage) {
      parentPatch.lastMessage = `${remainingLatest.senderName}: ${parentPatch.lastMessage}`.slice(
        0,
        SOCIAL_LIMITS.lastMessageMax
      );
    }
    await updateDoc(doc(db, 'groupForums', forum.id), parentPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function updateGroupForumTheme(forumId: string, theme: ChatThemeId): Promise<void> {
  const path = `groupForums/${forumId}`;
  try {
    await updateDoc(doc(db, 'groupForums', forumId), {
      chatTheme: sanitizeChatTheme(theme),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function pinGroupForumMessage(
  forumId: string,
  msg: GroupForumMessage | null
): Promise<void> {
  const path = `groupForums/${forumId}`;
  try {
    if (!msg) {
      await updateDoc(doc(db, 'groupForums', forumId), {
        pinnedMessageId: '',
        pinnedMessageText: '',
        pinnedMessageMediaType: 'none',
        pinnedMessageSenderId: '',
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const preview =
      msg.text.trim() ||
      (msg.mediaType === 'file' && msg.fileName
        ? msg.fileName
        : truncateForLastMessage('', msg.mediaType));
    await updateDoc(doc(db, 'groupForums', forumId), {
      pinnedMessageId: msg.id.slice(0, 128),
      pinnedMessageText: `${msg.senderName}: ${preview}`.slice(0, SOCIAL_LIMITS.lastMessageMax),
      pinnedMessageMediaType: msg.mediaType,
      pinnedMessageSenderId: msg.ownerId.slice(0, 128),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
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
  const path = `groupForums/${forumId}`;
  try {
    await updateDoc(doc(db, 'groupForums', forumId), {
      name,
      topic,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateGroupForumMembers(
  forum: GroupForum,
  nextMemberIds: ReadonlyArray<string>
): Promise<void> {
  const normalized = normalizeGroupForumMembers(forum.ownerId, nextMemberIds);
  if (normalized.length < GROUP_FORUM_LIMITS.minMembers) {
    throw new Error('A Group Forum needs at least 2 members.');
  }
  const path = `groupForums/${forum.id}`;
  try {
    await updateDoc(doc(db, 'groupForums', forum.id), {
      memberIds: normalized,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function leaveGroupForum(forum: GroupForum, myUid: string): Promise<void> {
  if (forum.ownerId === myUid) {
    throw new Error('Forum creator cannot leave; you can delete this Group Forum instead.');
  }
  const remaining = forum.memberIds.filter((id) => id !== myUid);
  if (remaining.length < GROUP_FORUM_LIMITS.minMembers) {
    throw new Error('At least 2 members must remain in a Group Forum.');
  }
  const path = `groupForums/${forum.id}`;
  try {
    await updateDoc(doc(db, 'groupForums', forum.id), {
      memberIds: remaining,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteGroupForum(forumId: string): Promise<void> {
  const path = `groupForums/${forumId}`;
  try {
    await deleteDoc(doc(db, 'groupForums', forumId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

