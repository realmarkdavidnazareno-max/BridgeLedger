import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  Timestamp,
  where,
} from 'firebase/firestore';
import { db } from './firebase';
import { apiFetch } from './laptopClient';
import type {
  AdminPromoItem,
  GroupForum,
  GroupForumMessage,
  PostComment,
  SocialConversation,
  SocialMessage,
  SocialPost,
  SocialProfile,
  SocialReportRecord,
  VerifiedBadge,
} from '../types';

export interface CommunityImportCounts {
  profilesImported: number;
  followEdgesImported: number;
  postsImported: number;
  commentsImported: number;
  conversationsImported: number;
  forumsImported: number;
  badgesImported: number;
  reportsImported: number;
  promosImported: number;
}

export interface CommunityArchivePayload {
  version?: number;
  exportedAt?: string;
  profiles?: SocialProfile[];
  follows?: Record<string, Record<string, { createdAtMs?: number }>>;
  posts?: Array<
    SocialPost & {
      comments?: Record<string, PostComment>;
      likes?: Record<string, { uid: string; displayName: string; photoUrl?: string; createdAtMs: number }>;
    }
  >;
  conversations?: Array<SocialConversation & { messages?: Record<string, SocialMessage> }>;
  groupForums?: Array<GroupForum & { messages?: Record<string, GroupForumMessage> }>;
  verifiedBadges?: VerifiedBadge[];
  socialReports?: SocialReportRecord[];
  adminContent?: AdminPromoItem[];
}

function toMs(val: unknown, fallback = Date.now()): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return fallback;
}

function mapSocialProfileDoc(id: string, raw: Record<string, unknown>): SocialProfile {
  return {
    uid: id,
    ownerId: typeof raw.ownerId === 'string' ? raw.ownerId : id,
    displayName: typeof raw.displayName === 'string' ? raw.displayName : 'Member',
    username: typeof raw.username === 'string' ? raw.username : `member_${id.slice(0, 6)}`,
    bio: typeof raw.bio === 'string' ? raw.bio : '',
    photoUrl: typeof raw.photoUrl === 'string' ? raw.photoUrl : '',
    coverPhotoUrl: typeof raw.coverPhotoUrl === 'string' ? raw.coverPhotoUrl : '',
    boardStyle: raw.boardStyle === 'banner' ? 'banner' : 'transparent',
    avatarPreset: typeof raw.avatarPreset === 'string' ? raw.avatarPreset : 'sky',
    locationTag:
      raw.locationTag === 'PH' || raw.locationTag === 'TW' || raw.locationTag === 'TW-PH'
        ? raw.locationTag
        : '',
    createdAtMs: toMs(raw.createdAt),
    updatedAtMs: toMs(raw.updatedAt ?? raw.createdAt),
  };
}

function mapConversationDoc(id: string, raw: Record<string, unknown>): SocialConversation {
  return {
    id,
    participantA: String(raw.participantA || ''),
    participantB: String(raw.participantB || ''),
    participantAName: String(raw.participantAName || 'Member'),
    participantBName: String(raw.participantBName || 'Member'),
    participantAPhoto: typeof raw.participantAPhoto === 'string' ? raw.participantAPhoto : '',
    participantBPhoto: typeof raw.participantBPhoto === 'string' ? raw.participantBPhoto : '',
    participantAPreset: typeof raw.participantAPreset === 'string' ? raw.participantAPreset : 'sky',
    participantBPreset: typeof raw.participantBPreset === 'string' ? raw.participantBPreset : 'sky',
    lastMessage: typeof raw.lastMessage === 'string' ? raw.lastMessage : '',
    lastSenderId: typeof raw.lastSenderId === 'string' ? raw.lastSenderId : '',
    chatTheme: typeof raw.chatTheme === 'string' ? (raw.chatTheme as SocialConversation['chatTheme']) : undefined,
    nicknameA: typeof raw.nicknameA === 'string' ? raw.nicknameA : undefined,
    nicknameB: typeof raw.nicknameB === 'string' ? raw.nicknameB : undefined,
    ghostedByA: Boolean(raw.ghostedByA),
    ghostedByB: Boolean(raw.ghostedByB),
    pinnedMessageId: typeof raw.pinnedMessageId === 'string' ? raw.pinnedMessageId : undefined,
    pinnedMessageText: typeof raw.pinnedMessageText === 'string' ? raw.pinnedMessageText : undefined,
    pinnedMessageMediaType:
      typeof raw.pinnedMessageMediaType === 'string'
        ? (raw.pinnedMessageMediaType as SocialConversation['pinnedMessageMediaType'])
        : undefined,
    pinnedMessageSenderId:
      typeof raw.pinnedMessageSenderId === 'string' ? raw.pinnedMessageSenderId : undefined,
    createdAtMs: toMs(raw.createdAt),
    updatedAtMs: toMs(raw.updatedAt ?? raw.createdAt),
  };
}

