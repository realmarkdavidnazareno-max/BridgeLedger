import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  AtSign,
  Bell,
  Camera,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Download,
  FileText,
  Film,
  Flag,
  Ghost,
  Heart,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Music,
  Paperclip,
  Pencil,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Search,
  Send,
  Smile,
  Sparkles,
  Trash2,
  UserCheck,
  UserCircle2,
  UserPlus,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  ChatThemeId,
  GroupForum,
  GroupForumMessage,
  SocialCollageLayout,
  SocialConversation,
  SocialDispatchTag,
  SocialLocationTag,
  SocialMediaType,
  SocialMessage,
  SocialPost,
  SocialPostKind,
  SocialProfile,
  UserProfileData,
} from '../types';
import {
  createGroupForum,
  createSocialPost,
  declineFriendRequest,
  deleteChatMessage,
  deleteGroupForum,
  deleteGroupForumMessage,
  editChatMessage,
  editGroupForumMessage,
  ensureMySocialProfile,
  fetchLatestSocialPosts,
  fetchProfileSocialCounts,
  followUser,
  leaveGroupForum,
  listSocialProfiles,
  openOrCreateConversation,
  pinConversationMessage,
  pinGroupForumMessage,
  sendChatMessage,
  sendGroupForumMessage,
  subscribeFollowEdges,
  subscribeGroupForumMessages,
  subscribeMessages,
  subscribeMyConversations,
  subscribeMyDaylifePosts,
  subscribeMyGroupForums,
  subscribeSocialPostActivity,
  subscribeSocialPosts,
  toggleConversationGhost,
  unfollowUser,
  updateConversationNicknames,
  updateConversationTheme,
  updateGroupForumDetails,
  updateGroupForumMembers,
  updateGroupForumTheme,
  updateMySocialProfile,
  uploadCollagePhotoFiles,
  uploadSocialAttachmentFile,
  uploadSocialAudioFile,
  uploadSocialMediaFile,
} from '../lib/socialStore';
import { SUPPORTED_VIDEO_EXT_RE, VIDEO_FILE_INPUT_ACCEPT } from '../utils/videoUpload';
import {
  CHAT_THEMES,
  COMMUNITY_SWIPE_TABS,
  filterFeedPosts,
  filterReelPosts,
  filterSocialProfiles,
  flattenGroupedDaylifePosts,
  formatCompactSocialCount,
  formatFileSize,
  formatRelativeSocialTime,
  formatSocialHandle,
  getCommunitySwipeTarget,
  getConversationGhostState,
  getFriendRelation,
  getOtherParticipant,
  getPostKind,
  groupDaylifeByAuthor,
  isFullscreenMobileChatActive,
  isMutualFriend,
  isSafeAudioUrl,
  isSafeCoverPhotoUrl,
  isSafeHttpsUrl,
  isSafeMediaUrl,
  resolveMentionedUids,
  sanitizeChatTheme,
  SOCIAL_DISPATCH_TAGS,
  SOCIAL_LIMITS,
  splitTextWithLinks,
  type PeopleFilter,
  type SocialFeedFilter,
} from '../utils/social';
import { getStickerByUrl, type ChatSticker } from '../utils/chatStickers';
import {
  buildSocialNotifications,
  countUnreadConversations,
  countUnreadGroupForums,
  countUnreadNotifications,
  createEmptyReadState,
  isConversationUnread,
  isGroupForumUnread,
  loadPushedSocialNotifIds,
  loadSocialNotifState,
  markSocialNotifIdsPushed,
  pickNewSocialPopupAlerts,
  saveSocialNotifState,
  type SocialNotificationItem,
  type SocialNotificationReadState,
  type SocialPostCommentEvent,
  type SocialPostLikeEvent,
} from '../utils/socialNotifications';
import {
  showSystemNotification,
  type AlertTone,
  type NotificationPermissionState,
} from '../utils/alerts';
import { mediaCoordinator } from '../utils/mediaCoordinator';
import { UserAvatar } from './UserAvatar';
import { CommunityPostCard } from './CommunityPostCard';
import { CommunityProfileWall } from './CommunityProfileWall';
import { CommunityCameraModal } from './CommunityCameraModal';
import { CommunityReportModal, type SocialReportTarget } from './CommunityReportModal';
import { CommunitySongPickerModal } from './CommunitySongPickerModal';
import { CommunityPhotoMusicStage } from './CommunityPhotoMusicStage';
import { CommunityPhotoCollage } from './CommunityPhotoCollage';
import { CommunityVideoPlayer } from './CommunityVideoPlayer';
import { MAX_COLLAGE_PHOTOS, removeCollageItem, reorderCollageItems } from '../utils/collage';
import { CommunityDaylifeStrip } from './CommunityDaylifeStrip';
import { CommunityDaylifeViewer } from './CommunityDaylifeViewer';
import { CommunityChatSettingsDrawer } from './CommunityChatSettingsDrawer';
import { CommunityGroupForumModal } from './CommunityGroupForumModal';
import { CommunityGroupForumDrawer } from './CommunityGroupForumDrawer';
import { CommunityMentionInput } from './CommunityMentionInput';
import { CommunityStickerPicker } from './CommunityStickerPicker';
import {
  CommunityFollowersModal,
  type ConnectionsModalTab,
} from './CommunityFollowersModal';
import { SocialNotificationsPanel } from './SocialNotificationsPanel';
import { CommunityFriendsPanel } from './CommunityFriendsPanel';
import { VerifiedBadge } from './VerifiedBadge';
import { CommunityPromoStrip } from './CommunityPromoStrip';
import { subscribeVerifiedBadges } from '../lib/adminStore';
import { CommunityCallModal, type ActiveCallLaunch } from './CommunityCallModal';
import {
  CommunityGroupCallModal,
  type ActiveGroupCallLaunch,
} from './CommunityGroupCallModal';
import { endOrDeclineDirectCall } from '../lib/socialCallStore';
import {
  computePullDistance,
  hasReachedRefreshThreshold,
  PULL_REFRESH_TRIGGER_PX,
  shouldActivatePullToRefresh,
} from '../utils/pullToRefresh';

type CommunitySubTab = 'feed' | 'wall' | 'friends' | 'messages' | 'notifications';
type MessageListFilter = 'all' | 'unread' | 'forums';

interface CommunityViewProps {
  user: User | null;
  profile: UserProfileData;
  corridorNotificationsEnabled?: boolean;
  notifPermission?: NotificationPermissionState;
  initialRoute?: {
    subTab?: CommunitySubTab;
    convId?: string;
    forumId?: string;
    nonce: number;
  } | null;
  onRequestNotifications?: () => void;
  onCorridorHeadsUp?: (payload: {
    title: string;
    body: string;
    tone: AlertTone;
    category?: string;
    actionLabel?: string;
    onOpen?: () => void;
  }) => void;
  onExit: () => void;
  onUnreadChange?: (count: number) => void;
  onToast: (message: string) => void;
  onRequestServerSignIn: () => void;
}

