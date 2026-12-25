import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendVideoPreviewFragment,
  applyMentionSuggestion,
  buildChatThreadSyncOnDelete,
  buildChatThreadSyncOnEdit,
  buildConversationId,
  buildVideoRetrySrc,
  clampDisplayName,
  classifyVideoPlaybackError,
  computeProfileRelationshipStats,
  DAYLIFE_TTL_MS,
  extractActiveDaylifePosts,
  extractArchivedDaylifePosts,
  extractDaylifePosts,
  extractHttpsUrlsFromText,
  extractMentionHandlesFromText,
  filterFeedPosts,
  filterMentionCandidates,
  filterReelPosts,
  filterSocialProfiles,
  flattenGroupedDaylifePosts,
  formatAudioTime,
  formatCompactSocialCount,
  formatDaylifeRemainingTime,
  formatFileSize,
  formatRelativeSocialTime,
  formatSocialHandle,
  getActiveMentionQuery,
  getCommunitySwipeTarget,
  getConversationGhostState,
  getConversationMyNickname,
  getDaylifeExpiresAtMs,
  getDispatchTagMeta,
  getFriendRelation,
  getNextDaylifeIndex,
  getOtherParticipant,
  getPostKind,
  getWallPosts,
  getWallReels,
  getYouTubeEmbedUrl,
  groupDaylifeByAuthor,
  isDaylifeExpired,
  isDaylifePost,
  isFullscreenMobileChatActive,
  isLocalSocialMediaUrl,
  isMutualFriend,
  isReelPost,
  isSafeAudioUrl,
  isSafeCoverPhotoUrl,
  isSafeMediaUrl,
  isSafeSocialPhotoUrl,
  isWallVisitorPost,
  normalizeGroupForumMembers,
  orderConversationParticipants,
  parseByteRange,
  partitionConversationArtifacts,
  resolveMentionedUids,
  sanitizeBoardStyle,
  sanitizeChatTheme,
  sanitizeDispatchTag,
  sanitizeLocationTag,
  SOCIAL_LIMITS,
  splitTextWithLinks,
  splitTextWithMentionsAndLinks,
  stripFileExtension,
  truncateForLastMessage,
  validateVideoResolution,
} from './social';
import { CHAT_STICKER_PACKS, getStickerByUrl, isValidStickerUrl } from './chatStickers';
import { createMediaCoordinator } from './mediaCoordinator';
import {
  countUnreadConversations,
  countUnreadGroupForums,
  createEmptyReadState,
  isConversationUnread,
  isGroupForumUnread,
} from './socialNotifications';
import type { GroupForum, SocialConversation, SocialMessage, SocialPost, SocialProfile } from '../types';

test('conversation IDs are deterministic and sorted lexicographically', () => {
  assert.equal(buildConversationId('user_b', 'user_a'), 'user_a__user_b');
  assert.equal(buildConversationId('user_a', 'user_b'), 'user_a__user_b');
  assert.deepEqual(orderConversationParticipants('z9', 'a1'), ['a1', 'z9']);
  assert.throws(() => buildConversationId('same', 'same'));
  assert.throws(() => buildConversationId('', 'abc'));
});

test('mutual friend detection requires both following and follower edges', () => {
  const following = new Set(['u2', 'u3']);
  const followers = new Set(['u2', 'u4']);
  assert.equal(isMutualFriend(following, followers, 'u2'), true);
  assert.equal(isMutualFriend(following, followers, 'u3'), false);
  assert.equal(isMutualFriend(following, followers, 'u4'), false);
  assert.equal(isMutualFriend(following, followers, 'u9'), false);
});

test('handle formatting produces strict Firestore-safe lowercase slugs', () => {
  assert.equal(formatSocialHandle('  @Mark David! '), 'mark.david');
  assert.equal(formatSocialHandle('---Juan_2026---'), 'juan_2026');
  assert.equal(formatSocialHandle('A'.repeat(50)), 'a'.repeat(30));
  assert.equal(sanitizeLocationTag('TW-PH'), 'TW-PH');
  assert.equal(sanitizeLocationTag('US' as string), '');
});

