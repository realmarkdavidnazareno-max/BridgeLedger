import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { TabId } from '../types';
import {
  TUTORIAL_STEPS,
  getNextTutorialIndex,
  getTutorialProgressPercent,
  type TutorialStep,
} from '../utils/appTutorial';
import {
  DEFAULT_FREE_VOICE_ID,
  base64ToBlobUrl,
  cleanTextForSpeech,
  computeSyncedRevealLength,
  detectSpeechLocale,
  getCachedVoiceUrl,
  getSharedTtsAudio,
  setCachedVoiceUrl,
  unlockSharedAudio,
} from '../utils/assistantVoice';
import { DeveyAvatar, type DeveyMood } from './DeveyAvatar';

interface AppTutorialModalProps {
  open: boolean;
  onClose: (completed: boolean) => void;
  onNavigateTab: (tab: TabId) => void;
  initialStepIndex?: number;
  assistantName?: string;
  autoSpeak?: boolean;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
  radius: number;
}

const ACCENT_GLOW: Record<TutorialStep['accent'], { ring: string; glow: string }> = {
  sky: { ring: 'rgba(56, 189, 248, 0.96)', glow: 'rgba(56, 189, 248, 0.42)' },
  emerald: { ring: 'rgba(52, 211, 153, 0.96)', glow: 'rgba(52, 211, 153, 0.42)' },
  amber: { ring: 'rgba(251, 191, 36, 0.96)', glow: 'rgba(251, 191, 36, 0.42)' },
  rose: { ring: 'rgba(251, 113, 133, 0.96)', glow: 'rgba(251, 113, 133, 0.42)' },
  violet: { ring: 'rgba(167, 139, 250, 0.96)', glow: 'rgba(167, 139, 250, 0.42)' },
  indigo: { ring: 'rgba(129, 140, 248, 0.96)', glow: 'rgba(129, 140, 248, 0.42)' },
};

const ACCENT_BTN_CLASS: Record<TutorialStep['accent'], string> = {
  sky: 'bg-sky-600 hover:bg-sky-500 text-white',
  emerald: 'bg-emerald-600 hover:bg-emerald-500 text-white',
  amber: 'bg-amber-600 hover:bg-amber-500 text-white',
  rose: 'bg-rose-600 hover:bg-rose-500 text-white',
  violet: 'bg-violet-600 hover:bg-violet-500 text-white',
  indigo: 'bg-indigo-600 hover:bg-indigo-500 text-white',
};

const ACCENT_BAR_CLASS: Record<TutorialStep['accent'], string> = {
  sky: 'bg-sky-500',
  emerald: 'bg-emerald-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
  violet: 'bg-violet-500',
  indigo: 'bg-indigo-500',
};

const ACCENT_TEXT_CLASS: Record<TutorialStep['accent'], string> = {
  sky: 'text-sky-600 dark:text-sky-300',
  emerald: 'text-emerald-600 dark:text-emerald-300',
  amber: 'text-amber-600 dark:text-amber-300',
  rose: 'text-rose-600 dark:text-rose-300',
  violet: 'text-violet-600 dark:text-violet-300',
  indigo: 'text-indigo-600 dark:text-indigo-300',
};

function isElementVisibleInViewport(el: HTMLElement, requireOnScreen = true): boolean {
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }
  const rect = el.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return false;
  if (!requireOnScreen) return true;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Ignore off-screen mobile drawer elements (e.g. -translate-x-full sidebar)
  return rect.right > 8 && rect.left < vw - 8 && rect.bottom > 8 && rect.top < vh - 8;
}

function findFirstVisibleElement(selectors: string[]): HTMLElement | null {
  for (const sel of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(sel);
    for (const el of nodes) {
      if (isElementVisibleInViewport(el, true)) return el;
    }
  }
  // Fallback for vertically scrolled elements (still never pick horizontally off-screen drawers)
  const vw = window.innerWidth;
  for (const sel of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(sel);
    for (const el of nodes) {
      if (!isElementVisibleInViewport(el, false)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > 8 && r.left < vw - 8) return el;
    }
  }
  return null;
}

function findAllVisibleElements(selectors?: string[]): HTMLElement[] {
  if (!selectors || selectors.length === 0) return [];
  const results: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();
  for (const sel of selectors) {
    const nodes = document.querySelectorAll<HTMLElement>(sel);
    for (const el of nodes) {
      if (seen.has(el)) continue;
      // Secondary pulsing rings must strictly be visible inside the current viewport
      if (!isElementVisibleInViewport(el, true)) continue;
      seen.add(el);
      results.push(el);
    }
  }
  return results;
}

function rectsOverlap(a: SpotlightRect, b: SpotlightRect, margin = 4): boolean {
  return !(
    a.left + a.width + margin < b.left ||
    b.left + b.width + margin < a.left ||
    a.top + a.height + margin < b.top ||
    b.top + b.height + margin < a.top
  );
}

function measureRect(el: HTMLElement, pad = 4): SpotlightRect {
  const r = el.getBoundingClientRect();
  const cs = window.getComputedStyle(el);
  const rawRadius = parseFloat(cs.borderTopLeftRadius || cs.borderRadius || '12');
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(2, Math.round((r.left - pad) * 10) / 10);
  const top = Math.max(2, Math.round((r.top - pad) * 10) / 10);
  const right = Math.min(vw - 2, Math.round((r.right + pad) * 10) / 10);
  const bottom = Math.min(vh - 2, Math.round((r.bottom + pad) * 10) / 10);
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);

  const isPill =
    Number.isFinite(rawRadius) &&
    rawRadius >= Math.min(r.width, r.height) / 2 - 2;
  const targetRadius = isPill
    ? Math.min(width, height) / 2
    : Number.isFinite(rawRadius)
      ? Math.max(4, rawRadius + pad)
      : 12;
  const safeRadius = Math.min(targetRadius, Math.min(width, height) / 2);

  return {
    top,
    left,
    width,
    height,
    radius: safeRadius,
  };
}