export const CommunityView: React.FC<CommunityViewProps> = ({
  user,
  profile,
  corridorNotificationsEnabled = true,
  notifPermission = 'default',
  initialRoute = null,
  onRequestNotifications,
  onCorridorHeadsUp,
  onExit,
  onUnreadChange,
  onToast,
  onRequestServerSignIn,
}) => {
  const [subTab, setSubTab] = useState<CommunitySubTab>(() =>
    initialRoute?.convId || initialRoute?.forumId
      ? 'messages'
      : initialRoute?.subTab ?? 'feed'
  );
  const [navDirection, setNavDirection] = useState<'next' | 'prev' | 'fade'>('fade');
  const [viewingProfile, setViewingProfile] = useState<SocialProfile | null>(null);
  const swipeTouchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [bootLoading, setBootLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [myProfile, setMyProfile] = useState<SocialProfile | null>(null);

  // Profiles & follow graph
  const [allProfiles, setAllProfiles] = useState<SocialProfile[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(() => new Set());
  const [followerIds, setFollowerIds] = useState<Set<string>>(() => new Set());
  const [verifiedBadges, setVerifiedBadges] = useState<
    Map<string, import('../types').VerifiedBadge>
  >(() => new Map());
  const [followBusyUid, setFollowBusyUid] = useState<string | null>(null);
  const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>('discover');
  const [peopleQuery, setPeopleQuery] = useState('');

  // Editable public profile drawer
  const [profileEditorOpen, setProfileEditorOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editLocation, setEditLocation] = useState<SocialLocationTag>('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Posts, Reels & 24h Daylife
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [myDaylifePosts, setMyDaylifePosts] = useState<SocialPost[]>([]);
  const [feedRefreshing, setFeedRefreshing] = useState(false);
  const [newFeedNoticeCount, setNewFeedNoticeCount] = useState(0);
  const latestFeedPostIdRef = useRef<string | null>(null);
  const [pullDistance, setPullDistance] = useState(0);
  const pullDistanceRef = useRef(0);
  const pullTouchStartRef = useRef<{ x: number; y: number; startScrollTop: number } | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [feedStreamMode, setFeedStreamMode] = useState<'posts' | 'reels'>('posts');
  const [composerMode, setComposerMode] = useState<SocialPostKind>('post');
  const [feedFilter, setFeedFilter] = useState<SocialFeedFilter>('all');
  const [caption, setCaption] = useState('');
  const [dispatchTag, setDispatchTag] = useState<SocialDispatchTag>('');
  const [captionFocused, setCaptionFocused] = useState(false);
  const [mediaType, setMediaType] = useState<SocialMediaType>('none');
  const [mediaUrl, setMediaUrl] = useState('');
  const [collagePhotos, setCollagePhotos] = useState<string[]>([]);
  const [collageLayout, setCollageLayout] = useState<SocialCollageLayout>('auto');
  const [showVideoLink, setShowVideoLink] = useState(false);
  const [linkMode, setLinkMode] = useState<'video' | 'audio'>('video');
  const [videoLinkInput, setVideoLinkInput] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    percent: number;
    loaded: number;
    total: number;
    isVideo: boolean;
    stage?: 'uploading' | 'optimizing';
    label?: string;
  } | null>(null);
  const [attachedVideoMeta, setAttachedVideoMeta] = useState<string>('');
  const [audioUrl, setAudioUrl] = useState('');
  const [audioTitle, setAudioTitle] = useState('');
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [audioUploadProgress, setAudioUploadProgress] = useState<{
    percent: number;
    loaded: number;
    total: number;
  } | null>(null);
  const [posting, setPosting] = useState(false);
  const postUploadAbortRef = useRef<AbortController | null>(null);
  const audioUploadAbortRef = useRef<AbortController | null>(null);
  const composerCardRef = useRef<HTMLFormElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const postImageInputRef = useRef<HTMLInputElement>(null);
  const postVideoInputRef = useRef<HTMLInputElement>(null);
  const postAudioInputRef = useRef<HTMLInputElement>(null);

  // Direct messaging & Group Forums
  const [conversations, setConversations] = useState<SocialConversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(() =>
    initialRoute?.convId ?? null
  );
  const [messages, setMessages] = useState<SocialMessage[]>([]);
  const [groupForums, setGroupForums] = useState<GroupForum[]>([]);
  const [activeForumId, setActiveForumId] = useState<string | null>(() =>
    initialRoute?.forumId ?? null
  );
  const [forumMessages, setForumMessages] = useState<GroupForumMessage[]>([]);
  const [chatListFilter, setChatListFilter] = useState<MessageListFilter>('all');
  const [createForumOpen, setCreateForumOpen] = useState(false);
  const [forumDrawerOpen, setForumDrawerOpen] = useState(false);
  const [msgText, setMsgText] = useState('');
  const [msgMediaType, setMsgMediaType] = useState<SocialMediaType>('none');
  const [msgMediaUrl, setMsgMediaUrl] = useState('');
  const [msgFileName, setMsgFileName] = useState('');
  const [msgFileSize, setMsgFileSize] = useState<number | undefined>(undefined);
  const [msgUploading, setMsgUploading] = useState(false);
  const [msgSending, setMsgSending] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [chatPhotoPreviewUrl, setChatPhotoPreviewUrl] = useState<string | null>(null);
  const [stickerPickerOpen, setStickerPickerOpen] = useState(false);
  const [editingMessage, setEditingMessage] = useState<{
    scope: 'dm' | 'forum';
    message: SocialMessage | GroupForumMessage;
  } | null>(null);
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const msgImageInputRef = useRef<HTMLInputElement>(null);
  const msgVideoInputRef = useRef<HTMLInputElement>(null);
  const msgFileInputRef = useRef<HTMLInputElement>(null);
  const msgInputRef = useRef<HTMLInputElement>(null);
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Camera, Song picker, Daylife viewer, Calls & Report modals
  const [cameraTarget, setCameraTarget] = useState<'feed-post' | 'chat' | null>(null);
  const [cameraInitialLayout, setCameraInitialLayout] = useState(false);
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [daylifeViewerPostId, setDaylifeViewerPostId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<SocialReportTarget | null>(null);
  const [activeCallLaunch, setActiveCallLaunch] = useState<ActiveCallLaunch | null>(null);
  const [activeGroupCallLaunch, setActiveGroupCallLaunch] =
    useState<ActiveGroupCallLaunch | null>(null);
  const [dismissedCallId, setDismissedCallId] = useState<string | null>(null);
  const seenGroupCallIdsRef = useRef<Set<string> | null>(null);
  const daylifeQuickCreateRef = useRef(false);

  // Notifications, @mentions routing & directory follower counts
  const [postLikesActivity, setPostLikesActivity] = useState<SocialPostLikeEvent[]>([]);
  const [postCommentsActivity, setPostCommentsActivity] = useState<SocialPostCommentEvent[]>([]);
  const [notifReadState, setNotifReadState] = useState<SocialNotificationReadState>(() =>
    createEmptyReadState()
  );
  const [notifBarOpen, setNotifBarOpen] = useState(false);
  const [notifBarFilter, setNotifBarFilter] = useState<'all' | 'mentions' | 'friends' | 'unread'>('all');
  const notifBarRef = useRef<HTMLDivElement>(null);
  const [focusPostId, setFocusPostId] = useState<string | null>(null);
  const [focusExpandComments, setFocusExpandComments] = useState(false);
  const [profileSocialCounts, setProfileSocialCounts] = useState<
    Record<string, { followersCount: number; followingCount: number }>
  >({});
  const [directoryConnectionsModal, setDirectoryConnectionsModal] = useState<{
    profile: SocialProfile;
    tab: ConnectionsModalTab;
  } | null>(null);
  const popupBaselineReadyRef = useRef<string | null>(null);
  const handledRouteNonceRef = useRef<number | null>(initialRoute ? initialRoute.nonce : null);

  useEffect(() => {
    if (!initialRoute) return;
    if (handledRouteNonceRef.current === initialRoute.nonce) return;
    handledRouteNonceRef.current = initialRoute.nonce;
    setViewingProfile(null);
    setChatDrawerOpen(false);
    setForumDrawerOpen(false);
    if (initialRoute.forumId) {
      setActiveConvId(null);
      setActiveForumId(initialRoute.forumId);
      setSubTab('messages');
    } else if (initialRoute.convId) {
      setActiveForumId(null);
      setActiveConvId(initialRoute.convId);
      setSubTab('messages');
    } else if (initialRoute.subTab) {
      setSubTab(initialRoute.subTab);
    }
  }, [initialRoute]);

  const myUid = user?.uid ?? '';
  const isVerifiedGoogleOrPhone = Boolean(user && user.uid);

  // Subscribe to administrator-managed customizable verified badges
  useEffect(() => {
    if (!user || !isVerifiedGoogleOrPhone) {
      setVerifiedBadges(new Map());
      return;
    }
    return subscribeVerifiedBadges((badgeMap) => {
      setVerifiedBadges(badgeMap);
    });
  }, [user, isVerifiedGoogleOrPhone]);

  // Bootstrap social profile & directory when signed in
  useEffect(() => {
    if (!user || !isVerifiedGoogleOrPhone) {
      setBootLoading(false);
      setMyProfile(null);
      return;
    }

    let cancelled = false;
    setBootLoading(true);
    setBootError(null);

    void (async () => {
      try {
        const ensured = await ensureMySocialProfile(
          user.uid,
          profile,
          user.displayName || undefined
        );
        if (cancelled) return;
        setMyProfile(ensured);
        setEditName(ensured.displayName);
        setEditUsername(ensured.username);
        setEditBio(ensured.bio || '');
        setEditLocation(ensured.locationTag || '');

        const directory = await listSocialProfiles(60);
        if (!cancelled) {
          setAllProfiles(directory);
        }
      } catch {
        if (!cancelled) {
          setBootError('Could not load Community right now. Check your connection and try again.');
        }
      } finally {
        if (!cancelled) setBootLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user, isVerifiedGoogleOrPhone]);

  // Real-time subscriptions: follow edges, feed posts, owner Daylife archive, conversations & group forums
  useEffect(() => {
    if (!myProfile || !user || !isVerifiedGoogleOrPhone) return;
    const unsubFollows = subscribeFollowEdges(user.uid, (edges) => {
      setFollowingIds(edges.following);
      setFollowerIds(edges.followers);
    });
    const unsubPosts = subscribeSocialPosts((nextPosts) => {
      const sorted = nextPosts.slice().sort((a, b) => b.createdAtMs - a.createdAtMs);
      const newestId = sorted[0]?.id ?? null;
      if (
        latestFeedPostIdRef.current &&
        newestId &&
        newestId !== latestFeedPostIdRef.current &&
        typeof window !== 'undefined' &&
        window.scrollY > 240
      ) {
        setNewFeedNoticeCount((prev) => prev + 1);
      }
      if (newestId) {
        latestFeedPostIdRef.current = newestId;
      }
      setPosts(sorted);
    });
    const unsubMyDaylife = subscribeMyDaylifePosts(user.uid, (nextDaylife) => {
      setMyDaylifePosts(nextDaylife);
    });
    const unsubConvs = subscribeMyConversations(user.uid, (nextConvs) => {
      setConversations(nextConvs);
    });
    const unsubForums = subscribeMyGroupForums(user.uid, (nextForums) => {
      setGroupForums(nextForums);
    });
    return () => {
      unsubFollows();
      unsubPosts();
      unsubMyDaylife();
      unsubConvs();
      unsubForums();
    };
  }, [myProfile, user, isVerifiedGoogleOrPhone]);

  // Periodically advance clock so 24h Daylife posts auto-archive without reload
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Load saved notification read-state when user changes
  useEffect(() => {
    setNotifReadState(loadSocialNotifState(myUid));
  }, [myUid]);

  // Real-time likes, friends' comments & @mentions across my posts and active friend/feed posts
  const watchedActivityPosts = useMemo(() => {
    const mine = posts.filter((p) => p.ownerId === myUid).slice(0, 6);
    const seen = new Set(mine.map((p) => p.id));
    const friendOrFeed = posts
      .filter(
        (p) =>
          !seen.has(p.id) &&
          (followingIds.has(p.ownerId) || followerIds.has(p.ownerId) || posts.indexOf(p) < 8)
      )
      .slice(0, 8);
    return [...mine, ...friendOrFeed].map((p) => ({
      id: p.id,
      caption: p.caption,
      ownerId: p.ownerId,
      authorName: p.authorName,
    }));
  }, [posts, myUid, followingIds, followerIds]);

  const watchedActivityKey = useMemo(
    () => watchedActivityPosts.map((p) => p.id).join(','),
    [watchedActivityPosts]
  );

  useEffect(() => {
    if (!myProfile || !myUid || !isVerifiedGoogleOrPhone) return;
    return subscribeSocialPostActivity(watchedActivityPosts, myUid, (activity) => {
      setPostLikesActivity(activity.likes);
      setPostCommentsActivity(activity.comments);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myProfile?.uid, myUid, isVerifiedGoogleOrPhone, watchedActivityKey]);

  // Close top header Notification Bar popover when clicking outside
  useEffect(() => {
    if (!notifBarOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (notifBarRef.current && !notifBarRef.current.contains(e.target as Node)) {
        setNotifBarOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifBarOpen]);

  // Auto-clear post highlight pulse after a few seconds
  useEffect(() => {
    if (!focusPostId) return;
    const timer = window.setTimeout(() => {
      setFocusPostId(null);
      setFocusExpandComments(false);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [focusPostId]);

  // Active conversation messages
  useEffect(() => {
    if (!activeConvId || !myProfile) {
      setMessages([]);
      return;
    }
    const unsub = subscribeMessages(activeConvId, (nextMsgs) => {
      setMessages(nextMsgs);
    });
    return unsub;
  }, [activeConvId, myProfile]);

  // Active Group Forum messages
  useEffect(() => {
    if (!activeForumId || !myProfile) {
      setForumMessages([]);
      return;
    }
    const unsub = subscribeGroupForumMessages(activeForumId, (nextMsgs) => {
      setForumMessages(nextMsgs);
    });
    return unsub;
  }, [activeForumId, myProfile]);

  // Mark active conversation read whenever it opens or receives a newer message while viewed
  useEffect(() => {
    if (!myUid || subTab !== 'messages' || !activeConvId) return;
    const conv = conversations.find((c) => c.id === activeConvId);
    const ts = Math.max(Date.now(), conv?.updatedAtMs ?? 0);
    setNotifReadState((prev) => {
      if ((prev.lastReadByConv[activeConvId] ?? 0) >= ts) return prev;
      const next: SocialNotificationReadState = {
        ...prev,
        lastReadByConv: { ...prev.lastReadByConv, [activeConvId]: ts },
      };
      saveSocialNotifState(myUid, next);
      return next;
    });
  }, [myUid, subTab, activeConvId, conversations, messages.length]);

  // Mark active Group Forum read whenever opened or updated while viewed
  useEffect(() => {
    if (!myUid || subTab !== 'messages' || !activeForumId) return;
    const forum = groupForums.find((f) => f.id === activeForumId);
    const ts = Math.max(Date.now(), forum?.updatedAtMs ?? 0);
    setNotifReadState((prev) => {
      if ((prev.lastReadByForum[activeForumId] ?? 0) >= ts) return prev;
      const next: SocialNotificationReadState = {
        ...prev,
        lastReadByForum: { ...prev.lastReadByForum, [activeForumId]: ts },
      };
      saveSocialNotifState(myUid, next);
      return next;
    });
  }, [myUid, subTab, activeForumId, groupForums, forumMessages.length]);

  // Scroll to newest message in active thread (DM or Group Forum)
  useEffect(() => {
    if (subTab === 'messages' && (activeConvId || activeForumId)) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, forumMessages.length, activeConvId, activeForumId, subTab]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const activeForum = useMemo(
    () => groupForums.find((f) => f.id === activeForumId) || null,
    [groupForums, activeForumId]
  );

  const visiblePosts = useMemo(
    () => filterFeedPosts(posts, feedFilter, myUid, followingIds, followerIds),
    [posts, feedFilter, myUid, followingIds, followerIds]
  );

  const visibleReels = useMemo(
    () => filterReelPosts(posts, feedFilter, myUid, followingIds, followerIds),
    [posts, feedFilter, myUid, followingIds, followerIds]
  );

  const daylifeGroups = useMemo(() => {
    const byId = new Map<string, SocialPost>();
    for (const p of posts) byId.set(p.id, p);
    for (const p of myDaylifePosts) byId.set(p.id, p);
    return groupDaylifeByAuthor(Array.from(byId.values()), nowMs);
  }, [posts, myDaylifePosts, nowMs]);
  const daylifePosts = useMemo(() => flattenGroupedDaylifePosts(daylifeGroups), [daylifeGroups]);

  const visibleProfiles = useMemo(
    () => filterSocialProfiles(allProfiles, peopleFilter, peopleQuery, myUid, followingIds, followerIds),
    [allProfiles, peopleFilter, peopleQuery, myUid, followingIds, followerIds]
  );

  const friendCount = useMemo(() => {
    let count = 0;
    followingIds.forEach((id) => {
      if (followerIds.has(id)) count += 1;
    });
    return count;
  }, [followingIds, followerIds]);

  const incomingRequests = useMemo(
    () =>
      allProfiles.filter(
        (p) => p.uid !== myUid && getFriendRelation(followingIds, followerIds, p.uid) === 'incoming'
      ),
    [allProfiles, myUid, followingIds, followerIds]
  );

  const incomingRequestCount = useMemo(() => {
    let count = 0;
    followerIds.forEach((id) => {
      if (id !== myUid && !followingIds.has(id)) count += 1;
    });
    return count;
  }, [followerIds, followingIds, myUid]);

  // Hydrate Follower & Following counts for visible Friends directory profiles
  const visibleDirectoryUidsKey = useMemo(
    () => visibleProfiles.slice(0, 24).map((p) => p.uid).join(','),
    [visibleProfiles]
  );

  useEffect(() => {
    if (!myProfile || subTab !== 'friends' || visibleProfiles.length === 0) return;
    let cancelled = false;
    const targetUids = visibleProfiles.slice(0, 24).map((p) => p.uid);
    void fetchProfileSocialCounts(targetUids).then((counts) => {
      if (!cancelled) {
        setProfileSocialCounts((prev) => ({ ...prev, ...counts }));
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myProfile?.uid, subTab, visibleDirectoryUidsKey]);

  const notifications = useMemo(
    () =>
      buildSocialNotifications({
        myUid,
        myUsername: myProfile?.username,
        allProfiles,
        followingIds,
        followerIds,
        conversations,
        groupForums,
        posts,
        likes: postLikesActivity,
        comments: postCommentsActivity,
        readState: notifReadState,
      }),
    [
      myUid,
      myProfile?.username,
      allProfiles,
      followingIds,
      followerIds,
      conversations,
      groupForums,
      posts,
      postLikesActivity,
      postCommentsActivity,
      notifReadState,
    ]
  );

  const unreadNotificationCount = useMemo(
    () => countUnreadNotifications(notifications),
    [notifications]
  );

  const unreadConversationCount = useMemo(
    () => countUnreadConversations(conversations, myUid, notifReadState.lastReadByConv),
    [conversations, myUid, notifReadState.lastReadByConv]
  );

  const unreadForumCount = useMemo(
    () => countUnreadGroupForums(groupForums, myUid, notifReadState.lastReadByForum),
    [groupForums, myUid, notifReadState.lastReadByForum]
  );

  const totalUnreadMessages = unreadConversationCount + unreadForumCount;

  useEffect(() => {
    onUnreadChange?.(unreadNotificationCount);
  }, [unreadNotificationCount, onUnreadChange]);

  const refreshDirectory = useCallback(async () => {
    if (!user) return;
    try {
      const directory = await listSocialProfiles(60);
      setAllProfiles(directory);
    } catch {
      onToast('Could not refresh people directory.');
    }
  }, [user, onToast]);

  const refreshFeed = useCallback(
    async (interactive = true) => {
      if (!user || feedRefreshing) return;
      setFeedRefreshing(true);
      try {
        const [latestPosts, directory] = await Promise.all([
          fetchLatestSocialPosts(60),
          listSocialProfiles(60).catch(() => null),
        ]);
        const sorted = latestPosts.slice().sort((a, b) => b.createdAtMs - a.createdAtMs);
        if (sorted.length > 0 || latestPosts.length === 0) {
          setPosts(sorted);
          if (sorted[0]?.id) {
            latestFeedPostIdRef.current = sorted[0].id;
          }
        }
        if (directory) {
          setAllProfiles(directory);
        }
        setNewFeedNoticeCount(0);
        if (interactive) {
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          onToast('Corridor Circle feed refreshed.');
        }
      } catch {
        if (interactive) {
          onToast('Could not refresh feed right now.');
        }
      } finally {
        setFeedRefreshing(false);
      }
    },
    [user, feedRefreshing, onToast]
  );

  const selectSubTab = useCallback(
    (nextTab: CommunitySubTab, explicitDirection?: 'next' | 'prev') => {
      if (explicitDirection) {
        setNavDirection(explicitDirection);
      } else {
        const curIdx = COMMUNITY_SWIPE_TABS.indexOf(subTab as (typeof COMMUNITY_SWIPE_TABS)[number]);
        const nextIdx = COMMUNITY_SWIPE_TABS.indexOf(nextTab as (typeof COMMUNITY_SWIPE_TABS)[number]);
        if (curIdx >= 0 && nextIdx >= 0 && curIdx !== nextIdx) {
          setNavDirection(nextIdx > curIdx ? 'next' : 'prev');
        } else {
          setNavDirection('fade');
        }
      }
      mediaCoordinator.pauseAll();
      setViewingProfile(null);
      setSubTab(nextTab);
      if (nextTab === 'friends') {
        void refreshDirectory();
      } else if (nextTab === 'feed') {
        void refreshFeed(false);
      }
    },
    [subTab, refreshDirectory, refreshFeed]
  );

  const handleMarkAllNotificationsRead = useCallback(() => {
    if (!myUid) return;
    const now = Date.now();
    const nextReadByConv: Record<string, number> = { ...notifReadState.lastReadByConv };
    for (const c of conversations) {
      nextReadByConv[c.id] = Math.max(nextReadByConv[c.id] ?? 0, c.updatedAtMs, now);
    }
    const nextReadByForum: Record<string, number> = { ...notifReadState.lastReadByForum };
    for (const f of groupForums) {
      nextReadByForum[f.id] = Math.max(nextReadByForum[f.id] ?? 0, f.updatedAtMs, now);
    }
    const next: SocialNotificationReadState = {
      lastSeenAtMs: now,
      lastReadByConv: nextReadByConv,
      lastReadByForum: nextReadByForum,
    };
    setNotifReadState(next);
    saveSocialNotifState(myUid, next);
    onToast('All notifications marked read.');
  }, [myUid, notifReadState.lastReadByConv, notifReadState.lastReadByForum, conversations, groupForums, onToast]);

  const handleOpenNotification = useCallback(
    (item: SocialNotificationItem) => {
      setNotifBarOpen(false);
      setViewingProfile(null);
      if (item.kind === 'friend_request') {
        setPeopleFilter('requests');
        selectSubTab('friends');
        return;
      }
      if (item.kind === 'message' && item.forumId) {
        setActiveConvId(null);
        setActiveForumId(item.forumId);
        selectSubTab('messages');
        return;
      }
      if (item.kind === 'message' && item.convId) {
        setActiveForumId(null);
        setActiveConvId(item.convId);
        selectSubTab('messages');
        return;
      }
      if (item.kind === 'board_note') {
        selectSubTab('wall');
        if (item.postId) {
          setFocusPostId(item.postId);
          setFocusExpandComments(false);
        }
        return;
      }
      if (item.postId) {
        const targetPost =
          posts.find((p) => p.id === item.postId) ||
          myDaylifePosts.find((p) => p.id === item.postId);
        const kind = targetPost ? getPostKind(targetPost) : 'post';
        if (kind === 'daylife') {
          selectSubTab('feed');
          if (daylifePosts.some((d) => d.id === item.postId)) {
            setDaylifeViewerPostId(item.postId);
          } else {
            selectSubTab('wall');
          }
          return;
        }
        setFeedFilter('all');
        setFeedStreamMode(kind === 'reel' ? 'reels' : 'posts');
        selectSubTab('feed');
        setFocusPostId(item.postId);
        setFocusExpandComments(item.kind === 'comment' || item.kind === 'mention');
        return;
      }
      selectSubTab('feed');
    },
    [posts, myDaylifePosts, daylifePosts, selectSubTab]
  );

  // Fire phone pop-up & heads-up alerts for brand-new Corridor Circle activity
  useEffect(() => {
    if (!myProfile || !myUid || !isVerifiedGoogleOrPhone) return;
    const isFirstHydration = popupBaselineReadyRef.current !== myUid;
    const pushedIds = loadPushedSocialNotifIds(myUid);

    if (isFirstHydration) {
      popupBaselineReadyRef.current = myUid;
      const { idsToMark } = pickNewSocialPopupAlerts(notifications, pushedIds, true);
      if (idsToMark.length > 0) {
        markSocialNotifIdsPushed(myUid, idsToMark);
      }
      return;
    }

    if (!corridorNotificationsEnabled) return;

    const { toNotify, idsToMark } = pickNewSocialPopupAlerts(
      notifications,
      pushedIds,
      false
    );
    if (idsToMark.length === 0) return;
    markSocialNotifIdsPushed(myUid, idsToMark);

    const visibleAlerts = toNotify.filter((item) => {
      if (subTab === 'messages') {
        if (item.convId && item.convId === activeConvId) return false;
        if (item.forumId && item.forumId === activeForumId) return false;
      }
      return true;
    });
    if (visibleAlerts.length === 0) return;

    const first = visibleAlerts[0];
    const tone: AlertTone =
      first.kind === 'mention' || first.kind === 'like'
        ? 'amber'
        : first.kind === 'friend_request'
          ? 'emerald'
          : 'sky';

    onCorridorHeadsUp?.({
      title: first.title,
      body: first.body,
      tone,
      category:
        first.kind === 'friend_request'
          ? 'Friends'
          : first.kind === 'mention'
            ? 'Mentions'
            : first.kind === 'message'
              ? 'Messages'
              : 'Corridor Circle',
      actionLabel: 'Open',
      onOpen: () => handleOpenNotification(first),
    });

    if (notifPermission === 'granted') {
      for (const item of visibleAlerts.slice(0, 3)) {
        void showSystemNotification(item.title, item.body, `cc-${item.id}`);
      }
    }
  }, [
    myProfile,
    myUid,
    isVerifiedGoogleOrPhone,
    notifications,
    corridorNotificationsEnabled,
    notifPermission,
    subTab,
    activeConvId,
    activeForumId,
    onCorridorHeadsUp,
    handleOpenNotification,
  ]);

  // Real-time Group Forum live voice/video call alert banner (native heads-up without popup spam on mount)
  useEffect(() => {
    if (!myProfile || !myUid) {
      seenGroupCallIdsRef.current = null;
      return;
    }

    const activeForumsWithCall = groupForums.filter(
      (f) => f.activeCallStatus === 'active' && Boolean(f.activeCallId)
    );

    if (!seenGroupCallIdsRef.current) {
      seenGroupCallIdsRef.current = new Set(
        activeForumsWithCall.map((f) => f.activeCallId!).filter(Boolean)
      );
      return;
    }

    for (const forum of activeForumsWithCall) {
      const cid = forum.activeCallId;
      if (!cid || seenGroupCallIdsRef.current.has(cid)) continue;
      seenGroupCallIdsRef.current.add(cid);

      if (forum.activeCallBy === myUid) continue;
      if (activeGroupCallLaunch || activeCallLaunch) continue;
      if (!corridorNotificationsEnabled) continue;

      const mode: 'audio' | 'video' = forum.activeCallMode === 'video' ? 'video' : 'audio';
      const callerLabel = forum.activeCallByName || 'A member';
      const title = `${forum.name} · Group ${mode === 'video' ? 'Video' : 'Voice'} Call`;
      const body = `${callerLabel} started a live ${mode === 'video' ? 'video' : 'voice'} call.`;

      onCorridorHeadsUp?.({
        title,
        body,
        tone: 'emerald',
        category: 'Group Call',
        actionLabel: 'Join Call',
        onOpen: () => {
          mediaCoordinator.pauseAll();
          setActiveConvId(null);
          setActiveForumId(forum.id);
          setSubTab('messages');
          setActiveGroupCallLaunch({ forum, mode });
        },
      });

      if (notifPermission === 'granted') {
        void showSystemNotification(title, body, `group-call-${cid}`);
      }
      break;
    }
  }, [
    groupForums,
    myProfile,
    myUid,
    activeGroupCallLaunch,
    activeCallLaunch,
    corridorNotificationsEnabled,
    notifPermission,
    onCorridorHeadsUp,
  ]);

  const handleToggleFollow = async (targetUid: string) => {
    if (!myProfile || followBusyUid) return;
    setFollowBusyUid(targetUid);
    const relation = getFriendRelation(followingIds, followerIds, targetUid);
    try {
      if (relation === 'friends' || relation === 'requested') {
        await unfollowUser(myProfile.uid, targetUid);
        onToast(relation === 'requested' ? 'Friend request canceled.' : 'Removed from friends.');
      } else {
        await followUser(myProfile.uid, targetUid);
        onToast(
          relation === 'incoming'
            ? 'Friend request accepted! You are now friends.'
            : 'Friend request sent!'
        );
      }
    } catch {
      onToast('Could not update friend request.');
    } finally {
      setFollowBusyUid(null);
    }
  };

  const handleDeclineRequest = async (requesterUid: string) => {
    if (!myProfile || followBusyUid) return;
    setFollowBusyUid(requesterUid);
    try {
      await declineFriendRequest(myProfile.uid, requesterUid);
      onToast('Friend request declined.');
    } catch {
      onToast('Could not decline friend request.');
    } finally {
      setFollowBusyUid(null);
    }
  };

  const handleSavePublicProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myProfile || savingProfile) return;
    setSavingProfile(true);
    try {
      const nextHandle = formatSocialHandle(editUsername);
      await updateMySocialProfile(myProfile.uid, {
        displayName: editName,
        username: nextHandle,
        bio: editBio,
        locationTag: editLocation,
      });
      setMyProfile((prev) =>
        prev
          ? {
              ...prev,
              displayName: editName.trim() || prev.displayName,
              username: nextHandle,
              bio: editBio.trim(),
              locationTag: editLocation,
            }
          : prev
      );
      setEditUsername(nextHandle);
      setProfileEditorOpen(false);
      onToast('Community profile updated.');
      void refreshDirectory();
    } catch {
      onToast('Could not save profile changes.');
    } finally {
      setSavingProfile(false);
    }
  };

  const clearComposerMedia = () => {
    setMediaType('none');
    setMediaUrl('');
    setCollagePhotos([]);
    setCollageLayout('auto');
    setAttachedVideoMeta('');
  };

  const handleRemoveCollagePhoto = (index: number) => {
    setCollagePhotos((prev) => {
      const next = removeCollageItem(prev, index);
      if (next.length === 0) {
        setMediaType('none');
        setMediaUrl('');
        setCollageLayout('auto');
      } else {
        setMediaType('image');
        setMediaUrl(next[0]);
      }
      return next;
    });
  };

  const handleReorderCollagePhoto = (fromIndex: number, toIndex: number) => {
    setCollagePhotos((prev) => {
      const next = reorderCollageItems(prev, fromIndex, toIndex);
      if (next.length > 0) {
        setMediaUrl(next[0]);
      }
      return next;
    });
  };

  const handlePostPhotosPick = async (
    fileList: FileList | ReadonlyArray<File> | null | undefined,
    forceAppend = false
  ) => {
    const files = fileList ? Array.from(fileList).filter(Boolean) : [];
    if (files.length === 0) return;

    const existingPhotos =
      mediaType === 'image'
        ? collagePhotos.length > 0
          ? collagePhotos
          : mediaUrl
            ? [mediaUrl]
            : []
        : [];
    const wantsCollage =
      files.length > 1 || (existingPhotos.length > 0 && (forceAppend || composerMode === 'post'));

    // Single photo into empty slot (or Daylife/Reel single-photo flow)
    if (!wantsCollage) {
      await handlePostMediaPick(files[0]);
      return;
    }

    if (composerMode !== 'post') {
      setComposerMode('post');
      onToast('Switched to Feed Post for multi-photo collage.');
    }

    const remaining = Math.max(0, MAX_COLLAGE_PHOTOS - existingPhotos.length);
    if (remaining === 0) {
      onToast(`Collages hold up to ${MAX_COLLAGE_PHOTOS} photos.`);
      return;
    }
    if (files.length > remaining) {
      onToast(`Added the first ${remaining} photos (max ${MAX_COLLAGE_PHOTOS} per collage).`);
    }

    postUploadAbortRef.current?.abort();
    const controller = new AbortController();
    postUploadAbortRef.current = controller;

    const totalFiles = Math.min(files.length, remaining);
    const totalBytes = files.slice(0, totalFiles).reduce((sum, f) => sum + f.size, 0);
    setUploadingMedia(true);
    setUploadProgress({
      percent: 8,
      loaded: 0,
      total: totalBytes,
      isVideo: false,
      stage: 'uploading',
      label: `Preparing collage (0/${totalFiles})…`,
    });

    try {
      const nextUrls = await uploadCollagePhotoFiles(files, existingPhotos, {
        signal: controller.signal,
        onProgress: (completed, total) => {
          setUploadProgress({
            percent: Math.min(99, Math.max(10, Math.round((completed / Math.max(1, total)) * 100))),
            loaded: Math.round((completed / Math.max(1, total)) * totalBytes),
            total: totalBytes,
            isVideo: false,
            stage: 'uploading',
            label: `Adding collage photos (${completed}/${total})…`,
          });
        },
      });
      if (nextUrls.length > 0) {
        setMediaType('image');
        setMediaUrl(nextUrls[0]);
        setCollagePhotos(nextUrls);
        setAttachedVideoMeta('');
        setShowVideoLink(false);
        setVideoLinkInput('');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not add collage photos.');
    } finally {
      if (postUploadAbortRef.current === controller) {
        postUploadAbortRef.current = null;
      }
      setUploadingMedia(false);
      setUploadProgress(null);
    }
  };

  const handlePostMediaPick = async (file: File | undefined) => {
    if (!file) return;
    postUploadAbortRef.current?.abort();
    const controller = new AbortController();
    postUploadAbortRef.current = controller;
    const isVideo =
      file.type.startsWith('video/') || SUPPORTED_VIDEO_EXT_RE.test(file.name || '');

    setUploadingMedia(true);
    setUploadProgress({ percent: 0, loaded: 0, total: file.size, isVideo, stage: 'uploading' });
    try {
      const uploaded = await uploadSocialMediaFile(file, {
        signal: controller.signal,
        onProgress: (percent, loaded, total, stage) => {
          setUploadProgress({ percent, loaded, total, isVideo, stage: stage || 'uploading' });
        },
      });
      setMediaType(uploaded.mediaType);
      setMediaUrl(uploaded.mediaUrl);
      setCollagePhotos(uploaded.mediaType === 'image' ? [uploaded.mediaUrl] : []);
      setCollageLayout('auto');
      setAttachedVideoMeta(
        uploaded.mediaType === 'video'
          ? [uploaded.resolutionLabel, formatFileSize(uploaded.sizeBytes ?? file.size)]
              .filter(Boolean)
              .join(' · ')
          : ''
      );
      setShowVideoLink(false);
      setVideoLinkInput('');
      if (daylifeQuickCreateRef.current) {
        daylifeQuickCreateRef.current = false;
        if (uploaded.mediaType === 'image' && !audioUrl) {
          setSongPickerOpen(true);
          onToast('Now pick a song to finish your Daylife!');
        }
      }
    } catch (err) {
      daylifeQuickCreateRef.current = false;
      onToast(err instanceof Error ? err.message : 'Could not attach media.');
    } finally {
      if (postUploadAbortRef.current === controller) {
        postUploadAbortRef.current = null;
      }
      setUploadingMedia(false);
      setUploadProgress(null);
    }
  };

  const handleLaunchCreateDaylife = () => {
    setComposerMode('daylife');
    setCollagePhotos((prev) => (prev.length > 1 ? [prev[0]] : prev));
    setShowVideoLink(false);
    if (composerCardRef.current) {
      composerCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    composerInputRef.current?.focus();
    if (!mediaUrl || mediaType === 'none') {
      daylifeQuickCreateRef.current = true;
      postImageInputRef.current?.click();
      return;
    }
    if (mediaType === 'image' && !audioUrl) {
      setSongPickerOpen(true);
    }
  };

  const handlePostAudioPick = async (file: File | undefined) => {
    if (!file) return;
    audioUploadAbortRef.current?.abort();
    const controller = new AbortController();
    audioUploadAbortRef.current = controller;

    setUploadingAudio(true);
    setAudioUploadProgress({ percent: 0, loaded: 0, total: file.size });
    try {
      const uploaded = await uploadSocialAudioFile(file, {
        signal: controller.signal,
        onProgress: (percent, loaded, total) => {
          setAudioUploadProgress({ percent, loaded, total });
        },
      });
      setAudioUrl(uploaded.audioUrl);
      setAudioTitle(uploaded.audioTitle);
      setShowVideoLink(false);
      setVideoLinkInput('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not attach song.');
    } finally {
      if (audioUploadAbortRef.current === controller) {
        audioUploadAbortRef.current = null;
      }
      setUploadingAudio(false);
      setAudioUploadProgress(null);
    }
  };

  const handleApplyVideoLink = () => {
    const trimmed = videoLinkInput.trim();
    if (linkMode === 'audio') {
      if (!isSafeHttpsUrl(trimmed) || !isSafeAudioUrl(trimmed)) {
        onToast('Enter a valid https:// song link.');
        return;
      }
      setAudioUrl(trimmed);
      if (!audioTitle.trim()) {
        try {
          const last = new URL(trimmed).pathname.split('/').pop() || '';
          setAudioTitle(decodeURIComponent(last).replace(/\.[^/.]+$/, '').slice(0, SOCIAL_LIMITS.audioTitleMax) || 'Attached song');
        } catch {
          setAudioTitle('Attached song');
        }
      }
      setShowVideoLink(false);
      setVideoLinkInput('');
      return;
    }
    if (!isSafeHttpsUrl(trimmed) || !isSafeMediaUrl(trimmed, 'video')) {
      onToast('Enter a valid https:// video link.');
      return;
    }
    setMediaType('video');
    setMediaUrl(trimmed);
    setShowVideoLink(false);
    setVideoLinkInput('');
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myProfile || posting || uploadingMedia || uploadingAudio) return;
    if ((composerMode === 'daylife' || composerMode === 'reel') && (mediaType === 'none' || !mediaUrl)) {
      onToast(
        composerMode === 'daylife'
          ? 'Please attach a photo or video to share to Daylife.'
          : 'Please attach a photo or video to publish a Reel.'
      );
      return;
    }
    if (!caption.trim() && mediaType === 'none') return;
    const publishingKind = composerMode;
    const activeCollageUrls =
      publishingKind === 'post' && mediaType === 'image' && collagePhotos.length > 1
        ? collagePhotos
        : undefined;
    setPosting(true);
    try {
      const mentionedUids = resolveMentionedUids(caption, allProfiles);
      await createSocialPost(
        myProfile,
        caption,
        mediaType,
        activeCollageUrls ? activeCollageUrls[0] : mediaUrl,
        undefined,
        audioUrl ? { url: audioUrl, title: audioTitle } : undefined,
        {
          postKind: publishingKind,
          dispatchTag: publishingKind === 'daylife' ? '' : dispatchTag,
          ...(mentionedUids.length > 0 ? { mentionedUids } : {}),
          ...(activeCollageUrls
            ? { mediaUrls: activeCollageUrls, collageLayout }
            : {}),
        }
      );
      setCaption('');
      setDispatchTag('');
      setMediaType('none');
      setMediaUrl('');
      setCollagePhotos([]);
      setCollageLayout('auto');
      setAttachedVideoMeta('');
      setAudioUrl('');
      setAudioTitle('');
      setShowVideoLink(false);
      setVideoLinkInput('');
      setComposerMode('post');
      if (publishingKind === 'daylife') {
        onToast('Shared to Daylife for 24 hours! It will auto-archive after 24h.');
      } else if (publishingKind === 'reel') {
        setFeedStreamMode('reels');
        onToast('Reel published to Reels!');
      } else {
        setFeedStreamMode('posts');
        onToast(
          activeCollageUrls
            ? `Collage (${activeCollageUrls.length} photos) shared to Feed!`
            : 'Post shared to Feed!'
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish post.');
    } finally {
      setPosting(false);
    }
  };

  const handleOpenMessage = async (targetUid: string, fallback?: SocialProfile) => {
    if (!myProfile || targetUid === myProfile.uid) return;
    const other =
      allProfiles.find((p) => p.uid === targetUid) ||
      fallback || {
        uid: targetUid,
        ownerId: targetUid,
        displayName: 'Member',
        username: '',
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
    try {
      const conv = await openOrCreateConversation(myProfile, other, conversations);
      setConversations((prev) => (prev.some((c) => c.id === conv.id) ? prev : [conv, ...prev]));
      setActiveForumId(null);
      setForumDrawerOpen(false);
      setActiveConvId(conv.id);
      selectSubTab('messages');
    } catch {
      onToast('Could not open conversation.');
    }
  };

  const handleOpenProfile = (targetUid: string, fallback?: SocialProfile) => {
    if (!myProfile) return;
    if (targetUid === myProfile.uid) {
      selectSubTab('wall');
      return;
    }
    const found =
      allProfiles.find((p) => p.uid === targetUid) ||
      fallback || {
        uid: targetUid,
        ownerId: targetUid,
        displayName: 'Member',
        username: '',
        createdAtMs: Date.now(),
        updatedAtMs: Date.now(),
      };
    setViewingProfile(found);
  };

  const handleMyProfileUpdated = (next: SocialProfile) => {
    setMyProfile(next);
    setEditName(next.displayName);
    setEditUsername(next.username);
    setEditBio(next.bio || '');
    setEditLocation(next.locationTag || '');
    setAllProfiles((prev) => {
      if (prev.some((p) => p.uid === next.uid)) {
        return prev.map((p) => (p.uid === next.uid ? next : p));
      }
      return [next, ...prev];
    });
  };

  const handleChatMediaPick = async (file: File | undefined) => {
    if (!file) return;
    setEditingMessage(null);
    setStickerPickerOpen(false);
    setMsgUploading(true);
    try {
      const uploaded = await uploadSocialMediaFile(file);
      setMsgMediaType(uploaded.mediaType);
      setMsgMediaUrl(uploaded.mediaUrl);
      setMsgFileName('');
      setMsgFileSize(undefined);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not attach media.');
    } finally {
      setMsgUploading(false);
    }
  };

  const handleChatFilePick = async (file: File | undefined) => {
    if (!file) return;
    setEditingMessage(null);
    setStickerPickerOpen(false);
    setMsgUploading(true);
    try {
      const uploaded = await uploadSocialAttachmentFile(file);
      setMsgMediaType('file');
      setMsgMediaUrl(uploaded.mediaUrl);
      setMsgFileName(uploaded.fileName);
      setMsgFileSize(uploaded.fileSize);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not attach file.');
    } finally {
      setMsgUploading(false);
    }
  };

  const handleStartEditMessage = (
    scope: 'dm' | 'forum',
    message: SocialMessage | GroupForumMessage
  ) => {
    setStickerPickerOpen(false);
    setConfirmDeleteMsgId(null);
    setMsgMediaType('none');
    setMsgMediaUrl('');
    setMsgFileName('');
    setMsgFileSize(undefined);
    setEditingMessage({ scope, message });
    setMsgText(message.text || '');
    window.setTimeout(() => msgInputRef.current?.focus(), 40);
  };

  const handleCancelEditMessage = () => {
    setEditingMessage(null);
    setMsgText('');
  };

  const handleDeleteMessage = async (scope: 'dm' | 'forum', messageId: string) => {
    if (!myProfile || deletingMsgId) return;
    setDeletingMsgId(messageId);
    try {
      if (scope === 'forum' && activeForum) {
        await deleteGroupForumMessage(activeForum, messageId);
      } else if (scope === 'dm' && activeConversation) {
        await deleteChatMessage(activeConversation, messageId);
      }
      if (editingMessage?.message.id === messageId) {
        setEditingMessage(null);
        setMsgText('');
      }
      setConfirmDeleteMsgId(null);
      onToast('Message deleted.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete message.');
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleSelectSticker = async (sticker: ChatSticker) => {
    if (!myProfile || msgSending || msgUploading) return;
    setStickerPickerOpen(false);
    if (editingMessage) {
      setEditingMessage(null);
      setMsgText('');
    }

    if (activeForum) {
      setMsgSending(true);
      try {
        await sendGroupForumMessage(activeForum, myProfile, '', 'sticker', sticker.uri);
      } catch {
        onToast('Sticker could not be sent.');
      } finally {
        setMsgSending(false);
      }
      return;
    }

    if (!activeConversation) return;
    const ghostState = getConversationGhostState(activeConversation, myProfile.uid);
    if (ghostState.isGhosted) {
      onToast(
        ghostState.ghostedByMe
          ? 'Unghost this chat first to send a sticker.'
          : 'You cannot reply to this conversation right now.'
      );
      return;
    }
    setMsgSending(true);
    try {
      await sendChatMessage(activeConversation, myProfile, '', 'sticker', sticker.uri);
    } catch {
      onToast('Sticker could not be sent.');
    } finally {
      setMsgSending(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myProfile || msgSending || msgUploading) return;

    if (editingMessage) {
      if (!msgText.trim() && editingMessage.message.mediaType === 'none') {
        onToast('Message cannot be empty.');
        return;
      }
      if (editingMessage.scope === 'forum' && activeForum) {
        setMsgSending(true);
        try {
          await editGroupForumMessage(
            activeForum,
            editingMessage.message as GroupForumMessage,
            msgText
          );
          setEditingMessage(null);
          setMsgText('');
          onToast('Message updated.');
        } catch (err) {
          onToast(err instanceof Error ? err.message : 'Could not edit message.');
        } finally {
          setMsgSending(false);
        }
        return;
      }
      if (editingMessage.scope === 'dm' && activeConversation) {
        const ghostState = getConversationGhostState(activeConversation, myProfile.uid);
        if (ghostState.isGhosted) {
          onToast(
            ghostState.ghostedByMe
              ? 'Unghost this chat first to edit a message.'
              : 'You cannot reply to this conversation right now.'
          );
          return;
        }
        setMsgSending(true);
        try {
          await editChatMessage(
            activeConversation,
            editingMessage.message as SocialMessage,
            msgText
          );
          setEditingMessage(null);
          setMsgText('');
          onToast('Message updated.');
        } catch (err) {
          onToast(err instanceof Error ? err.message : 'Could not edit message.');
        } finally {
          setMsgSending(false);
        }
        return;
      }
    }

    if (!msgText.trim() && msgMediaType === 'none') return;
    setStickerPickerOpen(false);

    if (activeForum) {
      setMsgSending(true);
      try {
        await sendGroupForumMessage(
          activeForum,
          myProfile,
          msgText,
          msgMediaType,
          msgMediaUrl,
          msgMediaType === 'file' ? { fileName: msgFileName, fileSize: msgFileSize } : undefined
        );
        setMsgText('');
        setMsgMediaType('none');
        setMsgMediaUrl('');
        setMsgFileName('');
        setMsgFileSize(undefined);
      } catch {
        onToast('Message could not be sent.');
      } finally {
        setMsgSending(false);
      }
      return;
    }

    if (!activeConversation) return;
    const ghostState = getConversationGhostState(activeConversation, myProfile.uid);
    if (ghostState.isGhosted) {
      onToast(
        ghostState.ghostedByMe
          ? 'Unghost this chat first to send a message.'
          : 'You cannot reply to this conversation right now.'
      );
      return;
    }
    setMsgSending(true);
    try {
      await sendChatMessage(
        activeConversation,
        myProfile,
        msgText,
        msgMediaType,
        msgMediaUrl,
        msgMediaType === 'file' ? { fileName: msgFileName, fileSize: msgFileSize } : undefined
      );
      setMsgText('');
      setMsgMediaType('none');
      setMsgMediaUrl('');
      setMsgFileName('');
      setMsgFileSize(undefined);
    } catch {
      onToast('Message could not be sent.');
    } finally {
      setMsgSending(false);
    }
  };

  const handleCreateGroupForum = async (input: {
    name: string;
    topic: string;
    memberIds: string[];
  }) => {
    if (!myProfile) return;
    const created = await createGroupForum(myProfile, input);
    setGroupForums((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
    setActiveConvId(null);
    setChatDrawerOpen(false);
    setActiveForumId(created.id);
    setForumDrawerOpen(false);
    selectSubTab('messages');
    onToast(`Group Forum "${created.name}" created!`);
  };

  const handleJumpToMessage = useCallback((messageId: string) => {
    if (!messageId) return;
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setChatDrawerOpen(false);
    }
    window.setTimeout(() => {
      const container = messagesScrollRef.current;
      const target = container?.querySelector(`[data-msg-id="${CSS.escape(messageId)}"]`);
      if (target instanceof HTMLElement) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setHighlightedMsgId(messageId);
        window.setTimeout(() => {
          setHighlightedMsgId((prev) => (prev === messageId ? null : prev));
        }, 2200);
      } else {
        onToast('That message is outside the latest loaded window.');
      }
    }, 60);
  }, [onToast]);

  const handlePinToggle = async (msg: SocialMessage) => {
    if (!activeConversation) return;
    const alreadyPinned = activeConversation.pinnedMessageId === msg.id;
    try {
      await pinConversationMessage(activeConversation.id, alreadyPinned ? null : msg);
      onToast(alreadyPinned ? 'Message unpinned.' : 'Message pinned to top of chat.');
    } catch {
      onToast('Could not update pinned message.');
    }
  };

  const handleChangeChatTheme = async (theme: ChatThemeId) => {
    if (!activeConversation) return;
    try {
      await updateConversationTheme(activeConversation.id, theme);
      onToast(`Theme changed to ${CHAT_THEMES[theme].label}.`);
    } catch {
      onToast('Could not update chat theme.');
    }
  };

  const handleSaveChatNicknames = async (nicknames: { nicknameA: string; nicknameB: string }) => {
    if (!activeConversation) return;
    try {
      await updateConversationNicknames(activeConversation, nicknames);
      onToast('Conversation names updated.');
    } catch {
      onToast('Could not save conversation names.');
    }
  };

  const handleToggleChatGhost = async (nextGhost: boolean) => {
    if (!activeConversation || !myProfile) return;
    try {
      await toggleConversationGhost(activeConversation, myProfile.uid, nextGhost);
      const other = getOtherParticipant(activeConversation, myProfile.uid);
      onToast(
        nextGhost
          ? `Ghosted ${other.displayName}. New messages are paused.`
          : `Unghosted ${other.displayName}. Chat restored.`
      );
    } catch {
      onToast('Could not update Ghost setting.');
    }
  };

  const fullscreenMobileChat =
    !viewingProfile &&
    isFullscreenMobileChatActive(subTab, activeConvId, activeForumId);

  // Dedicated standalone header for the Community phase (z-30 prevents card overlay bleed)
  const socialHeader = (
    <header
      className={`sticky top-0 z-30 border-b bl-header-bg backdrop-blur-xl pt-[env(safe-area-inset-top)] after:content-[''] after:absolute after:inset-x-0 after:bottom-0 after:h-[1.5px] after:bg-gradient-to-r after:from-transparent after:via-amber-500/45 after:to-transparent ${
        fullscreenMobileChat ? 'hidden md:block' : ''
      }`}
    >
      <div className="w-full max-w-7xl mx-auto h-13 sm:h-14 px-3 sm:px-6 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (!myProfile) {
                onExit();
                return;
              }
              selectSubTab('feed', 'prev');
              if (typeof window !== 'undefined') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            aria-label={myProfile ? 'Back to Feed' : 'Back to Overview'}
            title={myProfile ? 'Back to Feed' : 'Back to Overview'}
            className="inline-flex items-center gap-1.5 h-9 px-2.5 -ml-1 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-amber-300 transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">{myProfile ? 'Feed' : 'Overview'}</span>
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 flex items-center justify-center text-white shadow-[0_6px_16px_-6px_rgba(249,115,22,0.7)] shrink-0"
            >
              <Compass className="w-4 h-4" />
            </span>
            <div className="leading-tight min-w-0">
              <h1 className="text-[16px] sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap truncate">
                Corridor Circle
              </h1>
              <p className="text-[10px] font-medium text-slate-500 dark:text-slate-400 hidden sm:block truncate">
                TW ↔ PH Dispatches · Daylife · Group Forums
              </p>
            </div>
          </div>
        </div>

        {myProfile && (
          <div className="flex items-center gap-2 shrink-0">
            {/* Quick Notification Bar Popover Trigger (Friends' Comments, Likes & @Mentions) */}
            <div ref={notifBarRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifBarOpen((prev) => !prev)}
                aria-expanded={notifBarOpen}
                aria-label={`Community notifications${unreadNotificationCount > 0 ? ` (${unreadNotificationCount} unread)` : ''}`}
                data-testid="notif-bar-trigger"
                className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                  notifBarOpen || (subTab === 'notifications' && !viewingProfile)
                    ? 'bg-gradient-to-br from-amber-500/20 to-rose-500/15 text-orange-600 dark:text-amber-300 ring-1 ring-amber-500/35'
                    : 'bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Bell className="w-4 h-4" />
                {unreadNotificationCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold font-mono-num flex items-center justify-center leading-none ring-2 ring-white dark:ring-slate-900">
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </span>
                )}
              </button>

              {notifBarOpen && (
                <div
                  role="dialog"
                  aria-label="Notification Bar"
                  data-testid="notif-bar-popover"
                  className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-full sm:mt-2 sm:w-96 max-h-[75dvh] rounded-2xl bl-card shadow-2xl ring-1 ring-black/10 dark:ring-white/15 flex flex-col overflow-hidden z-50"
                >
                  <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900 dark:text-slate-50">
                        Circle Notification Bar
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Friends&rsquo; comments, likes &amp; @mentions
                      </p>
                    </div>
                    {unreadNotificationCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllNotificationsRead}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer shrink-0"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark read</span>
                      </button>
                    )}
                  </div>

                  {/* Quick Filter Row */}
                  <div className="px-3 py-2 border-b border-slate-200/60 dark:border-white/8 flex items-center gap-1 overflow-x-auto bl-no-scrollbar shrink-0">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'friends', label: "Friends' Likes & Comments" },
                        { id: 'mentions', label: '@Mentions' },
                        { id: 'unread', label: unreadNotificationCount > 0 ? `Unread (${unreadNotificationCount})` : 'Unread' },
                      ] as const
                    ).map(({ id, label }) => {
                      const active = notifBarFilter === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setNotifBarFilter(id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {notifPermission === 'default' && onRequestNotifications && (
                    <div className="px-4 py-2 border-b border-amber-500/20 bg-amber-500/8 flex items-center justify-between gap-2 shrink-0">
                      <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                        Get Corridor Circle pop-ups on your phone
                      </span>
                      <button
                        type="button"
                        onClick={onRequestNotifications}
                        className="px-2.5 py-1 rounded-lg bl-accent-btn text-white text-[10px] font-bold shrink-0 cursor-pointer"
                      >
                        Turn ON
                      </button>
                    </div>
                  )}

                  <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-200/60 dark:divide-white/8">
                    {(() => {
                      const list = notifications
                        .filter((item) => {
                          if (notifBarFilter === 'mentions') return item.kind === 'mention';
                          if (notifBarFilter === 'friends') {
                            return item.kind === 'like' || item.kind === 'comment' || item.kind === 'spread';
                          }
                          if (notifBarFilter === 'unread') return item.unread;
                          return true;
                        })
                        .slice(0, 12);
                      if (list.length === 0) {
                        return (
                          <div className="py-8 px-4 text-center space-y-1">
                            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                              No updates in this filter yet
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              Friends&rsquo; comments, likes, and @mentions appear here automatically.
                            </p>
                          </div>
                        );
                      }
                      return list.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleOpenNotification(item)}
                          className={`w-full px-3.5 py-2.5 flex items-start gap-2.5 text-left hover:bg-amber-500/[0.06] transition-colors cursor-pointer ${
                            item.unread ? 'bg-amber-500/[0.05]' : ''
                          }`}
                        >
                          <UserAvatar
                            photoUrl={item.actorPhotoUrl}
                            displayName={item.actorName}
                            avatarPreset={item.actorPreset}
                            size="sm"
                            className="shrink-0 mt-0.5"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug flex flex-wrap items-center gap-1">
                                <span>{item.title}</span>
                                {verifiedBadges.has(item.actorUid) && (
                                  <VerifiedBadge badge={verifiedBadges.get(item.actorUid)} size="xs" displayStyle="icon" />
                                )}
                              </p>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {formatRelativeSocialTime(item.createdAtMs)}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
                              {item.body}
                            </p>
                          </div>
                          {item.unread && (
                            <span
                              aria-label="Unread"
                              className="w-2 h-2 rounded-full bg-rose-500 shrink-0 mt-2"
                            />
                          )}
                        </button>
                      ));
                    })()}
                  </div>

                  <div className="px-4 py-2.5 border-t border-slate-200/70 dark:border-white/10 flex items-center justify-between bg-slate-50/70 dark:bg-white/[0.02]">
                    <button
                      type="button"
                      onClick={() => {
                        setNotifBarOpen(false);
                        selectSubTab('notifications');
                      }}
                      className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      Open full notifications ({notifications.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifBarOpen(false)}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => selectSubTab('wall')}
              aria-label="Open My Board"
              className={`rounded-full p-0.5 transition-all cursor-pointer shrink-0 ${
                subTab === 'wall' && !viewingProfile
                  ? 'bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400'
                  : 'ring-1 ring-black/10 dark:ring-white/15 hover:ring-amber-400/70'
              }`}
            >
              <UserAvatar
                photoUrl={myProfile.photoUrl}
                displayName={myProfile.displayName}
                avatarPreset={myProfile.avatarPreset}
                size="sm"
              />
            </button>
          </div>
        )}
      </div>
    </header>
  );

  // Offline / Local-only account honest gate (no mock feed or fake users)
  if (!user || !isVerifiedGoogleOrPhone) {
    return (
      <div className="min-h-screen flex flex-col bl-app-bg">
        {socialHeader}
        <main className="flex-1 flex items-start sm:items-center justify-center px-3.5 sm:px-6 py-6 sm:py-10">
          <section className="w-full max-w-2xl">
            <div className="bl-card rounded-[28px] overflow-hidden shadow-xl">
              {/* Editorial Cover Preview Stage */}
              <div className="relative h-36 sm:h-44 overflow-hidden bg-gradient-to-br from-[#16213e] via-[#1f3b5c] to-[#0f172a]">
                <div
                  aria-hidden="true"
                  className="absolute -top-16 -right-14 w-64 h-64 rounded-full bg-amber-400/20 blur-3xl"
                />
                <div
                  aria-hidden="true"
                  className="absolute -bottom-16 -left-12 w-56 h-56 rounded-full bg-sky-400/20 blur-3xl"
                />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 800 200"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full opacity-25"
                >
                  <path
                    d="M0,140 C160,80 320,180 500,120 C660,70 740,140 800,110 L800,200 L0,200 Z"
                    fill="rgba(255,255,255,0.12)"
                  />
                  <path
                    d="M0,165 C200,125 380,190 580,145 C700,115 760,160 800,145 L800,200 L0,200 Z"
                    fill="rgba(251,191,36,0.16)"
                  />
                </svg>
                <div
                  aria-hidden="true"
                  className="absolute top-4 left-5 flex items-center gap-2 text-[11px] font-bold tracking-[0.2em] uppercase text-white/85"
                >
                  <span className="w-5 h-px bg-amber-400" />
                  <span>Corridor Circle</span>
                </div>
              </div>

              <div className="px-6 sm:px-8 pt-5 pb-8 relative z-10 flex flex-col sm:flex-row sm:items-start gap-5 sm:gap-6">
                {/* Tilted Polaroid Portrait Emblem */}
                <div className="relative -mt-14 sm:-mt-16 w-22 h-22 p-1.5 rounded-2xl bg-white dark:bg-slate-900 shadow-xl ring-1 ring-black/10 dark:ring-white/15 -rotate-3 shrink-0">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 w-8 h-3 rounded-xs bg-amber-300/70 dark:bg-amber-300/45"
                  />
                  <div className="w-full h-full rounded-xl bg-gradient-to-br from-rose-500/20 via-orange-500/15 to-amber-500/25 ring-1 ring-inset ring-black/5 dark:ring-white/10 flex items-center justify-center text-orange-600 dark:text-amber-300">
                    <Users className="w-9 h-9" />
                  </div>
                </div>

                <div className="space-y-3 flex-1 min-w-0">
                  <div className="space-y-1.5">
                    <h2 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
                      Your own cover, portrait &amp; board
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Sign in with a Laptop Database Server account to join Corridor Circle, style your board, send friend requests, track friends&rsquo; likes, comments &amp; @mentions, share Daylife reels, and chat 1:1 or in Group Forums. Your private budget, balances, email, and phone always stay hidden.
                    </p>
                  </div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Custom boards · Daylife · Group Forums · @Mentions
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={onRequestServerSignIn}
                      className="bl-accent-btn inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-white text-sm font-semibold cursor-pointer active:scale-95 transition-transform"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Sign in to Laptop Server</span>
                    </button>
                    <button
                      type="button"
                      onClick={onExit}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Return to BudgetLedger</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen flex flex-col bl-app-bg">
        {socialHeader}
        <div className="flex-1 flex flex-col items-center justify-center py-20 gap-3 text-slate-500 dark:text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-orange-500" />
          <p className="text-sm font-medium">Loading Community…</p>
        </div>
      </div>
    );
  }

  if (bootError || !myProfile) {
    return (
      <div className="min-h-screen flex flex-col bl-app-bg">
        {socialHeader}
        <div className="max-w-lg w-full mx-auto py-10 px-4">
          <div className="bl-card rounded-2xl p-6 text-center space-y-3">
            <p className="text-sm text-slate-700 dark:text-slate-200">
              {bootError || 'Community is temporarily unavailable.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bl-accent-btn px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bl-app-bg">
      {socialHeader}

      <main
        onTouchStart={(e) => {
          if (viewingProfile || fullscreenMobileChat) return;
          const target = e.target as HTMLElement | null;
          if (
            target?.closest(
              'input, textarea, select, video, audio, [role="slider"], [role="dialog"], [role="alertdialog"]'
            )
          ) {
            swipeTouchStartRef.current = null;
            pullTouchStartRef.current = null;
            return;
          }
          const t = e.touches[0];
          if (!t) return;
          const startScrollTop =
            typeof window !== 'undefined'
              ? Math.max(window.scrollY || 0, document.documentElement?.scrollTop || 0)
              : 0;
          if (subTab === 'feed' && !feedRefreshing && startScrollTop <= 2) {
            pullTouchStartRef.current = { x: t.clientX, y: t.clientY, startScrollTop };
            pullDistanceRef.current = 0;
          } else {
            pullTouchStartRef.current = null;
          }
          if (target?.closest('.daylife-strip, .overflow-x-auto')) {
            swipeTouchStartRef.current = null;
            return;
          }
          swipeTouchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchMove={(e) => {
          const pullStart = pullTouchStartRef.current;
          if (!pullStart || viewingProfile || subTab !== 'feed' || feedRefreshing) return;
          const t = e.touches[0];
          if (!t) return;
          const dx = t.clientX - pullStart.x;
          const dy = t.clientY - pullStart.y;
          const scrollTop =
            typeof window !== 'undefined'
              ? Math.max(window.scrollY || 0, document.documentElement?.scrollTop || 0)
              : 0;
          if (Math.abs(dx) > 16 && Math.abs(dx) >= Math.abs(dy)) {
            pullTouchStartRef.current = null;
            if (pullDistanceRef.current !== 0) {
              pullDistanceRef.current = 0;
              setPullDistance(0);
            }
            return;
          }
          if (
            shouldActivatePullToRefresh({
              deltaX: dx,
              deltaY: dy,
              scrollTop: Math.max(pullStart.startScrollTop, scrollTop),
              isRefreshing: feedRefreshing,
              isEligibleContext: !viewingProfile && subTab === 'feed',
            })
          ) {
            swipeTouchStartRef.current = null;
            const nextPull = computePullDistance(dy);
            pullDistanceRef.current = nextPull;
            setPullDistance(nextPull);
          } else if (pullDistanceRef.current > 0 && dy <= 10) {
            pullDistanceRef.current = 0;
            setPullDistance(0);
          }
        }}
        onTouchEnd={(e) => {
          const activePull = pullDistanceRef.current;
          pullTouchStartRef.current = null;
          if (activePull !== 0) {
            pullDistanceRef.current = 0;
            setPullDistance(0);
          }
          if (
            subTab === 'feed' &&
            !viewingProfile &&
            !feedRefreshing &&
            hasReachedRefreshThreshold(activePull)
          ) {
            swipeTouchStartRef.current = null;
            void refreshFeed(true);
            return;
          }
          const start = swipeTouchStartRef.current;
          swipeTouchStartRef.current = null;
          if (!start || viewingProfile || fullscreenMobileChat) return;
          const t = e.changedTouches[0];
          if (!t) return;
          const swipe = getCommunitySwipeTarget(subTab, t.clientX - start.x, t.clientY - start.y);
          if (swipe) {
            selectSubTab(swipe.target, swipe.direction);
          }
        }}
        onTouchCancel={() => {
          pullTouchStartRef.current = null;
          if (pullDistanceRef.current !== 0) {
            pullDistanceRef.current = 0;
            setPullDistance(0);
          }
        }}
        className={`flex-1 w-full mx-auto overflow-x-clip ${
          fullscreenMobileChat
            ? 'max-w-none px-0 md:px-6 pt-0 md:pt-4 pb-0 md:pb-10 space-y-5'
            : viewingProfile || subTab === 'wall'
              ? 'max-w-none px-0 pt-0 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-10 space-y-0'
              : subTab === 'messages'
                ? 'max-w-7xl px-0 sm:px-6 pt-0 sm:pt-4 pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-10 space-y-4 sm:space-y-5'
                : 'max-w-7xl px-2.5 sm:px-6 pt-2.5 sm:pt-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] lg:pb-10 space-y-4 sm:space-y-5'
        }`}
      >
        {/* Desktop Editorial Underline Navigation */}
        <div
          className={`hidden lg:flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/10 ${
            viewingProfile || subTab === 'wall' ? 'max-w-7xl mx-auto w-full px-6 pt-3' : ''
          }`}
        >
          <div
            role="tablist"
            aria-label="Community sections"
            className="flex items-center gap-6"
          >
            {(
              [
                { id: 'feed', label: 'Feed', icon: Sparkles, badge: 0 },
                { id: 'wall', label: 'My Board', icon: UserCircle2, badge: 0 },
                {
                  id: 'friends',
                  label: `Friends${friendCount > 0 ? ` · ${friendCount}` : ''}`,
                  icon: Users,
                  badge: incomingRequestCount,
                },
                {
                  id: 'messages',
                  label: `Messages${conversations.length + groupForums.length > 0 ? ` · ${conversations.length + groupForums.length}` : ''}`,
                  icon: MessageSquare,
                  badge: totalUnreadMessages,
                },
                {
                  id: 'notifications',
                  label: 'Notifications',
                  icon: Bell,
                  badge: unreadNotificationCount,
                },
              ] as const
            ).map(({ id, label, icon: Icon, badge }) => {
              const active = subTab === id && !viewingProfile;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => selectSubTab(id)}
                  className={`relative inline-flex items-center gap-1.5 pb-3 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-orange-500 dark:text-amber-400' : ''}`} />
                  <span>{label}</span>
                  {badge > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none font-mono-num">
                      {badge > 9 ? '9+' : badge}
                    </span>
                  )}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-gradient-to-r from-rose-500 via-orange-500 to-amber-400"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 pb-2.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {friendCount} friends · {incomingRequestCount} requests
            </p>
            <button
              type="button"
              onClick={onExit}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-amber-300 transition-colors cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Overview</span>
            </button>
          </div>
        </div>

        <div
          key={viewingProfile ? `profile-${viewingProfile.uid}` : subTab}
          className={`${
            navDirection === 'next'
              ? 'bl-page-enter-next'
              : navDirection === 'prev'
                ? 'bl-page-enter-prev'
                : 'bl-page-enter'
          } ${viewingProfile || subTab === 'wall' ? 'space-y-0' : 'space-y-4 sm:space-y-5'}`}
        >
      {/* ================== VISITING A MEMBER'S PROFILE WALL ================== */}
      {viewingProfile && (
        <CommunityProfileWall
          profile={
            allProfiles.find((p) => p.uid === viewingProfile.uid) || viewingProfile
          }
          myProfile={myProfile}
          allPosts={posts}
          myDaylifePosts={myDaylifePosts}
          nowMs={nowMs}
          allProfiles={allProfiles}
          followingIds={followingIds}
          followerIds={followerIds}
          verifiedBadges={verifiedBadges}
          followBusy={followBusyUid === viewingProfile.uid}
          followBusyUid={followBusyUid}
          focusPostId={focusPostId}
          focusExpandComments={focusExpandComments}
          onBack={() => setViewingProfile(null)}
          onToggleFollow={(uid) => void handleToggleFollow(uid)}
          onDeclineRequest={(uid) => void handleDeclineRequest(uid)}
          onMessage={(uid, fallback) => void handleOpenMessage(uid, fallback)}
          onOpenProfile={handleOpenProfile}
          onOpenDaylife={(postId) => setDaylifeViewerPostId(postId)}
          onReport={setReportTarget}
          onMyProfileUpdated={handleMyProfileUpdated}
          onToast={onToast}
        />
      )}

      {/* ============================ MY WALL TAB ============================ */}
      {!viewingProfile && subTab === 'wall' && (
        <CommunityProfileWall
          profile={myProfile}
          myProfile={myProfile}
          allPosts={posts}
          myDaylifePosts={myDaylifePosts}
          nowMs={nowMs}
          allProfiles={allProfiles}
          followingIds={followingIds}
          followerIds={followerIds}
          verifiedBadges={verifiedBadges}
          followBusy={false}
          followBusyUid={followBusyUid}
          focusPostId={focusPostId}
          focusExpandComments={focusExpandComments}
          onToggleFollow={(uid) => void handleToggleFollow(uid)}
          onMessage={(uid, fallback) => void handleOpenMessage(uid, fallback)}
          onOpenProfile={handleOpenProfile}
          onOpenDaylife={(postId) => setDaylifeViewerPostId(postId)}
          onReport={setReportTarget}
          onMyProfileUpdated={handleMyProfileUpdated}
          onToast={onToast}
        />
      )}

      {/* ============================ FEED TAB (CORRIDOR CIRCLE EDITORIAL GRID) ============================ */}
      {!viewingProfile && subTab === 'feed' && (
        <>
          {/* Swipe-Down Pull-to-Refresh Indicator */}
          <div
            data-testid="feed-pull-indicator"
            aria-live="polite"
            className="overflow-hidden flex items-center justify-center"
            style={{
              height: feedRefreshing ? 44 : pullDistance > 0 ? Math.max(28, pullDistance) : 0,
              opacity: feedRefreshing || pullDistance > 6 ? 1 : 0,
              transition:
                pullDistance > 0 && !feedRefreshing
                  ? 'none'
                  : 'height 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
            }}
          >
            <div
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold shadow-sm border transition-colors ${
                feedRefreshing || hasReachedRefreshThreshold(pullDistance)
                  ? 'bg-gradient-to-r from-rose-500/15 via-orange-500/15 to-amber-500/15 border-orange-500/40 text-orange-600 dark:text-amber-300'
                  : 'bl-card border-slate-200/80 dark:border-white/10 text-slate-600 dark:text-slate-300'
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  feedRefreshing ? 'animate-spin text-orange-500' : 'text-orange-500'
                }`}
                style={
                  !feedRefreshing
                    ? {
                        transform: `rotate(${Math.min(
                          180,
                          Math.round((pullDistance / PULL_REFRESH_TRIGGER_PX) * 180)
                        )}deg)`,
                      }
                    : undefined
                }
              />
              <span>
                {feedRefreshing
                  ? 'Refreshing latest posts…'
                  : hasReachedRefreshThreshold(pullDistance)
                    ? 'Release to refresh'
                    : 'Pull down to refresh'}
              </span>
            </div>
          </div>

          <div
            className={`grid lg:grid-cols-[minmax(0,1fr)_295px] gap-6 items-start ${
              feedRefreshing || pullDistance > 0 ? '' : '!mt-0'
            }`}
          >
            <div className="min-w-0 space-y-4">
          {/* Daylife (24h Ephemeral Stories — separate from Feed & Board) */}
          <CommunityDaylifeStrip
            myProfile={myProfile}
            groups={daylifeGroups}
            verifiedBadges={verifiedBadges}
            totalCount={daylifePosts.length}
            onCreateDaylife={handleLaunchCreateDaylife}
            onSelectDaylife={(postId) => setDaylifeViewerPostId(postId)}
          />

          {/* Mode-Separated Composer (Post vs Reel vs 24h Daylife) */}
          <form
            ref={composerCardRef}
            onSubmit={(e) => void handleCreatePost(e)}
            className={`bl-card rounded-2xl p-3 sm:p-4 space-y-2.5 transition-all ${
              composerMode === 'daylife'
                ? 'ring-2 ring-amber-500/45'
                : composerMode === 'reel'
                  ? 'ring-2 ring-rose-500/45'
                  : ''
            }`}
          >
            {/* Destination Mode Selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-200/60 dark:border-white/8">
              <div
                role="radiogroup"
                aria-label="Where to publish"
                className="inline-flex items-center gap-1 p-0.5 rounded-xl bl-card-inset"
              >
                {(
                  [
                    { id: 'post', label: 'Post', hint: 'Feed & Board', icon: Sparkles },
                    { id: 'reel', label: 'Reel', hint: 'Reels Stream', icon: Film },
                    { id: 'daylife', label: 'Daylife 24h', hint: '24h then Archive', icon: Clock },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = composerMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setComposerMode(id)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        active
                          ? id === 'daylife'
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-xs'
                            : id === 'reel'
                              ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-xs'
                              : 'bg-slate-900 text-white dark:bg-sky-500/25 dark:text-sky-200 shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
              <span className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                {composerMode === 'daylife'
                  ? '24h Daylife only · Moves to My Board Archive after 24h'
                  : composerMode === 'reel'
                    ? 'Publishes to Reels tab · Separate from Feed & Daylife'
                    : 'Publishes permanently to Feed & Board'}
              </span>
            </div>

            <div className="flex items-start gap-2.5">
              <button
                type="button"
                onClick={() => selectSubTab('wall')}
                aria-label="Open My Board"
                className="shrink-0 mt-0.5 rounded-full cursor-pointer"
              >
                <UserAvatar
                  photoUrl={myProfile.photoUrl}
                  displayName={myProfile.displayName}
                  avatarPreset={myProfile.avatarPreset}
                  size="sm"
                />
              </button>
              <div className="flex-1 min-w-0 rounded-xl bl-card-inset px-3 py-2 focus-within:ring-2 focus-within:ring-amber-500/40 transition-shadow">
                <CommunityMentionInput
                  inputRef={composerInputRef}
                  multiline
                  rows={captionFocused || caption.length > 0 ? 3 : 1}
                  value={caption}
                  onChange={setCaption}
                  allProfiles={allProfiles}
                  verifiedBadges={verifiedBadges}
                  myUid={myProfile.uid}
                  followingIds={followingIds}
                  followerIds={followerIds}
                  onFocus={() => setCaptionFocused(true)}
                  onBlur={() => setCaptionFocused(false)}
                  maxLength={SOCIAL_LIMITS.captionMax}
                  placeholder={
                    composerMode === 'daylife'
                      ? 'Add a caption for your 24h Daylife photo or clip…'
                      : composerMode === 'reel'
                        ? 'Describe your Reel — attach video or photo + song…'
                        : 'Share a Feed Post — type @ to mention a friend…'
                  }
                  ariaLabel={
                    composerMode === 'daylife'
                      ? 'Create a 24h Daylife'
                      : composerMode === 'reel'
                        ? 'Create a Reel'
                        : 'Create a post'
                  }
                  className="w-full resize-none bg-transparent text-[13.5px] sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none leading-snug block"
                />
              </div>
            </div>

            {/* Dispatch Tag Strip (Posts & Reels only, not 24h Daylife) */}
            {composerMode !== 'daylife' && (captionFocused || caption.length > 0 || dispatchTag !== '') && (
              <div className="flex items-center gap-1.5 pl-10 overflow-x-auto bl-no-scrollbar">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                  Topic:
                </span>
                {SOCIAL_DISPATCH_TAGS.map((tag) => {
                  const selected = dispatchTag === tag.id;
                  return (
                    <button
                      key={tag.id || 'general'}
                      type="button"
                      onClick={() => setDispatchTag(tag.id)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        selected
                          ? 'bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 text-white shadow-xs'
                          : 'bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tag.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Optional HTTPS Video or Song URL input */}
            {showVideoLink && (
              <div className="space-y-1.5 pl-10">
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setLinkMode('video')}
                    className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                      linkMode === 'video'
                        ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Video link
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkMode('audio')}
                    className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                      linkMode === 'audio'
                        ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                        : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Song link
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    value={videoLinkInput}
                    onChange={(e) => setVideoLinkInput(e.target.value)}
                    placeholder={
                      linkMode === 'audio'
                        ? 'https://example.com/song.mp3'
                        : 'https://example.com/video.mp4'
                    }
                    aria-label={linkMode === 'audio' ? 'Direct HTTPS song link' : 'Direct HTTPS video link'}
                    className="flex-1 min-w-0 px-3 py-1.5 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <button
                    type="button"
                    onClick={handleApplyVideoLink}
                    className="px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-sky-600 dark:text-sky-400 cursor-pointer shrink-0"
                  >
                    Attach
                  </button>
                </div>
              </div>
            )}

            {/* Live Upload Progress Bar (unlimited video size & resolution) */}
            {uploadingMedia && uploadProgress && (
              <div className="rounded-xl bl-card-inset p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                    {uploadProgress.label
                      ? uploadProgress.label
                      : uploadProgress.isVideo && uploadProgress.stage === 'optimizing'
                        ? 'Optimizing video for playback…'
                        : `${uploadProgress.isVideo ? 'Uploading video' : 'Uploading photo'} · ${uploadProgress.percent}%`}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                      {uploadProgress.stage === 'optimizing'
                        ? formatFileSize(uploadProgress.total)
                        : `${formatFileSize(uploadProgress.loaded)} / ${formatFileSize(uploadProgress.total)}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => postUploadAbortRef.current?.abort()}
                      className="font-semibold text-rose-500 hover:text-rose-600 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r from-rose-500 via-orange-500 to-amber-400 transition-all duration-150 ${
                      uploadProgress.stage === 'optimizing' ? 'animate-pulse' : ''
                    }`}
                    style={{ width: `${Math.max(4, uploadProgress.percent)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Live Collage, Photo + Music, or Standalone Media Preview */}
            {composerMode === 'post' && mediaType === 'image' && collagePhotos.length > 1 ? (
              <div className="space-y-2.5">
                <CommunityPhotoCollage
                  photos={collagePhotos}
                  layout={collageLayout}
                  editable
                  compact
                  onLayoutChange={setCollageLayout}
                  onRemovePhoto={handleRemoveCollagePhoto}
                  onReorderPhoto={handleReorderCollagePhoto}
                  onAddMorePhotos={() => postImageInputRef.current?.click()}
                  onClearAll={clearComposerMedia}
                />
                {audioUrl && (
                  <div className="rounded-xl p-2.5 bg-gradient-to-r from-violet-500/10 via-fuchsia-500/8 to-amber-500/10 ring-1 ring-violet-500/20 space-y-2">
                    <div className="flex items-center gap-2">
                      <Music className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
                      <input
                        type="text"
                        value={audioTitle}
                        onChange={(e) => setAudioTitle(e.target.value)}
                        maxLength={SOCIAL_LIMITS.audioTitleMax}
                        placeholder="Song title (optional)"
                        aria-label="Song title"
                        className="flex-1 min-w-0 bg-transparent text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setAudioUrl('');
                          setAudioTitle('');
                        }}
                        aria-label="Remove attached song"
                        className="p-1 rounded-full text-slate-500 hover:text-rose-500 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <audio src={audioUrl} controls preload="metadata" className="w-full h-8" />
                  </div>
                )}
              </div>
            ) : mediaType === 'image' && mediaUrl && audioUrl ? (
              <CommunityPhotoMusicStage
                imageUrl={mediaUrl}
                audioUrl={audioUrl}
                audioTitle={audioTitle}
                stageLabel={
                  composerMode === 'daylife'
                    ? 'Daylife'
                    : composerMode === 'reel'
                      ? 'Reel'
                      : 'Photo + Music'
                }
                alt="Photo and music preview"
                compact
                editableTitle
                onTitleChange={setAudioTitle}
                topRightOverlay={
                  <div className="flex items-center gap-1">
                    {composerMode === 'post' && (
                      <button
                        type="button"
                        onClick={() => postImageInputRef.current?.click()}
                        aria-label="Add more photos to create a collage"
                        title="Add more photos for collage"
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md text-white text-[11px] font-semibold ring-1 ring-white/15 cursor-pointer"
                      >
                        <LayoutGrid className="w-3 h-3" />
                        <span>+ Collage</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAudioUrl('');
                        setAudioTitle('');
                      }}
                      aria-label="Remove attached song"
                      title="Remove song"
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md text-white text-[11px] font-semibold ring-1 ring-white/15 cursor-pointer"
                    >
                      <Music className="w-3 h-3" />
                      <X className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={clearComposerMedia}
                      aria-label="Remove attached photo"
                      title="Remove photo"
                      className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md text-white ring-1 ring-white/15 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                }
              />
            ) : (
              <>
                {mediaType !== 'none' && mediaUrl && (
                  <div className="relative overflow-hidden rounded-xl bg-black/5 dark:bg-black/30">
                    {mediaType === 'image' ? (
                      <img
                        src={mediaUrl}
                        alt="Selected post attachment"
                        className="w-full max-h-64 object-cover"
                      />
                    ) : (
                      <CommunityVideoPlayer
                        src={mediaUrl}
                        compact
                        className="w-full max-h-72 object-contain bg-black"
                      />
                    )}
                    {mediaType === 'image' && composerMode === 'post' && (
                      <button
                        type="button"
                        onClick={() => postImageInputRef.current?.click()}
                        className="absolute top-2 left-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/65 hover:bg-black/85 backdrop-blur-xs text-white text-[11px] font-semibold cursor-pointer transition-colors"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                        <span>+ Add photos for collage</span>
                      </button>
                    )}
                    {mediaType === 'video' && attachedVideoMeta && (
                      <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold backdrop-blur-xs">
                        {attachedVideoMeta}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={clearComposerMedia}
                      aria-label="Remove attached media"
                      className="absolute top-2 right-2 p-1.5 rounded-full bg-black/65 text-white hover:bg-black/85 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {/* Song Upload Progress Bar */}
                {uploadingAudio && audioUploadProgress && (
                  <div className="rounded-xl bl-card-inset p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-violet-700 dark:text-violet-300 truncate">
                        Uploading song · {audioUploadProgress.percent}%
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                          {formatFileSize(audioUploadProgress.loaded)} / {formatFileSize(audioUploadProgress.total)}
                        </span>
                        <button
                          type="button"
                          onClick={() => audioUploadAbortRef.current?.abort()}
                          className="font-semibold text-rose-500 hover:text-rose-600 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-150"
                        style={{ width: `${Math.max(4, audioUploadProgress.percent)}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Attached Song Preview & Editable Title (when no image attached) */}
                {audioUrl && (
                  <div className="rounded-xl p-2.5 bg-gradient-to-r from-violet-500/10 via-fuchsia-500/8 to-amber-500/10 ring-1 ring-violet-500/20 space-y-2">
                    <div className="flex items-center gap-2">
                      <Music className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
                      <input
                        type="text"
                        value={audioTitle}
                        onChange={(e) => setAudioTitle(e.target.value)}
                        maxLength={SOCIAL_LIMITS.audioTitleMax}
                        placeholder="Song title (optional)"
                        aria-label="Song title"
                        className="flex-1 min-w-0 bg-transparent text-xs font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setAudioUrl('');
                          setAudioTitle('');
                        }}
                        aria-label="Remove attached song"
                        className="p-1 rounded-full text-slate-500 hover:text-rose-500 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <audio src={audioUrl} controls preload="metadata" className="w-full h-8" />
                  </div>
                )}
              </>
            )}

            {/* Hidden File Inputs */}
            <input
              ref={postImageInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                void handlePostPhotosPick(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={postVideoInputRef}
              type="file"
              accept={VIDEO_FILE_INPUT_ACCEPT}
              className="hidden"
              onChange={(e) => {
                void handlePostMediaPick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <input
              ref={postAudioInputRef}
              type="file"
              accept="audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/m4a,audio/wav,audio/x-wav,audio/ogg,audio/aac,audio/flac,.mp3,.m4a,.wav,.ogg,.aac,.flac"
              className="hidden"
              onChange={(e) => {
                void handlePostAudioPick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {/* Single-Row Compact Composer Toolbar */}
            <div className="flex items-center justify-between gap-2 pl-10">
              <div className="flex items-center gap-0.5 sm:gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setCameraInitialLayout(false);
                    setCameraTarget('feed-post');
                  }}
                  disabled={uploadingMedia}
                  aria-label="Take photo with camera"
                  title="Camera"
                  className="inline-flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-sky-500/12 hover:text-sky-600 dark:hover:text-sky-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4 text-sky-500" />
                  <span className="hidden sm:inline">Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => postImageInputRef.current?.click()}
                  disabled={uploadingMedia}
                  aria-label="Attach photo or photos"
                  title="Attach photo (select multiple for collage)"
                  className="inline-flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-emerald-500/12 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ImageIcon className="w-4 h-4 text-emerald-500" />
                  <span className="hidden sm:inline">Photo</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCameraInitialLayout(true);
                    setCameraTarget('feed-post');
                  }}
                  disabled={uploadingMedia}
                  aria-label="Open photo layout camera"
                  title="Layout · split-grid camera & collage studio (2×2, 1×3, 2×3)"
                  className={`inline-flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                    collagePhotos.length > 1
                      ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-indigo-500/12 hover:text-indigo-600 dark:hover:text-indigo-300'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4 text-indigo-500" />
                  <span className="hidden sm:inline">
                    {collagePhotos.length > 1 ? `Layout (${collagePhotos.length})` : 'Layout'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => postVideoInputRef.current?.click()}
                  disabled={uploadingMedia}
                  aria-label="Attach video (any size & quality)"
                  title="Video · any size & quality"
                  className="inline-flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-rose-500/12 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Film className="w-4 h-4 text-rose-500" />
                  <span className="hidden sm:inline">Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSongPickerOpen(true)}
                  disabled={uploadingAudio}
                  aria-label="Pick a song from library or upload"
                  title="Song · 2,754+ ready to use or upload"
                  className={`inline-flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                    audioUrl
                      ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-violet-500/12 hover:text-violet-600 dark:hover:text-violet-300'
                  }`}
                >
                  <Music className="w-4 h-4 text-violet-500" />
                  <span className="hidden sm:inline">Song</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowVideoLink((prev) => !prev)}
                  aria-label="Attach HTTPS video or song link"
                  title="Video or song link"
                  className={`inline-flex items-center justify-center gap-1.5 h-8 w-8 sm:w-auto sm:px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    showVideoLink
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-amber-500/12 hover:text-amber-600 dark:hover:text-amber-300'
                  }`}
                >
                  <Link2 className="w-4 h-4 text-amber-500" />
                  <span className="hidden sm:inline">Link</span>
                </button>
              </div>

              <button
                type="submit"
                disabled={
                  posting ||
                  uploadingMedia ||
                  uploadingAudio ||
                  ((composerMode === 'daylife' || composerMode === 'reel')
                    ? mediaType === 'none' || !mediaUrl
                    : !caption.trim() && mediaType === 'none')
                }
                className="bl-accent-btn inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg text-white text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-40 active:scale-95 transition-transform"
              >
                {posting || uploadingMedia || uploadingAudio ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {uploadingMedia && uploadProgress
                    ? uploadProgress.stage === 'optimizing'
                      ? 'Optimizing…'
                      : `${uploadProgress.percent}%`
                    : uploadingAudio && audioUploadProgress
                      ? `${audioUploadProgress.percent}%`
                      : uploadingMedia || uploadingAudio
                        ? 'Uploading…'
                        : posting
                          ? 'Sharing…'
                          : composerMode === 'daylife'
                            ? 'Share 24h Daylife'
                            : composerMode === 'reel'
                              ? 'Publish Reel'
                              : 'Post'}
                </span>
              </button>
            </div>
          </form>

          {/* Feed Posts vs Reels Switcher + Audience Filter */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Stream type"
                className="inline-flex items-center gap-1 p-1 rounded-2xl bl-card"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedStreamMode === 'posts'}
                  onClick={() => setFeedStreamMode('posts')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    feedStreamMode === 'posts'
                      ? 'bg-slate-900 text-white dark:bg-sky-500/25 dark:text-sky-200 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Feed Posts</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={feedStreamMode === 'reels'}
                  onClick={() => setFeedStreamMode('reels')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    feedStreamMode === 'reels'
                      ? 'bg-gradient-to-r from-rose-500 to-pink-500 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Reels{visibleReels.length > 0 ? ` · ${visibleReels.length}` : ''}</span>
                </button>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hidden sm:inline">
                  {feedStreamMode === 'reels'
                    ? 'Short reels · Separate from Daylife 24h & Posts'
                    : 'Feed & Board dispatches · Separate from Reels & Daylife'}
                </span>
                <button
                  type="button"
                  data-testid="refresh-feed-btn"
                  onClick={() => void refreshFeed(true)}
                  disabled={feedRefreshing}
                  aria-label="Refresh Corridor Circle feed"
                  title="Refresh feed for newest posts"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card text-xs font-bold text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-amber-300 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-orange-500 ${feedRefreshing ? 'animate-spin' : ''}`} />
                  <span>{feedRefreshing ? 'Refreshing…' : 'Refresh'}</span>
                </button>
              </div>
            </div>

            {newFeedNoticeCount > 0 && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => void refreshFeed(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 text-white text-xs font-bold shadow-lg cursor-pointer active:scale-95 transition-transform"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>New posts arrived · Tap to view latest</span>
                </button>
              </div>
            )}

            <div
              data-testid="feed-filter-bar"
              className="bl-card rounded-2xl p-1.5 flex items-center justify-between gap-2 shadow-sm"
            >
              <div
                role="tablist"
                aria-label="Filter stream audience"
                className="flex items-center gap-1 overflow-x-auto bl-no-scrollbar max-w-full"
              >
                {(
                  [
                    { id: 'all', label: feedStreamMode === 'reels' ? 'All Reels' : 'All Posts', icon: Sparkles },
                    { id: 'friends', label: 'Friends', icon: Users },
                    { id: 'following', label: 'Following', icon: UserCheck },
                    { id: 'mine', label: 'Mine', icon: UserCircle2 },
                  ] as const
                ).map(({ id, label, icon: Icon }) => {
                  const active = feedFilter === id;
                  return (
                    <button
                      key={id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setFeedFilter(id)}
                      className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer active:scale-95 ${
                        active
                          ? 'bg-gradient-to-r from-rose-500 via-orange-500 to-amber-500 text-white shadow-[0_6px_16px_-6px_rgba(249,115,22,0.75)]'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${active ? 'text-white' : 'text-orange-500/80 dark:text-amber-400/80'}`} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bl-card-inset text-[11px] font-bold font-mono-num text-slate-600 dark:text-slate-300 shrink-0">
                {feedStreamMode === 'reels'
                  ? `${visibleReels.length} ${visibleReels.length === 1 ? 'reel' : 'reels'}`
                  : `${visiblePosts.length} ${visiblePosts.length === 1 ? 'post' : 'posts'}`}
              </span>
            </div>
          </div>

          {/* Dedicated Reels Stream OR Feed Posts Stream */}
          {(() => {
            const activeStream = feedStreamMode === 'reels' ? visibleReels : visiblePosts;
            if (activeStream.length === 0) {
              return (
                <div className="bl-card rounded-2xl p-8 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500/15 via-orange-500/15 to-amber-400/20 text-orange-500 dark:text-amber-300 mx-auto flex items-center justify-center">
                    {feedStreamMode === 'reels' ? (
                      <Film className="w-5 h-5" />
                    ) : (
                      <Sparkles className="w-5 h-5" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                      {feedStreamMode === 'reels' ? 'No Reels here yet' : 'No posts here yet'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                      {feedStreamMode === 'reels'
                        ? 'Switch the composer above to Reel to share a dedicated short video or photo + song reel.'
                        : 'Share a photo, video, or quick update above, or connect with friends across Taiwan and the Philippines.'}
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setComposerMode(feedStreamMode === 'reels' ? 'reel' : 'post');
                        composerInputRef.current?.focus();
                      }}
                      className="bl-accent-btn px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer"
                    >
                      {feedStreamMode === 'reels' ? 'Create a Reel' : 'Write a post'}
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSubTab('friends')}
                      className="px-4 py-2 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Find friends
                    </button>
                  </div>
                </div>
              );
            }
            return (
              <div className="space-y-4">
                <CommunityPromoStrip placement="community" />
                {activeStream.map((post) => (
                  <CommunityPostCard
                    key={post.id}
                    post={post}
                    myProfile={myProfile}
                    isFriend={isMutualFriend(followingIds, followerIds, post.ownerId)}
                    allProfiles={allProfiles}
                    followingIds={followingIds}
                    followerIds={followerIds}
                    verifiedBadges={verifiedBadges}
                    highlighted={focusPostId === post.id}
                    autoOpenComments={focusPostId === post.id && focusExpandComments}
                    onMessageAuthor={(uid, fallback) => void handleOpenMessage(uid, fallback)}
                    onOpenProfile={handleOpenProfile}
                    onOpenDaylife={(postId) => setDaylifeViewerPostId(postId)}
                    onReport={setReportTarget}
                    onToast={onToast}
                  />
                ))}
              </div>
            );
          })()}
          </div>

          {/* RIGHT EDITORIAL RAIL: Circle Pass + Live Friends & Mentions Bar + Group Forums */}
          <aside className="hidden lg:block sticky top-20 space-y-4">
            {/* Circle Pass (Always-Visible Clickable Followers / Friends / Following Ledger) */}
            <div className="bl-card rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar
                    photoUrl={myProfile.photoUrl}
                    displayName={myProfile.displayName}
                    avatarPreset={myProfile.avatarPreset}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-slate-50 truncate flex items-center gap-1">
                      <span className="truncate">{myProfile.displayName}</span>
                      {verifiedBadges.has(myProfile.uid) && (
                        <VerifiedBadge badge={verifiedBadges.get(myProfile.uid)} size="xs" />
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {myProfile.username ? `@${myProfile.username}` : 'Circle Pass'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => selectSubTab('wall')}
                  className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer shrink-0"
                >
                  My Board
                </button>
              </div>

              <div className="grid grid-cols-3 border-y border-slate-200/70 dark:border-white/10 py-2 text-center">
                <button
                  type="button"
                  onClick={() => setDirectoryConnectionsModal({ profile: myProfile, tab: 'friends' })}
                  className="py-1 rounded-lg hover:bg-amber-500/10 transition-colors cursor-pointer"
                >
                  <p className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-50">
                    {formatCompactSocialCount(friendCount)}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Friends</p>
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryConnectionsModal({ profile: myProfile, tab: 'followers' })}
                  className="py-1 border-x border-slate-200/70 dark:border-white/10 hover:bg-amber-500/10 transition-colors cursor-pointer"
                >
                  <p className="text-sm font-bold font-mono-num text-amber-600 dark:text-amber-400">
                    {formatCompactSocialCount(followerIds.size)}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Followers</p>
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryConnectionsModal({ profile: myProfile, tab: 'following' })}
                  className="py-1 rounded-lg hover:bg-amber-500/10 transition-colors cursor-pointer"
                >
                  <p className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-50">
                    {formatCompactSocialCount(followingIds.size)}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Following</p>
                </button>
              </div>
            </div>

            {/* Live Friends & Mentions Notification Strip */}
            <div className="bl-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Circle Pulse
                </h3>
                <button
                  type="button"
                  onClick={() => selectSubTab('notifications')}
                  className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  All ({notifications.length})
                </button>
              </div>

              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  Friends&rsquo; comments, likes &amp; @mentions will stream here.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200/60 dark:divide-white/8">
                  {notifications.slice(0, 4).map((item) => (
                    <li key={item.id} className="py-2 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => handleOpenNotification(item)}
                        className="w-full flex items-start gap-2.5 text-left hover:opacity-85 cursor-pointer"
                      >
                        <UserAvatar
                          photoUrl={item.actorPhotoUrl}
                          displayName={item.actorName}
                          avatarPreset={item.actorPreset}
                          size="xs"
                          className="shrink-0 mt-0.5"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-snug flex flex-wrap items-center gap-1">
                            <span className="line-clamp-2">{item.title}</span>
                            {verifiedBadges.has(item.actorUid) && (
                              <VerifiedBadge badge={verifiedBadges.get(item.actorUid)} size="xs" displayStyle="icon" />
                            )}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {item.body}
                          </p>
                        </div>
                        {item.unread && (
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0 mt-1.5" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Group Forums Shortcut Card */}
            <div className="bl-card rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Group Forums
                </h3>
                <button
                  type="button"
                  onClick={() => setCreateForumOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>New Forum</span>
                </button>
              </div>
              {groupForums.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Start a Group Forum for your Taiwan ↔ Philippines family, remittance group, or trip crew.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {groupForums.slice(0, 3).map((forum) => {
                    const unread = isGroupForumUnread(forum, myProfile.uid, notifReadState.lastReadByForum);
                    return (
                      <li key={forum.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveConvId(null);
                            setActiveForumId(forum.id);
                            selectSubTab('messages');
                          }}
                          className="w-full px-2.5 py-2 rounded-xl bl-card-inset flex items-center justify-between gap-2 text-left hover:ring-1 hover:ring-amber-500/40 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                              {forum.name}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {forum.lastMessage || `${forum.memberIds.length} members`}
                            </p>
                          </div>
                          {unread && <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </aside>
        </div>
        </>
      )}

      {/* =========================== FRIENDS TAB =========================== */}
      {!viewingProfile && subTab === 'friends' && (
        <CommunityFriendsPanel
          myProfile={myProfile}
          followerIds={followerIds}
          followingIds={followingIds}
          friendCount={friendCount}
          incomingRequests={incomingRequests}
          incomingRequestCount={incomingRequestCount}
          visibleProfiles={visibleProfiles}
          profileSocialCounts={profileSocialCounts}
          verifiedBadges={verifiedBadges}
          followBusyUid={followBusyUid}
          profileEditorOpen={profileEditorOpen}
          setProfileEditorOpen={setProfileEditorOpen}
          editName={editName}
          setEditName={setEditName}
          editUsername={editUsername}
          setEditUsername={setEditUsername}
          editBio={editBio}
          setEditBio={setEditBio}
          editLocation={editLocation}
          setEditLocation={setEditLocation}
          savingProfile={savingProfile}
          onSavePublicProfile={(e) => void handleSavePublicProfile(e)}
          peopleQuery={peopleQuery}
          setPeopleQuery={setPeopleQuery}
          peopleFilter={peopleFilter}
          setPeopleFilter={setPeopleFilter}
          onOpenProfile={handleOpenProfile}
          onToggleFollow={(uid) => void handleToggleFollow(uid)}
          onDeclineRequest={(uid) => void handleDeclineRequest(uid)}
          onOpenMessage={(uid, fallback) => void handleOpenMessage(uid, fallback)}
          onOpenConnectionsModal={setDirectoryConnectionsModal}
          onReportTarget={setReportTarget}
        />
      )}

      {/* =========================== MESSAGES TAB (DM + GROUP FORUM + UNREAD) =========================== */}
      {!viewingProfile && subTab === 'messages' && (() => {
        const threadOpen = Boolean(activeConversation || activeForum);
        const combinedThreads = [
          ...conversations.map((conv) => ({
            kind: 'dm' as const,
            id: conv.id,
            updatedAtMs: conv.updatedAtMs,
            conv,
            unread:
              !getConversationGhostState(conv, myProfile.uid).isGhosted &&
              isConversationUnread(conv, myProfile.uid, notifReadState.lastReadByConv),
          })),
          ...groupForums.map((forum) => ({
            kind: 'forum' as const,
            id: forum.id,
            updatedAtMs: forum.updatedAtMs,
            forum,
            unread: isGroupForumUnread(forum, myProfile.uid, notifReadState.lastReadByForum),
          })),
        ].sort((a, b) => b.updatedAtMs - a.updatedAtMs);

        const filteredThreads = combinedThreads.filter((item) => {
          if (chatListFilter === 'unread') return item.unread;
          if (chatListFilter === 'forums') return item.kind === 'forum';
          return true;
        });

        const clearPendingAttachment = () => {
          setMsgText('');
          setMsgMediaType('none');
          setMsgMediaUrl('');
          setMsgFileName('');
          setMsgFileSize(undefined);
          setEditingMessage(null);
          setConfirmDeleteMsgId(null);
          setStickerPickerOpen(false);
        };

        return (
          <div
            data-testid="messages-shell"
            data-fullscreen-chat={threadOpen ? 'true' : 'false'}
            className={
              threadOpen
                ? 'fixed inset-0 z-40 h-[100dvh] w-full bl-app-bg pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] md:static md:z-auto md:pt-0 md:pb-0 md:bl-card md:rounded-2xl overflow-hidden grid grid-rows-[minmax(0,1fr)] md:grid-cols-[305px_1fr] md:h-[620px] md:max-h-[760px]'
                : 'bl-card rounded-none sm:rounded-2xl border-x-0 sm:border overflow-hidden grid grid-rows-[minmax(0,1fr)] md:grid-cols-[305px_1fr] min-h-[calc(100dvh-7.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:min-h-[420px] md:h-[620px] md:max-h-[760px]'
            }
          >
            {/* Conversation + Group Forum Sidebar */}
            <div
              className={`border-b md:border-b-0 md:border-r border-slate-200/70 dark:border-white/8 flex flex-col h-full min-h-0 overflow-hidden ${
                threadOpen ? 'hidden md:flex' : 'flex'
              }`}
            >
              <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/8 space-y-2.5 shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                      Messages
                    </h3>
                    {totalUnreadMessages > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold font-mono-num">
                        {totalUnreadMessages}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setCreateForumOpen(true)}
                      data-testid="new-group-forum-btn"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-rose-500 to-orange-500 text-white text-[11px] font-bold shadow-xs hover:brightness-105 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 stroke-[2.5]" />
                      <span>Group Forum</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => selectSubTab('friends')}
                      className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer px-1"
                    >
                      New chat
                    </button>
                  </div>
                </div>

                {/* Unread & Group Forum Filter Bar */}
                <div
                  role="tablist"
                  aria-label="Filter messages"
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl bl-card-inset"
                >
                  {(
                    [
                      { id: 'all', label: 'All', count: combinedThreads.length },
                      { id: 'unread', label: 'Unread', count: totalUnreadMessages },
                      { id: 'forums', label: 'Group Forums', count: groupForums.length },
                    ] as const
                  ).map((tab) => {
                    const active = chatListFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setChatListFilter(tab.id)}
                        className={`px-1.5 py-1.5 rounded-lg text-[10.5px] font-bold truncate transition-colors cursor-pointer ${
                          active
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                        {tab.count > 0 ? ` (${tab.count})` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>

              {filteredThreads.length === 0 ? (
                <div className="p-6 text-center space-y-2 my-auto">
                  <MessageSquare className="w-8 h-8 mx-auto text-slate-400" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {chatListFilter === 'unread'
                      ? 'All caught up!'
                      : chatListFilter === 'forums'
                        ? 'No Group Forums yet'
                        : 'No messages yet'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {chatListFilter === 'unread'
                      ? 'You have no unread messages or Group Forum updates.'
                      : chatListFilter === 'forums'
                        ? 'Tap + Group Forum above to start a multi-member discussion.'
                        : 'Open Friends to start a 1:1 chat, or create a Group Forum above.'}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-200/60 dark:divide-white/6 overflow-y-auto flex-1">
                  {filteredThreads.map((entry) => {
                    if (entry.kind === 'forum') {
                      const { forum, unread } = entry;
                      const selected = forum.id === activeForumId;
                      return (
                        <li key={`forum-${forum.id}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveConvId(null);
                              setChatDrawerOpen(false);
                              setActiveForumId(forum.id);
                              setForumDrawerOpen(false);
                              clearPendingAttachment();
                            }}
                            className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors cursor-pointer ${
                              selected
                                ? 'bg-orange-500/10'
                                : 'hover:bg-slate-100/70 dark:hover:bg-white/5'
                            }`}
                          >
                            <span className="w-10 h-10 rounded-full bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 text-white flex items-center justify-center shrink-0 shadow-xs">
                              <Users className="w-4 h-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className={`text-sm truncate ${unread ? 'font-extrabold text-slate-900 dark:text-white' : 'font-semibold text-slate-900 dark:text-slate-100'}`}>
                                  {forum.name}
                                </p>
                                <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
                                  {forum.activeCallStatus === 'active' && forum.activeCallId && (
                                    <span
                                      aria-label="Live Group Call"
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-bold leading-none"
                                    >
                                      <Video className="w-2.5 h-2.5" />
                                      Live
                                    </span>
                                  )}
                                  {unread && (
                                    <span
                                      aria-label="Unread Group Forum message"
                                      className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold leading-none"
                                    >
                                      Unread
                                    </span>
                                  )}
                                  {formatRelativeSocialTime(forum.updatedAtMs)}
                                </span>
                              </div>
                              <p className={`text-xs truncate mt-0.5 ${unread ? 'font-semibold text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}`}>
                                {forum.activeCallStatus === 'active' && forum.activeCallId
                                  ? `${forum.activeCallMode === 'video' ? 'Video' : 'Voice'} call in progress · Tap to join`
                                  : forum.lastMessage || `${forum.memberIds.length} members · Group Forum`}
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    }

                    const { conv, unread } = entry;
                    const other = getOtherParticipant(conv, myProfile.uid);
                    const ghost = getConversationGhostState(conv, myProfile.uid);
                    const selected = conv.id === activeConvId;
                    return (
                      <li key={`dm-${conv.id}`}>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveForumId(null);
                            setForumDrawerOpen(false);
                            setActiveConvId(conv.id);
                            setChatDrawerOpen(false);
                            clearPendingAttachment();
                          }}
                          className={`w-full text-left px-4 py-3 flex items-center gap-3 transition-colors cursor-pointer ${
                            selected
                              ? 'bg-sky-500/12'
                              : 'hover:bg-slate-100/70 dark:hover:bg-white/5'
                          }`}
                        >
                          <UserAvatar
                            photoUrl={other.photoUrl}
                            displayName={other.displayName}
                            avatarPreset={other.avatarPreset}
                            size="md"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <p className={`text-sm truncate flex items-center gap-1 ${unread ? 'font-extrabold text-slate-900 dark:text-white' : 'font-semibold text-slate-900 dark:text-slate-100'}`}>
                                <span className="truncate">{other.displayName}</span>
                                {verifiedBadges.has(other.uid) && (
                                  <VerifiedBadge badge={verifiedBadges.get(other.uid)} size="xs" />
                                )}
                              </p>
                              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0">
                                {ghost.isGhosted && (
                                  <Ghost
                                    aria-label="Ghosted"
                                    className="w-3 h-3 text-amber-500"
                                  />
                                )}
                                {unread && (
                                  <span
                                    aria-label="Unread message"
                                    className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold leading-none"
                                  >
                                    Unread
                                  </span>
                                )}
                                {formatRelativeSocialTime(conv.updatedAtMs)}
                              </span>
                            </div>
                            <p className={`text-xs truncate mt-0.5 ${unread ? 'font-semibold text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}`}>
                              {ghost.ghostedByMe
                                ? 'Ghosted · Tap to manage'
                                : conv.lastMessage || 'Start the conversation'}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Active Thread (1:1 Direct Message OR Group Forum) + Info Drawer */}
            <div
              className={`relative flex h-full min-h-0 overflow-hidden ${
                threadOpen ? 'flex' : 'hidden md:flex'
              }`}
            >
              {!activeConversation && !activeForum ? (
                <div className="m-auto p-8 text-center space-y-2.5">
                  <MessageSquare className="w-9 h-9 mx-auto text-slate-400" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Select a chat or Group Forum
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                    Keep 1:1 chats private or spin up a Group Forum with friends to coordinate together.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreateForumOpen(true)}
                    className="bl-accent-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Create Group Forum</span>
                  </button>
                </div>
              ) : activeForum ? (
                (() => {
                  const theme = CHAT_THEMES[sanitizeChatTheme(activeForum.chatTheme)];
                  const hasPin = Boolean(activeForum.pinnedMessageId);
                  return (
                    <>
                      <div className="flex-1 min-w-0 flex flex-col h-full min-h-0 overflow-hidden">
                        {/* Group Forum Header */}
                        <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/8 flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveForumId(null);
                              setForumDrawerOpen(false);
                              clearPendingAttachment();
                            }}
                            aria-label="Back to messages"
                            className="md:hidden p-1.5 -ml-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <ArrowLeft className="w-5 h-5" />
                          </button>
                          <span className="w-9 h-9 rounded-full bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 text-white flex items-center justify-center shrink-0">
                            <Users className="w-4 h-4" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                              {activeForum.name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              Group Forum · {activeForum.memberIds.length} members
                              {activeForum.topic ? ` · ${activeForum.topic}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={Boolean(activeCallLaunch || activeGroupCallLaunch)}
                            onClick={() => {
                              mediaCoordinator.pauseAll();
                              setActiveGroupCallLaunch({
                                forum: activeForum,
                                mode:
                                  activeForum.activeCallStatus === 'active' &&
                                  activeForum.activeCallMode === 'video'
                                    ? 'video'
                                    : 'audio',
                              });
                            }}
                            aria-label="Start or join Group Forum voice call"
                            title={
                              activeForum.activeCallStatus === 'active'
                                ? 'Join active Group Call'
                                : 'Start Group Voice Call'
                            }
                            data-testid="forum-voice-call-btn"
                            className="p-2 rounded-xl text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(activeCallLaunch || activeGroupCallLaunch)}
                            onClick={() => {
                              mediaCoordinator.pauseAll();
                              setActiveGroupCallLaunch({
                                forum: activeForum,
                                mode: 'video',
                              });
                            }}
                            aria-label="Start or join Group Forum video call"
                            title={
                              activeForum.activeCallStatus === 'active'
                                ? 'Join active Group Video Call'
                                : 'Start Group Video Call'
                            }
                            data-testid="forum-video-call-btn"
                            className="p-2 rounded-xl text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-500/10 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                          >
                            <Video className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setForumDrawerOpen((prev) => !prev)}
                            aria-label="Group Forum info, members, themes, and files"
                            aria-expanded={forumDrawerOpen}
                            title="Group Forum info"
                            className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                              forumDrawerOpen
                                ? 'bg-orange-500/15 text-orange-600 dark:text-amber-400'
                                : 'text-slate-500 hover:text-orange-600 dark:hover:text-amber-400 hover:bg-orange-500/10'
                            }`}
                          >
                            <Info className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Active Group Forum Call Join Bar */}
                        {activeForum.activeCallStatus === 'active' &&
                          activeForum.activeCallId &&
                          !activeGroupCallLaunch && (
                            <div
                              data-testid="forum-active-call-bar"
                              className="px-4 py-2 border-b border-emerald-500/25 bg-emerald-500/12 flex items-center justify-between gap-2.5 shrink-0"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                                <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                                  {activeForum.activeCallByName || 'A member'} is in a{' '}
                                  {activeForum.activeCallMode === 'video' ? 'video' : 'voice'} call
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  mediaCoordinator.pauseAll();
                                  setActiveGroupCallLaunch({
                                    forum: activeForum,
                                    mode:
                                      activeForum.activeCallMode === 'video' ? 'video' : 'audio',
                                  });
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer shrink-0"
                              >
                                {activeForum.activeCallMode === 'video' ? (
                                  <Video className="w-3 h-3" />
                                ) : (
                                  <Phone className="w-3 h-3" />
                                )}
                                <span>Join Call</span>
                              </button>
                            </div>
                          )}

                        {/* Group Forum Pinned Message Banner */}
                        {hasPin && activeForum.pinnedMessageId && (
                          <div className="px-4 py-2 border-b border-amber-500/20 bg-amber-500/8 flex items-center gap-2.5 shrink-0">
                            <Pin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <button
                              type="button"
                              onClick={() => handleJumpToMessage(activeForum.pinnedMessageId!)}
                              className="min-w-0 flex-1 text-left cursor-pointer group"
                            >
                              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                Pinned in Group Forum
                              </p>
                              <p className="text-xs text-slate-800 dark:text-slate-100 truncate group-hover:underline">
                                {activeForum.pinnedMessageText || 'Pinned attachment'}
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => void pinGroupForumMessage(activeForum.id, null)}
                              aria-label="Unpin message"
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {/* Group Forum Messages */}
                        <div
                          ref={messagesScrollRef}
                          data-chat-theme={theme.id}
                          className={`flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 min-h-0 transition-colors duration-300 ${theme.canvasClass}`}
                        >
                          {forumMessages.length === 0 ? (
                            <p
                              className={`text-center text-xs py-8 ${
                                theme.isDarkCanvas
                                  ? 'text-slate-300'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              Welcome to {activeForum.name}! Start the Group Forum discussion below.
                            </p>
                          ) : (
                            forumMessages.map((msg) => {
                              const mine = msg.ownerId === myProfile.uid;
                              const canDelete = mine || activeForum.ownerId === myProfile.uid;
                              const isPinned = activeForum.pinnedMessageId === msg.id;
                              const isHighlighted = highlightedMsgId === msg.id;
                              const safeMedia = isSafeMediaUrl(msg.mediaUrl, msg.mediaType)
                                ? msg.mediaUrl
                                : '';
                              const sticker =
                                msg.mediaType === 'sticker' ? getStickerByUrl(safeMedia) : null;
                              const stickerOnly = Boolean(sticker && !msg.text);
                              const segments = msg.text ? splitTextWithLinks(msg.text) : [];
                              return (
                                <div
                                  key={msg.id}
                                  data-msg-id={msg.id}
                                  className={`group flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                                >
                                  {!mine && (
                                    <div className="flex items-center gap-1.5 mb-1 pl-1">
                                      <UserAvatar
                                        photoUrl={msg.senderPhotoUrl}
                                        displayName={msg.senderName}
                                        avatarPreset={msg.senderPreset}
                                        size="xs"
                                      />
                                      <span className={`text-[11px] font-semibold inline-flex items-center gap-1 ${theme.timestampClass}`}>
                                        <span>{msg.senderName}</span>
                                        {verifiedBadges.has(msg.ownerId) && (
                                          <VerifiedBadge badge={verifiedBadges.get(msg.ownerId)} size="xs" />
                                        )}
                                      </span>
                                    </div>
                                  )}
                                  <div
                                    className={`flex items-end gap-1.5 max-w-[92%] sm:max-w-[85%] ${
                                      mine ? 'flex-row-reverse' : 'flex-row'
                                    }`}
                                  >
                                    <div
                                      className={`transition-shadow ${
                                        stickerOnly
                                          ? 'p-0 bg-transparent'
                                          : `rounded-2xl px-3.5 py-2.5 space-y-2 ${
                                              mine
                                                ? `${theme.myBubbleClass} rounded-br-md`
                                                : `${theme.otherBubbleClass} rounded-bl-md`
                                            }`
                                      } ${isHighlighted ? 'ring-2 ring-amber-400 rounded-2xl shadow-lg' : ''}`}
                                    >
                                      {sticker && (
                                        <div
                                          role="img"
                                          aria-label={`Sticker: ${sticker.label}`}
                                          style={{
                                            backgroundColor: sticker.accentBg,
                                            borderColor: sticker.accentBorder,
                                            color: sticker.accentText,
                                          }}
                                          className="inline-flex flex-col items-center justify-center gap-1 px-4 py-3 rounded-2xl border shadow-sm"
                                        >
                                          <span className="text-5xl leading-none" aria-hidden="true">
                                            {sticker.emoji}
                                          </span>
                                          <span className="text-[11px] font-extrabold tracking-tight">
                                            {sticker.label}
                                          </span>
                                        </div>
                                      )}
                                      {msg.mediaType === 'image' && safeMedia && (
                                        <button
                                          type="button"
                                          onClick={() => setChatPhotoPreviewUrl(safeMedia)}
                                          aria-label="Open shared photo"
                                          className="block rounded-xl overflow-hidden cursor-zoom-in"
                                        >
                                          <img
                                            src={safeMedia}
                                            alt="Shared Group Forum photo"
                                            onLoad={() =>
                                              messagesEndRef.current?.scrollIntoView({
                                                behavior: 'auto',
                                                block: 'end',
                                              })
                                            }
                                            className="rounded-xl max-h-52 max-w-[220px] sm:max-w-[260px] w-auto object-cover"
                                          />
                                        </button>
                                      )}
                                      {msg.mediaType === 'video' && safeMedia && (
                                        <div className="max-w-[240px] w-full">
                                          <CommunityVideoPlayer
                                            src={safeMedia}
                                            compact
                                            className="rounded-xl max-h-52 w-full object-contain bg-black"
                                          />
                                        </div>
                                      )}
                                      {msg.mediaType === 'file' && safeMedia && (
                                        <a
                                          href={safeMedia}
                                          download={msg.fileName || true}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-colors ${
                                            mine
                                              ? 'bg-white/15 border-white/25 text-white hover:bg-white/25'
                                              : 'bg-slate-100/80 dark:bg-slate-800/80 border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-slate-100 hover:bg-slate-200/70'
                                          }`}
                                        >
                                          <FileText className="w-4 h-4 shrink-0" />
                                          <div className="min-w-0 flex-1">
                                            <p className="text-xs font-semibold truncate max-w-[160px] sm:max-w-[200px]">
                                              {msg.fileName || 'Shared file'}
                                            </p>
                                            {typeof msg.fileSize === 'number' && (
                                              <p className="text-[10px] opacity-80">
                                                {formatFileSize(msg.fileSize)}
                                              </p>
                                            )}
                                          </div>
                                          <Download className="w-3.5 h-3.5 shrink-0 opacity-85" />
                                        </a>
                                      )}
                                      {msg.text && (
                                        <p className="text-sm whitespace-pre-wrap break-words leading-snug">
                                          {segments.map((seg, idx) =>
                                            seg.type === 'link' ? (
                                              <a
                                                key={idx}
                                                href={seg.value}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={`underline underline-offset-2 break-all ${
                                                  mine
                                                    ? 'text-white font-medium'
                                                    : 'text-sky-600 dark:text-sky-400 font-medium'
                                                }`}
                                              >
                                                {seg.value}
                                              </a>
                                            ) : (
                                              <React.Fragment key={idx}>{seg.value}</React.Fragment>
                                            )
                                          )}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-0.5 shrink-0">
                                      {mine && (
                                        <button
                                          type="button"
                                          onClick={() => handleStartEditMessage('forum', msg)}
                                          aria-label="Edit message"
                                          title="Edit message"
                                          className={`p-1.5 rounded-lg transition-opacity cursor-pointer ${theme.timestampClass} opacity-65 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 hover:text-sky-500`}
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {canDelete && (
                                        confirmDeleteMsgId === msg.id ? (
                                          <div className="inline-flex items-center gap-1 rounded-lg bg-white/95 dark:bg-slate-900/95 px-1.5 py-1 shadow-md ring-1 ring-black/10 dark:ring-white/15">
                                            <button
                                              type="button"
                                              disabled={deletingMsgId === msg.id}
                                              onClick={() => void handleDeleteMessage('forum', msg.id)}
                                              className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                                            >
                                              {deletingMsgId === msg.id ? 'Deleting…' : 'Delete'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteMsgId(null)}
                                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteMsgId(msg.id)}
                                            aria-label="Delete message"
                                            title="Delete message"
                                            className={`p-1.5 rounded-lg transition-opacity cursor-pointer ${theme.timestampClass} opacity-65 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 hover:text-rose-500`}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void pinGroupForumMessage(
                                            activeForum.id,
                                            isPinned ? null : msg
                                          )
                                        }
                                        aria-label={isPinned ? 'Unpin message' : 'Pin message'}
                                        title={isPinned ? 'Unpin message' : 'Pin message'}
                                        className={`p-1.5 rounded-lg transition-opacity cursor-pointer ${
                                          isPinned
                                            ? 'text-amber-500 opacity-100'
                                            : `${theme.timestampClass} opacity-60 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 hover:text-amber-500`
                                        }`}
                                      >
                                        {isPinned ? (
                                          <PinOff className="w-3.5 h-3.5" />
                                        ) : (
                                          <Pin className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                  <span className={`text-[10px] mt-1 px-1 ${theme.timestampClass}`}>
                                    {isPinned ? 'Pinned · ' : ''}
                                    {formatRelativeSocialTime(msg.createdAtMs)}
                                    {msg.isEdited ? ' · edited' : ''}
                                  </span>
                                </div>
                              );
                            })
                          )}
                          <div ref={messagesEndRef} />
                        </div>

                        {msgMediaType !== 'none' && msgMediaUrl && (
                          <div className="px-4 py-2 border-t border-slate-200/70 dark:border-white/8 flex items-center gap-3 shrink-0">
                            {msgMediaType === 'image' ? (
                              <img src={msgMediaUrl} alt="Attachment preview" className="h-14 w-14 rounded-xl object-cover" />
                            ) : msgMediaType === 'video' ? (
                              <video src={msgMediaUrl} className="h-14 w-20 rounded-xl object-cover bg-black" />
                            ) : (
                              <div className="h-11 w-11 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                                {msgMediaType === 'image'
                                  ? 'Photo ready to send'
                                  : msgMediaType === 'video'
                                    ? 'Video ready to send'
                                    : msgFileName || 'File ready to send'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={clearPendingAttachment}
                              aria-label="Remove message attachment"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {editingMessage?.scope === 'forum' && (
                          <div className="px-3.5 py-2 border-t border-sky-500/20 bg-sky-500/8 flex items-center justify-between gap-2 shrink-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <Pencil className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                                  Editing message
                                </p>
                                <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                                  {editingMessage.message.text || 'Attachment caption'}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleCancelEditMessage}
                              aria-label="Cancel editing message"
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        <div className="relative shrink-0 bg-inherit">
                          <CommunityStickerPicker
                            open={stickerPickerOpen}
                            onSelectSticker={(sticker) => void handleSelectSticker(sticker)}
                            onClose={() => setStickerPickerOpen(false)}
                          />
                          <form
                            onSubmit={(e) => void handleSendMessage(e)}
                            className="p-2 sm:p-3 border-t border-slate-200/70 dark:border-white/8 flex items-center gap-1 sm:gap-2"
                          >
                            <input
                              ref={msgImageInputRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                void handleChatMediaPick(e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                            <input
                              ref={msgVideoInputRef}
                              type="file"
                              accept={VIDEO_FILE_INPUT_ACCEPT}
                              className="hidden"
                              onChange={(e) => {
                                void handleChatMediaPick(e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                            <input
                              ref={msgFileInputRef}
                              type="file"
                              accept=".pdf,.txt,.csv,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,application/pdf,text/plain,text/csv,application/zip"
                              className="hidden"
                              onChange={(e) => {
                                void handleChatFilePick(e.target.files?.[0]);
                                e.target.value = '';
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => setCameraTarget('chat')}
                              disabled={msgUploading}
                              aria-label="Take a photo with camera"
                              className="p-1.5 sm:p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-orange-600 cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              <Camera className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => msgImageInputRef.current?.click()}
                              disabled={msgUploading}
                              aria-label="Send a photo"
                              className="p-1.5 sm:p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-orange-600 cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              <ImageIcon className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => msgVideoInputRef.current?.click()}
                              disabled={msgUploading}
                              aria-label="Send a video"
                              title="Send video (any size & quality)"
                              className="p-1.5 sm:p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-orange-600 cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              <Film className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => msgFileInputRef.current?.click()}
                              disabled={msgUploading}
                              aria-label="Attach a file"
                              className="p-1.5 sm:p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-orange-600 cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              <Paperclip className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              data-sticker-trigger="true"
                              onClick={() => setStickerPickerOpen((prev) => !prev)}
                              disabled={msgSending || msgUploading}
                              aria-label="Open sticker picker"
                              aria-expanded={stickerPickerOpen}
                              title="Stickers"
                              className={`p-1.5 sm:p-2 rounded-xl bl-card-inset cursor-pointer shrink-0 disabled:opacity-50 ${
                                stickerPickerOpen
                                  ? 'text-orange-600 dark:text-amber-300 ring-1 ring-orange-500/40'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-orange-600'
                              }`}
                            >
                              <Smile className="w-4 h-4" />
                            </button>
                            <input
                              ref={msgInputRef}
                              type="text"
                              value={msgText}
                              onChange={(e) => setMsgText(e.target.value)}
                              maxLength={SOCIAL_LIMITS.messageMax}
                              placeholder={
                                editingMessage?.scope === 'forum'
                                  ? 'Edit your message…'
                                  : `Message ${activeForum.name}…`
                              }
                              aria-label={
                                editingMessage?.scope === 'forum'
                                  ? 'Edit Group Forum message'
                                  : 'Message Group Forum'
                              }
                              className="flex-1 min-w-0 px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                            />
                            <button
                              type="submit"
                              disabled={
                                msgSending ||
                                msgUploading ||
                                (editingMessage?.scope === 'forum'
                                  ? !msgText.trim() && editingMessage.message.mediaType === 'none'
                                  : !msgText.trim() && msgMediaType === 'none')
                              }
                              aria-label={
                                editingMessage?.scope === 'forum'
                                  ? 'Save edited message'
                                  : 'Send Group Forum message'
                              }
                              className="bl-accent-btn p-2.5 rounded-xl text-white cursor-pointer disabled:opacity-40 shrink-0"
                            >
                              {msgSending || msgUploading ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : editingMessage?.scope === 'forum' ? (
                                <Check className="w-4 h-4" />
                              ) : (
                                <Send className="w-4 h-4" />
                              )}
                            </button>
                          </form>
                        </div>
                      </div>

                      <CommunityGroupForumDrawer
                        open={forumDrawerOpen}
                        forum={activeForum}
                        messages={forumMessages}
                        allProfiles={allProfiles}
                        verifiedBadges={verifiedBadges}
                        myUid={myProfile.uid}
                        onClose={() => setForumDrawerOpen(false)}
                        onChangeTheme={async (nextTheme) => {
                          await updateGroupForumTheme(activeForum.id, nextTheme);
                          onToast(`Theme changed to ${CHAT_THEMES[nextTheme].label}.`);
                        }}
                        onUpdateDetails={async (patch) => {
                          await updateGroupForumDetails(activeForum.id, patch);
                          onToast('Group Forum updated.');
                        }}
                        onUpdateMembers={async (nextMembers) => {
                          await updateGroupForumMembers(activeForum, nextMembers);
                          onToast('Group Forum members updated.');
                        }}
                        onLeaveForum={async () => {
                          await leaveGroupForum(activeForum, myProfile.uid);
                          setActiveForumId(null);
                          setForumDrawerOpen(false);
                          onToast(`Left ${activeForum.name}.`);
                        }}
                        onDeleteForum={async () => {
                          await deleteGroupForum(activeForum.id);
                          setActiveForumId(null);
                          setForumDrawerOpen(false);
                          onToast('Group Forum deleted.');
                        }}
                        onOpenMemberBoard={(uid, fallback) => handleOpenProfile(uid, fallback)}
                        onPreviewPhoto={(url) => setChatPhotoPreviewUrl(url)}
                        onJumpToMessage={handleJumpToMessage}
                      />
                    </>
                  );
                })()
              ) : activeConversation ? (
                (() => {
                  const other = getOtherParticipant(activeConversation, myProfile.uid);
                  const theme = CHAT_THEMES[sanitizeChatTheme(activeConversation.chatTheme)];
                  const ghostState = getConversationGhostState(activeConversation, myProfile.uid);
                  const hasPin = Boolean(activeConversation.pinnedMessageId);
                  return (
                    <>
                      <div className="flex-1 min-w-0 flex flex-col h-full min-h-0 overflow-hidden">
                        {/* Thread Header */}
                        <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/8 flex items-center gap-3 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveConvId(null);
                              setChatDrawerOpen(false);
                              clearPendingAttachment();
                            }}
                            aria-label="Back to conversations"
                            className="md:hidden p-1.5 -ml-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <ArrowLeft className="w-5 h-5" />
                          </button>
                          <UserAvatar
                            photoUrl={other.photoUrl}
                            displayName={other.displayName}
                            avatarPreset={other.avatarPreset}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate flex items-center gap-1">
                                <span className="truncate">{other.displayName}</span>
                                {verifiedBadges.has(other.uid) && (
                                  <VerifiedBadge badge={verifiedBadges.get(other.uid)} size="xs" />
                                )}
                              </p>
                              {ghostState.isGhosted && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                                  <Ghost className="w-2.5 h-2.5" />
                                  Ghosted
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {other.nickname && other.nickname !== other.originalName
                                ? `${other.originalName} · `
                                : ''}
                              Private 1:1 chat
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={ghostState.isGhosted || Boolean(activeCallLaunch)}
                            onClick={() => {
                              mediaCoordinator.pauseAll();
                              setActiveCallLaunch({
                                conv: activeConversation,
                                peerName: other.displayName,
                                peerPhotoUrl: other.photoUrl,
                                peerPreset: other.avatarPreset,
                                peerUid: other.uid,
                                mode: 'audio',
                                role: 'caller',
                              });
                            }}
                            aria-label={`Start voice call with ${other.displayName}`}
                            title={ghostState.isGhosted ? 'Calls disabled while ghosted' : 'Voice call'}
                            className="p-2 rounded-xl text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/12 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={ghostState.isGhosted || Boolean(activeCallLaunch)}
                            onClick={() => {
                              mediaCoordinator.pauseAll();
                              setActiveCallLaunch({
                                conv: activeConversation,
                                peerName: other.displayName,
                                peerPhotoUrl: other.photoUrl,
                                peerPreset: other.avatarPreset,
                                peerUid: other.uid,
                                mode: 'video',
                                role: 'caller',
                              });
                            }}
                            aria-label={`Start video call with ${other.displayName}`}
                            title={ghostState.isGhosted ? 'Calls disabled while ghosted' : 'Video call'}
                            className="p-2 rounded-xl text-sky-600 dark:text-sky-400 hover:bg-sky-500/12 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                          >
                            <Video className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setChatDrawerOpen((prev) => !prev)}
                            aria-label="Chat info, themes, files, and privacy"
                            aria-expanded={chatDrawerOpen}
                            title="Chat info & settings"
                            className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                              chatDrawerOpen
                                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                                : 'text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-500/10'
                            }`}
                          >
                            <Info className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setReportTarget({
                                targetType: 'user',
                                targetId: other.uid,
                                targetUserId: other.uid,
                                label: other.displayName,
                              })
                            }
                            aria-label={`Report ${other.displayName}`}
                            title="Report user"
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                          >
                            <Flag className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Pinned Message Banner */}
                        {hasPin && activeConversation.pinnedMessageId && (
                          <div className="px-4 py-2 border-b border-amber-500/20 bg-amber-500/8 flex items-center gap-2.5 shrink-0">
                            <Pin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                            <button
                              type="button"
                              onClick={() => handleJumpToMessage(activeConversation.pinnedMessageId!)}
                              className="min-w-0 flex-1 text-left cursor-pointer group"
                            >
                              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                                Pinned message
                              </p>
                              <p className="text-xs text-slate-800 dark:text-slate-100 truncate group-hover:underline">
                                {activeConversation.pinnedMessageText || 'Pinned attachment'}
                              </p>
                            </button>
                            <button
                              type="button"
                              onClick={() => void pinConversationMessage(activeConversation.id, null)}
                              aria-label="Unpin message"
                              title="Unpin message"
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {/* Messages Area (with selected chat theme) */}
                        <div
                          ref={messagesScrollRef}
                          data-chat-theme={theme.id}
                          className={`flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 min-h-0 transition-colors duration-300 ${theme.canvasClass}`}
                        >
                          {messages.length === 0 ? (
                            <p
                              className={`text-center text-xs py-8 ${
                                theme.isDarkCanvas
                                  ? 'text-slate-300'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              Say hello to {other.displayName}!
                            </p>
                          ) : (
                            messages.map((msg) => {
                              const mine = msg.ownerId === myProfile.uid;
                              const isPinned = activeConversation.pinnedMessageId === msg.id;
                              const isHighlighted = highlightedMsgId === msg.id;
                              const safeMedia = isSafeMediaUrl(msg.mediaUrl, msg.mediaType)
                                ? msg.mediaUrl
                                : '';
                              const sticker =
                                msg.mediaType === 'sticker' ? getStickerByUrl(safeMedia) : null;
                              const stickerOnly = Boolean(sticker && !msg.text);
                              const segments = msg.text ? splitTextWithLinks(msg.text) : [];
                              return (
                                <div
                                  key={msg.id}
                                  data-msg-id={msg.id}
                                  className={`group flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                                >
                                  <div
                                    className={`flex items-end gap-1.5 max-w-[92%] sm:max-w-[85%] ${
                                      mine ? 'flex-row-reverse' : 'flex-row'
                                    }`}
                                  >
                                    <div
                                      className={`transition-shadow ${
                                        stickerOnly
                                          ? 'p-0 bg-transparent'
                                          : `rounded-2xl px-3.5 py-2.5 space-y-2 ${
                                              mine
                                                ? `${theme.myBubbleClass} rounded-br-md`
                                                : `${theme.otherBubbleClass} rounded-bl-md`
                                            }`
                                      } ${isHighlighted ? 'ring-2 ring-amber-400 rounded-2xl shadow-lg' : ''}`}
                                    >
                                      {sticker && (
                                        <div
                                          role="img"
                                          aria-label={`Sticker: ${sticker.label}`}
                                          style={{
                                            backgroundColor: sticker.accentBg,
                                            borderColor: sticker.accentBorder,
                                            color: sticker.accentText,
                                          }}
                                          className="inline-flex flex-col items-center justify-center gap-1 px-4 py-3 rounded-2xl border shadow-sm"
                                        >
                                          <span className="text-5xl leading-none" aria-hidden="true">
                                            {sticker.emoji}
                                          </span>
                                          <span className="text-[11px] font-extrabold tracking-tight">
                                            {sticker.label}
                                          </span>
                                        </div>
                                      )}
                                      {msg.mediaType === 'image' && safeMedia && (
                                        <button
                                          type="button"
                                          onClick={() => setChatPhotoPreviewUrl(safeMedia)}
                                          aria-label="Open shared photo"
                                          className="block rounded-xl overflow-hidden cursor-zoom-in"
                                        >
                                          <img
                                            src={safeMedia}
                                            alt="Shared photo"
                                            onLoad={() =>
                                              messagesEndRef.current?.scrollIntoView({
                                                behavior: 'auto',
                                                block: 'end',
                                              })
                                            }
                                            className="rounded-xl max-h-52 max-w-[220px] sm:max-w-[260px] w-auto object-cover"
                                          />
                                        </button>
                                      )}
                                      {msg.mediaType === 'video' && safeMedia && (
                                        <div className="max-w-[240px] w-full">
                                          <CommunityVideoPlayer
                                            src={safeMedia}
                                            compact
                                            className="rounded-xl max-h-52 w-full object-contain bg-black"
                                          />
                                        </div>
                                      )}
                                      {msg.mediaType === 'file' && safeMedia && (
                                        <a
                                          href={safeMedia}
                                          download={msg.fileName || true}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border transition-colors ${
                                            mine
                                              ? 'bg-white/15 border-white/25 text-white hover:bg-white/25'
                                              : 'bg-slate-100/80 dark:bg-slate-800/80 border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-slate-100 hover:bg-slate-200/70'
                                          }`}
                                        >
                                          <FileText className="w-4 h-4 shrink-0" />
                                          <div className="min-w-0 flex-1">
                                            <p className="text-xs font-semibold truncate max-w-[160px] sm:max-w-[200px]">
                                              {msg.fileName || 'Shared file'}
                                            </p>
                                            {typeof msg.fileSize === 'number' && (
                                              <p className="text-[10px] opacity-80">
                                                {formatFileSize(msg.fileSize)}
                                              </p>
                                            )}
                                          </div>
                                          <Download className="w-3.5 h-3.5 shrink-0 opacity-85" />
                                        </a>
                                      )}
                                      {msg.text && (
                                        <p className="text-sm whitespace-pre-wrap break-words leading-snug">
                                          {segments.map((seg, idx) =>
                                            seg.type === 'link' ? (
                                              <a
                                                key={idx}
                                                href={seg.value}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={`underline underline-offset-2 break-all ${
                                                  mine
                                                    ? 'text-white font-medium'
                                                    : 'text-sky-600 dark:text-sky-400 font-medium'
                                                }`}
                                              >
                                                {seg.value}
                                              </a>
                                            ) : (
                                              <React.Fragment key={idx}>{seg.value}</React.Fragment>
                                            )
                                          )}
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-0.5 shrink-0">
                                      {mine && !ghostState.isGhosted && (
                                        <button
                                          type="button"
                                          onClick={() => handleStartEditMessage('dm', msg)}
                                          aria-label="Edit message"
                                          title="Edit message"
                                          className={`p-1.5 rounded-lg transition-opacity cursor-pointer ${theme.timestampClass} opacity-65 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 hover:text-sky-500`}
                                        >
                                          <Pencil className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                      {mine && (
                                        confirmDeleteMsgId === msg.id ? (
                                          <div className="inline-flex items-center gap-1 rounded-lg bg-white/95 dark:bg-slate-900/95 px-1.5 py-1 shadow-md ring-1 ring-black/10 dark:ring-white/15">
                                            <button
                                              type="button"
                                              disabled={deletingMsgId === msg.id}
                                              onClick={() => void handleDeleteMessage('dm', msg.id)}
                                              className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                                            >
                                              {deletingMsgId === msg.id ? 'Deleting…' : 'Delete'}
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setConfirmDeleteMsgId(null)}
                                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteMsgId(msg.id)}
                                            aria-label="Delete message"
                                            title="Delete message"
                                            className={`p-1.5 rounded-lg transition-opacity cursor-pointer ${theme.timestampClass} opacity-65 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 hover:text-rose-500`}
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => void handlePinToggle(msg)}
                                        aria-label={isPinned ? 'Unpin message' : 'Pin message'}
                                        title={isPinned ? 'Unpin message' : 'Pin message'}
                                        className={`p-1.5 rounded-lg transition-opacity cursor-pointer ${
                                          isPinned
                                            ? 'text-amber-500 opacity-100'
                                            : `${theme.timestampClass} opacity-60 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100 hover:text-amber-500`
                                        }`}
                                      >
                                        {isPinned ? (
                                          <PinOff className="w-3.5 h-3.5" />
                                        ) : (
                                          <Pin className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                  <span className={`text-[10px] mt-1 px-1 ${theme.timestampClass}`}>
                                    {isPinned ? 'Pinned · ' : ''}
                                    {formatRelativeSocialTime(msg.createdAtMs)}
                                    {msg.isEdited ? ' · edited' : ''}
                                  </span>
                                </div>
                              );
                            })
                          )}
                          <div ref={messagesEndRef} />
                        </div>

                        {/* Pending Chat Attachment Preview */}
                        {msgMediaType !== 'none' && msgMediaUrl && (
                          <div className="px-4 py-2 border-t border-slate-200/70 dark:border-white/8 flex items-center gap-3 shrink-0">
                            {msgMediaType === 'image' ? (
                              <img
                                src={msgMediaUrl}
                                alt="Attachment preview"
                                className="h-14 w-14 rounded-xl object-cover"
                              />
                            ) : msgMediaType === 'video' ? (
                              <video
                                src={msgMediaUrl}
                                className="h-14 w-20 rounded-xl object-cover bg-black"
                              />
                            ) : (
                              <div className="h-11 w-11 rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                                {msgMediaType === 'image'
                                  ? 'Photo ready to send'
                                  : msgMediaType === 'video'
                                    ? 'Video ready to send'
                                    : msgFileName || 'File ready to send'}
                              </p>
                              {msgMediaType === 'file' && typeof msgFileSize === 'number' && (
                                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                                  {formatFileSize(msgFileSize)}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={clearPendingAttachment}
                              aria-label="Remove message attachment"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {editingMessage?.scope === 'dm' && !ghostState.isGhosted && (
                          <div className="px-3.5 py-2 border-t border-sky-500/20 bg-sky-500/8 flex items-center justify-between gap-2 shrink-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <Pencil className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                                  Editing message
                                </p>
                                <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                                  {editingMessage.message.text || 'Attachment caption'}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={handleCancelEditMessage}
                              aria-label="Cancel editing message"
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        )}

                        {/* Message Composer or Ghost Banner */}
                        {ghostState.isGhosted ? (
                          <div className="px-4 py-3 border-t border-slate-200/70 dark:border-white/8 flex items-center justify-between gap-3 bg-amber-500/6 shrink-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <Ghost className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                              <p className="text-xs text-slate-700 dark:text-slate-200 truncate">
                                {ghostState.ghostedByMe
                                  ? `You ghosted ${other.displayName}. Messaging is paused.`
                                  : `You cannot reply to this conversation right now.`}
                              </p>
                            </div>
                            {ghostState.ghostedByMe && (
                              <button
                                type="button"
                                onClick={() => void handleToggleChatGhost(false)}
                                className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 cursor-pointer shrink-0"
                              >
                                Unghost
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="relative shrink-0 bg-inherit">
                            <CommunityStickerPicker
                              open={stickerPickerOpen}
                              onSelectSticker={(sticker) => void handleSelectSticker(sticker)}
                              onClose={() => setStickerPickerOpen(false)}
                            />
                            <form
                              onSubmit={(e) => void handleSendMessage(e)}
                              className="p-2 sm:p-3 border-t border-slate-200/70 dark:border-white/8 flex items-center gap-1 sm:gap-2"
                            >
                              <input
                                ref={msgImageInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  void handleChatMediaPick(e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                              />
                              <input
                                ref={msgVideoInputRef}
                                type="file"
                                accept={VIDEO_FILE_INPUT_ACCEPT}
                                className="hidden"
                                onChange={(e) => {
                                  void handleChatMediaPick(e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                              />
                              <input
                                ref={msgFileInputRef}
                                type="file"
                                accept=".pdf,.txt,.csv,.zip,.doc,.docx,.xls,.xlsx,.ppt,.pptx,application/pdf,text/plain,text/csv,application/zip"
                                className="hidden"
                                onChange={(e) => {
                                  void handleChatFilePick(e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => setCameraTarget('chat')}
                                disabled={msgUploading}
                                aria-label="Take a photo with camera"
                                className="p-1.5 sm:p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer shrink-0 disabled:opacity-50"
                              >
                                <Camera className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => msgImageInputRef.current?.click()}
                                disabled={msgUploading}
                                aria-label="Send a photo"
                                className="p-1.5 sm:p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer shrink-0 disabled:opacity-50"
                              >
                                <ImageIcon className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => msgVideoInputRef.current?.click()}
                                disabled={msgUploading}
                                aria-label="Send a video"
                                title="Send video (any size & quality)"
                                className="p-1.5 sm:p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer shrink-0 disabled:opacity-50"
                              >
                                <Film className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => msgFileInputRef.current?.click()}
                                disabled={msgUploading}
                                aria-label="Attach a file"
                                title="Attach PDF, document, or ZIP"
                                className="p-1.5 sm:p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer shrink-0 disabled:opacity-50"
                              >
                                <Paperclip className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                data-sticker-trigger="true"
                                onClick={() => setStickerPickerOpen((prev) => !prev)}
                                disabled={msgSending || msgUploading}
                                aria-label="Open sticker picker"
                                aria-expanded={stickerPickerOpen}
                                title="Stickers"
                                className={`p-1.5 sm:p-2 rounded-xl bl-card-inset cursor-pointer shrink-0 disabled:opacity-50 ${
                                  stickerPickerOpen
                                    ? 'text-sky-600 dark:text-sky-300 ring-1 ring-sky-500/40'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-400'
                                }`}
                              >
                                <Smile className="w-4 h-4" />
                              </button>

                              <input
                                ref={msgInputRef}
                                type="text"
                                value={msgText}
                                onChange={(e) => setMsgText(e.target.value)}
                                maxLength={SOCIAL_LIMITS.messageMax}
                                placeholder={
                                  editingMessage?.scope === 'dm'
                                    ? 'Edit your message…'
                                    : 'Type a message…'
                                }
                                aria-label={
                                  editingMessage?.scope === 'dm'
                                    ? 'Edit message'
                                    : 'Type a message'
                                }
                                className="flex-1 min-w-0 px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                              />

                              <button
                                type="submit"
                                disabled={
                                  msgSending ||
                                  msgUploading ||
                                  (editingMessage?.scope === 'dm'
                                    ? !msgText.trim() && editingMessage.message.mediaType === 'none'
                                    : !msgText.trim() && msgMediaType === 'none')
                                }
                                aria-label={
                                  editingMessage?.scope === 'dm'
                                    ? 'Save edited message'
                                    : 'Send message'
                                }
                                className="bl-accent-btn p-2.5 rounded-xl text-white cursor-pointer disabled:opacity-40 shrink-0"
                              >
                                {msgSending || msgUploading ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : editingMessage?.scope === 'dm' ? (
                                  <Check className="w-4 h-4" />
                                ) : (
                                  <Send className="w-4 h-4" />
                                )}
                              </button>
                            </form>
                          </div>
                        )}
                      </div>

                      {/* Conversation Details, Themes, Names, Shared Media & Privacy/Ghost Drawer */}
                      <CommunityChatSettingsDrawer
                        open={chatDrawerOpen}
                        conversation={activeConversation}
                        messages={messages}
                        myUid={myProfile.uid}
                        myDisplayName={myProfile.displayName}
                        verifiedBadges={verifiedBadges}
                        onClose={() => setChatDrawerOpen(false)}
                        onChangeTheme={handleChangeChatTheme}
                        onSaveNicknames={handleSaveChatNicknames}
                        onToggleGhost={handleToggleChatGhost}
                        onReportOther={() =>
                          setReportTarget({
                            targetType: 'user',
                            targetId: other.uid,
                            targetUserId: other.uid,
                            label: other.displayName,
                          })
                        }
                        onOpenOtherBoard={() => handleOpenProfile(other.uid)}
                        onPreviewPhoto={(url) => setChatPhotoPreviewUrl(url)}
                        onJumpToMessage={handleJumpToMessage}
                      />
                    </>
                  );
                })()
              ) : null}
            </div>
          </div>
        );
      })()}

        {/* ======================== NOTIFICATIONS TAB ======================== */}
        {!viewingProfile && subTab === 'notifications' && (
          <SocialNotificationsPanel
            items={notifications}
            unreadCount={unreadNotificationCount}
            verifiedBadges={verifiedBadges}
            followBusyUid={followBusyUid}
            notifPermission={notifPermission}
            onRequestNotifications={onRequestNotifications}
            onMarkAllRead={handleMarkAllNotificationsRead}
            onOpenNotification={handleOpenNotification}
            onAcceptRequest={(uid) => void handleToggleFollow(uid)}
            onDeclineRequest={(uid) => void handleDeclineRequest(uid)}
          />
        )}
        </div>
      </main>

      {/* Dedicated Mobile Bottom Navigation for Community (5th slot returns to Overview) */}
      <nav
        aria-label="Community navigation"
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 border-t bl-bottom-nav backdrop-blur-2xl pb-[env(safe-area-inset-bottom)] ${
          fullscreenMobileChat ? 'hidden' : ''
        }`}
      >
        {(() => {
          const items = [
            { id: 'feed', label: 'Feed', icon: Sparkles, badge: 0 },
            { id: 'wall', label: 'Board', icon: UserCircle2, badge: 0 },
            { id: 'friends', label: 'Friends', icon: Users, badge: incomingRequestCount },
            { id: 'messages', label: 'Messages', icon: MessageSquare, badge: totalUnreadMessages },
            { id: 'overview', label: 'Overview', icon: LayoutGrid, badge: 0 },
          ] as const;
          const activeIndex = viewingProfile ? -1 : items.findIndex((item) => item.id === subTab);
          return (
            <div className="relative grid grid-cols-5 h-[62px] px-1.5">
              {activeIndex >= 0 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-1.5 h-[2.5px] rounded-full bg-gradient-to-r from-rose-500 via-orange-500 to-amber-400 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    width: 'calc((100% - 0.75rem) / 5)',
                    transform: `translate3d(${activeIndex * 100}%, 0, 0) scaleX(0.48)`,
                  }}
                />
              )}
              {items.map(({ id, label, icon: Icon, badge }) => {
                const active = id !== 'overview' && subTab === id && !viewingProfile;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      if (id === 'overview') {
                        onExit();
                        return;
                      }
                      selectSubTab(id);
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] transition-all duration-200 active:scale-92 cursor-pointer ${
                      active
                        ? 'text-orange-600 dark:text-amber-300 font-bold'
                        : 'text-slate-500 dark:text-slate-400 font-medium hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span
                      className={`relative flex items-center justify-center w-9 h-7 rounded-xl transition-all duration-200 ${
                        active
                          ? 'bg-gradient-to-br from-rose-500/14 via-orange-500/14 to-amber-400/18'
                          : ''
                      }`}
                    >
                      <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.3 : 1.9} />
                      {badge > 0 && (
                        <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold font-mono-num flex items-center justify-center leading-none ring-2 ring-white dark:ring-slate-950">
                          {badge > 9 ? '9+' : badge}
                        </span>
                      )}
                    </span>
                    <span className="leading-none truncate max-w-full px-0.5">{label}</span>
                  </button>
                );
              })}
            </div>
          );
        })()}
      </nav>

      {/* Create Group Forum Modal */}
      <CommunityGroupForumModal
        open={createForumOpen}
        myUid={myProfile.uid}
        allProfiles={allProfiles}
        verifiedBadges={verifiedBadges}
        followingIds={followingIds}
        followerIds={followerIds}
        onCreate={handleCreateGroupForum}
        onClose={() => setCreateForumOpen(false)}
      />

      {/* Full-Screen Camera & Instagram-Style Layout Studio */}
      <CommunityCameraModal
        open={cameraTarget !== null}
        title={cameraTarget === 'chat' ? 'Send a photo' : 'Take a photo for your post'}
        initialLayoutMode={cameraTarget === 'feed-post' && cameraInitialLayout}
        allowLayoutMode
        showModeStrip={cameraTarget === 'feed-post'}
        activeMode={composerMode}
        onModeChange={setComposerMode}
        onCapture={(file) => {
          const target = cameraTarget;
          if (target === 'chat') {
            void handleChatMediaPick(file);
          } else if (target === 'feed-post') {
            if (file.type.startsWith('video/') || file.name.startsWith('layout-')) {
              void handlePostMediaPick(file);
            } else {
              void handlePostPhotosPick([file]);
            }
          }
        }}
        onClose={() => {
          setCameraTarget(null);
          setCameraInitialLayout(false);
        }}
      />

      {/* Song Library & Upload Modal */}
      <CommunitySongPickerModal
        open={songPickerOpen}
        selectedAudioUrl={audioUrl}
        onSelectSong={({ audioUrl: nextUrl, audioTitle: nextTitle }) => {
          setAudioUrl(nextUrl);
          setAudioTitle(nextTitle);
        }}
        onPickLocalFile={() => postAudioInputRef.current?.click()}
        onClose={() => setSongPickerOpen(false)}
        onToast={onToast}
      />

      {/* Full-Screen Daylife (Reels / MyDay) Viewer */}
      <CommunityDaylifeViewer
        open={daylifeViewerPostId !== null}
        items={daylifePosts}
        initialPostId={daylifeViewerPostId}
        myProfile={myProfile}
        verifiedBadges={verifiedBadges}
        onClose={() => setDaylifeViewerPostId(null)}
        onOpenProfile={handleOpenProfile}
        onToast={onToast}
      />

      {/* Abuse / Inappropriate Report Modal */}
      <CommunityReportModal
        reporterUid={myProfile.uid}
        target={reportTarget}
        onClose={() => setReportTarget(null)}
        onToast={onToast}
      />

      {/* Interactive Followers / Friends / Following Drawer (Directory & Circle Pass) */}
      <CommunityFollowersModal
        open={directoryConnectionsModal !== null}
        targetProfile={directoryConnectionsModal?.profile || null}
        initialTab={directoryConnectionsModal?.tab || 'followers'}
        myUid={myProfile.uid}
        myFollowingIds={followingIds}
        myFollowerIds={followerIds}
        allProfiles={allProfiles}
        verifiedBadges={verifiedBadges}
        followBusyUid={followBusyUid}
        onToggleFollow={(uid) => void handleToggleFollow(uid)}
        onMessage={(uid, fallback) => void handleOpenMessage(uid, fallback)}
        onOpenProfile={handleOpenProfile}
        onClose={() => setDirectoryConnectionsModal(null)}
      />

      {/* Incoming 1:1 Voice / Video Call Banner */}
      {(() => {
        if (activeCallLaunch) return null;
        const incomingConv = conversations.find((c) => {
          if (!c.activeCallId || c.activeCallStatus !== 'ringing') return false;
          if (!c.activeCallBy || c.activeCallBy === myProfile.uid) return false;
          if (c.activeCallId === dismissedCallId) return false;
          return !getConversationGhostState(c, myProfile.uid).isGhosted;
        });
        if (!incomingConv || !incomingConv.activeCallId) return null;
        const peer = getOtherParticipant(incomingConv, myProfile.uid);
        const callMode = incomingConv.activeCallMode === 'video' ? 'video' : 'audio';
        const callId = incomingConv.activeCallId;
        return (
          <div
            role="alertdialog"
            aria-label={`Incoming ${callMode} call from ${peer.displayName}`}
            data-testid="incoming-call-banner"
            className="fixed top-4 inset-x-3 sm:inset-x-auto sm:right-5 sm:w-96 z-[65] rounded-2xl bg-slate-900 text-white border border-emerald-400/40 shadow-2xl p-3.5 flex items-center gap-3"
          >
            <UserAvatar
              photoUrl={peer.photoUrl}
              displayName={peer.displayName}
              avatarPreset={peer.avatarPreset}
              size="sm"
              className="ring-2 ring-emerald-400/50 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-extrabold truncate">{peer.displayName}</p>
              <p className="text-[11px] text-emerald-300 flex items-center gap-1">
                {callMode === 'video' ? <Video className="w-3 h-3" /> : <PhoneIncoming className="w-3 h-3" />}
                <span>Incoming {callMode === 'video' ? 'video' : 'voice'} call…</span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setDismissedCallId(callId);
                  void endOrDeclineDirectCall({
                    convId: incomingConv.id,
                    callId,
                    endedBy: myProfile.uid,
                    nextStatus: 'declined',
                    reason: 'declined',
                  });
                }}
                aria-label="Decline incoming call"
                className="p-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  mediaCoordinator.pauseAll();
                  setDismissedCallId(callId);
                  setActiveForumId(null);
                  setActiveConvId(incomingConv.id);
                  setSubTab('messages');
                  setActiveCallLaunch({
                    conv: incomingConv,
                    peerName: peer.displayName,
                    peerPhotoUrl: peer.photoUrl,
                    peerPreset: peer.avatarPreset,
                    peerUid: peer.uid,
                    mode: callMode,
                    role: 'callee',
                    incomingCallId: callId,
                  });
                }}
                aria-label="Accept incoming call"
                className="p-2 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer animate-pulse"
              >
                {callMode === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Active WebRTC 1:1 Voice / Video Call Modal */}
      <CommunityCallModal
        launch={activeCallLaunch}
        myProfile={myProfile}
        onClose={() => setActiveCallLaunch(null)}
        onToast={onToast}
      />

      {/* Active WebRTC Multi-Member Group Forum Call Modal */}
      <CommunityGroupCallModal
        launch={activeGroupCallLaunch}
        myProfile={myProfile}
        onClose={() => setActiveGroupCallLaunch(null)}
        onToast={onToast}
      />

      {/* Fullscreen Chat Photo Preview */}
      {chatPhotoPreviewUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Shared photo preview"
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4"
          onClick={() => setChatPhotoPreviewUrl(null)}
        >
          <div className="flex items-center gap-2 self-end mb-2" onClick={(e) => e.stopPropagation()}>
            <a
              href={chatPhotoPreviewUrl}
              download="community-photo"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Download photo"
              className="p-2 rounded-full bg-white/15 text-white hover:bg-white/25"
            >
              <Download className="w-5 h-5" />
            </a>
            <button
              type="button"
              onClick={() => setChatPhotoPreviewUrl(null)}
              aria-label="Close photo preview"
              className="p-2 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <img
            src={chatPhotoPreviewUrl}
            alt="Shared photo preview"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-full rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