function mapGroupForumDoc(id: string, raw: Record<string, unknown>): GroupForum {
  return {
    id,
    ownerId: String(raw.ownerId || ''),
    name: String(raw.name || 'Group Forum'),
    topic: typeof raw.topic === 'string' ? raw.topic : '',
    memberIds: Array.isArray(raw.memberIds) ? (raw.memberIds as string[]) : [],
    chatTheme: typeof raw.chatTheme === 'string' ? (raw.chatTheme as GroupForum['chatTheme']) : 'default',
    lastMessage: typeof raw.lastMessage === 'string' ? raw.lastMessage : '',
    lastSenderId: typeof raw.lastSenderId === 'string' ? raw.lastSenderId : '',
    lastSenderName: typeof raw.lastSenderName === 'string' ? raw.lastSenderName : '',
    pinnedMessageId: typeof raw.pinnedMessageId === 'string' ? raw.pinnedMessageId : undefined,
    pinnedMessageText: typeof raw.pinnedMessageText === 'string' ? raw.pinnedMessageText : undefined,
    pinnedMessageMediaType:
      typeof raw.pinnedMessageMediaType === 'string'
        ? (raw.pinnedMessageMediaType as GroupForum['pinnedMessageMediaType'])
        : undefined,
    pinnedMessageSenderId:
      typeof raw.pinnedMessageSenderId === 'string' ? raw.pinnedMessageSenderId : undefined,
    createdAtMs: toMs(raw.createdAt),
    updatedAtMs: toMs(raw.updatedAt ?? raw.createdAt),
  };
}

const inflightUserSyncs = new Map<string, Promise<boolean>>();

/**
 * Runs at most once per signed-in user UID in this browser to carry over any
 * existing Firestore Corridor Circle profile, follows, DMs, and Group Forums
 * into the local laptop disk server without creating ongoing Firestore reads.
 */