test('media URL validation blocks XSS schemes and oversized or mismatched payloads', () => {
  assert.equal(isSafeMediaUrl('', 'none'), true);
  assert.equal(isSafeMediaUrl('https://example.com/photo.jpg', 'image'), true);
  assert.equal(isSafeMediaUrl('/api/social/media/abc-123.webp', 'image'), true);
  assert.equal(isSafeMediaUrl('data:image/jpeg;base64,aGVsbG8=', 'image'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)', 'image'), false);
  assert.equal(isSafeMediaUrl('http://insecure.example/a.jpg', 'image'), false);
  assert.equal(isSafeMediaUrl('/api/social/media/../../etc/passwd.jpg', 'image'), false);
  assert.equal(isSafeMediaUrl('/api/social/media/clip-99.mp4', 'video'), true);
  assert.equal(isSafeMediaUrl('https://cdn.example.com/clip.mp4', 'video'), true);
  assert.equal(isSafeMediaUrl('data:video/mp4;base64,AAAA', 'video'), false);
  assert.equal(isSafeMediaUrl('/api/social/media/pic.jpg', 'video'), false);
  assert.equal(isSafeSocialPhotoUrl('https://lh3.googleusercontent.com/a/avatar'), true);
  assert.equal(isSafeSocialPhotoUrl('javascript:alert(1)'), false);
});

test('feed filtering separates all, friends, following, and mine newest-first', () => {
  const posts: SocialPost[] = [
    {
      id: '1',
      ownerId: 'me',
      authorName: 'Me',
      authorUsername: 'me',
      caption: 'My post',
      mediaType: 'none',
      mediaUrl: '',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    {
      id: '2',
      ownerId: 'friend',
      authorName: 'Friend',
      authorUsername: 'friend',
      caption: 'Friend post',
      mediaType: 'none',
      mediaUrl: '',
      createdAtMs: 3000,
      updatedAtMs: 3000,
    },
    {
      id: '3',
      ownerId: 'followedOnly',
      authorName: 'Creator',
      authorUsername: 'creator',
      caption: 'Creator post',
      mediaType: 'none',
      mediaUrl: '',
      createdAtMs: 2000,
      updatedAtMs: 2000,
    },
    {
      id: '4',
      ownerId: 'stranger',
      authorName: 'Stranger',
      authorUsername: 'stranger',
      caption: 'Stranger post',
      mediaType: 'none',
      mediaUrl: '',
      createdAtMs: 4000,
      updatedAtMs: 4000,
    },
  ];
  const following = new Set(['friend', 'followedOnly']);
  const followers = new Set(['friend']);

  assert.deepEqual(filterFeedPosts(posts, 'all', 'me', following, followers).map((p) => p.id), ['4', '2', '3', '1']);
  assert.deepEqual(filterFeedPosts(posts, 'friends', 'me', following, followers).map((p) => p.id), ['2', '1']);
  assert.deepEqual(filterFeedPosts(posts, 'following', 'me', following, followers).map((p) => p.id), ['2', '3', '1']);
  assert.deepEqual(filterFeedPosts(posts, 'mine', 'me', following, followers).map((p) => p.id), ['1']);
});

test('profile filtering searches name, handle, bio, and excludes self', () => {
  const profiles: SocialProfile[] = [
    { uid: 'me', ownerId: 'me', displayName: 'Self', username: 'self', createdAtMs: 1, updatedAtMs: 1 },
    { uid: 'f1', ownerId: 'f1', displayName: 'Ana Reyes', username: 'ana.tw', bio: 'Taipei nurse', locationTag: 'TW', createdAtMs: 1, updatedAtMs: 1 },
    { uid: 'f2', ownerId: 'f2', displayName: 'Ben Cruz', username: 'ben.ph', bio: 'Manila dev', locationTag: 'PH', createdAtMs: 1, updatedAtMs: 1 },
  ];
  const following = new Set(['f1']);
  const followers = new Set(['f1', 'f2']);

  assert.deepEqual(filterSocialProfiles(profiles, 'discover', '', 'me', following, followers).map((p) => p.uid), ['f1', 'f2']);
  assert.deepEqual(filterSocialProfiles(profiles, 'friends', '', 'me', following, followers).map((p) => p.uid), ['f1']);
  assert.deepEqual(filterSocialProfiles(profiles, 'followers', '', 'me', following, followers).map((p) => p.uid), ['f1', 'f2']);
  assert.deepEqual(filterSocialProfiles(profiles, 'discover', '@ben', 'me', following, followers).map((p) => p.uid), ['f2']);
  assert.deepEqual(filterSocialProfiles(profiles, 'discover', 'taipei', 'me', following, followers).map((p) => p.uid), ['f1']);
});

test('relative timestamps and message previews format cleanly', () => {
  const now = 1_766_500_000_000;
  assert.equal(formatRelativeSocialTime(now - 10_000, now), 'Just now');
  assert.equal(formatRelativeSocialTime(now - 5 * 60_000, now), '5m ago');
  assert.equal(formatRelativeSocialTime(now - 3 * 3600_000, now), '3h ago');
  assert.equal(formatRelativeSocialTime(now - 2 * 86400_000, now), '2d ago');
  assert.equal(truncateForLastMessage('   ', 'image'), 'Sent a photo');
  assert.equal(truncateForLastMessage('   ', 'video'), 'Sent a video');
  assert.equal(truncateForLastMessage('Hello   world', 'none'), 'Hello world');
  assert.equal(clampDisplayName('   ', 'Budgeter'), 'Budgeter');

  const conv: SocialConversation = {
    id: 'a__b',
    participantA: 'a',
    participantB: 'b',
    participantAName: 'Alice',
    participantBName: 'Bob',
    lastMessage: 'Hi',
    lastSenderId: 'a',
    createdAtMs: now,
    updatedAtMs: now,
  };
  assert.equal(getOtherParticipant(conv, 'a').displayName, 'Bob');
  assert.equal(getOtherParticipant(conv, 'b').displayName, 'Alice');
});

test('cover photo validation and wall post timeline filtering work cleanly', () => {
  assert.equal(isSafeCoverPhotoUrl(''), true);
  assert.equal(isSafeCoverPhotoUrl('https://cdn.example.com/cover.jpg'), true);
  assert.equal(isSafeCoverPhotoUrl('/api/social/media/cover-1.webp'), true);
  assert.equal(isSafeCoverPhotoUrl('data:image/jpeg;base64,aGVsbG8='), true);
  assert.equal(isSafeCoverPhotoUrl('javascript:alert(1)'), false);
  assert.equal(isSafeCoverPhotoUrl('/api/social/media/clip.mp4'), false);
  assert.equal(isSafeSocialPhotoUrl('/api/social/media/avatar-2.png'), true);

  const posts: SocialPost[] = [
    {
      id: 'own',
      ownerId: 'alice',
      authorName: 'Alice',
      authorUsername: 'alice',
      caption: 'My status',
      mediaType: 'none',
      mediaUrl: '',
      createdAtMs: 1000,
      updatedAtMs: 1000,
    },
    {
      id: 'visitor',
      ownerId: 'bob',
      authorName: 'Bob',
      authorUsername: 'bob',
      wallOwnerId: 'alice',
      wallOwnerName: 'Alice',
      caption: 'Happy birthday Alice!',
      mediaType: 'none',
      mediaUrl: '',
      createdAtMs: 3000,
      updatedAtMs: 3000,
    },
    {
      id: 'aliceOnBob',
      ownerId: 'alice',
      authorName: 'Alice',
      authorUsername: 'alice',
      wallOwnerId: 'bob',
      wallOwnerName: 'Bob',
      caption: 'Thanks Bob!',
      mediaType: 'none',
      mediaUrl: '',
      createdAtMs: 4000,
      updatedAtMs: 4000,
    },
  ];

  assert.equal(isWallVisitorPost(posts[0]), false);
  assert.equal(isWallVisitorPost(posts[1]), true);
  assert.deepEqual(getWallPosts(posts, 'alice').map((p) => p.id), ['visitor', 'own']);
  assert.deepEqual(getWallPosts(posts, 'bob').map((p) => p.id), ['aliceOnBob']);
});

test('friend request relation and board style sanitizer behave accurately', () => {
  const following = new Set(['friend', 'sent']);
  const followers = new Set(['friend', 'incoming']);

  assert.equal(getFriendRelation(following, followers, 'friend'), 'friends');
  assert.equal(getFriendRelation(following, followers, 'sent'), 'requested');
  assert.equal(getFriendRelation(following, followers, 'incoming'), 'incoming');
  assert.equal(getFriendRelation(following, followers, 'stranger'), 'none');
  assert.equal(getFriendRelation(following, followers, ''), 'none');

  const profiles: SocialProfile[] = [
    { uid: 'me', ownerId: 'me', displayName: 'Me', username: 'me', createdAtMs: 1, updatedAtMs: 1 },
    { uid: 'friend', ownerId: 'friend', displayName: 'Friend', username: 'f', createdAtMs: 1, updatedAtMs: 1 },
    { uid: 'sent', ownerId: 'sent', displayName: 'Sent', username: 's', createdAtMs: 1, updatedAtMs: 1 },
    { uid: 'incoming', ownerId: 'incoming', displayName: 'Incoming', username: 'i', createdAtMs: 1, updatedAtMs: 1 },
  ];
  assert.deepEqual(
    filterSocialProfiles(profiles, 'requests', '', 'me', following, followers).map((p) => p.uid),
    ['incoming']
  );

  assert.equal(sanitizeBoardStyle('transparent'), 'transparent');
  assert.equal(sanitizeBoardStyle('banner'), 'banner');
  assert.equal(sanitizeBoardStyle('unknown'), 'banner');
  assert.equal(sanitizeBoardStyle(undefined), 'banner');
});

test('video resolution labeling accepts any positive dimensions without blocking uploads', () => {
  assert.deepEqual(validateVideoResolution(640, 360), { ok: true, shortEdge: 360, label: '360p' });
  assert.deepEqual(validateVideoResolution(360, 640), { ok: true, shortEdge: 360, label: '360p' });
  assert.deepEqual(validateVideoResolution(854, 480), { ok: true, shortEdge: 480, label: '480p' });
  assert.deepEqual(validateVideoResolution(480, 854), { ok: true, shortEdge: 480, label: '480p' });
  assert.deepEqual(validateVideoResolution(1280, 720), { ok: true, shortEdge: 720, label: '720p' });
  assert.deepEqual(validateVideoResolution(720, 1280), { ok: true, shortEdge: 720, label: '720p' });
  assert.deepEqual(validateVideoResolution(1920, 1080), { ok: true, shortEdge: 1080, label: '1080p' });
  assert.deepEqual(validateVideoResolution(1080, 1920), { ok: true, shortEdge: 1080, label: '1080p' });
  assert.deepEqual(validateVideoResolution(2560, 1440), { ok: true, shortEdge: 1440, label: '1440p' });
  assert.deepEqual(validateVideoResolution(3840, 2160), { ok: true, shortEdge: 2160, label: '4K' });
  assert.deepEqual(validateVideoResolution(2160, 3840), { ok: true, shortEdge: 2160, label: '4K' });
  assert.deepEqual(validateVideoResolution(4096, 2160), { ok: true, shortEdge: 2160, label: '4K' });
  assert.deepEqual(validateVideoResolution(426, 240), { ok: true, shortEdge: 240, label: '240p' });
  assert.deepEqual(validateVideoResolution(7680, 4320), { ok: true, shortEdge: 4320, label: '4K' });

  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(512 * 1024), '512 KB');
  assert.equal(formatFileSize(12.5 * 1024 * 1024), '12.5 MB');
  assert.equal(formatFileSize(1024 * 1024 * 1024), '1.00 GB');
});

test('unlimited MB upload limits, wide video formats, audio URL validator, and audio formatting helpers work accurately', () => {
  assert.equal(SOCIAL_LIMITS.maxUploadBytes, null);
  assert.equal(SOCIAL_LIMITS.maxVideoUploadBytes, null);
  assert.equal(SOCIAL_LIMITS.maxAudioUploadBytes, null);
  assert.equal(SOCIAL_LIMITS.maxFileUploadBytes, null);
  assert.equal(SOCIAL_LIMITS.uploadChunkBytes, 4 * 1024 * 1024);

  assert.equal(isSafeMediaUrl('/api/social/media/clip-1.mp4', 'video'), true);
  assert.equal(isSafeMediaUrl('/api/social/media/clip-2.mov', 'video'), true);
  assert.equal(isSafeMediaUrl('/api/social/media/clip-3.m4v', 'video'), true);
  assert.equal(isSafeMediaUrl('/api/social/media/clip-4.3gp', 'video'), true);
  assert.equal(isSafeMediaUrl('/api/social/media/clip-5.mkv', 'video'), true);

  assert.equal(isSafeAudioUrl('/api/social/media/track-123.mp3'), true);
  assert.equal(isSafeAudioUrl('/api/social/media/track_456.m4a'), true);
  assert.equal(isSafeAudioUrl('/api/social/media/track.wav'), true);
  assert.equal(isSafeAudioUrl('/api/social/media/track.ogg'), true);
  assert.equal(isSafeAudioUrl('https://cdn.example.com/song.mp3'), true);
  assert.equal(isSafeAudioUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAudioUrl('http://insecure.example.com/song.mp3'), false);
  assert.equal(isSafeAudioUrl('/api/social/media/video.mp4'), false);
  assert.equal(isSafeAudioUrl(''), false);

  assert.equal(formatAudioTime(0), '0:00');
  assert.equal(formatAudioTime(9.8), '0:09');
  assert.equal(formatAudioTime(125), '2:05');
  assert.equal(formatAudioTime(-5), '0:00');
  assert.equal(stripFileExtension('sunset_vibes.mp3'), 'sunset vibes');
});

test('parseByteRange handles standard, open-ended, suffix, and invalid ranges accurately', () => {
  assert.equal(parseByteRange(undefined, 1000), null);
  assert.deepEqual(parseByteRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseByteRange('bytes=500-', 1000), { start: 500, end: 999 });
  assert.deepEqual(parseByteRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseByteRange('bytes=-5000', 1000), { start: 0, end: 999 });
  assert.deepEqual(parseByteRange('bytes=0-5000', 1000), { start: 0, end: 999 });
  assert.equal(parseByteRange('bytes=1000-1200', 1000), 'invalid');
  assert.equal(parseByteRange('bytes=200-100', 1000), 'invalid');
  assert.equal(parseByteRange('bytes=-0', 1000), 'invalid');
  assert.equal(parseByteRange('bytes=-', 1000), 'invalid');
  assert.equal(parseByteRange('items=0-5', 1000), 'invalid');

  assert.equal(
    appendVideoPreviewFragment('/api/social/media/abc.mp4'),
    '/api/social/media/abc.mp4#t=0.001'
  );
  assert.equal(
    appendVideoPreviewFragment('https://cdn.example.com/v.mp4#t=5'),
    'https://cdn.example.com/v.mp4#t=5'
  );

  assert.equal(
    getYouTubeEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
  );
  assert.equal(
    getYouTubeEmbedUrl('https://youtu.be/dQw4w9WgXcQ?t=10'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
  );
  assert.equal(
    getYouTubeEmbedUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
  );
  assert.equal(getYouTubeEmbedUrl('https://cdn.example.com/video.mp4'), null);
  assert.equal(getYouTubeEmbedUrl('javascript:alert(1)'), null);
});

test('Daylife selectors handle 24h expiry, archive, and strict Post/Reels/Daylife separation', () => {
  const nowMs = 100_000_000;
  const samplePosts: SocialPost[] = [
    {
      id: 'feed-photo',
      ownerId: 'u1',
      authorName: 'Ana',
      authorUsername: 'ana',
      caption: 'Sunset',
      mediaType: 'image',
      mediaUrl: '/api/social/media/photo1.jpg',
      postKind: 'post',
      createdAtMs: nowMs - 1000,
      updatedAtMs: nowMs - 1000,
    },
    {
      id: 'daylife-photo-music',
      ownerId: 'u2',
      authorName: 'Mark',
      authorUsername: 'mark',
      caption: 'Cave + holiday track',
      mediaType: 'image',
      mediaUrl: '/api/social/media/cave.jpg',
      audioUrl: '/api/social/media/song.mp3',
      audioTitle: 'Christmas Groove',
      postKind: 'daylife',
      expiresAtMs: nowMs + 6 * 60 * 60 * 1000,
      createdAtMs: nowMs - 500,
      updatedAtMs: nowMs - 500,
    },
    {
      id: 'reel-video',
      ownerId: 'u3',
      authorName: 'Mei',
      authorUsername: 'mei',
      caption: 'Taipei 101 Reel',
      mediaType: 'video',
      mediaUrl: '/api/social/media/reel.mp4',
      postKind: 'reel',
      createdAtMs: nowMs - 300,
      updatedAtMs: nowMs - 300,
    },
    {
      id: 'daylife-expired',
      ownerId: 'u2',
      authorName: 'Mark',
      authorUsername: 'mark',
      caption: 'Yesterday Daylife',
      mediaType: 'video',
      mediaUrl: '/api/social/media/clip.mp4',
      postKind: 'daylife',
      createdAtMs: nowMs - DAYLIFE_TTL_MS - 60_000,
      updatedAtMs: nowMs - DAYLIFE_TTL_MS - 60_000,
    },
  ];

  assert.equal(getPostKind(samplePosts[0]), 'post');
  assert.equal(isDaylifePost(samplePosts[0]), false);
  assert.equal(isDaylifePost(samplePosts[1]), true);
  assert.equal(isDaylifePost(samplePosts[2]), false);
  assert.equal(isReelPost(samplePosts[2]), true);
  assert.equal(isDaylifeExpired(samplePosts[1], nowMs), false);
  assert.equal(isDaylifeExpired(samplePosts[3], nowMs), true);
  assert.equal(formatDaylifeRemainingTime(samplePosts[1], nowMs), '6h left');
  assert.equal(formatDaylifeRemainingTime(samplePosts[3], nowMs), 'Archived');
  assert.equal(getDaylifeExpiresAtMs(samplePosts[3]), samplePosts[3].createdAtMs + DAYLIFE_TTL_MS);

  // Active Daylife contains only unexpired daylife items
  const activeDaylife = extractActiveDaylifePosts(samplePosts, nowMs);
  assert.deepEqual(activeDaylife.map((p) => p.id), ['daylife-photo-music']);
  assert.deepEqual(extractDaylifePosts(samplePosts, nowMs).map((p) => p.id), ['daylife-photo-music']);

  // Archived Daylife contains only the owner's expired daylife items
  assert.deepEqual(extractArchivedDaylifePosts(samplePosts, 'u2', nowMs).map((p) => p.id), ['daylife-expired']);
  assert.equal(extractArchivedDaylifePosts(samplePosts, 'u1', nowMs).length, 0);

  // Strict separation across Feed, Reels, and Board
  assert.deepEqual(
    filterFeedPosts(samplePosts, 'all', 'u1', new Set(), new Set()).map((p) => p.id),
    ['feed-photo']
  );
  assert.deepEqual(
    filterReelPosts(samplePosts, 'all', 'u1', new Set(), new Set()).map((p) => p.id),
    ['reel-video']
  );
  assert.equal(getWallPosts(samplePosts, 'u2').length, 0);
  assert.deepEqual(getWallReels(samplePosts, 'u3').map((p) => p.id), ['reel-video']);

  assert.equal(getNextDaylifeIndex(0, -1, 3), 0);
  assert.equal(getNextDaylifeIndex(0, 1, 3), 1);
  assert.equal(getNextDaylifeIndex(2, 1, 3), 2);
  assert.equal(getNextDaylifeIndex(0, 1, 0), -1);
});

test('chat nicknames, themes, ghost state, and file URLs behave securely', () => {
  const conv: SocialConversation = {
    id: 'alice__bob',
    participantA: 'alice',
    participantB: 'bob',
    participantAName: 'Alice Original',
    participantBName: 'Bob Original',
    nicknameA: 'Ali',
    nicknameB: 'Bobby',
    chatTheme: 'sunset',
    ghostedByA: true,
    ghostedByB: false,
    lastMessage: '',
    lastSenderId: 'alice',
    createdAtMs: 1000,
    updatedAtMs: 2000,
  };

  const otherForAlice = getOtherParticipant(conv, 'alice');
  assert.equal(otherForAlice.displayName, 'Bobby');
  assert.equal(otherForAlice.originalName, 'Bob Original');
  assert.equal(otherForAlice.nickname, 'Bobby');
  assert.equal(getConversationMyNickname(conv, 'alice'), 'Ali');

  const aliceGhost = getConversationGhostState(conv, 'alice');
  assert.deepEqual(aliceGhost, { ghostedByMe: true, ghostedByOther: false, isGhosted: true });

  const bobGhost = getConversationGhostState(conv, 'bob');
  assert.deepEqual(bobGhost, { ghostedByMe: false, ghostedByOther: true, isGhosted: true });

  assert.equal(sanitizeChatTheme('ocean'), 'ocean');
  assert.equal(sanitizeChatTheme('midnight'), 'midnight');
  assert.equal(sanitizeChatTheme('neon-invalid'), 'default');

  assert.equal(isSafeMediaUrl('/api/social/media/receipt-01.pdf', 'file'), true);
  assert.equal(isSafeMediaUrl('/api/social/media/sheet.xlsx', 'file'), true);
  assert.equal(isSafeMediaUrl('/api/social/media/evil.html', 'file'), false);
  assert.equal(isSafeMediaUrl('javascript:alert(1)', 'file'), false);
  assert.equal(truncateForLastMessage('   ', 'file'), 'Sent a file');
});

test('extractHttpsUrlsFromText, splitTextWithLinks, and partitionConversationArtifacts extract photos, files, and links cleanly', () => {
  const text = 'Check https://budgetledger.app/guide, and https://example.com/form?a=1. Ignore http://bad.example';
  assert.deepEqual(extractHttpsUrlsFromText(text), [
    'https://budgetledger.app/guide',
    'https://example.com/form?a=1',
  ]);

  const segments = splitTextWithLinks('See https://example.com/docs today!');
  assert.deepEqual(segments, [
    { type: 'text', value: 'See ' },
    { type: 'link', value: 'https://example.com/docs' },
    { type: 'text', value: ' today!' },
  ]);

  const messages: SocialMessage[] = [
    {
      id: 'm1',
      ownerId: 'alice',
      text: 'Receipt https://bank.example/tx1',
      mediaType: 'image',
      mediaUrl: '/api/social/media/img1.jpg',
      createdAtMs: 100,
    },
    {
      id: 'm2',
      ownerId: 'bob',
      text: 'Contract PDF',
      mediaType: 'file',
      mediaUrl: '/api/social/media/doc1.pdf',
      fileName: 'Contract.pdf',
      fileSize: 20480,
      createdAtMs: 200,
    },
    {
      id: 'm3',
      ownerId: 'alice',
      text: 'Unsafe',
      mediaType: 'file',
      mediaUrl: '/api/social/media/xss.html',
      createdAtMs: 300,
    },
    {
      id: 'm4',
      ownerId: 'bob',
      text: 'Clip & link https://taipei.example/mrt',
      mediaType: 'video',
      mediaUrl: '/api/social/media/vid1.mp4',
      createdAtMs: 400,
    },
  ];

  const partitioned = partitionConversationArtifacts(messages);
  assert.deepEqual(
    partitioned.photosAndVideos.map((m) => m.id),
    ['m4', 'm1']
  );
  assert.deepEqual(
    partitioned.files.map((m) => m.id),
    ['m2']
  );
  assert.deepEqual(
    partitioned.links.map((l) => l.url),
    ['https://taipei.example/mrt', 'https://bank.example/tx1']
  );
});

test('media coordinator pauses all other active players cleanly', () => {
  const coordinator = createMediaCoordinator();
  const paused: string[] = [];
  const unreg1 = coordinator.register('p1', () => paused.push('p1'));
  const unreg2 = coordinator.register('p2', () => paused.push('p2'));
  const unreg3 = coordinator.register('p3', () => paused.push('p3'));

  assert.equal(coordinator.size(), 3);
  coordinator.notifyStarted('p2');
  assert.deepEqual(paused, ['p1', 'p3']);

  paused.length = 0;
  unreg1();
  assert.equal(coordinator.size(), 2);
  coordinator.pauseAll();
  assert.deepEqual(paused, ['p2', 'p3']);

  unreg2();
  unreg3();
  assert.equal(coordinator.size(), 0);
});

test('groupDaylifeByAuthor combines multiple Daylife posts per author without separating them', () => {
  const nowMs = Date.now();
  const samplePosts: SocialPost[] = [
    {
      id: 'alice-photo-song-older',
      ownerId: 'alice',
      authorName: 'Alice',
      authorUsername: 'alice',
      caption: 'Morning',
      mediaType: 'image',
      mediaUrl: '/api/social/media/a1.jpg',
      audioUrl: '/api/social/media/s1.mp3',
      audioTitle: 'Old Track',
      postKind: 'daylife',
      expiresAtMs: nowMs + 10_000,
      createdAtMs: nowMs - 300,
      updatedAtMs: nowMs - 300,
    },
    {
      id: 'bob-video',
      ownerId: 'bob',
      authorName: 'Bob',
      authorUsername: 'bob',
      caption: 'Afternoon clip',
      mediaType: 'video',
      mediaUrl: '/api/social/media/b1.mp4',
      postKind: 'daylife',
      expiresAtMs: nowMs + 10_000,
      createdAtMs: nowMs - 200,
      updatedAtMs: nowMs - 200,
    },
    {
      id: 'alice-video-newer',
      ownerId: 'alice',
      authorName: 'Alice Updated',
      authorUsername: 'alice',
      caption: 'Night view',
      mediaType: 'video',
      mediaUrl: '/api/social/media/a2.mp4',
      postKind: 'daylife',
      expiresAtMs: nowMs + 10_000,
      createdAtMs: nowMs - 100,
      updatedAtMs: nowMs - 100,
    },
    {
      id: 'charlie-regular-post',
      ownerId: 'charlie',
      authorName: 'Charlie',
      authorUsername: 'charlie',
      caption: 'Feed post photo',
      mediaType: 'image',
      mediaUrl: '/api/social/media/c1.jpg',
      postKind: 'post',
      createdAtMs: nowMs - 50,
      updatedAtMs: nowMs - 50,
    },
  ];

  const grouped = groupDaylifeByAuthor(samplePosts, nowMs);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].authorId, 'alice');
  assert.equal(grouped[0].authorName, 'Alice Updated');
  assert.deepEqual(
    grouped[0].posts.map((p) => p.id),
    ['alice-video-newer', 'alice-photo-song-older']
  );
  assert.equal(grouped[1].authorId, 'bob');

  const flattened = flattenGroupedDaylifePosts(grouped);
  assert.deepEqual(
    flattened.map((p) => p.id),
    ['alice-video-newer', 'alice-photo-song-older', 'bob-video']
  );
});

