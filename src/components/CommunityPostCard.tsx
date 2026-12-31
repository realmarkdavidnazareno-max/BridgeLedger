import React, { useEffect, useId, useRef, useState } from 'react';
import { isAudioUnlocked, mediaCoordinator, subscribeAudioUnlock } from '../utils/mediaCoordinator';
import {
  ChevronRight,
  Copy,
  CornerDownRight,
  Flag,
  Heart,
  Loader2,
  MessageCircle,
  RefreshCw,
  Repeat2,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { PostComment, SocialPost, SocialProfile } from '../types';
import {
  addPostComment,
  deletePostComment,
  deleteSocialPost,
  fetchPostCommentCount,
  spreadSocialPost,
  subscribePostComments,
  subscribePostLikes,
  togglePostLike,
} from '../lib/socialStore';
import {
  formatCompactSocialCount,
  formatRelativeSocialTime,
  formatSocialHandle,
  getDispatchTagMeta,
  getPostKind,
  isSafeAudioUrl,
  isSafeMediaUrl,
  isWallVisitorPost,
  resolveMentionedUids,
  SOCIAL_LIMITS,
  splitTextWithMentionsAndLinks,
} from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { CommunityPhotoMusicStage } from './CommunityPhotoMusicStage';
import { CommunityVideoPlayer } from './CommunityVideoPlayer';
import { CommunityMentionInput } from './CommunityMentionInput';
import { CommunityPhotoCollage, CommunityPhotoLightbox } from './CommunityPhotoCollage';
import { getPostPhotoUrls } from '../utils/collage';
import { VerifiedBadge } from './VerifiedBadge';
import type { VerifiedBadge as VerifiedBadgeRecord } from '../types';
import type { SocialReportTarget } from './CommunityReportModal';

interface CommunityPostCardProps {
  post: SocialPost;
  myProfile: SocialProfile;
  isFriend: boolean;
  allProfiles?: ReadonlyArray<SocialProfile>;
  followingIds?: ReadonlySet<string>;
  followerIds?: ReadonlySet<string>;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  highlighted?: boolean;
  autoOpenComments?: boolean;
  transparentSurface?: boolean;
  onMessageAuthor: (authorUid: string, fallback: SocialProfile) => void;
  onOpenProfile?: (targetUid: string, fallback?: SocialProfile) => void;
  onOpenDaylife?: (postId: string) => void;
  onReport?: (target: SocialReportTarget) => void;
  onToast: (message: string) => void;
}

function splitTrackMeta(raw?: string): { songTitle: string; artist: string } {
  const clean = (raw || '').trim();
  if (!clean) return { songTitle: 'Attached song', artist: 'Music clip' };
  const emParts = clean.split(/\s*[—–]\s*/);
  if (emParts.length >= 2 && emParts[0].trim() && emParts.slice(1).join(' — ').trim()) {
    return {
      songTitle: emParts[0].trim(),
      artist: emParts.slice(1).join(' — ').trim(),
    };
  }
  const dashParts = clean.split(/\s+-\s+/);
  if (dashParts.length >= 2 && dashParts[0].trim() && dashParts.slice(1).join(' - ').trim()) {
    return {
      songTitle: dashParts[0].trim(),
      artist: dashParts.slice(1).join(' - ').trim(),
    };
  }
  return { songTitle: clean, artist: 'Community soundtrack' };
}

const InlineSongPlayer: React.FC<{ src: string; title?: string; autoPlayOnScroll?: boolean }> = ({
  src,
  title,
  autoPlayOnScroll = true,
}) => {
  const playerId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const programmaticPauseRef = useRef(false);
  const userPausedRef = useRef(false);
  const inViewRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState(false);

  const { songTitle, artist } = splitTrackMeta(title);

  useEffect(() => {
    setPlaying(false);
    setError(false);
    userPausedRef.current = false;
  }, [src]);

  useEffect(() => {
    const unregister = mediaCoordinator.register(playerId, () => {
      const el = audioRef.current;
      if (el && !el.paused) {
        programmaticPauseRef.current = true;
        el.pause();
      }
    });
    const el = audioRef.current;
    return () => {
      unregister();
      if (el) {
        programmaticPauseRef.current = true;
        el.pause();
      }
    };
  }, [playerId]);

  useEffect(() => {
    if (!autoPlayOnScroll || error) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;

    let unsubscribeUnlock: (() => void) | null = null;

    const tryAutoPlay = () => {
      const el = audioRef.current;
      if (!el || userPausedRef.current || !inViewRef.current || !el.paused) return;
      mediaCoordinator.notifyStarted(playerId);
      const promise = el.play();
      if (promise && typeof promise.catch === 'function') {
        void promise.catch((err: unknown) => {
          const name = err instanceof Error ? err.name : '';
          if (name === 'NotAllowedError' || name === 'AbortError') {
            setPlaying(false);
            if (!unsubscribeUnlock && !isAudioUnlocked()) {
              unsubscribeUnlock = subscribeAudioUnlock(() => {
                unsubscribeUnlock = null;
                tryAutoPlay();
              });
            }
            return;
          }
          setPlaying(false);
        });
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const el = audioRef.current;
        if (!entry || !el) return;

        if (!entry.isIntersecting || entry.intersectionRatio < 0.2) {
          inViewRef.current = false;
          if (!el.paused) {
            programmaticPauseRef.current = true;
            el.pause();
          }
          if (entry.intersectionRatio < 0.1) {
            userPausedRef.current = false;
          }
          return;
        }

        if (entry.intersectionRatio >= 0.45) {
          inViewRef.current = true;
          if (!userPausedRef.current && el.paused) {
            tryAutoPlay();
          }
        }
      },
      { threshold: [0.1, 0.2, 0.45] }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (unsubscribeUnlock) {
        unsubscribeUnlock();
        unsubscribeUnlock = null;
      }
    };
  }, [autoPlayOnScroll, src, error, playerId]);

  const toggleMute = () => {
    const el = audioRef.current;
    if (!el) return;
    const nextMuted = !muted;
    el.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && el.paused && !error) {
      userPausedRef.current = false;
      mediaCoordinator.notifyStarted(playerId);
      void el.play().catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      data-testid="inline-song-player"
      data-playing={playing && !muted ? 'true' : 'false'}
      className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-slate-500 dark:text-slate-400"
    >
      <audio
        ref={audioRef}
        src={src}
        loop
        muted={muted}
        playsInline
        preload={autoPlayOnScroll ? 'auto' : 'metadata'}
        className="hidden"
        onPlay={() => {
          mediaCoordinator.notifyStarted(playerId);
          setPlaying(true);
        }}
        onPause={() => {
          if (programmaticPauseRef.current) {
            programmaticPauseRef.current = false;
          }
          setPlaying(false);
        }}
        onError={() => {
          setPlaying(false);
          setError(true);
        }}
      />

      <div className="flex items-center gap-1.5 min-w-0">
        <span className="inline-flex items-end gap-[1.5px] h-2.5 shrink-0" aria-hidden="true">
          {[0, 140, 280].map((delay) => (
            <span
              key={delay}
              className={`w-[2px] h-full rounded-full daylife-eq-bar motion-reduce:animate-none ${
                playing && !muted ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-slate-400/60'
              }`}
              style={{
                animationDelay: `${delay}ms`,
                animationPlayState: playing && !muted ? 'running' : 'paused',
              }}
            />
          ))}
        </span>
        <span className="truncate">
          <span className="font-medium text-slate-700 dark:text-slate-200">{songTitle}</span>
          {artist && artist !== 'Community soundtrack' && artist !== 'Music clip' && (
            <span className="text-slate-400 dark:text-slate-500"> · {artist}</span>
          )}
        </span>
      </div>

      {!error && (
        <button
          type="button"
          onClick={toggleMute}
          aria-label={muted ? `Unmute ${songTitle}` : `Mute ${songTitle}`}
          title={muted ? 'Unmute background song' : 'Mute background song'}
          className="p-1 rounded-full hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 transition-colors cursor-pointer shrink-0"
        >
          {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
};

export const CommunityPostCard: React.FC<CommunityPostCardProps> = ({
  post,
  myProfile,
  isFriend,
  allProfiles = [],
  followingIds,
  followerIds,
  verifiedBadges,
  highlighted = false,
  autoOpenComments = false,
  transparentSurface = false,
  onMessageAuthor,
  onOpenProfile,
  onOpenDaylife,
  onReport,
  onToast,
}) => {
  const cardRef = useRef<HTMLElement>(null);
  const commentInputRef = useRef<HTMLInputElement>(null);

  const [likerIds, setLikerIds] = useState<Set<string>>(() => new Set());
  const [likeBusy, setLikeBusy] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(autoOpenComments);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentCount, setCommentCount] = useState<number>(0);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentsRetryKey, setCommentsRetryKey] = useState(0);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ name: string; handle: string } | null>(null);
  const [commentBusy, setCommentBusy] = useState(false);
  const [deletingPost, setDeletingPost] = useState(false);
  const [spreadMenuOpen, setSpreadMenuOpen] = useState(false);
  const [spreading, setSpreading] = useState(false);
  const [singleLightboxOpen, setSingleLightboxOpen] = useState(false);
  const spreadMenuRef = useRef<HTMLDivElement>(null);

  const isMine = post.ownerId === myProfile.uid;
  const isOnMyWall = post.wallOwnerId === myProfile.uid;
  const canDeletePost = isMine || isOnMyWall;
  const visitorPost = isWallVisitorPost(post);
  const isSpreadPost = Boolean(post.spreadFromId && post.spreadFromAuthorName);
  const likedByMe = likerIds.has(myProfile.uid);
  const safeMedia = isSafeMediaUrl(post.mediaUrl, post.mediaType) ? post.mediaUrl : '';
  const photoUrls = getPostPhotoUrls(post);
  const isCollagePost = post.mediaType === 'image' && photoUrls.length > 1;
  const safeAudio = post.audioUrl && isSafeAudioUrl(post.audioUrl) ? post.audioUrl : '';
  const dispatchMeta = post.dispatchTag ? getDispatchTagMeta(post.dispatchTag) : null;

  useEffect(() => {
    if (autoOpenComments) {
      setCommentsOpen(true);
    }
  }, [autoOpenComments]);

  useEffect(() => {
    if (!highlighted) return;
    const timer = window.setTimeout(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [highlighted]);

  useEffect(() => {
    if (!spreadMenuOpen) return;
    const onDocClick = (event: MouseEvent) => {
      if (spreadMenuRef.current && !spreadMenuRef.current.contains(event.target as Node)) {
        setSpreadMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [spreadMenuOpen]);

  useEffect(() => {
    const unsub = subscribePostLikes(post.id, (nextLikes) => {
      setLikerIds(nextLikes);
    });
    return unsub;
  }, [post.id]);

  // Load real comment count even while collapsed
  useEffect(() => {
    let cancelled = false;
    void fetchPostCommentCount(post.id).then((count) => {
      if (!cancelled) {
        setCommentCount(count);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [post.id]);

  useEffect(() => {
    if (!commentsOpen) return;
    setCommentsLoading(true);
    setCommentsError(null);
    const unsub = subscribePostComments(
      post.id,
      (nextComments) => {
        setComments(nextComments);
        setCommentCount(nextComments.length);
        setCommentsLoading(false);
        setCommentsError(null);
      },
      () => {
        setCommentsLoading(false);
        setCommentsError('Could not load comments right now.');
      }
    );
    return unsub;
  }, [commentsOpen, post.id, commentsRetryKey]);

  const handleOpenMention = (handle: string) => {
    const clean = formatSocialHandle(handle);
    if (!clean) return;
    if (formatSocialHandle(myProfile.username) === clean) {
      onOpenProfile?.(myProfile.uid, myProfile);
      return;
    }
    const matched = allProfiles.find((p) => formatSocialHandle(p.username) === clean);
    if (matched) {
      onOpenProfile?.(matched.uid, matched);
      return;
    }
    onToast(`@${clean} is not in the current directory yet.`);
  };

  const renderRichText = (text: string) => {
    const tokens = splitTextWithMentionsAndLinks(text);
    return tokens.map((tok, idx) => {
      if (tok.type === 'link') {
        return (
          <a
            key={idx}
            href={tok.value}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-600 dark:text-sky-400 underline underline-offset-2 hover:text-sky-500 break-all"
          >
            {tok.value}
          </a>
        );
      }
      if (tok.type === 'mention') {
        return (
          <button
            key={idx}
            type="button"
            onClick={() => handleOpenMention(tok.handle)}
            className="font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
          >
            {tok.value}
          </button>
        );
      }
      return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
    });
  };

  const handleToggleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      await togglePostLike(post.id, myProfile.uid, likedByMe);
    } catch {
      onToast('Could not update like. Please try again.');
    } finally {
      setLikeBusy(false);
    }
  };

  const handleStartReply = (comment: PostComment) => {
    const cleanHandle = formatSocialHandle(comment.authorUsername);
    setReplyTo({ name: comment.authorName, handle: cleanHandle });
    if (cleanHandle) {
      const prefix = `@${cleanHandle} `;
      setCommentText((prev) =>
        prev.toLowerCase().includes(`@${cleanHandle}`) ? prev : `${prefix}${prev}`
      );
    }
    window.requestAnimationFrame(() => {
      commentInputRef.current?.focus();
    });
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed || commentBusy) return;
    setCommentBusy(true);
    try {
      const mentionedUids = resolveMentionedUids(trimmed, allProfiles);
      await addPostComment(post.id, myProfile, trimmed, {
        mentionedUids,
        replyToName: replyTo?.name,
      });
      setCommentText('');
      setReplyTo(null);
    } catch {
      onToast('Could not post your comment.');
    } finally {
      setCommentBusy(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deletePostComment(post.id, commentId);
    } catch {
      onToast('Could not delete that comment.');
    }
  };

  const handleDeletePost = async () => {
    if (deletingPost) return;
    setDeletingPost(true);
    try {
      await deleteSocialPost(post.id);
      onToast('Post deleted.');
    } catch {
      onToast('Could not delete post.');
      setDeletingPost(false);
    }
  };

  const handleSpreadToBoard = async () => {
    if (spreading) return;
    setSpreading(true);
    setSpreadMenuOpen(false);
    try {
      await spreadSocialPost(myProfile, post);
      onToast('Spread to your board!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not spread post.');
    } finally {
      setSpreading(false);
    }
  };

  const handleCopyPostText = async () => {
    setSpreadMenuOpen(false);
    const shareText = post.caption
      ? `${post.caption}\n— ${post.authorName}${post.authorUsername ? ` (@${post.authorUsername})` : ''}`
      : `Post by ${post.authorName}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
        onToast('Post text copied.');
      } else {
        onToast('Copy is not supported on this browser.');
      }
    } catch {
      onToast('Could not copy text.');
    }
  };

  const effectiveCommentCount = commentsOpen && !commentsLoading ? comments.length : commentCount;

  return (
    <article
      ref={cardRef}
      data-post-id={post.id}
      className={`isolate rounded-2xl p-4 sm:p-5 space-y-3.5 transition-all duration-300 ${
        transparentSurface
          ? 'bg-white/65 dark:bg-slate-950/45 backdrop-blur-xl ring-1 ring-white/50 dark:ring-white/15 shadow-lg'
          : 'bl-card hover:shadow-md'
      } ${visitorPost ? 'border-t-2 border-t-amber-500/70' : ''} ${
        highlighted ? 'ring-2 ring-amber-500 shadow-xl' : ''
      }`}
    >
      {/* Quiet Editorial Kicker for Spread Posts */}
      {isSpreadPost && (
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-sky-600 dark:text-sky-400">
          <Repeat2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>
            Spread from{' '}
            <strong className="font-semibold">
              {post.spreadFromAuthorUsername
                ? `@${post.spreadFromAuthorUsername}`
                : post.spreadFromAuthorName}
            </strong>
          </span>
        </div>
      )}

      {/* Quiet Editorial Kicker for Visitor Wall Notes */}
      {visitorPost && post.wallOwnerId && post.wallOwnerName && (
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
          <span className="w-3 h-px bg-amber-500/80" aria-hidden="true" />
          <span>Note left on</span>
          <button
            type="button"
            onClick={() =>
              onOpenProfile?.(post.wallOwnerId!, {
                uid: post.wallOwnerId!,
                ownerId: post.wallOwnerId!,
                displayName: post.wallOwnerName!,
                username: '',
                createdAtMs: post.createdAtMs,
                updatedAtMs: post.updatedAtMs,
              })
            }
            className="font-semibold hover:underline cursor-pointer"
          >
            {post.wallOwnerName}&rsquo;s board
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() =>
              onOpenProfile?.(post.ownerId, {
                uid: post.ownerId,
                ownerId: post.ownerId,
                displayName: post.authorName,
                username: post.authorUsername,
                photoUrl: post.authorPhotoUrl,
                avatarPreset: post.authorPreset,
                createdAtMs: post.createdAtMs,
                updatedAtMs: post.updatedAtMs,
              })
            }
            aria-label={`Open ${post.authorName}'s profile`}
            className="shrink-0 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
          >
            <UserAvatar
              photoUrl={post.authorPhotoUrl}
              displayName={post.authorName}
              avatarPreset={post.authorPreset}
              size="md"
              className="!rounded-xl"
            />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() =>
                  onOpenProfile?.(post.ownerId, {
                    uid: post.ownerId,
                    ownerId: post.ownerId,
                    displayName: post.authorName,
                    username: post.authorUsername,
                    photoUrl: post.authorPhotoUrl,
                    avatarPreset: post.authorPreset,
                    createdAtMs: post.createdAtMs,
                    updatedAtMs: post.updatedAtMs,
                  })
                }
                className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline truncate cursor-pointer text-left"
              >
                {post.authorName}
              </button>
              {verifiedBadges?.has(post.ownerId) && (
                <VerifiedBadge badge={verifiedBadges.get(post.ownerId)} size="xs" />
              )}
              {visitorPost && post.wallOwnerId && post.wallOwnerName && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() =>
                      onOpenProfile?.(post.wallOwnerId!, {
                        uid: post.wallOwnerId!,
                        ownerId: post.wallOwnerId!,
                        displayName: post.wallOwnerName!,
                        username: '',
                        createdAtMs: post.createdAtMs,
                        updatedAtMs: post.updatedAtMs,
                      })
                    }
                    className="text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline truncate cursor-pointer text-left"
                  >
                    {post.wallOwnerName}
                  </button>
                  {verifiedBadges?.has(post.wallOwnerId) && (
                    <VerifiedBadge badge={verifiedBadges.get(post.wallOwnerId)} size="xs" />
                  )}
                </>
              )}
              {isFriend && !isMine && !visitorPost && (
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0">
                  · Friend
                </span>
              )}
              {getPostKind(post) === 'reel' && (
                <span className="px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide uppercase bg-rose-500/14 text-rose-600 dark:text-rose-300">
                  Reel
                </span>
              )}
              {dispatchMeta && (
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wide uppercase ${dispatchMeta.tintClass}`}
                >
                  {dispatchMeta.badgeText}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {post.authorUsername ? `@${post.authorUsername}` : 'Member'} ·{' '}
              {formatRelativeSocialTime(post.createdAtMs)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isMine && (
            <button
              type="button"
              onClick={() =>
                onMessageAuthor(post.ownerId, {
                  uid: post.ownerId,
                  ownerId: post.ownerId,
                  displayName: post.authorName,
                  username: post.authorUsername,
                  photoUrl: post.authorPhotoUrl,
                  avatarPreset: post.authorPreset,
                  createdAtMs: post.createdAtMs,
                  updatedAtMs: post.updatedAtMs,
                })
              }
              aria-label={`Message ${post.authorName}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bl-card-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Message</span>
            </button>
          )}
          {!isMine && onReport && (
            <button
              type="button"
              onClick={() =>
                onReport({
                  targetType: 'post',
                  targetId: post.id,
                  targetUserId: post.ownerId,
                  label: `Post by ${post.authorName}`,
                })
              }
              aria-label={`Report post by ${post.authorName}`}
              title="Report post"
              className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
          {canDeletePost && (
            <button
              type="button"
              onClick={() => void handleDeletePost()}
              disabled={deletingPost}
              aria-label="Delete post"
              className="p-2 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer disabled:opacity-50"
            >
              {deletingPost ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Caption with Clickable @Mentions & Links */}
      {post.caption && (
        <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">
          {renderRichText(post.caption)}
        </p>
      )}

      {/* Media Frame */}
      {isCollagePost && (
        <CommunityPhotoCollage
          photos={photoUrls}
          layout={post.collageLayout}
          caption={post.caption}
          authorName={post.authorName}
        />
      )}

      {!isCollagePost && post.mediaType === 'image' && safeMedia && safeAudio && (
        <CommunityPhotoMusicStage
          imageUrl={safeMedia}
          audioUrl={safeAudio}
          audioTitle={post.audioTitle}
          stageLabel={getPostKind(post) === 'reel' ? 'Reel' : 'Photo + Music'}
          alt={post.caption ? post.caption.slice(0, 80) : `Photo by ${post.authorName}`}
          onOpenDaylife={
            getPostKind(post) === 'daylife' && onOpenDaylife
              ? () => onOpenDaylife(post.id)
              : undefined
          }
        />
      )}

      {!isCollagePost && post.mediaType === 'image' && safeMedia && !safeAudio && (
        <div className="p-1.5 rounded-2xl bg-white/80 dark:bg-white/[0.04] ring-1 ring-black/8 dark:ring-white/10">
          <button
            type="button"
            onClick={() => setSingleLightboxOpen(true)}
            aria-label={`View full photo by ${post.authorName}`}
            className="relative flex items-center justify-center w-full overflow-hidden rounded-xl bg-slate-950 cursor-pointer"
          >
            <img
              src={safeMedia}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-30 scale-110 pointer-events-none"
            />
            <img
              src={safeMedia}
              alt={post.caption ? post.caption.slice(0, 80) : `Photo by ${post.authorName}`}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="relative z-[1] w-full h-auto max-h-[520px] object-contain"
            />
          </button>
        </div>
      )}

      {post.mediaType === 'video' && safeMedia && (
        <CommunityVideoPlayer src={safeMedia} autoPlayOnScroll />
      )}

      {(isCollagePost || !(post.mediaType === 'image' && safeMedia)) && safeAudio && (
        <InlineSongPlayer src={safeAudio} title={post.audioTitle} />
      )}

      {singleLightboxOpen && safeMedia && !isCollagePost && (
        <CommunityPhotoLightbox
          photos={[safeMedia]}
          initialIndex={0}
          caption={post.caption}
          authorName={post.authorName}
          onClose={() => setSingleLightboxOpen(false)}
        />
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-200/70 dark:border-white/8">
        <button
          type="button"
          onClick={() => void handleToggleLike()}
          disabled={likeBusy}
          aria-pressed={likedByMe}
          aria-label={likedByMe ? 'Unlike post' : 'Like post'}
          className={`inline-flex items-center gap-1.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
            likedByMe
              ? 'text-rose-500'
              : 'text-slate-600 dark:text-slate-300 hover:text-rose-500'
          }`}
        >
          <Heart className={`w-4 h-4 ${likedByMe ? 'fill-current' : ''}`} />
          <span className="font-mono-num">{formatCompactSocialCount(likerIds.size)}</span>
          <span>{likedByMe ? 'Liked' : 'Like'}</span>
        </button>

        <button
          type="button"
          onClick={() => setCommentsOpen((prev) => !prev)}
          aria-expanded={commentsOpen}
          className={`inline-flex items-center gap-1.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
            commentsOpen
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400'
          }`}
        >
          <MessageCircle className="w-4 h-4" />
          <span className="font-mono-num">{formatCompactSocialCount(effectiveCommentCount)}</span>
          <span>{commentsOpen ? 'Hide comments' : 'Comments'}</span>
        </button>

        <div ref={spreadMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setSpreadMenuOpen((prev) => !prev)}
            disabled={spreading}
            aria-expanded={spreadMenuOpen}
            aria-label="Spread post"
            className="inline-flex items-center gap-1.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer disabled:opacity-50"
          >
            {spreading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Repeat2 className="w-4 h-4" />
            )}
            <span>Spread</span>
          </button>

          {spreadMenuOpen && (
            <div
              role="menu"
              className="absolute left-0 bottom-full mb-2 w-48 rounded-xl bl-card shadow-xl ring-1 ring-black/10 dark:ring-white/15 py-1 z-20"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleSpreadToBoard()}
                className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
              >
                <Repeat2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Spread to my board</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleCopyPostText()}
                className="w-full px-3.5 py-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-2 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-sky-500" />
                <span>Copy post text</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Comments Section */}
      {commentsOpen && (
        <div
          data-testid={`comments-panel-${post.id}`}
          className="space-y-3 pt-2.5 border-t border-slate-200/60 dark:border-white/8"
        >
          {commentsLoading ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-500" />
              <span>Loading comments…</span>
            </div>
          ) : commentsError ? (
            <div className="flex items-center justify-between gap-2 rounded-xl bl-card-inset px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
              <span>{commentsError}</span>
              <button
                type="button"
                onClick={() => setCommentsRetryKey((k) => k + 1)}
                className="inline-flex items-center gap-1 font-semibold hover:underline cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            </div>
          ) : comments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No comments yet. Start the conversation below or @mention a friend!
            </p>
          ) : (
            <ul className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {comments.map((comment) => {
                const canDelete = comment.ownerId === myProfile.uid || isMine;
                return (
                  <li key={comment.id} className="flex items-start gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenProfile?.(comment.ownerId, {
                          uid: comment.ownerId,
                          ownerId: comment.ownerId,
                          displayName: comment.authorName,
                          username: comment.authorUsername || '',
                          photoUrl: comment.authorPhotoUrl,
                          avatarPreset: comment.authorPreset,
                          createdAtMs: comment.createdAtMs,
                          updatedAtMs: comment.createdAtMs,
                        })
                      }
                      aria-label={`View ${comment.authorName}'s board`}
                      className="mt-0.5 shrink-0 rounded-full cursor-pointer"
                    >
                      <UserAvatar
                        photoUrl={comment.authorPhotoUrl}
                        displayName={comment.authorName}
                        avatarPreset={comment.authorPreset}
                        size="xs"
                      />
                    </button>
                    <div className="flex-1 min-w-0 bl-card-inset rounded-xl px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenProfile?.(comment.ownerId, {
                                uid: comment.ownerId,
                                ownerId: comment.ownerId,
                                displayName: comment.authorName,
                                username: comment.authorUsername || '',
                                photoUrl: comment.authorPhotoUrl,
                                avatarPreset: comment.authorPreset,
                                createdAtMs: comment.createdAtMs,
                                updatedAtMs: comment.createdAtMs,
                              })
                            }
                            className="text-xs font-semibold text-slate-900 dark:text-slate-100 hover:underline truncate cursor-pointer text-left"
                          >
                            {comment.authorName}
                          </button>
                          {verifiedBadges?.has(comment.ownerId) && (
                            <VerifiedBadge badge={verifiedBadges.get(comment.ownerId)} size="xs" />
                          )}
                          {comment.replyToName && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 truncate">
                              <CornerDownRight className="w-2.5 h-2.5 shrink-0" />
                              <span>{comment.replyToName}</span>
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-slate-400">
                            {formatRelativeSocialTime(comment.createdAtMs)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStartReply(comment)}
                            className="text-[11px] font-semibold text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                          >
                            Reply
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteComment(comment.id)}
                              aria-label={`Delete comment by ${comment.authorName}`}
                              className="text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-200 mt-1 break-words whitespace-pre-wrap leading-relaxed">
                        {renderRichText(comment.text)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {replyTo && (
            <div className="flex items-center justify-between gap-2 px-3 py-1 rounded-lg bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300">
              <span className="inline-flex items-center gap-1 truncate">
                <CornerDownRight className="w-3 h-3 shrink-0" />
                <span>
                  Replying to <strong>{replyTo.name}</strong>
                </span>
              </span>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                aria-label="Cancel reply"
                className="p-0.5 hover:text-rose-500 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <form onSubmit={(e) => void handleAddComment(e)} className="flex items-center gap-2">
            <CommunityMentionInput
              inputRef={commentInputRef}
              value={commentText}
              onChange={setCommentText}
              allProfiles={allProfiles}
              verifiedBadges={verifiedBadges}
              myUid={myProfile.uid}
              followingIds={followingIds}
              followerIds={followerIds}
              maxLength={SOCIAL_LIMITS.commentMax}
              placeholder="Write a comment or @mention someone…"
              ariaLabel="Write a comment"
              dropdownPosition="top"
              className="w-full min-w-0 px-3 py-2 text-xs sm:text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <button
              type="submit"
              disabled={!commentText.trim() || commentBusy}
              aria-label="Send comment"
              className="bl-accent-btn inline-flex items-center justify-center px-3 py-2 rounded-xl text-white text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
            >
              {commentBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </form>
        </div>
      )}
    </article>
  );
};
