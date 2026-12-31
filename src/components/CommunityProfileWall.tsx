import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  AtSign,
  Camera,
  Clock,
  Film,
  Flag,
  Image as ImageIcon,
  Images,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  MapPin,
  MessageSquare,
  Music,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  SocialBoardStyle,
  SocialCollageLayout,
  SocialLocationTag,
  SocialMediaType,
  SocialPost,
  SocialProfile,
} from '../types';
import {
  createSocialPost,
  deleteSocialPost,
  renewDaylifePost,
  subscribeFollowEdges,
  updateMySocialProfile,
  uploadCollagePhotoFiles,
  uploadProfilePhotoFile,
  uploadSocialAudioFile,
  uploadSocialMediaFile,
} from '../lib/socialStore';
import { SUPPORTED_VIDEO_EXT_RE, VIDEO_FILE_INPUT_ACCEPT } from '../utils/videoUpload';
import {
  computeProfileRelationshipStats,
  extractArchivedDaylifePosts,
  formatCompactSocialCount,
  formatFileSize,
  formatRelativeSocialTime,
  formatSocialHandle,
  getFriendRelation,
  getWallPosts,
  getWallReels,
  isMutualFriend,
  isSafeAudioUrl,
  isSafeCoverPhotoUrl,
  isSafeHttpsUrl,
  isSafeMediaUrl,
  isSafeSocialPhotoUrl,
  isWallVisitorPost,
  resolveMentionedUids,
  sanitizeBoardStyle,
  SOCIAL_LIMITS,
} from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { CommunityPostCard } from './CommunityPostCard';
import { CommunityCameraModal } from './CommunityCameraModal';
import { CommunitySongPickerModal } from './CommunitySongPickerModal';
import { CommunityPhotoMusicStage } from './CommunityPhotoMusicStage';
import { CommunityPhotoCollage, CommunityPhotoLightbox } from './CommunityPhotoCollage';
import { CommunityVideoPlayer } from './CommunityVideoPlayer';
import { CommunityMentionInput } from './CommunityMentionInput';
import {
  getPostPhotoUrls,
  MAX_COLLAGE_PHOTOS,
  removeCollageItem,
  reorderCollageItems,
} from '../utils/collage';
import {
  CommunityFollowersModal,
  type ConnectionsModalTab,
} from './CommunityFollowersModal';
import type { SocialReportTarget } from './CommunityReportModal';
import { VerifiedBadge } from './VerifiedBadge';
import type { VerifiedBadge as VerifiedBadgeRecord } from '../types';

type WallSubSection = 'wall' | 'photos' | 'videos' | 'reels' | 'archive' | 'about';

interface CommunityProfileWallProps {
  profile: SocialProfile;
  myProfile: SocialProfile;
  allPosts: SocialPost[];
  myDaylifePosts?: SocialPost[];
  nowMs?: number;
  allProfiles?: SocialProfile[];
  followingIds: Set<string>;
  followerIds: Set<string>;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  followBusy: boolean;
  followBusyUid?: string | null;
  focusPostId?: string | null;
  focusExpandComments?: boolean;
  onBack?: () => void;
  onToggleFollow: (targetUid: string) => void;
  onDeclineRequest?: (requesterUid: string) => void;
  onMessage: (targetUid: string, fallback: SocialProfile) => void;
  onOpenProfile: (targetUid: string, fallback?: SocialProfile) => void;
  onOpenDaylife?: (postId: string) => void;
  onReport?: (target: SocialReportTarget) => void;
  onMyProfileUpdated: (next: SocialProfile) => void;
  onToast: (message: string) => void;
}

/** Tactile fallback cover graphic rendered with pure SVG contour waves when no cover photo is set */
const EditorialCoverPattern: React.FC<{ stampText: string }> = ({ stampText }) => (
  <div className="relative w-full h-full overflow-hidden bg-gradient-to-br from-[#16213e] via-[#1f3b5c] to-[#0f172a]">
    <div
      aria-hidden="true"
      className="absolute -top-24 -right-20 w-80 h-80 rounded-full bg-amber-400/20 blur-3xl"
    />
    <div
      aria-hidden="true"
      className="absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-sky-400/20 blur-3xl"
    />
    <svg
      aria-hidden="true"
      viewBox="0 0 1200 320"
      preserveAspectRatio="none"
      className="absolute inset-0 w-full h-full opacity-25"
    >
      <path
        d="M0,220 C220,140 380,290 640,190 C880,100 1040,210 1200,150 L1200,320 L0,320 Z"
        fill="rgba(255,255,255,0.10)"
      />
      <path
        d="M0,255 C280,190 520,305 780,225 C980,165 1100,235 1200,205 L1200,320 L0,320 Z"
        fill="rgba(251,191,36,0.12)"
      />
      <path
        d="M0,120 Q300,60 600,130 T1200,90"
        fill="none"
        stroke="rgba(255,255,255,0.22)"
        strokeWidth="1.2"
        strokeDasharray="6 8"
      />
    </svg>
    <span
      aria-hidden="true"
      className="pointer-events-none select-none absolute bottom-4 right-6 text-4xl sm:text-6xl font-black tracking-tighter text-white/[0.06] uppercase"
    >
      {stampText}
    </span>
  </div>
);

