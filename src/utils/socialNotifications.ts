import type { GroupForum, SocialConversation, SocialPost, SocialProfile } from '../types';
import {
  extractMentionHandlesFromText,
  formatSocialHandle,
  getFriendRelation,
  getOtherParticipant,
} from './social';

export type SocialNotificationKind =
  | 'friend_request'
  | 'message'
  | 'board_note'
  | 'spread'
  | 'like'
  | 'comment'
  | 'mention';

export interface SocialPostLikeEvent {
  id: string;
  postId: string;
  postOwnerUid?: string;
  postOwnerName?: string;
  postCaption: string;
  likerUid: string;
  createdAtMs: number;
}

export interface SocialPostCommentEvent {
  id: string;
  postId: string;
  postOwnerUid?: string;
  postOwnerName?: string;
  postCaption: string;
  authorUid: string;
  authorName: string;
  authorUsername?: string;
  authorPhotoUrl?: string;
  authorPreset?: string;
  text: string;
  mentionedUids?: string[];
  createdAtMs: number;
}

export interface SocialNotificationItem {
  id: string;
  kind: SocialNotificationKind;
  actorUid: string;
  actorName: string;
  actorPhotoUrl?: string;
  actorPreset?: string;
  title: string;
  body: string;
  createdAtMs: number;
  unread: boolean;
  convId?: string;
  forumId?: string;
  postId?: string;
  postOwnerUid?: string;
  isFriendActivity?: boolean;
  mentionedYou?: boolean;
}

export interface SocialNotificationReadState {
  lastSeenAtMs: number;
  lastReadByConv: Record<string, number>;
  lastReadByForum: Record<string, number>;
}

const STORAGE_PREFIX = 'social_bridge_notif_state_v1:';
const PUSHED_POPUPS_PREFIX = 'social_bridge_pushed_popups_v1:';

export function createEmptyReadState(): SocialNotificationReadState {
  return {
    lastSeenAtMs: 0,
    lastReadByConv: {},
    lastReadByForum: {},
  };
}