test('computeProfileRelationshipStats counts friends, followers, and familiar mutual friends accurately', () => {
  const stats = computeProfileRelationshipStats({
    myUid: 'me',
    myFollowingIds: new Set(['mutual1', 'mutual2', 'oneway', 'target']),
    myFollowerIds: new Set(['mutual1', 'mutual2', 'fan']),
    targetUid: 'target',
    targetFollowingIds: new Set(['mutual1', 'mutual2', 'targetFriendOnly', 'me', 'target']),
    targetFollowerIds: new Set(['mutual1', 'mutual2', 'targetFriendOnly', 'targetFollowerOnly', 'me']),
  });

  assert.equal(stats.friendsCount, 4);
  assert.equal(stats.followersCount, 5);
  assert.equal(stats.followingCount, 5);
  assert.equal(stats.familiarFriendsCount, 2);
  assert.deepEqual(stats.familiarFriendIds, ['mutual1', 'mutual2']);
});

test('getCommunitySwipeTarget handles smooth horizontal swipe thresholds and boundaries', () => {
  assert.deepEqual(getCommunitySwipeTarget('feed', -95, 12), { target: 'wall', direction: 'next' });
  assert.deepEqual(getCommunitySwipeTarget('wall', 95, -10), { target: 'feed', direction: 'prev' });
  assert.deepEqual(getCommunitySwipeTarget('wall', -100, 10), { target: 'friends', direction: 'next' });
  assert.equal(getCommunitySwipeTarget('feed', 100, 0), null);
  assert.equal(getCommunitySwipeTarget('messages', -100, 0), null);
  assert.equal(getCommunitySwipeTarget('feed', -40, 5), null);
  assert.equal(getCommunitySwipeTarget('feed', -90, 80), null);
  assert.equal(getCommunitySwipeTarget('notifications', -100, 0), null);
});

