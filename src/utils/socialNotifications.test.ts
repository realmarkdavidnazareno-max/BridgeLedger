import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSocialNotifications,
  countUnreadConversations,
  countUnreadNotifications,
  createEmptyReadState,
  pickNewSocialPopupAlerts,
} from './socialNotifications';
import type { GroupForum, SocialConversation, SocialPost, SocialProfile } from '../types';

const makeProfile = (uid: string, name: string, updatedAtMs = 1000): SocialProfile => ({
  uid,
  ownerId: uid,
  displayName: name,
  username: name.toLowerCase().replace(/\s+/g, ''),
  createdAtMs: 1000,
  updatedAtMs,
});

const makePost = (overrides: Partial<SocialPost>): SocialPost => ({
  id: 'p1',
  ownerId: 'me',
  authorName: 'Me',
  authorUsername: 'me',
  caption: 'Hello world',
  mediaType: 'none',
  mediaUrl: '',
  createdAtMs: 1000,
  updatedAtMs: 1000,
  ...overrides,
});

const makeConv = (overrides: Partial<SocialConversation>): SocialConversation => ({
  id: 'a__me',
  participantA: 'a',
  participantB: 'me',
  participantAName: 'Alex',
  participantBName: 'Me',
  lastMessage: 'Hey there',
  lastSenderId: 'a',
  createdAtMs: 1000,
  updatedAtMs: 3000,
  ...overrides,
});

test('buildSocialNotifications aggregates requests, messages, board notes, spreads, likes, and comments', () => {
  const items = buildSocialNotifications({
    myUid: 'me',
    allProfiles: [makeProfile('req', 'Bian', 5000), makeProfile('liker', 'Kai', 4000)],
    followingIds: new Set(['friend']),
    followerIds: new Set(['req', 'friend']),
    conversations: [makeConv({ updatedAtMs: 4500 })],
    posts: [
      makePost({ id: 'my-post', ownerId: 'me', createdAtMs: 1000 }),
      makePost({ id: 'board-1', ownerId: 'friend', authorName: 'Friend', wallOwnerId: 'me', wallOwnerName: 'Me', caption: 'Hi board!', createdAtMs: 4200 }),
      makePost({ id: 'spread-1', ownerId: 'other', authorName: 'Sam', spreadFromId: 'my-post', caption: 'Shared!', createdAtMs: 4100 }),
    ],
    likes: [{ id: 'l1', postId: 'my-post', postCaption: 'Hello', likerUid: 'liker', createdAtMs: 3800 }],
    comments: [{ id: 'c1', postId: 'my-post', postCaption: 'Hello', authorUid: 'liker', authorName: 'Kai', text: 'Nice post!', createdAtMs: 4600 }],
    readState: { lastSeenAtMs: 4000, lastReadByConv: {}, lastReadByForum: {} },
  });

  assert.equal(items.length, 6);
  assert.equal(items[0].kind, 'friend_request');
  assert.equal(items[1].kind, 'comment');
  assert.equal(items[1].unread, true);
  // Like at 3800 <= lastSeenAtMs 4000 -> already read
  const likeItem = items.find((i) => i.kind === 'like');
  assert.equal(likeItem?.unread, false);
  assert.equal(countUnreadNotifications(items), 5);
});

test('countUnreadConversations ignores my own last message and respects per-thread read timestamps', () => {
  const convs = [
    makeConv({ id: 'c1', lastSenderId: 'a', updatedAtMs: 5000 }),
    makeConv({ id: 'c2', lastSenderId: 'me', updatedAtMs: 6000 }),
    makeConv({ id: 'c3', lastSenderId: 'b', updatedAtMs: 4000 }),
  ];
  assert.equal(countUnreadConversations(convs, 'me', createEmptyReadState().lastReadByConv), 2);
  assert.equal(countUnreadConversations(convs, 'me', { c1: 5000 }), 1);
  assert.equal(countUnreadConversations(convs, 'me', { c1: 5000, c3: 4500 }), 0);
});

