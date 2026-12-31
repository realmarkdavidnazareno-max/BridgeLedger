import React, { useEffect, useId, useRef, useState } from 'react';
import { Maximize2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { formatAudioTime, SOCIAL_LIMITS } from '../utils/social';
import { isAudioUnlocked, mediaCoordinator, subscribeAudioUnlock } from '../utils/mediaCoordinator';

interface CommunityPhotoMusicStageProps {
  imageUrl: string;
  audioUrl: string;
  audioTitle?: string;
  alt: string;
  stageLabel?: string;
  compact?: boolean;
  editableTitle?: boolean;
  autoPlayOnScroll?: boolean;
  onTitleChange?: (nextTitle: string) => void;
  onOpenDaylife?: () => void;
  topRightOverlay?: React.ReactNode;
}

export const CommunityPhotoMusicStage: React.FC<CommunityPhotoMusicStageProps> = ({
  imageUrl,
  audioUrl,
  audioTitle,
  alt,
  stageLabel = 'Photo + Music',
  compact = false,
  editableTitle = false,
  autoPlayOnScroll,
  onTitleChange,
  onOpenDaylife,
  topRightOverlay,
}) => {
  const playerId = useId();
  const stageRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const programmaticPauseRef = useRef(false);
  const userPausedRef = useRef(false);
  const inViewRef = useRef(false);
  const waitingForUnlockRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState(false);

  const shouldAutoPlay = autoPlayOnScroll ?? (!compact && !editableTitle);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setError(false);
    userPausedRef.current = false;
    waitingForUnlockRef.current = false;
  }, [imageUrl, audioUrl]);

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
    if (!shouldAutoPlay || error) return;
    const node = stageRef.current;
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
            waitingForUnlockRef.current = true;
            setPlaying(false);
            if (!unsubscribeUnlock && !isAudioUnlocked()) {
              unsubscribeUnlock = subscribeAudioUnlock(() => {
                unsubscribeUnlock = null;
                waitingForUnlockRef.current = false;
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

        if (!entry.isIntersecting || entry.intersectionRatio < 0.25) {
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

        if (entry.intersectionRatio >= 0.55) {
          inViewRef.current = true;
          if (!userPausedRef.current && el.paused) {
            tryAutoPlay();
          }
        }
      },
      { threshold: [0.1, 0.25, 0.55] }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (unsubscribeUnlock) {
        unsubscribeUnlock();
        unsubscribeUnlock = null;
      }
    };
  }, [shouldAutoPlay, audioUrl, error, playerId]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || error) return;
    if (el.paused) {
      userPausedRef.current = false;
      waitingForUnlockRef.current = false;
      mediaCoordinator.notifyStarted(playerId);
      void el.play().catch((err: unknown) => {
        const name = err instanceof Error ? err.name : '';
        setPlaying(false);
        if (name !== 'NotAllowedError' && name !== 'AbortError') {
          setError(true);
        }
      });
    } else {
      userPausedRef.current = true;
      el.pause();
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const el = audioRef.current;
    if (!el) return;
    const nextMuted = !muted;
    el.muted = nextMuted;
    setMuted(nextMuted);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const next = Number(e.target.value);
    if (!el || !Number.isFinite(next)) return;
    el.currentTime = next;
    setCurrentTime(next);
  };

  const pauseBeforeExternalOpen = () => {
    const el = audioRef.current;
    if (el && !el.paused) {
      programmaticPauseRef.current = true;
      el.pause();
    }
    onOpenDaylife?.();
  };

  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const displayTitle = audioTitle?.trim() || `${stageLabel} track`;

  return (
    <div
      ref={stageRef}
      data-testid="photo-music-stage"
      data-playing={playing ? 'true' : 'false'}
      className="isolate p-1.5 rounded-2xl bg-white/80 dark:bg-white/[0.04] ring-1 ring-black/8 dark:ring-white/10"
    >
      <div className="relative isolate overflow-hidden rounded-xl bg-black select-none group">
        <audio
          ref={audioRef}
          src={audioUrl}
          loop
          muted={muted}
          playsInline
          preload={shouldAutoPlay ? 'auto' : 'metadata'}
          onPlay={() => {
            waitingForUnlockRef.current = false;
            mediaCoordinator.notifyStarted(playerId);
            setPlaying(true);
          }}
          onPause={() => {
            if (programmaticPauseRef.current) {
              programmaticPauseRef.current = false;
            }
            setPlaying(false);
          }}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
            setError(false);
          }}
          onError={() => {
            setPlaying(false);
            setError(true);
          }}
        />

        {/* Steady Full-Frame Photo Layer (no crop or zoom in/out) */}
        <div
          className={`relative w-full flex items-center justify-center bg-slate-950 overflow-hidden ${
            compact ? 'min-h-[180px] max-h-72' : 'min-h-[240px] max-h-[500px]'
          }`}
        >
          <img
            src={imageUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-35 scale-110 pointer-events-none"
          />
          <img
            src={imageUrl}
            alt={alt}
            loading={compact ? 'eager' : 'lazy'}
            className={`relative z-[1] w-full h-auto object-contain ${
              compact ? 'max-h-72' : 'max-h-[500px]'
            }`}
          />
        </div>

        {/* Full-frame Play / Pause Tap Area */}
        <button
          type="button"
          onClick={togglePlay}
          disabled={error}
          aria-label={playing ? `Pause Daylife: ${displayTitle}` : `Play Daylife: ${displayTitle}`}
          className="absolute inset-0 z-[5] w-full h-full flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
        >
          <span
            className={`w-14 h-14 rounded-full bg-black/55 backdrop-blur-md text-white ring-1 ring-white/25 shadow-xl flex items-center justify-center transition-all duration-200 ${
              playing
                ? 'opacity-0 scale-90 group-hover:opacity-100 group-hover:scale-100'
                : 'opacity-100 scale-100'
            }`}
          >
            {playing ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </span>
        </button>

        {/* Top Bar Inside Media Stage */}
        <div className="absolute top-2.5 inset-x-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 backdrop-blur-md text-white text-[11px] font-semibold ring-1 ring-white/15">
            <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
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
            <span>{stageLabel}</span>
          </span>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute Daylife audio' : 'Mute Daylife audio'}
              title={muted ? 'Unmute' : 'Mute'}
              className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md text-white ring-1 ring-white/15 flex items-center justify-center cursor-pointer transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            {onOpenDaylife && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  pauseBeforeExternalOpen();
                }}
                aria-label="Watch in Daylife viewer"
                title="Watch in Daylife"
                className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md text-white ring-1 ring-white/15 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
            {topRightOverlay}
          </div>
        </div>

        {/* Integrated Bottom Scrim & Unified Music Controls */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-10 pb-2.5 px-3 space-y-1.5"
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              disabled={error}
              aria-label={playing ? `Pause ${displayTitle}` : `Play ${displayTitle}`}
              className="w-8 h-8 rounded-full bg-white/18 hover:bg-white/28 backdrop-blur-xs text-white flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-transform disabled:opacity-50"
            >
              {playing ? (
                <Pause className="w-3.5 h-3.5 fill-current" />
              ) : (
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              )}
            </button>

            <div className="flex-1 min-w-0">
              {editableTitle && onTitleChange ? (
                <input
                  type="text"
                  value={audioTitle ?? ''}
                  onChange={(e) => onTitleChange(e.target.value)}
                  maxLength={SOCIAL_LIMITS.audioTitleMax}
                  placeholder="Song title (optional)"
                  aria-label="Song title"
                  className="w-full bg-transparent text-xs font-semibold text-white placeholder:text-white/60 focus:outline-none border-b border-white/25 focus:border-amber-400 pb-0.5"
                />
              ) : (
                <p className="text-xs font-semibold text-white truncate drop-shadow-xs">
                  {displayTitle}
                </p>
              )}
            </div>

            <span className="text-[11px] font-mono-num text-white/85 shrink-0">
              {error
                ? 'Audio unavailable'
                : `${formatAudioTime(currentTime)} / ${safeDuration > 0 ? formatAudioTime(safeDuration) : '--:--'}`}
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={safeDuration || 1}
            step={0.1}
            value={safeDuration > 0 ? Math.min(currentTime, safeDuration) : 0}
            onChange={handleSeek}
            disabled={error || safeDuration <= 0}
            aria-label="Seek Daylife track"
            className="w-full h-1 rounded-full accent-amber-400 cursor-pointer disabled:opacity-40"
          />
        </div>
      </div>
    </div>
  );
};
