import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Heart,
  Loader2,
  Music,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { SocialPost, SocialProfile, VerifiedBadge as VerifiedBadgeRecord } from '../types';
import { spreadSocialPost, subscribePostLikes, togglePostLike } from '../lib/socialStore';
import {
  buildVideoRetrySrc,
  classifyVideoPlaybackError,
  formatAudioTime,
  formatDaylifeRemainingTime,
  formatRelativeSocialTime,
  getNextDaylifeIndex,
  getYouTubeEmbedUrl,
  isLocalSocialMediaUrl,
  isSafeAudioUrl,
  isSafeMediaUrl,
} from '../utils/social';
import { mediaCoordinator } from '../utils/mediaCoordinator';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';

interface CommunityDaylifeViewerProps {
  open: boolean;
  items: SocialPost[];
  initialPostId: string | null;
  myProfile: SocialProfile;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  onClose: () => void;
  onOpenProfile?: (targetUid: string, fallback?: SocialProfile) => void;
  onToast: (message: string) => void;
}

export const CommunityDaylifeViewer: React.FC<CommunityDaylifeViewerProps> = ({
  open,
  items,
  initialPostId,
  myProfile,
  verifiedBadges,
  onClose,
  onOpenProfile,
  onToast,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaError, setMediaError] = useState(false);
  const [videoRetryStep, setVideoRetryStep] = useState(0);
  const [videoCacheBust, setVideoCacheBust] = useState(0);
  const [videoAttempt, setVideoAttempt] = useState(0);
  const [videoHeadStatus, setVideoHeadStatus] = useState<number | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [likerIds, setLikerIds] = useState<Set<string>>(() => new Set());
  const [likeBusy, setLikeBusy] = useState(false);
  const [spreading, setSpreading] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [open]);

  // Sync starting slide whenever viewer opens or initialPostId changes
  useEffect(() => {
    if (!open || items.length === 0) return;
    if (initialPostId) {
      const idx = items.findIndex((item) => item.id === initialPostId);
      setActiveIndex(idx >= 0 ? idx : 0);
    } else {
      setActiveIndex(0);
    }
  }, [open, initialPostId, items]);

  // Keep activeIndex valid if items shrink while open
  useEffect(() => {
    if (items.length > 0 && activeIndex >= items.length) {
      setActiveIndex(items.length - 1);
    }
  }, [items.length, activeIndex]);

  const activeItem = open && items.length > 0 ? items[activeIndex] ?? items[0] : null;
  const activePostId = activeItem?.id ?? '';

  // Subscribe to likes for the active Daylife slide
  useEffect(() => {
    if (!open || !activePostId) {
      setLikerIds(new Set());
      return;
    }
    const unsub = subscribePostLikes(activePostId, (nextLikes) => {
      setLikerIds(nextLikes);
    });
    return unsub;
  }, [open, activePostId]);

  // Reset playback state and start media cleanly when slide changes or viewer closes
  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
    setMediaError(false);
    setVideoRetryStep(0);
    setVideoCacheBust(0);
    setVideoAttempt(0);
    setVideoHeadStatus(null);
    setAutoplayBlocked(false);

    if (!open || !activeItem) {
      audioRef.current?.pause();
      videoRef.current?.pause();
      return;
    }

    mediaCoordinator.pauseAll();
    setPlaying(true);

    const tryAutoplay = async () => {
      if (activeItem.mediaType === 'image' && audioRef.current) {
        audioRef.current.currentTime = 0;
        audioRef.current.muted = muted;
        try {
          await audioRef.current.play();
          setPlaying(true);
          setAutoplayBlocked(false);
        } catch {
          setPlaying(false);
          setAutoplayBlocked(true);
        }
      } else if (
        activeItem.mediaType === 'video' &&
        !getYouTubeEmbedUrl(activeItem.mediaUrl) &&
        videoRef.current
      ) {
        videoRef.current.currentTime = 0;
        videoRef.current.muted = muted;
        try {
          await videoRef.current.play();
          setPlaying(true);
          setAutoplayBlocked(false);
        } catch {
          // Try muted autoplay fallback if browser blocks unmuted video playback
          try {
            videoRef.current.muted = true;
            setMuted(true);
            await videoRef.current.play();
            setPlaying(true);
            setAutoplayBlocked(false);
          } catch {
            setPlaying(false);
            setAutoplayBlocked(true);
          }
        }
      }
    };

    const timer = window.setTimeout(() => {
      void tryAutoplay();
    }, 40);

    return () => {
      window.clearTimeout(timer);
      audioRef.current?.pause();
      videoRef.current?.pause();
    };
  }, [open, activeItem?.id]);

  const goBy = useCallback(
    (delta: number) => {
      setActiveIndex((prev) => getNextDaylifeIndex(prev, delta, items.length));
    },
    [items.length]
  );

  const togglePlay = useCallback(() => {
    if (!activeItem || mediaError) return;
    const mediaEl =
      activeItem.mediaType === 'image' ? audioRef.current : videoRef.current;
    if (!mediaEl) return;
    if (mediaEl.paused) {
      setAutoplayBlocked(false);
      void mediaEl.play().catch(() => {
        setPlaying(false);
      });
    } else {
      mediaEl.pause();
    }
  }, [activeItem, mediaError]);

  const toggleMute = useCallback(() => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (audioRef.current) audioRef.current.muted = nextMuted;
    if (videoRef.current) videoRef.current.muted = nextMuted;
  }, [muted]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        goBy(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        goBy(1);
      } else if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, goBy, togglePlay]);

  if (!open || !activeItem) return null;

  const safeMedia = isSafeMediaUrl(activeItem.mediaUrl, activeItem.mediaType)
    ? activeItem.mediaUrl
    : '';
  const safeAudio =
    activeItem.audioUrl && isSafeAudioUrl(activeItem.audioUrl)
      ? activeItem.audioUrl
      : '';
  const youtubeEmbed =
    activeItem.mediaType === 'video' ? getYouTubeEmbedUrl(safeMedia) : null;
  const likedByMe = likerIds.has(myProfile.uid);
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const progressPct =
    safeDuration > 0 ? Math.min(100, Math.max(0, (currentTime / safeDuration) * 100)) : 0;
  const hasPrev = activeIndex > 0;
  const hasNext = activeIndex < items.length - 1;
  const authorSlides = items.filter((item) => item.ownerId === activeItem.ownerId);
  const authorSlideIdx = authorSlides.findIndex((item) => item.id === activeItem.id);

  const handleEndedAdvance = () => {
    if (hasNext) {
      goBy(1);
    } else {
      setPlaying(false);
      setCurrentTime(0);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    if (!Number.isFinite(next)) return;
    const mediaEl =
      activeItem.mediaType === 'image' ? audioRef.current : videoRef.current;
    if (mediaEl) {
      mediaEl.currentTime = next;
    }
    setCurrentTime(next);
  };

  const handleToggleLike = async () => {
    if (likeBusy) return;
    setLikeBusy(true);
    try {
      await togglePostLike(activeItem.id, myProfile.uid, likedByMe);
    } catch {
      onToast('Could not update like.');
    } finally {
      setLikeBusy(false);
    }
  };

  const handleSpread = async () => {
    if (spreading) return;
    setSpreading(true);
    try {
      await spreadSocialPost(myProfile, activeItem);
      onToast('Spread to your board!');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not spread.');
    } finally {
      setSpreading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Daylife viewer"
      data-testid="daylife-viewer"
      className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center sm:p-4"
      onClick={onClose}
    >
      {/* Desktop Previous Button */}
      {hasPrev && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goBy(-1);
          }}
          aria-label="Previous Daylife"
          className="hidden sm:flex items-center justify-center w-11 h-11 rounded-full bg-white/12 hover:bg-white/24 text-white mr-4 transition-colors cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-6 h-6" />
        </button>
      )}

      {/* Centered 9:16 Reels/MyDay Daylife Frame */}
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          const t = e.touches[0];
          if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          const t = e.changedTouches[0];
          if (!start || !t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
            goBy(dx < 0 ? 1 : -1);
          } else if (Math.abs(dy) > 64 && Math.abs(dy) > Math.abs(dx)) {
            goBy(dy < 0 ? 1 : -1);
          }
        }}
        className="relative w-full h-[100dvh] sm:h-auto sm:aspect-[9/16] sm:max-h-[88vh] sm:max-w-[430px] sm:rounded-2xl overflow-hidden bg-slate-950 shadow-2xl ring-1 ring-white/15 flex flex-col justify-between select-none"
      >
        {/* Visual Media Layer */}
        {activeItem.mediaType === 'image' && safeMedia && (
          <>
            <img
              src={safeMedia}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-45 pointer-events-none"
            />
            <img
              src={safeMedia}
              alt={activeItem.caption || `Daylife by ${activeItem.authorName}`}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none"
            />
            {safeAudio && (
              <audio
                key={activeItem.id}
                ref={audioRef}
                src={safeAudio}
                muted={muted}
                preload="auto"
                onPlay={() => {
                  setPlaying(true);
                  setAutoplayBlocked(false);
                }}
                onPause={() => setPlaying(false)}
                onEnded={handleEndedAdvance}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) setDuration(d);
                  setMediaError(false);
                }}
                onError={() => {
                  setPlaying(false);
                  setMediaError(true);
                }}
              />
            )}
          </>
        )}

        {activeItem.mediaType === 'video' && safeMedia && youtubeEmbed && (
          <iframe
            src={`${youtubeEmbed}?autoplay=1`}
            title={activeItem.caption || `Daylife by ${activeItem.authorName}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="absolute inset-0 w-full h-full border-0 bg-black"
          />
        )}

        {activeItem.mediaType === 'video' && safeMedia && !youtubeEmbed && !mediaError && (
          <video
            key={`${activeItem.id}-${videoRetryStep}-${videoAttempt}`}
            ref={videoRef}
            src={buildVideoRetrySrc(safeMedia, videoRetryStep, videoCacheBust)}
            muted={muted}
            playsInline
            preload="auto"
            onPlay={() => {
              setPlaying(true);
              setAutoplayBlocked(false);
            }}
            onPause={() => setPlaying(false)}
            onEnded={handleEndedAdvance}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
              setMediaError(false);
            }}
            onError={() => {
              if (isLocalSocialMediaUrl(safeMedia) && videoRetryStep === 0) {
                const currentPostId = activeItem.id;
                void fetch(safeMedia, { method: 'HEAD', cache: 'no-store' })
                  .then((resp) => {
                    if (activePostId !== currentPostId) return;
                    if (resp.status === 404 || resp.status === 410) {
                      setVideoHeadStatus(resp.status);
                      setPlaying(false);
                      setMediaError(true);
                      return;
                    }
                    setVideoHeadStatus(resp.status);
                    setVideoRetryStep(1);
                    setVideoAttempt((prev) => prev + 1);
                  })
                  .catch(() => {
                    if (activePostId !== currentPostId) return;
                    setVideoRetryStep(1);
                    setVideoAttempt((prev) => prev + 1);
                  });
                return;
              }
              if (videoRetryStep < 2) {
                setVideoRetryStep((prev) => prev + 1);
                setVideoCacheBust(Date.now());
                setVideoAttempt((prev) => prev + 1);
                return;
              }
              setPlaying(false);
              setMediaError(true);
            }}
            className="absolute inset-0 w-full h-full object-contain bg-black"
          />
        )}

        {/* Tap Center Play/Pause Backdrop */}
        {!youtubeEmbed && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'Pause Daylife' : 'Play Daylife'}
            className="absolute inset-0 z-10 flex items-center justify-center cursor-pointer focus:outline-none"
          >
            {(!playing || autoplayBlocked) && !mediaError && (
              <span className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-md text-white ring-1 ring-white/25 shadow-xl flex items-center justify-center">
                <Play className="w-7 h-7 fill-current ml-0.5" />
              </span>
            )}
          </button>
        )}

        {/* Video/Audio Error Recovery Overlay */}
        {mediaError && (() => {
          const diagnosis = classifyVideoPlaybackError({
            src: safeMedia || safeAudio,
            headStatus: videoHeadStatus,
          });
          return (
            <div className="absolute inset-0 z-15 bg-slate-950/90 flex flex-col items-center justify-center text-center px-6 gap-2.5">
              <span className="w-11 h-11 rounded-full bg-white/10 text-slate-200 flex items-center justify-center">
                <Film className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="space-y-1 max-w-xs">
                <p className="text-sm font-semibold text-white">{diagnosis.title}</p>
                <p className="text-[11px] leading-relaxed text-slate-400">{diagnosis.detail}</p>
              </div>
              {diagnosis.canRetry && (
                <button
                  type="button"
                  onClick={() => {
                    setMediaError(false);
                    setVideoHeadStatus(null);
                    setVideoRetryStep(2);
                    setVideoCacheBust(Date.now());
                    setVideoAttempt((prev) => prev + 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          );
        })()}

        {/* Top Progress Bars + Author Header */}
        <div className="relative z-20 bg-gradient-to-b from-black/80 via-black/40 to-transparent pt-3 px-3 pb-8 space-y-2.5">
          {/* Segmented Daylife Progress Strip */}
          <div className="flex items-center gap-1" aria-label="Daylife progress">
            {items.map((slide, idx) => {
              const width =
                idx < activeIndex ? '100%' : idx === activeIndex ? `${progressPct}%` : '0%';
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Jump to Daylife ${idx + 1} of ${items.length}`}
                  className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden cursor-pointer"
                >
                  <div
                    className="h-full bg-white transition-[width] duration-150"
                    style={{ width }}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProfile?.(activeItem.ownerId, {
                  uid: activeItem.ownerId,
                  ownerId: activeItem.ownerId,
                  displayName: activeItem.authorName,
                  username: activeItem.authorUsername,
                  photoUrl: activeItem.authorPhotoUrl,
                  avatarPreset: activeItem.authorPreset,
                  createdAtMs: activeItem.createdAtMs,
                  updatedAtMs: activeItem.updatedAtMs,
                });
              }}
              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
            >
              <UserAvatar
                photoUrl={activeItem.authorPhotoUrl}
                displayName={activeItem.authorName}
                avatarPreset={activeItem.authorPreset}
                size="sm"
                className="ring-2 ring-amber-400/80 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-bold text-white truncate">
                    {activeItem.authorName}
                  </span>
                  {verifiedBadges?.has(activeItem.ownerId) && (
                    <VerifiedBadge badge={verifiedBadges.get(activeItem.ownerId)} size="xs" />
                  )}
                  <span className="text-[10px] font-semibold text-amber-300 shrink-0">
                    · Daylife{authorSlides.length > 1 && authorSlideIdx >= 0 ? ` ${authorSlideIdx + 1}/${authorSlides.length}` : ''}
                  </span>
                </div>
                <p className="text-[11px] text-white/75 truncate">
                  {activeItem.authorUsername ? `@${activeItem.authorUsername}` : 'Member'} ·{' '}
                  {formatRelativeSocialTime(activeItem.createdAtMs, nowMs)} ·{' '}
                  <span className="text-amber-300 font-semibold">
                    {formatDaylifeRemainingTime(activeItem, nowMs)}
                  </span>
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {hasPrev && (
                <button
                  type="button"
                  onClick={() => goBy(-1)}
                  aria-label="Previous Daylife"
                  className="sm:hidden w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {hasNext && (
                <button
                  type="button"
                  onClick={() => goBy(1)}
                  aria-label="Next Daylife"
                  className="sm:hidden w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Daylife viewer"
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Overlay: Caption, Music Bar & Vertical Action Rail */}
        <div className="relative z-20 bg-gradient-to-t from-black/92 via-black/55 to-transparent pt-12 pb-4 px-3.5 space-y-2.5">
          <div className="flex items-end justify-between gap-3">
            <div className="flex-1 min-w-0 space-y-1.5">
              {activeItem.caption && (
                <p className="text-xs sm:text-sm text-white leading-snug line-clamp-3 drop-shadow-xs">
                  {activeItem.caption}
                </p>
              )}
              {(safeAudio || activeItem.mediaType === 'video') && (
                <div className="flex items-center gap-2 text-xs text-white/90 min-w-0">
                  {safeAudio ? (
                    <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
                      {[0, 120, 240].map((delay) => (
                        <span
                          key={delay}
                          className="w-[2.5px] h-full rounded-full bg-amber-400 daylife-eq-bar motion-reduce:animate-none"
                          style={{
                            animationDelay: `${delay}ms`,
                            animationPlayState: playing ? 'running' : 'paused',
                          }}
                        />
                      ))}
                    </span>
                  ) : (
                    <Music className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate font-semibold">
                    {activeItem.audioTitle?.trim() ||
                      (activeItem.mediaType === 'video' ? 'Original video audio' : 'Daylife Music')}
                  </span>
                </div>
              )}
            </div>

            {/* Right Action Rail */}
            <div className="flex flex-col items-center gap-2.5 shrink-0">
              {!youtubeEmbed && (
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? 'Pause playback' : 'Play playback'}
                  className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white flex items-center justify-center cursor-pointer"
                >
                  {playing ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
              )}

              {!youtubeEmbed && (
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? 'Unmute Daylife' : 'Mute Daylife'}
                  className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white flex items-center justify-center cursor-pointer"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleToggleLike()}
                disabled={likeBusy}
                aria-pressed={likedByMe}
                aria-label={likedByMe ? 'Unlike Daylife' : 'Like Daylife'}
                className="flex flex-col items-center gap-0.5 cursor-pointer disabled:opacity-60"
              >
                <span
                  className={`w-10 h-10 rounded-full flex items-center justify-center backdrop-blur-xs transition-colors ${
                    likedByMe
                      ? 'bg-rose-500 text-white'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${likedByMe ? 'fill-current' : ''}`} />
                </span>
                <span className="text-[10px] font-bold font-mono-num text-white/90">
                  {likerIds.size}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleSpread()}
                disabled={spreading}
                aria-label="Spread Daylife to my board"
                className="flex flex-col items-center gap-0.5 cursor-pointer disabled:opacity-60"
              >
                <span className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white flex items-center justify-center">
                  {spreading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Repeat2 className="w-4 h-4" />
                  )}
                </span>
                <span className="text-[10px] font-semibold text-white/85">Spread</span>
              </button>
            </div>
          </div>

          {!youtubeEmbed && (
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={0}
                max={safeDuration || 1}
                step={0.1}
                value={safeDuration > 0 ? Math.min(currentTime, safeDuration) : 0}
                onChange={handleSeek}
                disabled={mediaError || safeDuration <= 0}
                aria-label="Seek Daylife playback"
                className="flex-1 h-1 rounded-full accent-amber-400 cursor-pointer disabled:opacity-40"
              />
              <span className="text-[10px] font-mono-num text-white/80 shrink-0">
                {mediaError
                  ? 'Unavailable'
                  : `${formatAudioTime(currentTime)} / ${safeDuration > 0 ? formatAudioTime(safeDuration) : '--:--'}`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Desktop Next Button */}
      {hasNext && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            goBy(1);
          }}
          aria-label="Next Daylife"
          className="hidden sm:flex items-center justify-center w-11 h-11 rounded-full bg-white/12 hover:bg-white/24 text-white ml-4 transition-colors cursor-pointer shrink-0"
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      )}
    </div>
  );
};