export function loadSocialNotifState(uid: string): SocialNotificationReadState {
  if (!uid || typeof window === 'undefined') return createEmptyReadState();
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${uid}`);
    if (!raw) return createEmptyReadState();
    const parsed = JSON.parse(raw) as Partial<SocialNotificationReadState>;
    const lastSeenAtMs =
      typeof parsed.lastSeenAtMs === 'number' && Number.isFinite(parsed.lastSeenAtMs)
        ? parsed.lastSeenAtMs
        : 0;
    const lastReadByConv: Record<string, number> = {};
    if (parsed.lastReadByConv && typeof parsed.lastReadByConv === 'object') {
      for (const [k, v] of Object.entries(parsed.lastReadByConv)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          lastReadByConv[k] = v;
        }
      }
    }
    const lastReadByForum: Record<string, number> = {};
    if (parsed.lastReadByForum && typeof parsed.lastReadByForum === 'object') {
      for (const [k, v] of Object.entries(parsed.lastReadByForum)) {
        if (typeof v === 'number' && Number.isFinite(v)) {
          lastReadByForum[k] = v;
        }
      }
    }
    return { lastSeenAtMs, lastReadByConv, lastReadByForum };
  } catch {
    return createEmptyReadState();
  }
}

export function saveSocialNotifState(uid: string, state: SocialNotificationReadState): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${uid}`, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function isConversationUnread(
  conv: SocialConversation,
  myUid: string,
  lastReadByConv: Record<string, number>
): boolean {
  if (!myUid || !conv.lastSenderId || conv.lastSenderId === myUid) return false;
  const readAt = lastReadByConv[conv.id] ?? 0;
  return conv.updatedAtMs > readAt;
}

export function countUnreadConversations(
  conversations: ReadonlyArray<SocialConversation>,
  myUid: string,
  lastReadByConv: Record<string, number>
): number {
  if (!myUid) return 0;
  let count = 0;
  for (const conv of conversations) {
    if (isConversationUnread(conv, myUid, lastReadByConv)) {
      count += 1;
    }
  }
  return count;
}

export function isGroupForumUnread(
  forum: GroupForum,
  myUid: string,
  lastReadByForum: Record<string, number>
): boolean {
  if (!myUid || !forum.lastSenderId || forum.lastSenderId === myUid) return false;
  const readAt = lastReadByForum[forum.id] ?? 0;
  return forum.updatedAtMs > readAt;
}

export function countUnreadGroupForums(
  forums: ReadonlyArray<GroupForum>,
  myUid: string,
  lastReadByForum: Record<string, number>
): number {
  if (!myUid) return 0;
  let count = 0;
  for (const forum of forums) {
    if (isGroupForumUnread(forum, myUid, lastReadByForum)) {
      count += 1;
    }
  }
  return count;
}

export function mentionsUserInTextOrIds(
  text: string,
  myUid: string,
  myUsername?: string,
  mentionedUids?: ReadonlyArray<string>
): boolean {
  if (myUid && Array.isArray(mentionedUids) && mentionedUids.includes(myUid)) {
    return true;
  }
  const cleanMyHandle = myUsername ? formatSocialHandle(myUsername) : '';
  if (!cleanMyHandle || !text) return false;
  return extractMentionHandlesFromText(text).includes(cleanMyHandle);
}

function firstDisplayWord(name: string | undefined, fallback = 'a friend'): string {
  const clean = (name || '').trim();
  if (!clean) return fallback;
  return clean.split(/\s+/)[0] || clean;
}

export function buildSocialNotifications(params: {
  myUid: string;
  myUsername?: string;
  allProfiles: ReadonlyArray<SocialProfile>;
  followingIds: ReadonlySet<string>;
  followerIds: ReadonlySet<string>;
  conversations: ReadonlyArray<SocialConversation>;
  groupForums?: ReadonlyArray<GroupForum>;
  posts: ReadonlyArray<SocialPost>;
  likes: ReadonlyArray<SocialPostLikeEvent>;
  comments: ReadonlyArray<SocialPostCommentEvent>;
  readState: SocialNotificationReadState;
}): SocialNotificationItem[] {
  const {
    myUid,
    myUsername,
    allProfiles,
    followingIds,
    followerIds,
    conversations,
    groupForums = [],
    posts,
    likes,
    comments,
    readState,
  } = params;
  if (!myUid) return [];

  const profileMap = new Map<string, SocialProfile>();
  for (const p of allProfiles) {
    profileMap.set(p.uid, p);
  }
  const resolvedMyUsername = myUsername || profileMap.get(myUid)?.username || '';

  const postMap = new Map<string, SocialPost>();
  const myPostIds = new Set<string>();
  for (const post of posts) {
    postMap.set(post.id, post);
    if (post.ownerId === myUid) myPostIds.add(post.id);
  }

  const items: SocialNotificationItem[] = [];

  // 1. Incoming friend requests stay unread until accepted or declined
  followerIds.forEach((requesterUid) => {
    if (requesterUid === myUid) return;
    if (getFriendRelation(followingIds, followerIds, requesterUid) !== 'incoming') return;
    const prof = profileMap.get(requesterUid);
    const name = prof?.displayName || 'Someone';
    items.push({
      id: `freq:${requesterUid}`,
      kind: 'friend_request',
      actorUid: requesterUid,
      actorName: name,
      actorPhotoUrl: prof?.photoUrl,
      actorPreset: prof?.avatarPreset,
      title: `${name} sent you a friend request`,
      body: prof?.username ? `@${prof.username} wants to connect in Community` : 'Accept to become friends',
      createdAtMs: prof?.updatedAtMs || Date.now(),
      unread: true,
    });
  });

  // 2. Direct messages where the other person sent the latest message
  for (const conv of conversations) {
    if (!conv.lastSenderId || conv.lastSenderId === myUid) continue;
    const other = getOtherParticipant(conv, myUid);
    const readAt = Math.max(readState.lastSeenAtMs, readState.lastReadByConv[conv.id] ?? 0);
    items.push({
      id: `msg:${conv.id}:${conv.updatedAtMs}`,
      kind: 'message',
      actorUid: other.uid,
      actorName: other.displayName,
      actorPhotoUrl: other.photoUrl,
      actorPreset: other.avatarPreset,
      title: `New message from ${other.displayName}`,
      body: conv.lastMessage || 'Sent you a message',
      createdAtMs: conv.updatedAtMs,
      unread: conv.updatedAtMs > readAt,
      convId: conv.id,
    });
  }

  // 2b. Group Forum messages sent by other members
  for (const forum of groupForums) {
    if (!forum.lastSenderId || forum.lastSenderId === myUid) continue;
    const senderProf = profileMap.get(forum.lastSenderId);
    const senderName = forum.lastSenderName || senderProf?.displayName || 'Someone';
    const readAt = Math.max(readState.lastSeenAtMs, readState.lastReadByForum[forum.id] ?? 0);
    items.push({
      id: `forum:${forum.id}:${forum.updatedAtMs}`,
      kind: 'message',
      actorUid: forum.lastSenderId,
      actorName: senderName,
      actorPhotoUrl: senderProf?.photoUrl,
      actorPreset: senderProf?.avatarPreset,
      title: `${senderName} in ${forum.name}`,
      body: forum.lastMessage || 'New message in Group Forum',
      createdAtMs: forum.updatedAtMs,
      unread: forum.updatedAtMs > readAt,
      forumId: forum.id,
    });
  }

  // 3. Visitor notes on your Board, Spreads of your posts, & @mentions inside posts
  for (const post of posts) {
    if (post.ownerId === myUid) continue;

    if (mentionsUserInTextOrIds(post.caption, myUid, resolvedMyUsername, post.mentionedUids)) {
      items.push({
        id: `mention:post:${post.id}`,
        kind: 'mention',
        actorUid: post.ownerId,
        actorName: post.authorName,
        actorPhotoUrl: post.authorPhotoUrl,
        actorPreset: post.authorPreset,
        title: `${post.authorName} mentioned you in a post`,
        body: post.caption.slice(0, 100) || 'Tagged you in Community',
        createdAtMs: post.createdAtMs,
        unread: post.createdAtMs > readState.lastSeenAtMs,
        postId: post.id,
        postOwnerUid: post.ownerId,
        mentionedYou: true,
      });
    }

    if (post.wallOwnerId === myUid) {
      items.push({
        id: `board:${post.id}`,
        kind: 'board_note',
        actorUid: post.ownerId,
        actorName: post.authorName,
        actorPhotoUrl: post.authorPhotoUrl,
        actorPreset: post.authorPreset,
        title: `${post.authorName} posted on your board`,
        body: post.caption || (post.mediaType === 'image' ? 'Shared a photo' : post.mediaType === 'video' ? 'Shared a video' : 'Left a note on your board'),
        createdAtMs: post.createdAtMs,
        unread: post.createdAtMs > readState.lastSeenAtMs,
        postId: post.id,
        postOwnerUid: post.ownerId,
      });
    } else if (post.spreadFromId && myPostIds.has(post.spreadFromId)) {
      items.push({
        id: `spread:${post.id}`,
        kind: 'spread',
        actorUid: post.ownerId,
        actorName: post.authorName,
        actorPhotoUrl: post.authorPhotoUrl,
        actorPreset: post.authorPreset,
        title: `${post.authorName} spread your post`,
        body: post.caption || 'Shared your post on their board',
        createdAtMs: post.createdAtMs,
        unread: post.createdAtMs > readState.lastSeenAtMs,
        postId: post.id,
        postOwnerUid: post.ownerId,
      });
    }
  }

  // 4. Likes on your recent posts AND likes from friends on friend/community posts
  for (const like of likes) {
    if (like.likerUid === myUid) continue;
    const post = postMap.get(like.postId);
    const ownerUid = like.postOwnerUid || post?.ownerId || myUid;
    const ownerName = like.postOwnerName || post?.authorName;
    const isOnMyPost = ownerUid === myUid;
    const isActorConnected = followingIds.has(like.likerUid) || followerIds.has(like.likerUid);
    if (!isOnMyPost && !isActorConnected) continue;

    const liker = profileMap.get(like.likerUid);
    const name = liker?.displayName || 'Someone';
    items.push({
      id: `like:${like.postId}:${like.likerUid}`,
      kind: 'like',
      actorUid: like.likerUid,
      actorName: name,
      actorPhotoUrl: liker?.photoUrl,
      actorPreset: liker?.avatarPreset,
      title: isOnMyPost
        ? `${name} liked your post`
        : `${name} liked ${firstDisplayWord(ownerName)}'s post`,
      body: like.postCaption
        ? `"${like.postCaption.slice(0, 72)}"`
        : isOnMyPost
          ? 'Reacted to your post'
          : 'Friend activity in Community',
      createdAtMs: like.createdAtMs,
      unread: like.createdAtMs > readState.lastSeenAtMs,
      postId: like.postId,
      postOwnerUid: ownerUid,
      isFriendActivity: !isOnMyPost,
    });
  }

  // 5. Comments on your posts, friends' comments across Community, and @mentions in comments
  for (const comment of comments) {
    if (comment.authorUid === myUid) continue;
    const post = postMap.get(comment.postId);
    const ownerUid = comment.postOwnerUid || post?.ownerId || myUid;
    const ownerName = comment.postOwnerName || post?.authorName;
    const isOnMyPost = ownerUid === myUid;
    const mentionsMe = mentionsUserInTextOrIds(
      comment.text,
      myUid,
      resolvedMyUsername,
      comment.mentionedUids
    );

    if (mentionsMe) {
      items.push({
        id: `mention:comment:${comment.postId}:${comment.id}`,
        kind: 'mention',
        actorUid: comment.authorUid,
        actorName: comment.authorName,
        actorPhotoUrl: comment.authorPhotoUrl,
        actorPreset: comment.authorPreset,
        title: `${comment.authorName} mentioned you in a comment`,
        body: comment.text.slice(0, 100),
        createdAtMs: comment.createdAtMs,
        unread: comment.createdAtMs > readState.lastSeenAtMs,
        postId: comment.postId,
        postOwnerUid: ownerUid,
        isFriendActivity: !isOnMyPost,
        mentionedYou: true,
      });
      continue;
    }

    const isActorConnected = followingIds.has(comment.authorUid) || followerIds.has(comment.authorUid);
    const isPostOwnerConnected = followingIds.has(ownerUid) || followerIds.has(ownerUid);
    if (!isOnMyPost && !isActorConnected && !isPostOwnerConnected) continue;

    items.push({
      id: `comment:${comment.postId}:${comment.id}`,
      kind: 'comment',
      actorUid: comment.authorUid,
      actorName: comment.authorName,
      actorPhotoUrl: comment.authorPhotoUrl,
      actorPreset: comment.authorPreset,
      title: isOnMyPost
        ? `${comment.authorName} commented on your post`
        : `${comment.authorName} commented on ${firstDisplayWord(ownerName)}'s post`,
      body: comment.text.slice(0, 100),
      createdAtMs: comment.createdAtMs,
      unread: comment.createdAtMs > readState.lastSeenAtMs,
      postId: comment.postId,
      postOwnerUid: ownerUid,
      isFriendActivity: !isOnMyPost,
    });
  }

  return items.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function countUnreadNotifications(items: ReadonlyArray<SocialNotificationItem>): number {
  let count = 0;
  for (const item of items) {
    if (item.unread) count += 1;
  }
  return count;
}

export function loadPushedSocialNotifIds(uid: string): Set<string> {
  if (!uid || typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(`${PUSHED_POPUPS_PREFIX}${uid}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? new Set(parsed.filter((item): item is string => typeof item === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

export function markSocialNotifIdsPushed(uid: string, ids: ReadonlyArray<string>): void {
  if (!uid || typeof window === 'undefined' || ids.length === 0) return;
  try {
    const existing = Array.from(loadPushedSocialNotifIds(uid));
    const merged = Array.from(new Set([...existing, ...ids])).slice(-200);
    window.localStorage.setItem(`${PUSHED_POPUPS_PREFIX}${uid}`, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Selects newly arrived unread Corridor Circle notifications to trigger a phone pop-up.
 * On the first hydration pass for a signed-in user, existing items are baselined without popping.
 */
export function pickNewSocialPopupAlerts(
  items: ReadonlyArray<SocialNotificationItem>,
  pushedIds: ReadonlySet<string>,
  isFirstHydration: boolean
): { toNotify: SocialNotificationItem[]; idsToMark: string[] } {
  const unseenIds = items.filter((item) => !pushedIds.has(item.id)).map((item) => item.id);
  if (isFirstHydration) {
    return {
      toNotify: [],
      idsToMark: unseenIds,
    };
  }
  const toNotify = items
    .filter((item) => item.unread && !pushedIds.has(item.id))
    .slice(0, 3);
  return {
    toNotify,
    idsToMark: unseenIds,
  };
}