test('normalizeGroupForumMembers and unread message helpers track Group Forums & DMs cleanly', () => {
  assert.deepEqual(
    normalizeGroupForumMembers('owner1', ['m2', 'owner1', ' m3 ', '', 'm2']),
    ['owner1', 'm2', 'm3']
  );

  const convs: SocialConversation[] = [
    {
      id: 'me__alice',
      participantA: 'alice',
      participantB: 'me',
      participantAName: 'Alice',
      participantBName: 'Me',
      lastMessage: 'Hey there',
      lastSenderId: 'alice',
      createdAtMs: 1000,
      updatedAtMs: 2000,
    },
    {
      id: 'bob__me',
      participantA: 'bob',
      participantB: 'me',
      participantAName: 'Bob',
      participantBName: 'Me',
      lastMessage: 'Sent by me',
      lastSenderId: 'me',
      createdAtMs: 1000,
      updatedAtMs: 3000,
    },
  ];

  const forums: GroupForum[] = [
    {
      id: 'forum1',
      ownerId: 'alice',
      name: 'TW-PH Remittance Tips',
      memberIds: ['alice', 'me', 'bob'],
      lastMessage: 'Check today rates!',
      lastSenderId: 'alice',
      lastSenderName: 'Alice',
      createdAtMs: 1000,
      updatedAtMs: 5000,
    },
    {
      id: 'forum2',
      ownerId: 'me',
      name: 'Budget Squad',
      memberIds: ['me', 'bob'],
      lastMessage: 'Updated sheet',
      lastSenderId: 'me',
      lastSenderName: 'Me',
      createdAtMs: 1000,
      updatedAtMs: 6000,
    },
  ];

  const readState = createEmptyReadState();
  readState.lastReadByConv['me__alice'] = 1500;
  readState.lastReadByForum['forum1'] = 4000;

  assert.equal(isConversationUnread(convs[0], 'me', readState.lastReadByConv), true);
  assert.equal(isConversationUnread(convs[1], 'me', readState.lastReadByConv), false);
  assert.equal(countUnreadConversations(convs, 'me', readState.lastReadByConv), 1);

  assert.equal(isGroupForumUnread(forums[0], 'me', readState.lastReadByForum), true);
  assert.equal(isGroupForumUnread(forums[1], 'me', readState.lastReadByForum), false);
  assert.equal(countUnreadGroupForums(forums, 'me', readState.lastReadByForum), 1);

  readState.lastReadByForum['forum1'] = 5000;
  assert.equal(countUnreadGroupForums(forums, 'me', readState.lastReadByForum), 0);
});