function roundedRectSubpath(r: SpotlightRect): string {
  const cr = Math.max(0, Math.min(r.radius, r.width / 2, r.height / 2));
  const x = r.left;
  const y = r.top;
  const w = r.width;
  const h = r.height;
  return `M${(x + cr).toFixed(1)},${y.toFixed(1)}H${(x + w - cr).toFixed(1)}A${cr.toFixed(1)},${cr.toFixed(1)} 0 0 1 ${(x + w).toFixed(1)},${(y + cr).toFixed(1)}V${(y + h - cr).toFixed(1)}A${cr.toFixed(1)},${cr.toFixed(1)} 0 0 1 ${(x + w - cr).toFixed(1)},${(y + h).toFixed(1)}H${(x + cr).toFixed(1)}A${cr.toFixed(1)},${cr.toFixed(1)} 0 0 1 ${x.toFixed(1)},${(y + h - cr).toFixed(1)}V${(y + cr).toFixed(1)}A${cr.toFixed(1)},${cr.toFixed(1)} 0 0 1 ${(x + cr).toFixed(1)},${y.toFixed(1)}Z`;
}

function buildCutoutPath(
  vw: number,
  vh: number,
  primary: SpotlightRect | null,
  secondaries: SpotlightRect[]
): string {
  let d = `M0,0H${vw}V${vh}H0Z`;
  if (primary && primary.width > 0 && primary.height > 0) {
    d += roundedRectSubpath(primary);
  }
  for (const s of secondaries) {
    if (s.width > 0 && s.height > 0) {
      d += roundedRectSubpath(s);
    }
  }
  return d;
}

function rectCloseEnough(a: SpotlightRect, b: SpotlightRect): boolean {
  return (
    Math.abs(a.top - b.top) < 0.6 &&
    Math.abs(a.left - b.left) < 0.6 &&
    Math.abs(a.width - b.width) < 0.6 &&
    Math.abs(a.height - b.height) < 0.6 &&
    Math.abs(a.radius - b.radius) < 0.6
  );
}

function sameRectList(a: SpotlightRect[], b: SpotlightRect[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (!rectCloseEnough(a[i], b[i])) return false;
  }
  return true;
}

