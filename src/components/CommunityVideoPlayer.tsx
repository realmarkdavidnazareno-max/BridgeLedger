import React, { useEffect, useId, useRef, useState } from 'react';
import { Download, ExternalLink, Film, RotateCcw } from 'lucide-react';
import {
  buildVideoRetrySrc,
  classifyVideoPlaybackError,
  getYouTubeEmbedUrl,
  isLocalSocialMediaUrl,
  isSafeHttpsUrl,
} from '../utils/social';
import { mediaCoordinator } from '../utils/mediaCoordinator';

interface CommunityVideoPlayerProps {
  src: string;
  className?: string;
  compact?: boolean;
  autoPlayOnScroll?: boolean;
}

export const CommunityVideoPlayer: React.FC<CommunityVideoPlayerProps> = ({
  src,
  className = 'w-full max-h-[480px] object-contain bg-black',
  compact = false,
  autoPlayOnScroll = false,
}) => {
  const playerId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const programmaticPauseRef = useRef(false);
  const userPausedRef = useRef(false);

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [autoRecoveryStep, setAutoRecoveryStep] = useState(0);
  const [cacheBustToken, setCacheBustToken] = useState<number>(0);
  const [headStatus, setHeadStatus] = useState<number | null>(null);
  const [mediaErrorCode, setMediaErrorCode] = useState<number | null>(null);
  const activeSrcRef = useRef(src);
  activeSrcRef.current = src;

  useEffect(() => {
    setFailed(false);
    setAutoRecoveryStep(0);
    setCacheBustToken(0);
    setHeadStatus(null);
    setMediaErrorCode(null);
    userPausedRef.current = false;
  }, [src]);

  // Register with global media coordinator so starting another video/song pauses this one
  useEffect(() => {
    const unregister = mediaCoordinator.register(playerId, () => {
      const video = videoRef.current;
      if (video && !video.paused) {
        programmaticPauseRef.current = true;
        video.pause();
      }
    });
    return unregister;
  }, [playerId]);

  // Scroll visibility observer: pause when scrolled away; auto-play next scrolled-into video
  useEffect(() => {
    const container = containerRef.current;
    if (!container || failed || getYouTubeEmbedUrl(src)) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const video = videoRef.current;
        if (!entry || !video) return;

        if (!entry.isIntersecting || entry.intersectionRatio < 0.3) {
          if (!video.paused) {
            programmaticPauseRef.current = true;
            video.pause();
          }
          if (entry.intersectionRatio < 0.15) {
            userPausedRef.current = false;
          }
          return;
        }

        if (
          autoPlayOnScroll &&
          entry.intersectionRatio >= 0.65 &&
          !userPausedRef.current &&
          video.paused
        ) {
          mediaCoordinator.notifyStarted(playerId);
          void video.play().catch(() => {
            // Browsers often block unmuted scroll-autoplay; fallback to muted autoplay seamlessly
            if (!video.muted) {
              video.muted = true;
              void video.play().catch(() => {
                // Keep paused if browser still blocks playback
              });
            }
          });
        }
      },
      { threshold: [0.15, 0.3, 0.65] }
    );

    observer.observe(container);
    return () => {
      observer.disconnect();
    };
  }, [src, failed, attempt, autoPlayOnScroll, playerId]);

  const youtubeEmbed = getYouTubeEmbedUrl(src);
  if (youtubeEmbed) {
    return (
      <div className="isolate p-1.5 rounded-2xl bg-white/80 dark:bg-white/[0.04] ring-1 ring-black/8 dark:ring-white/10">
        <div className="overflow-hidden rounded-xl bg-black aspect-video">
          <iframe
            src={youtubeEmbed}
            title="Embedded video"
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
      </div>
    );
  }

  const cleanSrc = (src || '').trim();
  const isExternal = isSafeHttpsUrl(cleanSrc);
  const isLocal = isLocalSocialMediaUrl(cleanSrc);
  const resolvedSrc = buildVideoRetrySrc(cleanSrc, autoRecoveryStep, cacheBustToken);
  const diagnosis = classifyVideoPlaybackError({ src: cleanSrc, headStatus, mediaErrorCode });

  if (failed) {
    return (
      <div className="isolate p-1.5 rounded-2xl bg-white/80 dark:bg-white/[0.04] ring-1 ring-black/8 dark:ring-white/10">
        <div
          className={`rounded-xl bg-slate-900/95 text-slate-200 flex flex-col items-center justify-center text-center gap-2.5 ${
            compact ? 'px-4 py-8' : 'px-6 py-12'
          }`}
        >
          <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-slate-300">
            <Film className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1 max-w-sm">
            <p className="text-xs sm:text-sm font-semibold text-white">
              {diagnosis.title}
            </p>
            <p className="text-[11px] leading-relaxed text-slate-400">
              {diagnosis.reason === 'missing'
                ? 'This clip was stored on temporary server memory that cleared when the server restarted. To keep videos permanently, enable Firebase Storage or share a permanent HTTPS/YouTube link.'
                : diagnosis.detail}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
            {diagnosis.canRetry && (
              <button
                type="button"
                onClick={() => {
                  setFailed(false);
                  setHeadStatus(null);
                  setMediaErrorCode(null);
                  setAutoRecoveryStep(2);
                  setCacheBustToken(Date.now());
                  setAttempt((prev) => prev + 1);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            )}
            {isLocal && diagnosis.reason !== 'missing' && (
              <a
                href={cleanSrc}
                download
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}
            {isExternal && (
              <a
                href={cleanSrc}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-200 text-xs font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open link</span>
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="community-video-player"
      className="isolate p-1.5 rounded-2xl bg-white/80 dark:bg-white/[0.04] ring-1 ring-black/8 dark:ring-white/10"
    >
      <div className="overflow-hidden rounded-xl bg-black">
        <video
          ref={videoRef}
          key={`${resolvedSrc}-${attempt}`}
          src={resolvedSrc}
          controls
          playsInline
          preload={autoRecoveryStep > 0 ? 'auto' : 'metadata'}
          onPlay={() => {
            userPausedRef.current = false;
            mediaCoordinator.notifyStarted(playerId);
          }}
          onPause={() => {
            if (programmaticPauseRef.current) {
              programmaticPauseRef.current = false;
              return;
            }
            userPausedRef.current = true;
          }}
          onError={(e) => {
            const errCode = e.currentTarget.error?.code ?? null;
            if (errCode !== null) {
              setMediaErrorCode(errCode);
            }
            if (isLocal && autoRecoveryStep === 0) {
              const targetAtError = cleanSrc;
              void fetch(cleanSrc, {
                method: 'GET',
                headers: { Range: 'bytes=0-1' },
                cache: 'no-store',
              })
                .then((resp) => {
                  void resp.body?.cancel?.().catch(() => {});
                  if (activeSrcRef.current.trim() !== targetAtError) return;
                  if (resp.status === 404 || resp.status === 410) {
                    setHeadStatus(resp.status);
                    setFailed(true);
                    return;
                  }
                  setHeadStatus(resp.status);
                  setAutoRecoveryStep(1);
                  setAttempt((prev) => prev + 1);
                })
                .catch(() => {
                  if (activeSrcRef.current.trim() !== targetAtError) return;
                  setAutoRecoveryStep(1);
                  setAttempt((prev) => prev + 1);
                });
              return;
            }
            if (autoRecoveryStep < 2) {
              setAutoRecoveryStep((prev) => prev + 1);
              setCacheBustToken(Date.now());
              setAttempt((prev) => prev + 1);
              return;
            }
            setFailed(true);
          }}
          className={className}
        />
      </div>
    </div>
  );
};