export async function syncMyFirestoreCommunityOnce(user: User | null | undefined): Promise<boolean> {
  if (!user?.uid) return false;
  const uid = user.uid;
  const sentinelKey = `bl_fb_comm_migrated_v2_${uid}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(sentinelKey) === '1') {
      return false;
    }
  } catch {
    // Ignore storage read errors
  }

  const existingPromise = inflightUserSyncs.get(uid);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    try {
      let profile: SocialProfile | null = null;
      try {
        const profSnap = await getDoc(doc(db, 'socialProfiles', uid));
        if (profSnap.exists()) {
          profile = mapSocialProfileDoc(profSnap.id, profSnap.data() as Record<string, unknown>);
        }
      } catch {
        // Ignore if not present or rule denies
      }

      const [followingSnap, followersSnap, convASnap, convBSnap, forumsSnap] = await Promise.all([
        getDocs(query(collection(db, 'socialProfiles', uid, 'following'), limit(300))).catch(() => null),
        getDocs(query(collection(db, 'socialProfiles', uid, 'followers'), limit(300))).catch(() => null),
        getDocs(query(collection(db, 'conversations'), where('participantA', '==', uid), limit(100))).catch(() => null),
        getDocs(query(collection(db, 'conversations'), where('participantB', '==', uid), limit(100))).catch(() => null),
        getDocs(query(collection(db, 'groupForums'), where('memberIds', 'array-contains', uid), limit(50))).catch(() => null),
      ]);

      const following =
        followingSnap?.docs.map((d) => ({
          uid: d.id,
          createdAtMs: toMs((d.data() as Record<string, unknown>).createdAt),
        })) ?? [];
      const followers =
        followersSnap?.docs.map((d) => ({
          uid: d.id,
          createdAtMs: toMs((d.data() as Record<string, unknown>).createdAt),
        })) ?? [];

      const convMap = new Map<string, SocialConversation & { messages?: Record<string, SocialMessage> }>();
      for (const snap of [convASnap, convBSnap]) {
        if (!snap) continue;
        for (const d of snap.docs) {
          if (!convMap.has(d.id)) {
            convMap.set(d.id, mapConversationDoc(d.id, d.data() as Record<string, unknown>));
          }
        }
      }

      await Promise.all(
        Array.from(convMap.values()).map(async (conv) => {
          const msgSnap = await getDocs(
            query(collection(db, 'conversations', conv.id, 'messages'), limit(200))
          ).catch(() => null);
          if (!msgSnap) return;
          const messages: Record<string, SocialMessage> = {};
          for (const md of msgSnap.docs) {
            const raw = md.data() as Record<string, unknown>;
            messages[md.id] = {
              id: md.id,
              ownerId: String(raw.ownerId || ''),
              text: typeof raw.text === 'string' ? raw.text : '',
              mediaType: (raw.mediaType as SocialMessage['mediaType']) || 'none',
              mediaUrl: typeof raw.mediaUrl === 'string' ? raw.mediaUrl : '',
              fileName: typeof raw.fileName === 'string' ? raw.fileName : undefined,
              fileSize: typeof raw.fileSize === 'number' ? raw.fileSize : undefined,
              isEdited: Boolean(raw.isEdited),
              editedAtMs: typeof raw.editedAtMs === 'number' ? raw.editedAtMs : undefined,
              createdAtMs: toMs(raw.createdAt),
            };
          }
          conv.messages = messages;
        })
      );

      const groupForums: Array<GroupForum & { messages?: Record<string, GroupForumMessage> }> = [];
      if (forumsSnap) {
        for (const fd of forumsSnap.docs) {
          const forum = mapGroupForumDoc(fd.id, fd.data() as Record<string, unknown>);
          const msgSnap = await getDocs(
            query(collection(db, 'groupForums', fd.id, 'messages'), limit(200))
          ).catch(() => null);
          const messages: Record<string, GroupForumMessage> = {};
          if (msgSnap) {
            for (const md of msgSnap.docs) {
              const raw = md.data() as Record<string, unknown>;
              messages[md.id] = {
                id: md.id,
                ownerId: String(raw.ownerId || ''),
                senderName: typeof raw.senderName === 'string' ? raw.senderName : 'Member',
                senderPhotoUrl: typeof raw.senderPhotoUrl === 'string' ? raw.senderPhotoUrl : '',
                senderPreset: typeof raw.senderPreset === 'string' ? raw.senderPreset : 'sky',
                text: typeof raw.text === 'string' ? raw.text : '',
                mediaType: (raw.mediaType as GroupForumMessage['mediaType']) || 'none',
                mediaUrl: typeof raw.mediaUrl === 'string' ? raw.mediaUrl : '',
                fileName: typeof raw.fileName === 'string' ? raw.fileName : undefined,
                fileSize: typeof raw.fileSize === 'number' ? raw.fileSize : undefined,
                isEdited: Boolean(raw.isEdited),
                editedAtMs: typeof raw.editedAtMs === 'number' ? raw.editedAtMs : undefined,
                createdAtMs: toMs(raw.createdAt),
              };
            }
          }
          groupForums.push({ ...forum, messages });
        }
      }

      const hasAnyData =
        Boolean(profile) ||
        following.length > 0 ||
        followers.length > 0 ||
        convMap.size > 0 ||
        groupForums.length > 0;

      if (hasAnyData) {
        const res = await apiFetch<{ ok: boolean; merged: boolean }>(
          '/api/db/social/migrate-user-data',
          {
            method: 'POST',
            body: JSON.stringify({
              profile,
              following,
              followers,
              conversations: Array.from(convMap.values()),
              groupForums,
            }),
          }
        );
        try {
          window.localStorage.setItem(sentinelKey, '1');
        } catch {
          // Ignore
        }
        return res.merged;
      }

      try {
        window.localStorage.setItem(sentinelKey, '1');
      } catch {
        // Ignore
      }
      return false;
    } finally {
      inflightUserSyncs.delete(uid);
    }
  })();

  inflightUserSyncs.set(uid, task);
  return task;
}

/**
 * Admin-only one-click pull of existing Firestore community profiles, follows,
 * posts, comments, likes, badges, promo items, and safety reports into the
 * Laptop Disk Server.
 */
export async function pullFirestoreCommunityForAdmin(): Promise<CommunityImportCounts> {
  const [profilesSnap, postsSnap, badgesSnap, promosSnap, reportsSnap] = await Promise.all([
    getDocs(query(collection(db, 'socialProfiles'), limit(300))),
    getDocs(query(collection(db, 'socialPosts'), limit(300))),
    getDocs(query(collection(db, 'verifiedBadges'), limit(300))).catch(() => null),
    getDocs(query(collection(db, 'adminContent'), limit(200))).catch(() => null),
    getDocs(query(collection(db, 'socialReports'), limit(200))).catch(() => null),
  ]);

  const profiles: SocialProfile[] = profilesSnap.docs.map((d) =>
    mapSocialProfileDoc(d.id, d.data() as Record<string, unknown>)
  );

  const follows: Record<string, Record<string, { createdAtMs?: number }>> = {};
  await Promise.all(
    profiles.map(async (p) => {
      const fSnap = await getDocs(
        query(collection(db, 'socialProfiles', p.uid, 'following'), limit(300))
      ).catch(() => null);
      if (!fSnap || fSnap.empty) return;
      follows[p.uid] = {};
      for (const d of fSnap.docs) {
        follows[p.uid][d.id] = {
          createdAtMs: toMs((d.data() as Record<string, unknown>).createdAt),
        };
      }
    })
  );

  const posts: NonNullable<CommunityArchivePayload['posts']> = await Promise.all(
    postsSnap.docs.map(async (d) => {
      const raw = d.data() as Record<string, unknown>;
      const [likesSnap, commentsSnap] = await Promise.all([
        getDocs(query(collection(db, 'socialPosts', d.id, 'likes'), limit(200))).catch(() => null),
        getDocs(query(collection(db, 'socialPosts', d.id, 'comments'), limit(200))).catch(() => null),
      ]);

      const likes: Record<string, { uid: string; displayName: string; photoUrl?: string; createdAtMs: number }> = {};
      if (likesSnap) {
        for (const ld of likesSnap.docs) {
          const lRaw = ld.data() as Record<string, unknown>;
          likes[ld.id] = {
            uid: ld.id,
            displayName: typeof lRaw.displayName === 'string' ? lRaw.displayName : 'Member',
            photoUrl: typeof lRaw.photoUrl === 'string' ? lRaw.photoUrl : undefined,
            createdAtMs: toMs(lRaw.createdAt),
          };
        }
      }

      const comments: Record<string, PostComment> = {};
      if (commentsSnap) {
        for (const cd of commentsSnap.docs) {
          const cRaw = cd.data() as Record<string, unknown>;
          comments[cd.id] = {
            id: cd.id,
            ownerId: String(cRaw.ownerId || ''),
            authorName: typeof cRaw.authorName === 'string' ? cRaw.authorName : 'Member',
            authorUsername: typeof cRaw.authorUsername === 'string' ? cRaw.authorUsername : 'member',
            authorPhotoUrl: typeof cRaw.authorPhotoUrl === 'string' ? cRaw.authorPhotoUrl : '',
            authorPreset: typeof cRaw.authorPreset === 'string' ? cRaw.authorPreset : 'sky',
            text: typeof cRaw.text === 'string' ? cRaw.text : '',
            mentionedUids: Array.isArray(cRaw.mentionedUids) ? (cRaw.mentionedUids as string[]) : undefined,
            replyToName: typeof cRaw.replyToName === 'string' ? cRaw.replyToName : undefined,
            createdAtMs: toMs(cRaw.createdAt),
          };
        }
      }

      return {
        id: d.id,
        ownerId: String(raw.ownerId || ''),
        authorName: typeof raw.authorName === 'string' ? raw.authorName : 'Member',
        authorUsername: typeof raw.authorUsername === 'string' ? raw.authorUsername : 'member',
        authorPhotoUrl: typeof raw.authorPhotoUrl === 'string' ? raw.authorPhotoUrl : '',
        authorPreset: typeof raw.authorPreset === 'string' ? raw.authorPreset : 'sky',
        caption: typeof raw.caption === 'string' ? raw.caption : '',
        mediaType: raw.mediaType === 'image' || raw.mediaType === 'video' ? raw.mediaType : 'none',
        mediaUrl: typeof raw.mediaUrl === 'string' ? raw.mediaUrl : '',
        mediaUrls: Array.isArray(raw.mediaUrls) ? (raw.mediaUrls as string[]) : undefined,
        collageLayout: raw.collageLayout as SocialPost['collageLayout'],
        audioUrl: typeof raw.audioUrl === 'string' ? raw.audioUrl : undefined,
        audioTitle: typeof raw.audioTitle === 'string' ? raw.audioTitle : undefined,
        dispatchTag: raw.dispatchTag as SocialPost['dispatchTag'],
        postKind: raw.postKind === 'reel' || raw.postKind === 'daylife' ? raw.postKind : 'post',
        expiresAtMs: typeof raw.expiresAtMs === 'number' ? raw.expiresAtMs : undefined,
        mentionedUids: Array.isArray(raw.mentionedUids) ? (raw.mentionedUids as string[]) : undefined,
        wallOwnerId: typeof raw.wallOwnerId === 'string' ? raw.wallOwnerId : undefined,
        wallOwnerName: typeof raw.wallOwnerName === 'string' ? raw.wallOwnerName : undefined,
        spreadFromId: typeof raw.spreadFromId === 'string' ? raw.spreadFromId : undefined,
        spreadFromAuthorName:
          typeof raw.spreadFromAuthorName === 'string' ? raw.spreadFromAuthorName : undefined,
        spreadFromAuthorUsername:
          typeof raw.spreadFromAuthorUsername === 'string' ? raw.spreadFromAuthorUsername : undefined,
        createdAtMs: toMs(raw.createdAt),
        updatedAtMs: toMs(raw.updatedAt ?? raw.createdAt),
        likes,
        comments,
      };
    })
  );

  const verifiedBadges: VerifiedBadge[] =
    badgesSnap?.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        userId: d.id,
        badgeType: (raw.badgeType as VerifiedBadge['badgeType']) || 'green',
        badgeStyle: (raw.badgeStyle as VerifiedBadge['badgeStyle']) || 'icon',
        customLabel: typeof raw.customLabel === 'string' ? raw.customLabel : undefined,
        customIcon: typeof raw.customIcon === 'string' ? raw.customIcon : undefined,
        customColor: typeof raw.customColor === 'string' ? raw.customColor : undefined,
        note: typeof raw.note === 'string' ? raw.note : undefined,
        grantedBy: typeof raw.grantedBy === 'string' ? raw.grantedBy : '',
        grantedAtMs: toMs(raw.grantedAt),
      };
    }) ?? [];

  const adminContent: AdminPromoItem[] =
    promosSnap?.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        kind: raw.kind === 'video_showcase' ? 'video_showcase' : 'ad',
        title: String(raw.title || 'Untitled'),
        description: typeof raw.description === 'string' ? raw.description : undefined,
        sponsorLabel: typeof raw.sponsorLabel === 'string' ? raw.sponsorLabel : undefined,
        mediaUrl: typeof raw.mediaUrl === 'string' ? raw.mediaUrl : undefined,
        thumbnailUrl: typeof raw.thumbnailUrl === 'string' ? raw.thumbnailUrl : undefined,
        linkUrl: typeof raw.linkUrl === 'string' ? raw.linkUrl : undefined,
        ctaLabel: typeof raw.ctaLabel === 'string' ? raw.ctaLabel : undefined,
        durationLabel: typeof raw.durationLabel === 'string' ? raw.durationLabel : undefined,
        accentColor: typeof raw.accentColor === 'string' ? raw.accentColor : undefined,
        placement: (raw.placement as AdminPromoItem['placement']) || 'both',
        active: raw.active !== false,
        sortOrder: typeof raw.sortOrder === 'number' ? raw.sortOrder : 10,
        createdBy: typeof raw.createdBy === 'string' ? raw.createdBy : '',
        createdAtMs: toMs(raw.createdAt),
        updatedAtMs: toMs(raw.updatedAt ?? raw.createdAt),
      };
    }) ?? [];

  const socialReports: SocialReportRecord[] =
    reportsSnap?.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        reporterId: String(raw.reporterId || ''),
        targetType: raw.targetType === 'user' ? 'user' : 'post',
        targetId: String(raw.targetId || ''),
        targetUserId: typeof raw.targetUserId === 'string' ? raw.targetUserId : undefined,
        reason: (raw.reason as SocialReportRecord['reason']) || 'other',
        details: typeof raw.details === 'string' ? raw.details : '',
        status: (raw.status as SocialReportRecord['status']) || 'open',
        resolutionNote: typeof raw.resolutionNote === 'string' ? raw.resolutionNote : undefined,
        resolvedBy: typeof raw.resolvedBy === 'string' ? raw.resolvedBy : undefined,
        resolvedAtMs: raw.resolvedAt ? toMs(raw.resolvedAt) : undefined,
        createdAtMs: toMs(raw.createdAt),
      };
    }) ?? [];

  const result = await apiFetch<{ ok: boolean; counts: CommunityImportCounts }>(
    '/api/db/admin/import-community',
    {
      method: 'POST',
      body: JSON.stringify({
        profiles,
        follows,
        posts,
        verifiedBadges,
        adminContent,
        socialReports,
      }),
    }
  );
  return result.counts;
}

export async function exportLaptopCommunityBackup(): Promise<CommunityArchivePayload> {
  return apiFetch<CommunityArchivePayload>('/api/db/admin/export-community');
}

export async function importLaptopCommunityBackup(
  archive: CommunityArchivePayload
): Promise<CommunityImportCounts> {
  const result = await apiFetch<{ ok: boolean; counts: CommunityImportCounts }>(
    '/api/db/admin/import-community',
    {
      method: 'POST',
      body: JSON.stringify(archive),
    }
  );
  return result.counts;
}