export const CommunityProfileWall: React.FC<CommunityProfileWallProps> = ({
  profile,
  myProfile,
  allPosts,
  myDaylifePosts = [],
  nowMs,
  allProfiles = [],
  followingIds,
  followerIds,
  verifiedBadges,
  followBusy,
  followBusyUid = null,
  focusPostId = null,
  focusExpandComments = false,
  onBack,
  onToggleFollow,
  onDeclineRequest,
  onMessage,
  onOpenProfile,
  onOpenDaylife,
  onReport,
  onMyProfileUpdated,
  onToast,
}) => {
  const isMe = profile.uid === myProfile.uid;
  const [targetFollowingIds, setTargetFollowingIds] = useState<Set<string>>(() => new Set());
  const [targetFollowerIds, setTargetFollowerIds] = useState<Set<string>>(() => new Set());
  const [connectionsModalTab, setConnectionsModalTab] = useState<ConnectionsModalTab | null>(null);

  useEffect(() => {
    if (isMe || !profile.uid) {
      setTargetFollowingIds(new Set());
      setTargetFollowerIds(new Set());
      return;
    }
    const unsub = subscribeFollowEdges(profile.uid, (edges) => {
      setTargetFollowingIds(edges.following);
      setTargetFollowerIds(edges.followers);
    });
    return unsub;
  }, [isMe, profile.uid]);
  const relation = getFriendRelation(followingIds, followerIds, profile.uid);
  const isFriend = relation === 'friends';
  const boardStyle: SocialBoardStyle = sanitizeBoardStyle(profile.boardStyle);
  const isTransparent = boardStyle === 'transparent';

  const [section, setSection] = useState<WallSubSection>('wall');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
  const [styleBusy, setStyleBusy] = useState(false);
  const [cameraTarget, setCameraTarget] = useState<'avatar' | 'cover' | 'wall-post' | null>(null);
  const [cameraInitialLayout, setCameraInitialLayout] = useState(false);
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [lightboxGallery, setLightboxGallery] = useState<{
    photos: string[];
    index: number;
    caption?: string;
    authorName?: string;
  } | null>(null);

  // Edit info drawer (own profile)
  const [editingInfo, setEditingInfo] = useState(false);
  const [editName, setEditName] = useState(profile.displayName);
  const [editUsername, setEditUsername] = useState(profile.username);
  const [editBio, setEditBio] = useState(profile.bio || '');
  const [editLocation, setEditLocation] = useState<SocialLocationTag>(profile.locationTag || '');
  const [savingInfo, setSavingInfo] = useState(false);

  // Wall post composer
  const [caption, setCaption] = useState('');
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
  const [attachedVideoMeta, setAttachedVideoMeta] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [audioTitle, setAudioTitle] = useState('');
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [audioUploadProgress, setAudioUploadProgress] = useState<{
    percent: number;
    loaded: number;
    total: number;
  } | null>(null);
  const [posting, setPosting] = useState(false);
  const [archiveBusyId, setArchiveBusyId] = useState<string | null>(null);
  const postUploadAbortRef = useRef<AbortController | null>(null);
  const audioUploadAbortRef = useRef<AbortController | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const postImageInputRef = useRef<HTMLInputElement>(null);
  const postVideoInputRef = useRef<HTMLInputElement>(null);
  const postAudioInputRef = useRef<HTMLInputElement>(null);

  const safeCover =
    profile.coverPhotoUrl && isSafeCoverPhotoUrl(profile.coverPhotoUrl)
      ? profile.coverPhotoUrl
      : '';
  const safeAvatar =
    profile.photoUrl && isSafeSocialPhotoUrl(profile.photoUrl) ? profile.photoUrl : '';

  const effectiveNowMs = nowMs ?? Date.now();

  const wallPosts = useMemo(
    () => getWallPosts(allPosts, profile.uid),
    [allPosts, profile.uid]
  );

  const reelPosts = useMemo(
    () => getWallReels(allPosts, profile.uid),
    [allPosts, profile.uid]
  );

  const archivedDaylifePosts = useMemo(() => {
    if (!isMe) return [];
    const byId = new Map<string, SocialPost>();
    for (const p of allPosts) byId.set(p.id, p);
    for (const p of myDaylifePosts) byId.set(p.id, p);
    return extractArchivedDaylifePosts(Array.from(byId.values()), profile.uid, effectiveNowMs);
  }, [isMe, allPosts, myDaylifePosts, profile.uid, effectiveNowMs]);

  const photoPosts = useMemo(
    () => wallPosts.filter((p) => p.mediaType === 'image' && isSafeMediaUrl(p.mediaUrl, 'image')),
    [wallPosts]
  );

  const videoPosts = useMemo(
    () => wallPosts.filter((p) => p.mediaType === 'video' && isSafeMediaUrl(p.mediaUrl, 'video')),
    [wallPosts]
  );

  const friendCount = useMemo(() => {
    let count = 0;
    followingIds.forEach((id) => {
      if (followerIds.has(id)) count += 1;
    });
    return count;
  }, [followingIds, followerIds]);

  const targetStats = useMemo(
    () =>
      isMe
        ? null
        : computeProfileRelationshipStats({
            myUid: myProfile.uid,
            myFollowingIds: followingIds,
            myFollowerIds: followerIds,
            targetUid: profile.uid,
            targetFollowingIds,
            targetFollowerIds,
          }),
    [isMe, myProfile.uid, followingIds, followerIds, profile.uid, targetFollowingIds, targetFollowerIds]
  );

  const familiarFriendProfiles = useMemo(() => {
    if (!targetStats || targetStats.familiarFriendIds.length === 0) return [];
    const byUid = new Map(allProfiles.map((p) => [p.uid, p]));
    return targetStats.familiarFriendIds
      .map((uid) => byUid.get(uid))
      .filter((p): p is SocialProfile => Boolean(p));
  }, [targetStats, allProfiles]);

  const locationLabel =
    profile.locationTag === 'TW'
      ? 'Taiwan'
      : profile.locationTag === 'PH'
        ? 'Philippines'
        : profile.locationTag === 'TW-PH'
          ? 'Taiwan ↔ Philippines'
          : '';

  const corridorStamp =
    profile.locationTag === 'TW'
      ? 'TPE · TW'
      : profile.locationTag === 'PH'
        ? 'MNL · PH'
        : profile.locationTag === 'TW-PH'
          ? 'TW ↔ PH'
          : 'CHRONICLE';

  const handleUploadProfilePhoto = async (file: File | undefined, kind: 'avatar' | 'cover') => {
    if (!file || !isMe) return;
    if (kind === 'avatar') setAvatarBusy(true);
    else setCoverBusy(true);
    try {
      const nextUrl = await uploadProfilePhotoFile(file, kind);
      await updateMySocialProfile(myProfile.uid, {
        ...(kind === 'avatar' ? { photoUrl: nextUrl } : { coverPhotoUrl: nextUrl }),
      });
      onMyProfileUpdated({
        ...myProfile,
        ...(kind === 'avatar' ? { photoUrl: nextUrl } : { coverPhotoUrl: nextUrl }),
        updatedAtMs: Date.now(),
      });
      onToast(kind === 'avatar' ? 'Portrait updated!' : 'Cover photo updated!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update photo.');
    } finally {
      if (kind === 'avatar') setAvatarBusy(false);
      else setCoverBusy(false);
    }
  };

  const handleRemoveCover = async () => {
    if (!isMe || coverBusy) return;
    setCoverBusy(true);
    try {
      await updateMySocialProfile(myProfile.uid, { coverPhotoUrl: '' });
      onMyProfileUpdated({ ...myProfile, coverPhotoUrl: '', updatedAtMs: Date.now() });
      onToast('Cover photo removed.');
    } catch {
      onToast('Could not remove cover photo.');
    } finally {
      setCoverBusy(false);
    }
  };

  const handleSetBoardStyle = async (nextStyle: SocialBoardStyle) => {
    if (!isMe || styleBusy || boardStyle === nextStyle) return;
    setStyleBusy(true);
    try {
      await updateMySocialProfile(myProfile.uid, { boardStyle: nextStyle });
      onMyProfileUpdated({ ...myProfile, boardStyle: nextStyle, updatedAtMs: Date.now() });
      onToast(
        nextStyle === 'transparent'
          ? 'Board switched to Transparent style.'
          : 'Board switched to Banner style.'
      );
    } catch {
      onToast('Could not update board style.');
    } finally {
      setStyleBusy(false);
    }
  };

  const handleSaveInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMe || savingInfo) return;
    setSavingInfo(true);
    try {
      const cleanHandle = formatSocialHandle(editUsername);
      await updateMySocialProfile(myProfile.uid, {
        displayName: editName,
        username: cleanHandle,
        bio: editBio,
        locationTag: editLocation,
      });
      onMyProfileUpdated({
        ...myProfile,
        displayName: editName.trim() || myProfile.displayName,
        username: cleanHandle,
        bio: editBio.trim(),
        locationTag: editLocation,
        updatedAtMs: Date.now(),
      });
      setEditUsername(cleanHandle);
      setEditingInfo(false);
      onToast('Profile details updated.');
    } catch {
      onToast('Could not save profile changes.');
    } finally {
      setSavingInfo(false);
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
    fileList: FileList | ReadonlyArray<File> | null | undefined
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
    const wantsCollage = files.length > 1 || existingPhotos.length > 0;

    if (!wantsCollage) {
      await handlePostMediaPick(files[0]);
      return;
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
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not attach media.');
    } finally {
      if (postUploadAbortRef.current === controller) {
        postUploadAbortRef.current = null;
      }
      setUploadingMedia(false);
      setUploadProgress(null);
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

  const handleCreateWallPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (posting || uploadingMedia || uploadingAudio) return;
    if (!caption.trim() && mediaType === 'none') return;
    const activeCollageUrls =
      mediaType === 'image' && collagePhotos.length > 1 ? collagePhotos : undefined;
    setPosting(true);
    try {
      const mentionedUids = resolveMentionedUids(caption, allProfiles);
      await createSocialPost(
        myProfile,
        caption,
        mediaType,
        activeCollageUrls ? activeCollageUrls[0] : mediaUrl,
        isMe ? undefined : { uid: profile.uid, displayName: profile.displayName },
        audioUrl ? { url: audioUrl, title: audioTitle } : undefined,
        {
          postKind: 'post',
          ...(mentionedUids.length > 0 ? { mentionedUids } : {}),
          ...(activeCollageUrls
            ? { mediaUrls: activeCollageUrls, collageLayout }
            : {}),
        }
      );
      setCaption('');
      setMediaType('none');
      setMediaUrl('');
      setCollagePhotos([]);
      setCollageLayout('auto');
      setAttachedVideoMeta('');
      setAudioUrl('');
      setAudioTitle('');
      setShowVideoLink(false);
      setVideoLinkInput('');
      onToast(
        activeCollageUrls
          ? isMe
            ? `Added ${activeCollageUrls.length}-photo collage to your board!`
            : `Posted a ${activeCollageUrls.length}-photo collage on ${profile.displayName}'s board!`
          : isMe
            ? 'Added to your board!'
            : `Left a note on ${profile.displayName}'s board!`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not publish board post.');
    } finally {
      setPosting(false);
    }
  };

  const handleRenewArchivedDaylife = async (postId: string) => {
    if (!isMe || archiveBusyId) return;
    setArchiveBusyId(postId);
    try {
      await renewDaylifePost(postId);
      onToast('Reposted to Daylife for 24 hours!');
    } catch {
      onToast('Could not repost Daylife.');
    } finally {
      setArchiveBusyId(null);
    }
  };

  const handleDeleteArchivedDaylife = async (postId: string) => {
    if (!isMe || archiveBusyId) return;
    setArchiveBusyId(postId);
    try {
      await deleteSocialPost(postId);
      onToast('Archived Daylife deleted.');
    } catch {
      onToast('Could not delete archived Daylife.');
    } finally {
      setArchiveBusyId(null);
    }
  };

  const openEditDrawer = () => {
    setEditName(profile.displayName);
    setEditUsername(profile.username);
    setEditBio(profile.bio || '');
    setEditLocation(profile.locationTag || '');
    setEditingInfo((prev) => !prev);
  };

  const surfaceClass = isTransparent
    ? 'bg-white/65 dark:bg-slate-950/50 backdrop-blur-xl ring-1 ring-white/45 dark:ring-white/15 shadow-lg'
    : 'bl-card shadow-sm';

  return (
    <div className="w-full relative overflow-x-clip pb-6">
      {/* Hidden upload inputs */}
      {isMe && (
        <>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              void handleUploadProfilePhoto(e.target.files?.[0], 'avatar');
              e.target.value = '';
            }}
          />
          <input
            ref={coverInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              void handleUploadProfilePhoto(e.target.files?.[0], 'cover');
              e.target.value = '';
            }}
          />
        </>
      )}

      {/* ============== FULL-WIDTH TIKTOK PROFILE STAGE (BANNER OR ALPHA MASK) ============== */}
      <section className="relative w-full">
        {/* Transparent = Mask Mode: Full-bleed background fading smoothly via CSS alpha mask */}
        {isTransparent && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[370px] sm:h-[395px] overflow-hidden"
            style={{
              maskImage:
                'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.88) 34%, rgba(0,0,0,0.18) 66%, rgba(0,0,0,0) 94%)',
              WebkitMaskImage:
                'linear-gradient(to bottom, rgba(0,0,0,1) 0%, rgba(0,0,0,0.88) 34%, rgba(0,0,0,0.18) 66%, rgba(0,0,0,0) 94%)',
            }}
          >
            {safeCover ? (
              <img
                src={safeCover}
                alt=""
                className="w-full h-full object-cover scale-105"
              />
            ) : (
              <EditorialCoverPattern stampText={corridorStamp} />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-white/65 to-white/95 dark:from-black/45 dark:via-slate-950/65 dark:to-slate-950/95" />
          </div>
        )}

        {/* Banner Mode: Crisp compact TikTok-style edge-to-edge top cover banner */}
        {!isTransparent ? (
          <div className="relative h-28 sm:h-36 md:h-40 w-full overflow-hidden bg-slate-900">
            {safeCover ? (
              <button
                type="button"
                onClick={() => {
                  setLightboxGallery({
                    photos: [safeCover],
                    index: 0,
                    caption: `${profile.displayName}'s cover photo`,
                    authorName: profile.displayName,
                  });
                }}
                aria-label={`View ${profile.displayName}'s cover photo`}
                className="w-full h-full block cursor-pointer focus:outline-none"
              >
                <img
                  src={safeCover}
                  alt={`${profile.displayName}'s cover photo`}
                  className="w-full h-full object-cover"
                />
              </button>
            ) : (
              <EditorialCoverPattern stampText={corridorStamp} />
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-black/25"
            />
          </div>
        ) : (
          <div className="h-13 sm:h-15 w-full" aria-hidden="true" />
        )}

        {/* Top Bar Controls over Banner / Mask */}
        <div className="absolute inset-x-0 top-2.5 sm:top-3 px-3 sm:px-6 flex items-center justify-between gap-2 z-20 pointer-events-none">
          <div className="flex items-center gap-2 pointer-events-auto">
            {onBack ? (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-black/45 hover:bg-black/65 text-white text-xs font-semibold backdrop-blur-md cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            ) : (
              <span
                aria-hidden="true"
                className="text-[10px] font-bold tracking-[0.2em] uppercase text-white/85 drop-shadow-xs px-1"
              >
                {corridorStamp}
              </span>
            )}
          </div>

          {isMe ? (
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => setCameraTarget('cover')}
                disabled={coverBusy}
                aria-label="Take cover photo with camera"
                title="Snap cover photo"
                className="w-8 h-8 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center backdrop-blur-md cursor-pointer disabled:opacity-50 transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              {safeCover && (
                <button
                  type="button"
                  onClick={() => void handleRemoveCover()}
                  disabled={coverBusy}
                  aria-label="Remove cover photo"
                  className="h-8 px-2.5 rounded-full bg-black/45 hover:bg-black/65 text-white text-[11px] font-semibold backdrop-blur-md cursor-pointer disabled:opacity-50 transition-colors"
                >
                  Remove
                </button>
              )}
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                disabled={coverBusy}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-black/50 hover:bg-black/70 text-white text-[11px] font-semibold backdrop-blur-md cursor-pointer disabled:opacity-50 transition-colors"
              >
                {coverBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5" />
                )}
                <span>{safeCover ? 'Cover' : 'Add cover'}</span>
              </button>
            </div>
          ) : (
            safeCover && (
              <button
                type="button"
                onClick={() => {
                  setLightboxGallery({
                    photos: [safeCover],
                    index: 0,
                    caption: `${profile.displayName}'s cover photo`,
                    authorName: profile.displayName,
                  });
                }}
                aria-label={`View ${profile.displayName}'s cover photo`}
                className="pointer-events-auto h-7 px-2.5 rounded-full bg-black/40 hover:bg-black/60 text-white text-[11px] font-medium backdrop-blur-md cursor-pointer"
              >
                View cover
              </button>
            )
          )}
        </div>

        {/* Centered Compact TikTok Profile Identity Block */}
        <div
          className={`relative z-10 px-4 sm:px-6 max-w-2xl mx-auto flex flex-col items-center text-center ${
            isTransparent ? 'pt-0' : '-mt-10 sm:-mt-12'
          }`}
        >
          {/* Clean Circular TikTok-Style Avatar */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                if (safeAvatar) {
                  setLightboxGallery({
                    photos: [safeAvatar],
                    index: 0,
                    caption: `${profile.displayName}'s portrait`,
                    authorName: profile.displayName,
                  });
                }
              }}
              aria-label={
                safeAvatar
                  ? `View ${profile.displayName}'s profile picture`
                  : `${profile.displayName}'s profile picture`
              }
              className={`w-20 h-20 sm:w-24 sm:h-24 rounded-full overflow-hidden ring-[3px] ${
                isTransparent
                  ? 'ring-white/80 dark:ring-slate-900/90 shadow-xl'
                  : 'ring-white dark:ring-[#0b1120] shadow-lg'
              } bg-white dark:bg-slate-900 block ${
                safeAvatar ? 'cursor-pointer' : 'cursor-default'
              }`}
            >
              <UserAvatar
                photoUrl={safeAvatar}
                displayName={profile.displayName}
                avatarPreset={profile.avatarPreset}
                size="xl"
                className="!w-full !h-full !rounded-full !text-3xl !ring-0"
              />
            </button>

            {isMe && (
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={avatarBusy}
                aria-label="Change profile picture"
                className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-slate-900 dark:bg-sky-500 text-white shadow-md ring-2 ring-white dark:ring-[#0b1120] flex items-center justify-center cursor-pointer disabled:opacity-60 hover:scale-105 transition-transform"
              >
                {avatarBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>

          {/* Compact Name & Handle */}
          <div
            className={`mt-2.5 space-y-0.5 max-w-md ${
              isTransparent
                ? 'rounded-2xl bg-white/75 dark:bg-slate-950/72 backdrop-blur-md border border-white/70 dark:border-white/10 px-4 py-2 shadow-sm'
                : ''
            }`}
          >
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight break-words inline-flex flex-wrap items-center justify-center gap-1.5">
              <span>{profile.displayName}</span>
              {verifiedBadges?.has(profile.uid) && (
                <VerifiedBadge badge={verifiedBadges.get(profile.uid)} size="md" />
              )}
            </h2>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-200/95">
              {profile.username ? `@${profile.username}` : 'Member'}
              {locationLabel && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{locationLabel}</span>
                </>
              )}
              {isFriend && !isMe && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                    Friends
                  </span>
                </>
              )}
            </p>
          </div>

          {/* Compact TikTok Inline Stat Counters */}
          {isMe ? (
            <div
              className={`mt-2.5 flex items-center justify-center gap-5 sm:gap-7 ${
                isTransparent
                  ? 'rounded-2xl bg-white/75 dark:bg-slate-950/70 backdrop-blur-md border border-white/70 dark:border-white/10 px-4 py-2 shadow-xs'
                  : ''
              }`}
            >
              <button
                type="button"
                onClick={() => setSection('wall')}
                className="text-center hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-white leading-none">
                  {formatCompactSocialCount(wallPosts.length)}
                </p>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1">
                  Notes
                </p>
              </button>
              <span aria-hidden="true" className="h-5 w-px bg-slate-300/80 dark:bg-white/20" />
              <button
                type="button"
                onClick={() => setConnectionsModalTab('friends')}
                className="text-center hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-white leading-none">
                  {formatCompactSocialCount(friendCount)}
                </p>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1">
                  Friends
                </p>
              </button>
              <span aria-hidden="true" className="h-5 w-px bg-slate-300/80 dark:bg-white/20" />
              <button
                type="button"
                onClick={() => setConnectionsModalTab('followers')}
                className="text-center hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="text-sm sm:text-base font-bold font-mono-num text-amber-600 dark:text-amber-400 leading-none">
                  {formatCompactSocialCount(followerIds.size)}
                </p>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1">
                  Followers
                </p>
              </button>
              <span aria-hidden="true" className="h-5 w-px bg-slate-300/80 dark:bg-white/20" />
              <button
                type="button"
                onClick={() => setConnectionsModalTab('following')}
                className="text-center hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-white leading-none">
                  {formatCompactSocialCount(followingIds.size)}
                </p>
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 mt-1">
                  Following
                </p>
              </button>
            </div>
          ) : (
            <div data-testid="preview-profile-stats" className="mt-2.5 space-y-2">
              <div
                className={`flex items-center justify-center gap-4 sm:gap-7 ${
                  isTransparent
                    ? 'rounded-2xl bg-white/75 dark:bg-slate-950/70 backdrop-blur-md border border-white/70 dark:border-white/10 px-4 py-2 shadow-xs'
                    : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => setConnectionsModalTab('friends')}
                  className="text-center hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <p className="text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-white leading-none">
                    {formatCompactSocialCount(targetStats?.friendsCount ?? 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-300/80 mt-1">
                    Friends
                  </p>
                </button>
                <span aria-hidden="true" className="h-5 w-px bg-slate-300/60 dark:bg-white/15" />
                <button
                  type="button"
                  onClick={() => setConnectionsModalTab('followers')}
                  className="text-center hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <p className="text-sm sm:text-base font-bold font-mono-num text-amber-600 dark:text-amber-400 leading-none">
                    {formatCompactSocialCount(targetStats?.followersCount ?? 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-300/80 mt-1">
                    Followers
                  </p>
                </button>
                <span aria-hidden="true" className="h-5 w-px bg-slate-300/60 dark:bg-white/15" />
                <button
                  type="button"
                  onClick={() => setConnectionsModalTab('following')}
                  className="text-center hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <p className="text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-white leading-none">
                    {formatCompactSocialCount(targetStats?.followingCount ?? 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-300/80 mt-1">
                    Following
                  </p>
                </button>
                <span aria-hidden="true" className="h-5 w-px bg-slate-300/60 dark:bg-white/15" />
                <button
                  type="button"
                  onClick={() => setConnectionsModalTab('familiar')}
                  className="text-center hover:opacity-80 transition-opacity cursor-pointer"
                >
                  <p className="text-sm sm:text-base font-bold font-mono-num text-emerald-600 dark:text-emerald-400 leading-none">
                    {formatCompactSocialCount(targetStats?.familiarFriendsCount ?? 0)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-300/80 mt-1">
                    Familiar
                  </p>
                </button>
              </div>

              {familiarFriendProfiles.length > 0 && (
                <div className="flex items-center justify-center gap-2">
                  <div className="flex -space-x-1.5 shrink-0">
                    {familiarFriendProfiles.slice(0, 3).map((fp) => (
                      <button
                        key={fp.uid}
                        type="button"
                        onClick={() => onOpenProfile(fp.uid, fp)}
                        title={fp.displayName}
                        aria-label={`View familiar friend ${fp.displayName}`}
                        className="rounded-full ring-2 ring-white dark:ring-slate-900 cursor-pointer hover:z-10"
                      >
                        <UserAvatar
                          photoUrl={fp.photoUrl}
                          displayName={fp.displayName}
                          avatarPreset={fp.avatarPreset}
                          size="xs"
                        />
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setConnectionsModalTab('familiar')}
                    className="text-[11px] text-slate-600 dark:text-slate-300 truncate hover:underline cursor-pointer"
                  >
                    Familiar:{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {familiarFriendProfiles
                        .slice(0, 2)
                        .map((fp) => fp.displayName.split(/\s+/)[0])
                        .join(', ')}
                      {familiarFriendProfiles.length > 2
                        ? ` +${familiarFriendProfiles.length - 2}`
                        : ''}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Compact Single-Row TikTok Action Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
            {isMe ? (
              <>
                <button
                  type="button"
                  onClick={openEditDrawer}
                  className="bl-accent-btn inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-3 sm:px-3.5 rounded-lg text-white text-xs font-semibold cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCameraTarget('avatar')}
                  disabled={avatarBusy}
                  aria-label="Take profile picture with camera"
                  title="Camera"
                  className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Camera</span>
                </button>

                {/* Inline Compact Banner vs Transparent (Mask) Toggle */}
                <div
                  role="group"
                  aria-label="Board visual style"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bl-card-inset"
                >
                  {(
                    [
                      { id: 'banner', label: 'Banner' },
                      { id: 'transparent', label: 'Transparent' },
                    ] as const
                  ).map((opt) => {
                    const active = boardStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={styleBusy}
                        aria-pressed={active}
                        onClick={() => void handleSetBoardStyle(opt.id)}
                        className={`h-7 sm:h-8 px-2 sm:px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                          active
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onToggleFollow(profile.uid)}
                  disabled={followBusy}
                  className={`inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-4 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                    relation === 'friends' || relation === 'requested'
                      ? 'bl-card-inset text-slate-700 dark:text-slate-200'
                      : 'bl-accent-btn text-white'
                  }`}
                >
                  {followBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : relation === 'friends' ? (
                    <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                  ) : relation === 'requested' ? (
                    <Clock className="w-3.5 h-3.5 text-amber-500" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {relation === 'friends'
                      ? 'Friends'
                      : relation === 'requested'
                        ? 'Requested'
                        : relation === 'incoming'
                          ? 'Accept'
                          : 'Follow'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onMessage(profile.uid, profile)}
                  className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-3.5 rounded-lg bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Message</span>
                </button>
                {relation === 'incoming' && onDeclineRequest && (
                  <button
                    type="button"
                    onClick={() => onDeclineRequest(profile.uid)}
                    disabled={followBusy}
                    className="h-8 sm:h-9 px-3 rounded-lg bl-card-inset text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer disabled:opacity-50"
                  >
                    Decline
                  </button>
                )}
                {onReport && (
                  <button
                    type="button"
                    onClick={() =>
                      onReport({
                        targetType: 'user',
                        targetId: profile.uid,
                        targetUserId: profile.uid,
                        label: `${profile.displayName}${profile.username ? ` (@${profile.username})` : ''}`,
                      })
                    }
                    aria-label="Report user"
                    title="Report user"
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bl-card-inset text-slate-500 hover:text-rose-500 flex items-center justify-center cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}
          </div>

          {/* Concise Centered Bio */}
          {profile.bio && (
            <p
              className={`mt-2.5 text-xs sm:text-sm max-w-md leading-relaxed whitespace-pre-wrap ${
                isTransparent
                  ? 'rounded-xl bg-white/70 dark:bg-slate-950/65 backdrop-blur-sm px-3.5 py-1.5 text-slate-700 dark:text-slate-200 font-medium shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {profile.bio}
            </p>
          )}

          {/* Compact Edit Profile Drawer */}
          {isMe && editingInfo && (
            <form
              onSubmit={(e) => void handleSaveInfo(e)}
              className={`mt-4 w-full max-w-md text-left rounded-2xl p-4 space-y-3 ${surfaceClass}`}
            >
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Display Name
                  </span>
                  <input
                    type="text"
                    required
                    maxLength={SOCIAL_LIMITS.displayNameMax}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Username
                  </span>
                  <input
                    type="text"
                    maxLength={SOCIAL_LIMITS.usernameMax}
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    placeholder="your.handle"
                    className="w-full px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Bio (public only)
                </span>
                <textarea
                  rows={2}
                  maxLength={SOCIAL_LIMITS.bioMax}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Share a line about yourself…"
                  className="w-full px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </label>
              <div className="flex items-end justify-between gap-3">
                <label className="block flex-1 space-y-1">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Region
                  </span>
                  <select
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value as SocialLocationTag)}
                    className="w-full px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="">Not specified</option>
                    <option value="TW">Taiwan (TW)</option>
                    <option value="PH">Philippines (PH)</option>
                    <option value="TW-PH">Taiwan ↔ Philippines</option>
                  </select>
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingInfo(false)}
                    className="px-3 py-2 rounded-xl bl-card-inset text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingInfo}
                    className="bl-accent-btn px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {savingInfo ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* ============== FULL-WIDTH TIKTOK TABS + BOARD CONTENT ============== */}
      <div className="mt-4 w-full px-3 sm:px-6 lg:px-8 max-w-6xl mx-auto">
        <div className={photoPosts.length > 0 ? 'lg:grid lg:grid-cols-[1fr_280px] lg:gap-6 lg:items-start' : ''}>
          <div className="min-w-0 space-y-4">
            {/* Clean TikTok-Style Underline Sub-Navigation */}
            <div
              role="tablist"
              aria-label="Profile sections"
              className="flex items-center justify-between sm:justify-center lg:justify-start gap-2.5 sm:gap-7 border-b border-slate-200/80 dark:border-white/10 overflow-x-auto bl-no-scrollbar px-0.5"
            >
            {(
              [
                { id: 'wall', label: 'Board' },
                { id: 'reels', label: `Reels${reelPosts.length > 0 ? ` · ${reelPosts.length}` : ''}` },
                { id: 'photos', label: `Photos${photoPosts.length > 0 ? ` · ${photoPosts.length}` : ''}` },
                { id: 'videos', label: `Videos${videoPosts.length > 0 ? ` · ${videoPosts.length}` : ''}` },
                ...(isMe
                  ? [
                      {
                        id: 'archive' as const,
                        label: `Archive${archivedDaylifePosts.length > 0 ? ` · ${archivedDaylifePosts.length}` : ''}`,
                      },
                    ]
                  : []),
                { id: 'about', label: 'About' },
              ] as const
            ).map(({ id, label }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setSection(id)}
                  className={`relative pb-2.5 sm:pb-3 text-xs sm:text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                    active
                      ? 'text-slate-900 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-amber-500"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* ========================= WALL CHRONICLE ========================= */}
          {section === 'wall' && (
            <div className="space-y-5">
              {/* Note-Card Wall Composer with @Mentions */}
              <form
                onSubmit={(e) => void handleCreateWallPost(e)}
                className={`${surfaceClass} rounded-2xl p-4 sm:p-5 ring-1 ring-amber-500/20 space-y-3.5`}
              >
                <div className="flex items-start gap-3">
                  <UserAvatar
                    photoUrl={myProfile.photoUrl}
                    displayName={myProfile.displayName}
                    avatarPreset={myProfile.avatarPreset}
                    size="md"
                    className="mt-0.5"
                  />
                  <CommunityMentionInput
                    multiline
                    rows={2}
                    value={caption}
                    onChange={setCaption}
                    allProfiles={allProfiles}
                    verifiedBadges={verifiedBadges}
                    myUid={myProfile.uid}
                    followingIds={followingIds}
                    followerIds={followerIds}
                    maxLength={SOCIAL_LIMITS.captionMax}
                    placeholder={
                      isMe
                        ? 'Pin a note, photo, or video — type @ to mention a friend…'
                        : `Leave a note on ${profile.displayName}'s board — type @ to mention…`
                    }
                    ariaLabel={isMe ? 'Post on your board' : `Post on ${profile.displayName}'s board`}
                    className="w-full min-w-0 resize-none bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none leading-relaxed"
                  />
                </div>

                {showVideoLink && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setLinkMode('video')}
                        className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${
                          linkMode === 'video'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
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
                        className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                      <button
                        type="button"
                        onClick={handleApplyVideoLink}
                        className="px-3 py-2 rounded-xl bl-card-inset text-xs font-semibold text-amber-600 dark:text-amber-400 cursor-pointer shrink-0"
                      >
                        Attach
                      </button>
                    </div>
                  </div>
                )}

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

                {mediaType === 'image' && collagePhotos.length > 1 ? (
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
                    stageLabel="Photo + Music"
                    alt="Board photo and music preview"
                    compact
                    editableTitle
                    onTitleChange={setAudioTitle}
                    topRightOverlay={
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => postImageInputRef.current?.click()}
                          aria-label="Add more photos for collage"
                          title="Add more photos for collage"
                          className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full bg-black/55 hover:bg-black/80 backdrop-blur-md text-white text-[11px] font-semibold ring-1 ring-white/15 cursor-pointer"
                        >
                          <LayoutGrid className="w-3 h-3" />
                          <span>+ Collage</span>
                        </button>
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
                            alt="Selected board attachment"
                            className="w-full max-h-72 object-cover"
                          />
                        ) : (
                          <CommunityVideoPlayer
                            src={mediaUrl}
                            compact
                            className="w-full max-h-72 object-contain bg-black"
                          />
                        )}
                        {mediaType === 'image' && (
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/8">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCameraInitialLayout(false);
                        setCameraTarget('wall-post');
                      }}
                      disabled={uploadingMedia}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Camera</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => postImageInputRef.current?.click()}
                      disabled={uploadingMedia}
                      title="Attach photo (select multiple for collage)"
                      aria-label="Attach photo or photos"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer disabled:opacity-50"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCameraInitialLayout(true);
                        setCameraTarget('wall-post');
                      }}
                      disabled={uploadingMedia}
                      title="Layout · split-grid camera & collage studio (2×2, 1×3, 2×3)"
                      aria-label="Open photo layout camera"
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-medium cursor-pointer disabled:opacity-50 ${
                        collagePhotos.length > 1
                          ? 'text-indigo-600 dark:text-indigo-300 ring-1 ring-indigo-500/30'
                          : 'text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-300'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4 text-indigo-500" />
                      <span>
                        {collagePhotos.length > 1 ? `Layout (${collagePhotos.length})` : 'Layout'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => postVideoInputRef.current?.click()}
                      disabled={uploadingMedia}
                      title="Attach video (any size & quality)"
                      aria-label="Attach video (any size & quality)"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer disabled:opacity-50"
                    >
                      <Film className="w-4 h-4" />
                      <span>Video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSongPickerOpen(true)}
                      disabled={uploadingAudio}
                      title="Song · 2,754+ ready to use or upload"
                      aria-label="Pick a song from library or upload"
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-medium cursor-pointer disabled:opacity-50 ${
                        audioUrl
                          ? 'text-violet-600 dark:text-violet-300 ring-1 ring-violet-500/30'
                          : 'text-slate-700 dark:text-slate-200 hover:text-violet-600 dark:hover:text-violet-300'
                      }`}
                    >
                      <Music className="w-4 h-4 text-violet-500" />
                      <span>Song</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowVideoLink((prev) => !prev)}
                      aria-label="Attach HTTPS video or song link"
                      title="Video or song link"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bl-card-inset text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                    >
                      <Link2 className="w-4 h-4" />
                      <span className="hidden sm:inline">Link</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      posting ||
                      uploadingMedia ||
                      uploadingAudio ||
                      (!caption.trim() && mediaType === 'none')
                    }
                    className="bl-accent-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-40"
                  >
                    {posting || uploadingMedia || uploadingAudio ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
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
                              ? 'Publishing…'
                              : 'Publish'}
                    </span>
                  </button>
                </div>
              </form>

              {wallPosts.length === 0 ? (
                <div className="bl-card rounded-2xl p-10 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    A blank board, ready for stories
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isMe
                      ? 'Pin your first note, photo, or video above.'
                      : `Be the first to leave a note on ${profile.displayName}'s board.`}
                  </p>
                </div>
              ) : (
                <div className="relative pl-5 sm:pl-7 space-y-5">
                  {/* Editorial Chronicle Vertical Spine */}
                  <div
                    aria-hidden="true"
                    className="absolute left-1.5 sm:left-2 top-3 bottom-3 w-px bg-slate-200 dark:bg-white/10"
                  />
                  {wallPosts.map((post) => {
                    const visitor = isWallVisitorPost(post);
                    return (
                      <div key={post.id} className="relative">
                        <span
                          aria-hidden="true"
                          className={`absolute -left-5 sm:-left-7 top-6 w-3 h-3 rounded-full ring-4 ring-white dark:ring-[#0B1220] ${
                            visitor ? 'bg-amber-500' : 'bg-sky-500'
                          }`}
                        />
                        <CommunityPostCard
                          post={post}
                          myProfile={myProfile}
                          isFriend={isMutualFriend(followingIds, followerIds, post.ownerId)}
                          allProfiles={allProfiles}
                          followingIds={followingIds}
                          followerIds={followerIds}
                          verifiedBadges={verifiedBadges}
                          highlighted={focusPostId === post.id}
                          autoOpenComments={focusPostId === post.id && focusExpandComments}
                          transparentSurface={isTransparent}
                          onMessageAuthor={onMessage}
                          onOpenProfile={onOpenProfile}
                          onOpenDaylife={onOpenDaylife}
                          onReport={onReport}
                          onToast={onToast}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ========================= PHOTOS GALLERY ========================= */}
          {section === 'photos' && (
            <div className={`${surfaceClass} rounded-2xl p-4 sm:p-5`}>
              {photoPosts.length === 0 ? (
                <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-10">
                  No snapshots shared on this board yet.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {photoPosts.map((post, idx) => {
                    const postPhotos = getPostPhotoUrls(post);
                    const coverUrl = postPhotos[0] || post.mediaUrl;
                    return (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => {
                          setLightboxGallery({
                            photos: postPhotos.length > 0 ? postPhotos : [post.mediaUrl],
                            index: 0,
                            caption: post.caption,
                            authorName: post.authorName,
                          });
                        }}
                        aria-label={
                          postPhotos.length > 1
                            ? `View ${postPhotos.length}-photo collage by ${post.authorName}`
                            : `View photo by ${post.authorName}`
                        }
                        className={`p-1.5 rounded-2xl bg-white dark:bg-slate-900/70 ring-1 ring-black/10 dark:ring-white/10 shadow-sm cursor-pointer group transition-transform duration-300 hover:rotate-0 ${
                          idx % 3 === 0 ? '-rotate-1' : idx % 3 === 1 ? 'rotate-1' : 'rotate-0'
                        }`}
                      >
                        <div className="relative aspect-square overflow-hidden rounded-xl bg-black/5 dark:bg-black/30">
                          <img
                            src={coverUrl}
                            alt={post.caption || `Photo by ${post.authorName}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          {postPhotos.length > 1 && (
                            <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-mono-num font-bold backdrop-blur-xs">
                              <Images className="w-3 h-3" aria-hidden="true" />
                              {postPhotos.length}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ========================= VIDEOS GALLERY ========================= */}
          {section === 'videos' && (
            <div className={`${surfaceClass} rounded-2xl p-4 sm:p-5`}>
              {videoPosts.length === 0 ? (
                <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-10">
                  No clips shared on this board yet.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {videoPosts.map((post) => (
                    <div key={post.id} className="space-y-2">
                      <CommunityVideoPlayer
                        src={post.mediaUrl}
                        compact
                        className="w-full max-h-64 object-contain bg-black"
                      />
                      {post.caption && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 px-0.5">
                          {post.caption}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================= REELS GALLERY ========================= */}
          {section === 'reels' && (
            <div className="space-y-4">
              {reelPosts.length === 0 ? (
                <div className={`${surfaceClass} rounded-2xl p-8 text-center space-y-1.5`}>
                  <Film className="w-6 h-6 mx-auto text-rose-500" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    No Reels shared yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Reels published from Feed &rarr; Reel mode appear here separately from Board posts and 24h Daylife.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {reelPosts.map((post) => (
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
                      transparentSurface={isTransparent}
                      onMessageAuthor={onMessage}
                      onOpenProfile={onOpenProfile}
                      onOpenDaylife={onOpenDaylife}
                      onReport={onReport}
                      onToast={onToast}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================= OWNER-ONLY 24H DAYLIFE ARCHIVE ========================= */}
          {isMe && section === 'archive' && (
            <div className={`${surfaceClass} rounded-2xl p-4 sm:p-5 space-y-4`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Archive className="w-4 h-4 text-amber-500 shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                      Daylife Archive
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Private to you — Daylife moments move here automatically after 24 hours.
                    </p>
                  </div>
                </div>
              </div>

              {archivedDaylifePosts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 dark:border-white/10 p-8 text-center space-y-1.5">
                  <Clock className="w-6 h-6 mx-auto text-slate-400" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    No archived Daylife yet
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    After 24 hours, your Daylife clips &amp; photo-music stories automatically move here.
                  </p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {archivedDaylifePosts.map((post) => {
                    const busy = archiveBusyId === post.id;
                    const hasImage = post.mediaType === 'image' && isSafeMediaUrl(post.mediaUrl, 'image');
                    const hasVideo = post.mediaType === 'video' && isSafeMediaUrl(post.mediaUrl, 'video');
                    const hasAudio = Boolean(post.audioUrl && isSafeAudioUrl(post.audioUrl));
                    return (
                      <div
                        key={post.id}
                        className="rounded-2xl bl-card-inset overflow-hidden flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          {hasImage && hasAudio && post.audioUrl ? (
                            <CommunityPhotoMusicStage
                              imageUrl={post.mediaUrl}
                              audioUrl={post.audioUrl}
                              audioTitle={post.audioTitle}
                              stageLabel="Archived Daylife"
                              alt={post.caption || 'Archived Daylife'}
                              compact
                            />
                          ) : hasImage ? (
                            <button
                              type="button"
                              onClick={() => {
                                setLightboxGallery({
                                  photos: [post.mediaUrl],
                                  index: 0,
                                  caption: post.caption || 'Archived Daylife',
                                  authorName: post.authorName,
                                });
                              }}
                              className="w-full block bg-black/5 dark:bg-black/30 cursor-pointer"
                            >
                              <img
                                src={post.mediaUrl}
                                alt={post.caption || 'Archived Daylife'}
                                loading="lazy"
                                className="w-full h-52 object-cover"
                              />
                            </button>
                          ) : hasVideo ? (
                            <CommunityVideoPlayer
                              src={post.mediaUrl}
                              compact
                              className="w-full h-52 object-contain bg-black"
                            />
                          ) : null}

                          <div className="px-3.5 pt-2 pb-1 space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                                <Clock className="w-3 h-3" />
                                Expired after 24h
                              </span>
                              <span>{formatRelativeSocialTime(post.createdAtMs)}</span>
                            </div>
                            {post.caption && (
                              <p className="text-xs text-slate-700 dark:text-slate-200 line-clamp-2">
                                {post.caption}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="px-3.5 py-3 flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-white/8">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRenewArchivedDaylife(post.id)}
                            className="bl-accent-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            <span>Repost 24h</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteArchivedDaylife(post.id)}
                            aria-label="Delete archived Daylife"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ========================= ABOUT DOSSIER ========================= */}
          {section === 'about' && (
            <div className={`${surfaceClass} rounded-2xl p-6 space-y-4`}>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                About {profile.displayName}
              </h3>
              {profile.bio ? (
                <blockquote className="rounded-xl bg-amber-500/[0.06] ring-1 ring-amber-500/15 px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap italic">
                  &ldquo;{profile.bio}&rdquo;
                </blockquote>
              ) : (
                <p className="text-slate-500 dark:text-slate-400 text-xs">
                  {isMe ? 'Add a short bio using Edit profile.' : 'No bio added yet.'}
                </p>
              )}
              <div className="divide-y divide-slate-200/70 dark:divide-white/8 text-xs text-slate-600 dark:text-slate-300 pt-1">
                <div className="flex items-center gap-2.5 py-2.5">
                  <AtSign className="w-4 h-4 text-slate-400" />
                  <span>{profile.username ? `@${profile.username}` : 'No username set'}</span>
                </div>
                {locationLabel && (
                  <div className="flex items-center gap-2.5 py-2.5">
                    <MapPin className="w-4 h-4 text-slate-400" />
                    <span>{locationLabel}</span>
                  </div>
                )}
                <div className="flex items-center gap-2.5 py-2.5">
                  <Users className="w-4 h-4 text-slate-400" />
                  <span>
                    {wallPosts.length} notes · {photoPosts.length} photos · {videoPosts.length} videos
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Private financial balances, email, and phone number are never shown on public profiles.
              </p>
            </div>
          )}
          </div>

          {photoPosts.length > 0 && (
            <aside className="hidden lg:block sticky top-20 space-y-3">
              <div className={`rounded-2xl p-4 space-y-3 ${surfaceClass}`}>
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold tracking-wide text-slate-600 dark:text-slate-300">
                    Snapshots
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSection('photos')}
                    className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    See all
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {photoPosts.slice(0, 4).map((post) => {
                    const postPhotos = getPostPhotoUrls(post);
                    const coverUrl = postPhotos[0] || post.mediaUrl;
                    return (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => {
                          setLightboxGallery({
                            photos: postPhotos.length > 0 ? postPhotos : [post.mediaUrl],
                            index: 0,
                            caption: post.caption,
                            authorName: post.authorName,
                          });
                        }}
                        className="relative aspect-square rounded-xl overflow-hidden bg-black/5 dark:bg-black/30 cursor-pointer group"
                      >
                        <img
                          src={coverUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        {postPhotos.length > 1 && (
                          <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono-num font-bold">
                            <Images className="w-2.5 h-2.5" aria-hidden="true" />
                            {postPhotos.length}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>

      {/* Live Full-Screen Camera & Instagram-Style Layout Studio */}
      <CommunityCameraModal
        open={cameraTarget !== null}
        title={
          cameraTarget === 'avatar'
            ? 'Take portrait photo'
            : cameraTarget === 'cover'
              ? 'Take cover photo'
              : 'Snap a photo for this board'
        }
        initialLayoutMode={cameraTarget === 'wall-post' && cameraInitialLayout}
        allowLayoutMode={cameraTarget === 'wall-post'}
        onCapture={(file) => {
          const target = cameraTarget;
          if (target === 'avatar') void handleUploadProfilePhoto(file, 'avatar');
          else if (target === 'cover') void handleUploadProfilePhoto(file, 'cover');
          else if (target === 'wall-post') {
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

      {/* Interactive Followers / Friends / Following Drawer */}
      <CommunityFollowersModal
        open={connectionsModalTab !== null}
        targetProfile={profile}
        initialTab={connectionsModalTab || 'followers'}
        myUid={myProfile.uid}
        myFollowingIds={followingIds}
        myFollowerIds={followerIds}
        allProfiles={allProfiles}
        verifiedBadges={verifiedBadges}
        preloadedGraph={
          isMe
            ? { followingIds, followerIds }
            : { followingIds: targetFollowingIds, followerIds: targetFollowerIds }
        }
        followBusyUid={followBusyUid}
        onToggleFollow={onToggleFollow}
        onMessage={onMessage}
        onOpenProfile={onOpenProfile}
        onClose={() => setConnectionsModalTab(null)}
      />

      {/* Full-Screen Photo / Collage Lightbox */}
      {lightboxGallery && (
        <CommunityPhotoLightbox
          photos={lightboxGallery.photos}
          initialIndex={lightboxGallery.index}
          caption={lightboxGallery.caption}
          authorName={lightboxGallery.authorName}
          onClose={() => setLightboxGallery(null)}
        />
      )}
    </div>
  );
};