test('buildSocialNotifications surfaces friends likes & comments on friend posts plus @mentions in posts & comments', () => {
  const items = buildSocialNotifications({
    myUid: 'me',
    myUsername: 'juan.tw',
    allProfiles: [
      makeProfile('friend1', 'Mark David', 5000),
      makeProfile('friend2', 'Ana Reyes', 5000),
      makeProfile('stranger', 'Stranger User', 5000),
    ],
    followingIds: new Set(['friend1', 'friend2']),
    followerIds: new Set(['friend1', 'friend2']),
    conversations: [],
    posts: [
      makePost({
        id: 'friend-post',
        ownerId: 'friend1',
        authorName: 'Mark David',
        authorUsername: 'markdavid',
        caption: 'Remittance rate dropped today! Ping @juan.tw',
        createdAtMs: 5200,
      }),
      makePost({
        id: 'other-post',
        ownerId: 'stranger',
        authorName: 'Other Member',
        authorUsername: 'othermember',
        caption: 'Taipei night market',
        createdAtMs: 5100,
      }),
    ],
    likes: [
      {
        id: 'l-friend',
        postId: 'other-post',
        postOwnerUid: 'stranger',
        postOwnerName: 'Other Member',
        postCaption: 'Taipei night market',
        likerUid: 'friend2',
        createdAtMs: 5300,
      },
      {
        id: 'l-stranger-ignore',
        postId: 'other-post',
        postOwnerUid: 'stranger',
        postOwnerName: 'Other Member',
        postCaption: 'Taipei night market',
        likerUid: 'stranger',
        createdAtMs: 5350,
      },
    ],
    comments: [
      {
        id: 'c-friend',
        postId: 'other-post',
        postOwnerUid: 'stranger',
        postOwnerName: 'Other Member',
        postCaption: 'Taipei night market',
        authorUid: 'friend1',
        authorName: 'Mark David',
        text: 'Looks delicious!',
        createdAtMs: 5400,
      },
      {
        id: 'c-mention',
        postId: 'friend-post',
        postOwnerUid: 'friend1',
        postOwnerName: 'Mark David',
        postCaption: 'Remittance rate dropped today!',
        authorUid: 'friend2',
        authorName: 'Ana Reyes',
        text: 'Hey @juan.tw check this out',
        mentionedUids: ['me'],
        createdAtMs: 5500,
      },
    ],
    readState: { lastSeenAtMs: 5000, lastReadByConv: {}, lastReadByForum: {} },
  });

  const mentionComment = items.find((i) => i.id === 'mention:comment:friend-post:c-mention');
  assert.ok(mentionComment);
  assert.equal(mentionComment.kind, 'mention');
  assert.equal(mentionComment.title, 'Ana Reyes mentioned you in a comment');

  const mentionPost = items.find((i) => i.id === 'mention:post:friend-post');
  assert.ok(mentionPost);
  assert.equal(mentionPost.kind, 'mention');
  assert.equal(mentionPost.title, 'Mark David mentioned you in a post');

  const friendComment = items.find((i) => i.id === 'comment:other-post:c-friend');
  assert.ok(friendComment);
  assert.equal(friendComment.isFriendActivity, true);
  assert.equal(friendComment.title, "Mark David commented on Other's post");

  const friendLike = items.find((i) => i.id === 'like:other-post:friend2');
  assert.ok(friendLike);
  assert.equal(friendLike.isFriendActivity, true);
  assert.equal(friendLike.title, "Ana Reyes liked Other's post");

  // Unconnected stranger liking someone else's post must NOT spam notifications
  assert.equal(items.some((i) => i.id === 'like:other-post:stranger'), false);
});

test('buildSocialNotifications includes Group Forums and pickNewSocialPopupAlerts skips baseline and notifies new arrivals', () => {
  const forums: GroupForum[] = [
    {
      id: 'f1',
      ownerId: 'friend1',
      name: 'TW-PH Squad',
      memberIds: ['me', 'friend1'],
      lastMessage: 'Airport pickup at 8pm',
      lastSenderId: 'friend1',
      lastSenderName: 'Mark David',
      createdAtMs: 1000,
      updatedAtMs: 6200,
    },
  ];

  const items = buildSocialNotifications({
    myUid: 'me',
    allProfiles: [makeProfile('friend1', 'Mark David', 5000)],
    followingIds: new Set(['friend1']),
    followerIds: new Set(['friend1']),
    conversations: [],
    groupForums: forums,
    posts: [],
    likes: [],
    comments: [],
    readState: createEmptyReadState(),
  });

  const forumItem = items.find((i) => i.forumId === 'f1');
  assert.ok(forumItem);
  assert.equal(forumItem.title, 'Mark David in TW-PH Squad');
  assert.equal(forumItem.unread, true);

  // Initial hydration records ids without firing phone popups
  const initialPick = pickNewSocialPopupAlerts(items, new Set(), true);
  assert.equal(initialPick.toNotify.length, 0);
  assert.deepEqual(initialPick.idsToMark, [forumItem.id]);

  // Subsequent arrival fires phone popup once
  const laterItems = [
    {
      ...forumItem,
      id: 'forum:f1:7000',
      body: 'Flight landed safely!',
      createdAtMs: 7000,
      unread: true,
    },
    forumItem,
  ];
  const livePick = pickNewSocialPopupAlerts(laterItems, new Set(initialPick.idsToMark), false);
  assert.equal(livePick.toNotify.length, 1);
  assert.equal(livePick.toNotify[0].id, 'forum:f1:7000');
});