test('mention query detection, replacement, UID resolution, and mixed link/mention tokenization work accurately', () => {
  assert.deepEqual(getActiveMentionQuery('Hello @dav', 10), {
    start: 6,
    end: 10,
    query: 'dav',
  });
  assert.deepEqual(getActiveMentionQuery('@', 1), {
    start: 0,
    end: 1,
    query: '',
  });
  assert.equal(getActiveMentionQuery('user@gmail.com', 14), null);

  const applied = applyMentionSuggestion('Shoutout @da today', { start: 9, end: 12 }, 'Davidyy');
  assert.equal(applied.nextText, 'Shoutout @davidyy today');

  const sampleProfiles: SocialProfile[] = [
    { uid: 'me', ownerId: 'me', displayName: 'Self', username: 'me', createdAtMs: 1, updatedAtMs: 1 },
    { uid: 'u1', ownerId: 'u1', displayName: 'Mark David', username: 'daviddyy', createdAtMs: 1, updatedAtMs: 1 },
    { uid: 'u2', ownerId: 'u2', displayName: 'Ana Reyes', username: 'ana.tw', createdAtMs: 1, updatedAtMs: 1 },
    { uid: 'u3', ownerId: 'u3', displayName: 'Ben Cruz', username: 'ben', createdAtMs: 1, updatedAtMs: 1 },
  ];

  const candidates = filterMentionCandidates(
    sampleProfiles,
    '',
    'me',
    new Set(['u2']),
    new Set(['u2']),
    5
  );
  assert.equal(candidates[0].uid, 'u2');
  assert.equal(candidates.some((c) => c.uid === 'me'), false);

  assert.deepEqual(
    extractMentionHandlesFromText('Hi @Daviddyy and @ana.tw, email user@gmail.com ok!'),
    ['daviddyy', 'ana.tw']
  );
  assert.deepEqual(
    resolveMentionedUids('Thanks @daviddyy and @ana.tw and @daviddyy!', sampleProfiles),
    ['u1', 'u2']
  );

  const tokens = splitTextWithMentionsAndLinks('Hey @daviddyy see https://budgetledger.app/x!');
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Hey ' },
    { type: 'mention', value: '@daviddyy', handle: 'daviddyy' },
    { type: 'text', value: ' see ' },
    { type: 'link', value: 'https://budgetledger.app/x' },
    { type: 'text', value: '!' },
  ]);

  assert.equal(sanitizeDispatchTag('tip'), 'tip');
  assert.equal(sanitizeDispatchTag('invalid' as string), '');
  assert.equal(getDispatchTagMeta('milestone').badgeText, 'Milestone');
  assert.equal(formatCompactSocialCount(42), '42');
  assert.equal(formatCompactSocialCount(1250), '1.3K');
});