function lerpRect(a: SpotlightRect, b: SpotlightRect, t: number): SpotlightRect {
  return {
    top: a.top + (b.top - a.top) * t,
    left: a.left + (b.left - a.left) * t,
    width: a.width + (b.width - a.width) * t,
    height: a.height + (b.height - a.height) * t,
    radius: a.radius + (b.radius - a.radius) * t,
  };
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const AppTutorialModal: React.FC<AppTutorialModalProps> = ({
  open,
  onClose,
  onNavigateTab,
  initialStepIndex = 0,
  assistantName = 'Devey',
  autoSpeak = true,
}) => {
  const [stepIndex, setStepIndex] = useState(initialStepIndex);
  const [anchorRect, setAnchorRect] = useState<SpotlightRect | null>(null);
  const [secondaryRects, setSecondaryRects] = useState<SpotlightRect[]>([]);
  const [showStepsDrawer, setShowStepsDrawer] = useState(false);
  const [showMoreInfo, setShowMoreInfo] = useState(false);
  const [tappedGlow, setTappedGlow] = useState(false);
  const [voiceOn, setVoiceOn] = useState(autoSpeak);
  const [voicePhase, setVoicePhase] = useState<'idle' | 'loading' | 'speaking' | 'done'>('idle');
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [autoDemo, setAutoDemo] = useState(true);
  const [playNonce, setPlayNonce] = useState(0);
  const [viewport, setViewport] = useState({ w: 1024, h: 768 });
  const [cardHeight, setCardHeight] = useState(248);

  // Direct DOM refs — zero React re-renders during spotlight glide OR audio caption highlight!
  const cutoutPathRef = useRef<SVGPathElement | null>(null);
  const haloRef = useRef<HTMLDivElement | null>(null);
  const ringBtnRef = useRef<HTMLButtonElement | null>(null);
  const spokenSpanRef = useRef<HTMLSpanElement | null>(null);
  const restSpanRef = useRef<HTMLSpanElement | null>(null);
  const demoProgressRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const navigatedStepRef = useRef<string | null>(null);
  const scrolledStepRef = useRef<string | null>(null);
  const targetRectRef = useRef<SpotlightRect | null>(null);
  const currentRectRef = useRef<SpotlightRect | null>(null);
  const secondaryRectsRef = useRef<SpotlightRect[]>([]);
  const viewportRef = useRef({ w: 1024, h: 768 });
  const lastFrameTimeRef = useRef<number>(0);
  const lerpRafRef = useRef<number | null>(null);
  const swipeStartXRef = useRef<number | null>(null);

  // Devey's real Charon TTS engine (shared unlocked <audio> + cross-reopen cache to save daily quota)
  const inflightFetchRef = useRef<Map<string, Promise<{ url: string | null; rateLimited: boolean }>>>(new Map());
  const syncTimerRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const lastRevealLenRef = useRef<number>(-1);
  const speakSeqRef = useRef(0);
  const autoDemoRef = useRef(true);
  autoDemoRef.current = autoDemo;

  const displayName =
    assistantName.trim() && assistantName.trim() !== 'BudgetLedger AI'
      ? assistantName.trim()
      : 'Devey';

  const step = TUTORIAL_STEPS[stepIndex] ?? TUTORIAL_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;
  const progressPct = getTutorialProgressPercent(stepIndex);

  /** Updates spoken/upcoming karaoke highlight directly in DOM — zero React renders while audio plays! */
  const setCaptionHighlight = useCallback((line: string, revealLen: number) => {
    const safeLen = Math.max(0, Math.min(line.length, revealLen));
    if (lastRevealLenRef.current === safeLen) return;
    lastRevealLenRef.current = safeLen;
    if (spokenSpanRef.current) {
      spokenSpanRef.current.textContent = line.slice(0, safeLen);
    }
    if (restSpanRef.current) {
      restSpanRef.current.textContent = line.slice(safeLen);
    }
  }, []);

  /** Writes spotlight cutout path + ring transform straight to DOM at 60fps. */
  const applyRectToDom = useCallback((rect: SpotlightRect | null) => {
    const pathEl = cutoutPathRef.current;
    const haloEl = haloRef.current;
    const ringEl = ringBtnRef.current;
    const { w, h } = viewportRef.current;

    if (pathEl) {
      pathEl.setAttribute('d', buildCutoutPath(w, h, rect, secondaryRectsRef.current));
    }

    if (!rect) {
      if (haloEl) haloEl.style.opacity = '0';
      if (ringEl) ringEl.style.opacity = '0';
      return;
    }

    if (haloEl) {
      haloEl.style.opacity = '';
      haloEl.style.transform = `translate3d(${rect.left.toFixed(1)}px, ${rect.top.toFixed(1)}px, 0)`;
      haloEl.style.width = `${rect.width.toFixed(1)}px`;
      haloEl.style.height = `${rect.height.toFixed(1)}px`;
      haloEl.style.borderRadius = `${rect.radius.toFixed(1)}px`;
    }
    if (ringEl) {
      ringEl.style.opacity = '1';
      ringEl.style.transform = `translate3d(${rect.left.toFixed(1)}px, ${rect.top.toFixed(1)}px, 0)`;
      ringEl.style.width = `${rect.width.toFixed(1)}px`;
      ringEl.style.height = `${rect.height.toFixed(1)}px`;
      ringEl.style.borderRadius = `${rect.radius.toFixed(1)}px`;
    }
  }, []);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (demoProgressRef.current) {
      demoProgressRef.current.style.transition = 'none';
      demoProgressRef.current.style.transform = 'scaleX(0)';
    }
  }, []);

  const stopSyncTimer = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearInterval(syncTimerRef.current);
      syncTimerRef.current = null;
    }
  }, []);

  const stopVoice = useCallback(() => {
    speakSeqRef.current += 1;
    stopSyncTimer();
    clearAutoAdvance();
    try {
      const el = getSharedTtsAudio();
      el.onplaying = null;
      el.onplay = null;
      el.onended = null;
      el.onerror = null;
      el.pause();
    } catch {
      // Ignore
    }
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // Ignore
    }
    setVoicePhase('idle');
  }, [clearAutoAdvance, stopSyncTimer]);

  const scheduleAutoAdvance = useCallback(
    (delayMs: number, animateSweep = false, line = '') => {
      clearAutoAdvance();
      if (!autoDemoRef.current || stepIndex >= TUTORIAL_STEPS.length - 1) return;

      if (demoProgressRef.current) {
        demoProgressRef.current.style.transition = 'none';
        demoProgressRef.current.style.transform = 'scaleX(0)';
        void demoProgressRef.current.offsetWidth;
        demoProgressRef.current.style.transition = `transform ${delayMs}ms linear`;
        demoProgressRef.current.style.transform = 'scaleX(1)';
      }

      if (animateSweep && line) {
        stopSyncTimer();
        const startedAt = performance.now();
        lastRevealLenRef.current = -1;
        setCaptionHighlight(line, computeSyncedRevealLength(line, 0.08));
        syncTimerRef.current = window.setInterval(() => {
          const pct = Math.min(1, (performance.now() - startedAt) / Math.max(1200, delayMs - 300));
          setCaptionHighlight(line, computeSyncedRevealLength(line, Math.max(0.08, pct)));
          if (pct >= 1) stopSyncTimer();
        }, 120);
      }

      autoAdvanceTimerRef.current = window.setTimeout(() => {
        autoAdvanceTimerRef.current = null;
        if (!autoDemoRef.current) return;
        setStepIndex((prev) => getNextTutorialIndex(prev, 1));
      }, delayMs);
    },
    [clearAutoAdvance, setCaptionHighlight, stepIndex, stopSyncTimer]
  );

  /** Fetches free unlimited gentle neural TTS audio (Andrew) with cross-reopen caching. */
  const fetchStepAudioUrl = useCallback(
    (stepId: string, rawText: string): Promise<{ url: string | null }> => {
      const cacheKey = `tour:${DEFAULT_FREE_VOICE_ID}:${stepId}`;
      const cached = getCachedVoiceUrl(cacheKey);
      if (cached) return Promise.resolve({ url: cached });

      const existing = inflightFetchRef.current.get(cacheKey);
      if (existing) return existing;

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return Promise.resolve({ url: null });
      }

      const cleaned = cleanTextForSpeech(rawText);
      if (!cleaned) return Promise.resolve({ url: null });

      const promise = (async (): Promise<{ url: string | null; rateLimited: boolean }> => {
        try {
          const detectedLocale = detectSpeechLocale(cleaned, 'auto');
          const voiceId = detectedLocale === 'fil-PH' ? 'angelo' : DEFAULT_FREE_VOICE_ID;
          const res = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: cleaned, lang: detectedLocale, voiceId }),
          });
          if (!res.ok) return { url: null, rateLimited: false };
          const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
          if (!data.audioBase64) return { url: null, rateLimited: false };
          const url = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/mpeg');
          setCachedVoiceUrl(cacheKey, url);
          return { url, rateLimited: false };
        } catch {
          return { url: null, rateLimited: false };
        } finally {
          inflightFetchRef.current.delete(cacheKey);
        }
      })();

      inflightFetchRef.current.set(cacheKey, promise);
      return promise;
    },
    []
  );

  const playDeveyLine = useCallback(
    (targetStep: TutorialStep) => {
      stopVoice();
      const seq = speakSeqRef.current;
      const line = targetStep.deveyLine;
      if (!line) return;

      lastRevealLenRef.current = -1;
      setCaptionHighlight(line, line.length);

      const startAudioPlayback = (url: string): Promise<boolean> =>
        new Promise((resolve) => {
          if (speakSeqRef.current !== seq) {
            resolve(true);
            return;
          }
          try {
            stopSyncTimer();
            const audio = getSharedTtsAudio();
            audio.onplaying = null;
            audio.onplay = null;
            audio.onended = null;
            audio.onerror = null;
            audio.pause();
            audio.muted = false;

            // Avoid calling currentTime = 0 right after assigning a brand-new src (prevents InvalidStateError).
            if (audio.src === url) {
              try {
                audio.currentTime = 0;
              } catch {
                // Ignore if metadata isn't ready yet
              }
            } else {
              audio.src = url;
            }

            const startProgressPoll = () => {
              stopSyncTimer();
              syncTimerRef.current = window.setInterval(() => {
                if (speakSeqRef.current !== seq) {
                  stopSyncTimer();
                  return;
                }
                const player = getSharedTtsAudio();
                if (player.paused || player.ended) return;
                const dur = player.duration;
                if (Number.isFinite(dur) && dur > 0) {
                  const progress = Math.min(1, Math.max(0, player.currentTime / dur));
                  setCaptionHighlight(line, computeSyncedRevealLength(line, Math.max(0.06, progress)));
                }
              }, 100);
            };

            audio.onplaying = () => {
              if (speakSeqRef.current !== seq) return;
              setVoiceNotice(null);
              setVoicePhase('speaking');
              clearAutoAdvance();
              setCaptionHighlight(line, computeSyncedRevealLength(line, 0.08));
              startProgressPoll();
            };
            audio.onplay = () => {
              if (speakSeqRef.current !== seq) return;
              setVoicePhase('speaking');
            };
            audio.onended = () => {
              stopSyncTimer();
              if (speakSeqRef.current !== seq) return;
              setCaptionHighlight(line, line.length);
              setVoicePhase('done');
              scheduleAutoAdvance(750);
              resolve(true);
            };
            audio.onerror = () => {
              stopSyncTimer();
              resolve(false);
            };

            void audio.play().catch(() => {
              stopSyncTimer();
              resolve(false);
            });
          } catch {
            stopSyncTimer();
            resolve(false);
          }
        });

      const cached = getCachedVoiceUrl(`tour:${DEFAULT_FREE_VOICE_ID}:${targetStep.id}`);
      if (cached) {
        setVoiceNotice(null);
        void startAudioPlayback(cached).then((ok) => {
          if (!ok && speakSeqRef.current === seq) {
            setVoicePhase('done');
            setVoiceNotice('Tap Replay to enable voice.');
            scheduleAutoAdvance(3600, true, line);
          }
        });
        return;
      }

      setVoicePhase('loading');
      setVoiceNotice(null);
      void (async () => {
        const result = await fetchStepAudioUrl(targetStep.id, line);
        if (speakSeqRef.current !== seq) return;

        if (result.url) {
          const played = await startAudioPlayback(result.url);
          if (!played && speakSeqRef.current === seq) {
            setVoicePhase('done');
            setVoiceNotice('Tap Replay to enable voice.');
            scheduleAutoAdvance(3600, true, line);
          }
          return;
        }

        setVoicePhase('done');
        setVoiceNotice('Voice is temporarily unavailable — playing silent demo.');
        scheduleAutoAdvance(3600, true, line);
      })();
    },
    [
      clearAutoAdvance,
      fetchStepAudioUrl,
      scheduleAutoAdvance,
      setCaptionHighlight,
      stopSyncTimer,
      stopVoice,
    ]
  );

  // Reset cleanly on open and immediately kick off quick Auto-Demo
  useEffect(() => {
    if (open) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      viewportRef.current = { w: vw, h: vh };
      setViewport({ w: vw, h: vh });
      setStepIndex(initialStepIndex);
      setVoiceOn(autoSpeak);
      setVoiceNotice(null);
      setAutoDemo(true);
      setShowStepsDrawer(false);
      setShowMoreInfo(false);
      setTappedGlow(false);
      navigatedStepRef.current = null;
      scrolledStepRef.current = null;
      currentRectRef.current = null;
      targetRectRef.current = null;
      secondaryRectsRef.current = [];
    } else {
      stopVoice();
    }
  }, [open, initialStepIndex, autoSpeak, stopVoice]);

  // Cleanup active playback/timers on unmount (keep cached voice Blob URLs alive across reopens!)
  useEffect(() => {
    return () => {
      stopVoice();
      if (lerpRafRef.current !== null) window.cancelAnimationFrame(lerpRafRef.current);
    };
  }, [stopVoice]);

  // Navigate to the real app screen once per step
  useEffect(() => {
    if (!open) return;
    if (navigatedStepRef.current === step.id) return;
    navigatedStepRef.current = step.id;
    if (step.focusTab) {
      onNavigateTab(step.focusTab);
    }
    setTappedGlow(false);
    setShowMoreInfo(false);
    scrolledStepRef.current = null;
  }, [open, step.id, step.focusTab, onNavigateTab]);

  // Play free gentle neural voice (and prefetch the very next step for seamless Auto-Demo transitions!)
  useEffect(() => {
    if (!open) return;
    lastRevealLenRef.current = -1;
    setCaptionHighlight(step.deveyLine, step.deveyLine.length);

    if (!voiceOn) {
      stopVoice();
      setVoiceNotice(null);
      if (autoDemo) {
        scheduleAutoAdvance(3600, true, step.deveyLine);
      }
      return;
    }

    playDeveyLine(step);

    const nextStep = TUTORIAL_STEPS[stepIndex + 1];
    const prefetchTimer = nextStep
      ? window.setTimeout(
          () => void fetchStepAudioUrl(nextStep.id, nextStep.deveyLine),
          250
        )
      : null;

    return () => {
      if (prefetchTimer !== null) window.clearTimeout(prefetchTimer);
      stopVoice();
    };
  }, [
    open,
    voiceOn,
    autoDemo,
    step,
    stepIndex,
    playNonce,
    playDeveyLine,
    fetchStepAudioUrl,
    scheduleAutoAdvance,
    setCaptionHighlight,
    stopVoice,
  ]);

  // Measure actual card height cleanly on step or drawer changes
  useEffect(() => {
    if (!open || !cardRef.current) return;
    const h = Math.round(cardRef.current.getBoundingClientRect().height);
    if (h > 80 && h !== cardHeight) setCardHeight(h);
  }, [open, step.id, showMoreInfo, showStepsDrawer, tappedGlow, viewport.w, cardHeight]);

  // Frame-rate-independent smooth lerp straight to DOM (zero React re-renders per frame!)
  const startLerpLoop = useCallback(() => {
    if (lerpRafRef.current !== null) return;
    lastFrameTimeRef.current = performance.now();
    const reduced = prefersReducedMotion();

    const tick = (now: number) => {
      const target = targetRectRef.current;
      const cur = currentRectRef.current;
      if (!target) {
        lerpRafRef.current = null;
        return;
      }
      const dt = Math.min(64, Math.max(8, now - lastFrameTimeRef.current));
      lastFrameTimeRef.current = now;
      const alpha = reduced ? 1 : 1 - Math.exp(-dt * 0.018);

      if (!cur || reduced || rectCloseEnough(cur, target)) {
        currentRectRef.current = target;
        applyRectToDom(target);
        lerpRafRef.current = null;
        return;
      }

      const next = lerpRect(cur, target, alpha);
      currentRectRef.current = next;
      applyRectToDom(next);
      lerpRafRef.current = window.requestAnimationFrame(tick);
    };

    lerpRafRef.current = window.requestAnimationFrame(tick);
  }, [applyRectToDom]);

  const syncTargets = useCallback(
    (allowScroll: boolean) => {
      if (!open) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (viewportRef.current.w !== vw || viewportRef.current.h !== vh) {
        viewportRef.current = { w: vw, h: vh };
        setViewport({ w: vw, h: vh });
      }

      const primaryEl = findFirstVisibleElement(step.targetSelectors);
      const nextRect = primaryEl ? measureRect(primaryEl, vw < 640 ? 3 : 4) : null;
      const validPrimary = nextRect && nextRect.width >= 16 && nextRect.height >= 16 ? nextRect : null;

      const secEls = findAllVisibleElements(step.secondarySelectors).filter(
        (el) => el !== primaryEl
      );
      const nextSec = secEls
        .slice(0, 2)
        .map((el) => measureRect(el, 3))
        .filter(
          (r) =>
            r.width >= 16 &&
            r.height >= 16 &&
            (!validPrimary || !rectsOverlap(r, validPrimary, 4))
        );
      if (!sameRectList(secondaryRectsRef.current, nextSec)) {
        secondaryRectsRef.current = nextSec;
        setSecondaryRects(nextSec);
      }

      if (primaryEl && validPrimary) {
        if (allowScroll && scrolledStepRef.current !== step.id) {
          scrolledStepRef.current = step.id;
          const r = primaryEl.getBoundingClientRect();
          const isMobile = vw < 640;
          const lowerSafe = isMobile ? vh * 0.56 : vh - 110;
          const upperSafe = isMobile ? 64 : 68;
          if (r.top < upperSafe || r.bottom > lowerSafe) {
            primaryEl.scrollIntoView({
              behavior: prefersReducedMotion() ? 'auto' : 'smooth',
              block: isMobile ? 'start' : 'center',
            });
          }
        }
        targetRectRef.current = validPrimary;
        if (!currentRectRef.current) {
          currentRectRef.current = validPrimary;
          applyRectToDom(validPrimary);
          setAnchorRect(validPrimary);
        } else {
          startLerpLoop();
          setAnchorRect((prev) => (prev && rectCloseEnough(prev, validPrimary) ? prev : validPrimary));
        }
      } else {
        targetRectRef.current = null;
        applyRectToDom(null);
      }
    },
    [open, step.id, step.targetSelectors, step.secondarySelectors, applyRectToDom, startLerpLoop]
  );

  // Lock spotlight tightly & re-sync across tab slide animations, ResizeObserver, and mobile visualViewport
  useEffect(() => {
    if (!open) return;
    const mountRaf = window.requestAnimationFrame(() => syncTargets(true));
    const settleTimers = [
      window.setTimeout(() => syncTargets(false), 80),
      window.setTimeout(() => syncTargets(false), 180),
      window.setTimeout(() => syncTargets(false), 320),
      window.setTimeout(() => syncTargets(false), 520),
      window.setTimeout(() => syncTargets(false), 780),
    ];

    let scrollRaf: number | null = null;
    const onViewportChange = () => {
      if (scrollRaf !== null) return;
      scrollRaf = window.requestAnimationFrame(() => {
        scrollRaf = null;
        syncTargets(false);
      });
    };
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, { passive: true, capture: true });

    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    if (vv) {
      vv.addEventListener('resize', onViewportChange);
      vv.addEventListener('scroll', onViewportChange);
    }

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onViewportChange);
      ro.observe(document.documentElement);
      const targetEl = findFirstVisibleElement(step.targetSelectors);
      if (targetEl) ro.observe(targetEl);
    }

    return () => {
      window.cancelAnimationFrame(mountRaf);
      settleTimers.forEach((t) => window.clearTimeout(t));
      if (scrollRaf !== null) window.cancelAnimationFrame(scrollRaf);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      if (vv) {
        vv.removeEventListener('resize', onViewportChange);
        vv.removeEventListener('scroll', onViewportChange);
      }
      if (ro) ro.disconnect();
    };
  }, [open, step.id, step.targetSelectors, syncTargets]);

  // Keyboard shortcuts
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        stopVoice();
        onClose(false);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        unlockSharedAudio();
        setAutoDemo(false);
        setStepIndex((prev) => getNextTutorialIndex(prev, 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        unlockSharedAudio();
        setAutoDemo(false);
        setStepIndex((prev) => getNextTutorialIndex(prev, -1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, stopVoice]);

  // Rock-steady bottom dock on phones (only moves up if target sits under the bottom card)
  const bubbleTransform = useMemo(() => {
    const isMobile = viewport.w < 640;
    const margin = isMobile ? 12 : 16;
    const activeRect = anchorRect;
    const cardW = isMobile ? viewport.w - margin * 2 : Math.min(410, viewport.w - margin * 2);
    const estH = Math.max(200, Math.min(cardHeight, viewport.h - margin * 2));

    if (!activeRect || isMobile) {
      const targetBlockedByBottomDock =
        Boolean(activeRect) &&
        activeRect!.top + activeRect!.height > viewport.h - estH - 18 &&
        activeRect!.top > estH + 24;
      return {
        x: margin,
        y: targetBlockedByBottomDock ? margin + 4 : Math.max(margin, viewport.h - estH - margin),
        width: cardW,
        mode: 'dock' as const,
        arrowSide: targetBlockedByBottomDock ? ('bottom' as const) : ('top' as const),
      };
    }

    const spaceBelow = viewport.h - (activeRect.top + activeRect.height);
    const spaceAbove = activeRect.top;
    const spaceRight = viewport.w - (activeRect.left + activeRect.width);
    const spaceLeft = activeRect.left;

    if (activeRect.height > 200 && spaceRight >= cardW + 28) {
      return {
        x: activeRect.left + activeRect.width + 20,
        y: Math.min(
          Math.max(margin, activeRect.top + activeRect.height * 0.2),
          viewport.h - estH - margin
        ),
        width: cardW,
        mode: 'float' as const,
        arrowSide: 'left' as const,
      };
    }
    if (activeRect.height > 200 && spaceLeft >= cardW + 28) {
      return {
        x: Math.max(margin, activeRect.left - cardW - 20),
        y: Math.min(
          Math.max(margin, activeRect.top + activeRect.height * 0.2),
          viewport.h - estH - margin
        ),
        width: cardW,
        mode: 'float' as const,
        arrowSide: 'right' as const,
      };
    }

    const placeBelow = spaceBelow >= estH + 20 || spaceBelow >= spaceAbove;
    const desiredX = activeRect.left + activeRect.width / 2 - cardW / 2;
    const x = Math.min(Math.max(margin, desiredX), viewport.w - cardW - margin);
    const y = placeBelow
      ? Math.min(activeRect.top + activeRect.height + 18, viewport.h - estH - margin)
      : Math.max(margin, activeRect.top - estH - 18);

    return {
      x,
      y,
      width: cardW,
      mode: 'float' as const,
      arrowSide: placeBelow ? ('top' as const) : ('bottom' as const),
    };
  }, [anchorRect, viewport.w, viewport.h, cardHeight]);

  if (!open) return null;

  const glow = ACCENT_GLOW[step.accent];
  const avatarMood: DeveyMood = tappedGlow
    ? 'happy'
    : voicePhase === 'speaking'
      ? 'speaking'
      : voicePhase === 'loading'
        ? 'thinking'
        : step.deveyMood;

  const handleCloseTour = (completed: boolean) => {
    stopVoice();
    onClose(completed);
  };

  const handleGoStep = (nextIdx: number) => {
    unlockSharedAudio();
    clearAutoAdvance();
    setAutoDemo(false);
    setStepIndex(nextIdx);
  };

  const handleTryTarget = () => {
    stopVoice();
    onClose(true);
    if (step.targetTab) {
      onNavigateTab(step.targetTab);
    }
  };

  const handleGlowingTap = () => {
    unlockSharedAudio();
    clearAutoAdvance();
    setAutoDemo(false);
    setTappedGlow(true);
    if (step.targetTab === 'community') {
      handleTryTarget();
    }
  };

  const handleToggleAutoDemo = () => {
    unlockSharedAudio();
    setAutoDemo((prev) => {
      const next = !prev;
      if (!next) {
        clearAutoAdvance();
      } else if (isLast) {
        setStepIndex(0);
      }
      return next;
    });
  };

  const handleToggleVoice = () => {
    unlockSharedAudio();
    setVoiceOn((prev) => {
      const next = !prev;
      if (!next) {
        stopVoice();
        setVoiceNotice(null);
      }
      return next;
    });
  };

  const handleReplayVoice = () => {
    unlockSharedAudio();
    setVoiceOn(true);
    setVoiceNotice(null);
    setPlayNonce((n) => n + 1);
  };

  const handleCardTouchStart = (e: React.TouchEvent) => {
    swipeStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleCardTouchEnd = (e: React.TouchEvent) => {
    const startX = swipeStartXRef.current;
    swipeStartXRef.current = null;
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX;
    if (typeof endX !== 'number') return;
    const dx = endX - startX;
    if (Math.abs(dx) < 55) return;
    if (dx < 0 && !isLast) handleGoStep(getNextTutorialIndex(stepIndex, 1));
    if (dx > 0 && !isFirst) handleGoStep(getNextTutorialIndex(stepIndex, -1));
  };

  return (
    <div
      className="fixed inset-0 z-50 bl-tour-backdrop-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="devey-tour-title"
    >
      {/* Click-guard blocking stray clicks outside the glowing target */}
      <div
        className="fixed inset-0 pointer-events-auto"
        onClick={() => unlockSharedAudio()}
        aria-hidden="true"
      />

      {/* Ultra-fast even-odd SVG path cutout sized 1:1 with exact viewport pixels */}
      <svg
        className="fixed top-0 left-0 pointer-events-none"
        width={viewport.w}
        height={viewport.h}
        viewBox={`0 0 ${viewport.w} ${viewport.h}`}
        style={{ width: `${viewport.w}px`, height: `${viewport.h}px` }}
        aria-hidden="true"
      >
        <path
          ref={cutoutPathRef}
          d={buildCutoutPath(viewport.w, viewport.h, currentRectRef.current, secondaryRects)}
          fill="rgba(2, 6, 23, 0.70)"
          fillRule="evenodd"
        />
      </svg>

      {/* Pixel-aligned primary glow halo & clickable ring (identical coordinates, zero offset drift) */}
      <div
        ref={haloRef}
        aria-hidden="true"
        className="fixed top-0 left-0 box-border pointer-events-none bl-tour-halo"
        style={{
          opacity: anchorRect ? undefined : 0,
          boxShadow: `0 0 0 2px ${glow.ring}, 0 0 18px 2px ${glow.glow}`,
        }}
      />
      <button
        ref={ringBtnRef}
        type="button"
        onClick={handleGlowingTap}
        aria-label={`Highlighted area: ${step.spotLabel}`}
        className="fixed top-0 left-0 box-border cursor-pointer pointer-events-auto bg-transparent focus:outline-none"
        style={{
          opacity: anchorRect ? 1 : 0,
          border: `2px solid ${glow.ring}`,
        }}
      />

      {/* Secondary Nav Glow Rings (e.g., matching sidebar / bottom-bar tab) */}
      {secondaryRects.map((rect, idx) => (
        <div
          key={`${step.id}-sec-${idx}`}
          aria-hidden="true"
          className="fixed top-0 left-0 pointer-events-none bl-tour-halo"
          style={{
            transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
            width: rect.width,
            height: rect.height,
            borderRadius: rect.radius,
            border: `2px solid ${glow.ring}`,
            boxShadow: `0 0 12px 2px ${glow.glow}`,
          }}
        />
      ))}

      {/* Persistent Gliding Devey Coachmark Card (supports thumb swipe left/right on phone!) */}
      <div
        ref={cardRef}
        onTouchStart={handleCardTouchStart}
        onTouchEnd={handleCardTouchEnd}
        className="fixed top-0 left-0 z-10 bl-tour-card-glide touch-manipulation"
        style={{
          transform: `translate3d(${bubbleTransform.x}px, ${bubbleTransform.y}px, 0)`,
          width: bubbleTransform.width,
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        {/* Subtle directional arrow on tablet/desktop */}
        {bubbleTransform.mode === 'float' && (
          <span
            aria-hidden="true"
            className={`hidden sm:block absolute w-3.5 h-3.5 rotate-45 bg-white dark:bg-[#0F172A] border-slate-200 dark:border-slate-700 ${
              bubbleTransform.arrowSide === 'top'
                ? '-top-[7px] left-1/2 -translate-x-1/2 border-t border-l'
                : bubbleTransform.arrowSide === 'bottom'
                  ? '-bottom-[7px] left-1/2 -translate-x-1/2 border-b border-r'
                  : bubbleTransform.arrowSide === 'left'
                    ? '-left-[7px] top-10 border-b border-l'
                    : '-right-[7px] top-10 border-t border-r'
            }`}
          />
        )}

        <div className="relative rounded-2xl border border-slate-200 dark:border-slate-700/90 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden">
          {/* Smooth progress bar + hairline Auto-Demo countdown sweep */}
          <div className="relative h-1 w-full bg-slate-100 dark:bg-slate-800 overflow-hidden" aria-hidden="true">
            <div
              className={`h-full transition-all duration-300 ease-out ${ACCENT_BAR_CLASS[step.accent]}`}
              style={{ width: `${progressPct}%` }}
            />
            <div
              ref={demoProgressRef}
              className="absolute inset-0 origin-left bg-white/50 dark:bg-sky-300/45 pointer-events-none"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>

          <div className="p-3.5 sm:p-4 space-y-2.5 sm:space-y-3">
            {/* Devey Header Row */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <DeveyAvatar size="md" mood={avatarMood} />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums leading-snug">
                    {displayName} · {stepIndex + 1}/{TUTORIAL_STEPS.length}
                    <span aria-hidden="true" className="mx-1">·</span>
                    <span className={ACCENT_TEXT_CLASS[step.accent]}>{step.spotLabel}</span>
                  </p>
                  <h2
                    id="devey-tour-title"
                    key={`title-${step.id}`}
                    className="bl-tour-content-fade text-[15px] sm:text-base font-bold tracking-tight text-slate-900 dark:text-white leading-snug"
                  >
                    {step.title}
                  </h2>
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleAutoDemo}
                  aria-label={autoDemo ? 'Pause auto demo' : 'Play auto demo'}
                  title={autoDemo ? 'Pause auto demo' : 'Play auto demo'}
                  className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    autoDemo
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {autoDemo ? (
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleReplayVoice}
                  aria-label={`Replay ${displayName}'s voice`}
                  title={`Replay ${displayName}'s voice`}
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  aria-label={voiceOn ? `Mute ${displayName} voice` : `Turn on ${displayName} voice`}
                  title={voiceOn ? `Mute ${displayName} voice` : `Turn on ${displayName} voice`}
                  className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                    voiceOn
                      ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                      : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {voiceOn ? (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleCloseTour(false)}
                  aria-label="Exit live tour"
                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Full readable sentence with silky DOM-only karaoke word highlight synced to Devey's real voice */}
            <div
              key={`line-${step.id}`}
              className="bl-tour-content-fade text-[13px] sm:text-sm leading-relaxed min-h-[2.75rem]"
            >
              <span
                ref={spokenSpanRef}
                className="text-slate-800 dark:text-slate-100"
              >
                {step.deveyLine}
              </span>
              <span
                ref={restSpanRef}
                className="text-slate-400 dark:text-slate-500"
              />
              {tappedGlow && (
                <span className="block mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  That&apos;s the glowing control! Tap {step.actionLabel || 'Next'} below to continue.
                </span>
              )}
              {voiceNotice && (
                <span className="block mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  {voiceNotice}
                </span>
              )}
            </div>

            {/* Expandable Quick How-To Steps */}
            {showMoreInfo && (
              <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5 max-h-[30vh] overflow-y-auto">
                {step.howTo.map((line, i) => (
                  <p
                    key={line}
                    className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed"
                  >
                    <span className={`font-bold tabular-nums shrink-0 ${ACCENT_TEXT_CLASS[step.accent]}`}>
                      {i + 1}.
                    </span>
                    <span>{line}</span>
                  </p>
                ))}
              </div>
            )}

            {/* Expandable Chapter Jump Strip */}
            {showStepsDrawer && (
              <div
                role="tablist"
                aria-label="Jump to tour step"
                className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap gap-1.5"
              >
                {TUTORIAL_STEPS.map((item, idx) => {
                  const active = idx === stepIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        handleGoStep(idx);
                        setShowStepsDrawer(false);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? ACCENT_BTN_CLASS[item.accent]
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {idx + 1}. {item.shortLabel}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Secondary Utility Row */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    clearAutoAdvance();
                    setAutoDemo(false);
                    setShowMoreInfo((v) => !v);
                  }}
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1 font-medium cursor-pointer whitespace-nowrap"
                >
                  <span>{showMoreInfo ? 'Less' : 'Details'}</span>
                  {showMoreInfo ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAutoAdvance();
                    setAutoDemo(false);
                    setShowStepsDrawer((v) => !v);
                  }}
                  className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium cursor-pointer whitespace-nowrap"
                >
                  {showStepsDrawer ? 'Hide chapters' : 'Jump to step'}
                </button>
              </div>

              {step.targetTab && !isLast && (
                <button
                  type="button"
                  onClick={handleTryTarget}
                  className="text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 font-semibold cursor-pointer whitespace-nowrap"
                >
                  <span>{step.actionLabel || 'Open'}</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Primary Navigation Footer */}
            <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => handleGoStep(getNextTutorialIndex(stepIndex, -1))}
                className="min-h-[42px] sm:min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back</span>
              </button>

              <button
                type="button"
                onClick={() => handleCloseTour(true)}
                className="min-h-[42px] sm:min-h-[40px] px-2.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap"
              >
                Skip
              </button>

              {isLast ? (
                <button
                  type="button"
                  onClick={() => handleCloseTour(true)}
                  className={`min-h-[42px] sm:min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap ${ACCENT_BTN_CLASS[step.accent]}`}
                >
                  <span>Done</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleGoStep(getNextTutorialIndex(stepIndex, 1))}
                  className={`min-h-[42px] sm:min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer whitespace-nowrap ${ACCENT_BTN_CLASS[step.accent]}`}
                >
                  <span>Next</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