test('chat stickers validate URIs, preview cleanly, and exclude stickers from shared media/file drawer', () => {
  assert.ok(CHAT_STICKER_PACKS.length >= 3);
  const first = CHAT_STICKER_PACKS[0].stickers[0];
  assert.equal(isValidStickerUrl(first.uri), true);
  assert.equal(isValidStickerUrl('sticker://unknown/nope'), false);
  assert.equal(isValidStickerUrl('javascript:alert(1)'), false);
  assert.deepEqual(getStickerByUrl(first.uri), first);
  assert.equal(getStickerByUrl('sticker://unknown/nope'), null);

  assert.equal(isSafeMediaUrl(first.uri, 'sticker'), true);
  assert.equal(isSafeMediaUrl('https://evil.example/a.png', 'sticker'), false);
  assert.equal(truncateForLastMessage('', 'sticker'), 'Sent a sticker');

  const artifacts = partitionConversationArtifacts([
    {
      id: 'm-sticker',
      ownerId: 'me',
      text: '',
      mediaType: 'sticker',
      mediaUrl: first.uri,
      createdAtMs: 100,
    },
    {
      id: 'm-photo',
      ownerId: 'me',
      text: '',
      mediaType: 'image',
      mediaUrl: '/api/social/media/pic.jpg',
      createdAtMs: 200,
    },
  ]);
  assert.equal(artifacts.photosAndVideos.length, 1);
  assert.equal(artifacts.files.length, 0);
  assert.equal(artifacts.links.length, 0);
});

test('fullscreen mobile chat detection and message edit/delete parent sync helpers behave accurately', () => {
  assert.equal(isFullscreenMobileChatActive('messages', 'conv1', null), true);
  assert.equal(isFullscreenMobileChatActive('messages', null, 'forum1'), true);
  assert.equal(isFullscreenMobileChatActive('messages', null, null), false);
  assert.equal(isFullscreenMobileChatActive('feed', 'conv1', null), false);

  assert.deepEqual(
    buildChatThreadSyncOnEdit({
      editedMessageId: 'm2',
      editedMediaType: 'none',
      nextText: 'Updated supper time 8pm',
      latestMessageId: 'm2',
      pinnedMessageId: 'm2',
    }),
    {
      lastMessage: 'Updated supper time 8pm',
      pinnedMessageText: 'Updated supper time 8pm',
    }
  );

  assert.deepEqual(
    buildChatThreadSyncOnEdit({
      editedMessageId: 'm1',
      editedMediaType: 'none',
      nextText: 'Older msg edited',
      latestMessageId: 'm2',
      pinnedMessageId: 'm9',
    }),
    {}
  );

  assert.deepEqual(
    buildChatThreadSyncOnDelete({
      deletedMessageId: 'm2',
      pinnedMessageId: 'm2',
      remainingLatest: {
        text: 'Previous note',
        mediaType: 'none',
        ownerId: 'u2',
        senderName: 'Ana',
      },
    }),
    {
      lastMessage: 'Previous note',
      lastSenderId: 'u2',
      lastSenderName: 'Ana',
      pinnedMessageId: '',
      pinnedMessageText: '',
      pinnedMessageMediaType: 'none',
      pinnedMessageSenderId: '',
    }
  );

  const emptySync = buildChatThreadSyncOnDelete({
    deletedMessageId: 'm1',
    pinnedMessageId: 'm1',
    remainingLatest: null,
  });
  assert.equal(emptySync.lastMessage, '');
  assert.equal('lastSenderId' in emptySync, false);
  assert.equal(emptySync.pinnedMessageId, '');
});

test('video retry URL builder and playback error diagnosis distinguish missing session videos from format/network failures', () => {
  const localSrc = '/api/social/media/demo-clip.mp4';
  const extSrc = 'https://cdn.example.com/demo-clip.mp4';

  assert.equal(isLocalSocialMediaUrl(localSrc), true);
  assert.equal(isLocalSocialMediaUrl(extSrc), false);

  assert.equal(buildVideoRetrySrc(localSrc, 0, 12345), `${localSrc}#t=0.001`);
  assert.equal(buildVideoRetrySrc(localSrc, 1, 12345), localSrc);
  assert.equal(buildVideoRetrySrc(localSrc, 2, 12345), `${localSrc}?r=12345`);
  assert.equal(buildVideoRetrySrc(extSrc, 2, 12345), extSrc);

  const missing = classifyVideoPlaybackError({ src: localSrc, headStatus: 404 });
  assert.equal(missing.reason, 'missing');
  assert.equal(missing.canRetry, false);
  assert.match(missing.title, /no longer available/i);

  const gone = classifyVideoPlaybackError({ src: localSrc, headStatus: 410 });
  assert.equal(gone.reason, 'missing');
  assert.equal(gone.canRetry, false);

  const transientLocal = classifyVideoPlaybackError({ src: localSrc, headStatus: 200 });
  assert.equal(transientLocal.reason, 'format');
  assert.equal(transientLocal.canRetry, true);

  const externalFail = classifyVideoPlaybackError({ src: extSrc, headStatus: 404 });
  assert.equal(externalFail.reason, 'external');
  assert.equal(externalFail.canRetry, true);
});





