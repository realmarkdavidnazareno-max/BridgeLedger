import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  Mic,
  MicOff,
  Pencil,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { AppState, ParsedAiAction } from '../types';
import { computeMonthlyMetrics, formatCurrency } from '../utils/finance';
import { parseLocalFinanceInput } from '../utils/nlpParser';
import {
  cleanTextForSpeech,
  computeSyncedRevealLength,
  DEFAULT_FREE_VOICE_ID,
  detectSpeechLocale,
  GENTLE_MALE_TTS_CONFIG,
  selectLockedVoice,
  SILENT_WAV_DATA_URI,
} from '../utils/assistantVoice';
import { DeveyAvatar, type DeveyMood } from './DeveyAvatar';
import { DeveyVoiceStage } from './DeveyVoiceStage';

function base64ToBlobUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

interface AiAssistantModalProps {
  open: boolean;
  state: AppState;
  assistantName: string;
  autoSpeak: boolean;
  onUpdateAssistantSettings: (patch: { assistantName: string; assistantAutoSpeak: boolean }) => void;
  onClose: () => void;
  onApplyAction: (action: ParsedAiAction) => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actions?: ParsedAiAction[];
  appliedIndexes?: number[];
  suggestions?: string[];
  isError?: boolean;
}

const STARTER_PROMPTS = [
  'How am I doing on my budget?',
  'Spent 185 NTD on bento lunch',
  'Sent 15000 NTD to SeaBank',
  'Remind me to pay wifi 599 NTD on the 25th',
];

const VOICE_LANGS = [
  { code: 'auto', label: 'Auto' },
  { code: 'en-US', label: 'EN' },
  { code: 'fil-PH', label: 'Filipino' },
  { code: 'ceb-PH', label: 'Bisaya' },
  { code: 'zh-TW', label: '中文' },
] as const;

interface SpeechRecognitionResultLike {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: { readonly transcript: string };
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: {
    readonly length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function nowTimeLabel(): string {
  try {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

// Character avatar is provided by DeveyAvatar

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  open,
  state,
  assistantName,
  autoSpeak,
  onUpdateAssistantSettings,
  onClose,
  onApplyAction,
}) => {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [aiLoading, setAiLoading] = useState(false);

  // Assistant renaming state
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(assistantName);

  // Voice input & speech synthesis state
  const [voiceLang, setVoiceLang] = useState<string>('auto');
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [syncReveal, setSyncReveal] = useState<{ msgId: string; length: number } | null>(null);
  const [happyPulse, setHappyPulse] = useState(false);
  const [micAnalyser, setMicAnalyser] = useState<AnalyserNode | null>(null);
  const [outputAnalyser, setOutputAnalyser] = useState<AnalyserNode | null>(null);

  const happyTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef<boolean>(false);
  const usingRecorderRef = useRef<boolean>(false);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const outputSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const voiceTranscriptRef = useRef<string>('');
  const voiceAutoSentRef = useRef<boolean>(false);
  const voiceSilenceTimerRef = useRef<number | null>(null);
  const sendMessageRef = useRef<(rawPrompt: string) => Promise<void>>(async () => {});
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const syncRafRef = useRef<number | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const lockedFallbackVoiceRef = useRef<Record<string, string>>({});
  const baseInputRef = useRef<string>('');
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const webTtsSupported = useMemo(
    () => typeof window !== 'undefined' && 'speechSynthesis' in window,
    []
  );

  const metrics = useMemo(() => computeMonthlyMetrics(state), [state]);
  const pendingBills = useMemo(
    () => state.tasks.filter((t) => !t.completed).length,
    [state.tasks]
  );

  useEffect(() => {
    setNameDraft(assistantName);
  }, [assistantName]);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new Ctor();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const stopMicMonitor = useCallback(() => {
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // Ignore disconnect errors
      }
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    setMicAnalyser(null);
  }, []);

  const startMicMonitor = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      stopMicMonitor();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const ctx = ensureAudioContext();
      if (!ctx) return;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      micSourceRef.current = source;
      setMicAnalyser(analyser);
    } catch {
      // Gracefully fall back to animated wave spectrum if mic analyser is unavailable
      setMicAnalyser(null);
    }
  }, [ensureAudioContext, stopMicMonitor]);

  const stopListening = useCallback(() => {
    if (voiceSilenceTimerRef.current !== null) {
      window.clearTimeout(voiceSilenceTimerRef.current);
      voiceSilenceTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      try {
        rec.stop();
      } catch {
        // Ignore already-stopped recognition
      }
    }
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      discardRecordingRef.current = true;
      try {
        mr.stop();
      } catch {
        // Ignore already-stopped recorder
      }
    }
    mediaRecorderRef.current = null;
    usingRecorderRef.current = false;
    stopMicMonitor();
    setIsListening(false);
  }, [stopMicMonitor]);

  const stopSyncRaf = useCallback(() => {
    if (syncRafRef.current !== null) {
      window.cancelAnimationFrame(syncRafRef.current);
      syncRafRef.current = null;
    }
  }, []);

  const ensurePlayer = useCallback((): HTMLAudioElement => {
    if (!audioRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      audioRef.current = el;
    }
    return audioRef.current;
  }, []);

  const attachOutputAnalyser = useCallback(
    (el: HTMLAudioElement) => {
      try {
        const ctx = ensureAudioContext();
        if (!ctx) return;
        if (!outputSourceRef.current) {
          const source = ctx.createMediaElementSource(el);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.7;
          source.connect(analyser);
          analyser.connect(ctx.destination);
          outputSourceRef.current = source;
          outputAnalyserRef.current = analyser;
          setOutputAnalyser(analyser);
        }
      } catch {
        // Gracefully ignore if browser restricts media-element audio graph
      }
    },
    [ensureAudioContext]
  );

  const unlockAudioForGesture = useCallback(() => {
    try {
      const el = ensurePlayer();
      attachOutputAnalyser(el);
      el.src = SILENT_WAV_DATA_URI;
      el.muted = true;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        void playPromise
          .then(() => {
            el.pause();
            el.currentTime = 0;
            el.muted = false;
          })
          .catch(() => {
            el.muted = false;
          });
      } else {
        el.muted = false;
      }
    } catch {
      // Ignore autoplay unlock errors
    }
  }, [attachOutputAnalyser, ensurePlayer]);

  const stopSpeaking = useCallback(() => {
    stopSyncRaf();
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.onplay = null;
        audioRef.current.onplaying = null;
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
    setSyncReveal(null);
  }, [stopSyncRaf]);

  const speakWithWebFallback = useCallback(
    (cleaned: string, msgId: string, opts?: { syncText?: string; onStart?: () => void }) => {
      if (!webTtsSupported || !cleaned) {
        opts?.onStart?.();
        setSpeakingMsgId(null);
        setSyncReveal(null);
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const detectedLocale = detectSpeechLocale(cleaned, voiceLang);
        const voices = window.speechSynthesis.getVoices();
        const pinnedName = lockedFallbackVoiceRef.current[detectedLocale] ?? null;
        const gentleMale = selectLockedVoice(voices, detectedLocale, pinnedName, cleaned);
        if (!gentleMale) {
          // Skip device speech rather than falling back to an unintended Indian-accent voice
          opts?.onStart?.();
          setSpeakingMsgId(null);
          setSyncReveal(null);
          return;
        }
        lockedFallbackVoiceRef.current[detectedLocale] = gentleMale.name;
        const utterance = new SpeechSynthesisUtterance(cleaned);
        utterance.voice = gentleMale;
        utterance.lang = gentleMale.lang;
        utterance.rate = GENTLE_MALE_TTS_CONFIG.fallbackRate;
        utterance.pitch = GENTLE_MALE_TTS_CONFIG.fallbackPitch;

        let started = false;
        const startGuard = window.setTimeout(() => {
          if (!started) {
            started = true;
            opts?.onStart?.();
          }
        }, 180);

        utterance.onstart = () => {
          window.clearTimeout(startGuard);
          if (!started) {
            started = true;
            opts?.onStart?.();
          }
          setSpeakingMsgId(msgId);
          if (opts?.syncText) {
            setSyncReveal({ msgId, length: computeSyncedRevealLength(opts.syncText, 0.08) });
          }
        };
        if (opts?.syncText) {
          const fullText = opts.syncText;
          utterance.onboundary = (evt) => {
            if (typeof evt.charIndex === 'number' && evt.charIndex >= 0) {
              const approxProgress = Math.min(1, (evt.charIndex + (evt.charLength || 4)) / Math.max(1, cleaned.length));
              setSyncReveal({ msgId, length: computeSyncedRevealLength(fullText, approxProgress) });
            }
          };
        }
        const finish = () => {
          window.clearTimeout(startGuard);
          if (!started) {
            started = true;
            opts?.onStart?.();
          }
          setSpeakingMsgId(null);
          setSyncReveal(null);
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        window.speechSynthesis.speak(utterance);
      } catch {
        opts?.onStart?.();
        setSpeakingMsgId(null);
        setSyncReveal(null);
      }
    },
    [webTtsSupported, voiceLang]
  );

  const playAudioUrl = useCallback(
    (
      url: string,
      msgId: string,
      opts?: { syncText?: string; onStart?: () => void }
    ): Promise<boolean> => {
      return new Promise((resolve) => {
        try {
          stopSyncRaf();
          const audio = ensurePlayer();
          audio.pause();
          audio.muted = false;
          audio.src = url;
          audio.currentTime = 0;

          let revealed = false;
          const revealOnce = () => {
            if (!revealed) {
              revealed = true;
              opts?.onStart?.();
            }
          };

          const startProgressLoop = () => {
            if (!opts?.syncText) return;
            const fullText = opts.syncText;
            const tick = () => {
              if (!audioRef.current || audioRef.current.paused || audioRef.current.ended) {
                return;
              }
              const dur = audioRef.current.duration;
              if (Number.isFinite(dur) && dur > 0) {
                const progress = Math.min(1, Math.max(0, audioRef.current.currentTime / dur));
                setSyncReveal({
                  msgId,
                  length: computeSyncedRevealLength(fullText, Math.max(0.06, progress)),
                });
              }
              syncRafRef.current = window.requestAnimationFrame(tick);
            };
            syncRafRef.current = window.requestAnimationFrame(tick);
          };

          const revealFallbackTimer = window.setTimeout(() => {
            revealOnce();
          }, 180);

          audio.onplaying = () => {
            window.clearTimeout(revealFallbackTimer);
            revealOnce();
            setSpeakingMsgId(msgId);
            if (opts?.syncText) {
              setSyncReveal({ msgId, length: computeSyncedRevealLength(opts.syncText, 0.06) });
              startProgressLoop();
            }
          };
          audio.onplay = () => {
            window.clearTimeout(revealFallbackTimer);
            revealOnce();
            setSpeakingMsgId(msgId);
          };
          audio.onended = () => {
            window.clearTimeout(revealFallbackTimer);
            stopSyncRaf();
            revealOnce();
            setSpeakingMsgId(null);
            setSyncReveal(null);
            resolve(true);
          };
          audio.onerror = () => {
            window.clearTimeout(revealFallbackTimer);
            stopSyncRaf();
            setSyncReveal(null);
            resolve(false);
          };
          void audio.play().catch(() => {
            window.clearTimeout(revealFallbackTimer);
            stopSyncRaf();
            setSyncReveal(null);
            resolve(false);
          });
        } catch {
          stopSyncRaf();
          setSyncReveal(null);
          resolve(false);
        }
      });
    },
    [ensurePlayer, stopSyncRaf]
  );

  const speakText = useCallback(
    (text: string, msgId: string) => {
      const cleaned = cleanTextForSpeech(text);
      if (!cleaned) return;
      stopSpeaking();
      setSpeakingMsgId(msgId);

      // Instant replay when we already generated audio for this bubble
      const cacheKey = `${DEFAULT_FREE_VOICE_ID}:${msgId}`;
      const cachedUrl = audioCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        void playAudioUrl(cachedUrl, msgId).then((played) => {
          if (!played) speakWithWebFallback(cleaned, msgId);
        });
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        speakWithWebFallback(cleaned, msgId);
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 14000);

      const targetLocale = detectSpeechLocale(cleaned, voiceLang);
      const voiceIdForLocale =
        targetLocale === 'fil-PH'
          ? 'angelo'
          : targetLocale === 'zh-TW'
            ? 'yunxi'
            : DEFAULT_FREE_VOICE_ID;
      void (async () => {
        try {
          const res = await fetch('/api/ai/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: cleaned, lang: targetLocale, voiceId: voiceIdForLocale }),
            signal: controller.signal,
          });
          window.clearTimeout(timeoutId);
          if (!res.ok) throw new Error('TTS request failed');
          const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
          if (controller.signal.aborted) return;
          if (!data.audioBase64) throw new Error('Empty audio payload');

          const objectUrl = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/mpeg');
          audioCacheRef.current.set(cacheKey, objectUrl);

          const played = await playAudioUrl(objectUrl, msgId);
          if (!played && !controller.signal.aborted) {
            speakWithWebFallback(cleaned, msgId);
          }
        } catch {
          window.clearTimeout(timeoutId);
          if (controller.signal.aborted) return;
          speakWithWebFallback(cleaned, msgId);
        } finally {
          window.clearTimeout(timeoutId);
          if (ttsAbortRef.current === controller) ttsAbortRef.current = null;
        }
      })();
    },
    [playAudioUrl, speakWithWebFallback, stopSpeaking, voiceLang]
  );

  // Release cached audio object URLs and AudioContext on unmount
  useEffect(() => {
    const cache = audioCacheRef.current;
    return () => {
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      stopListening();
      stopSpeaking();
      setVoiceModeOpen(false);
      setLiveTranscript('');
      setEditingName(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !editingName) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, editingName, stopListening, stopSpeaking]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  useEffect(() => {
    if (!open) return;
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, aiLoading, open]);

  const localPreview = useMemo(
    () => parseLocalFinanceInput(input, state.goals),
    [input, state.goals]
  );

  if (!open || typeof document === 'undefined') return null;

  const triggerHappy = () => {
    setHappyPulse(true);
    if (happyTimerRef.current) window.clearTimeout(happyTimerRef.current);
    happyTimerRef.current = window.setTimeout(() => setHappyPulse(false), 2400);
  };

  const displayName =
    assistantName.trim() && assistantName.trim() !== 'BudgetLedger AI'
      ? assistantName.trim()
      : 'Devey';
  const deveyMood: DeveyMood = isListening
    ? 'listening'
    : aiLoading
      ? 'thinking'
      : speakingMsgId
        ? 'speaking'
        : happyPulse
          ? 'happy'
          : 'idle';

  const statusText = isListening
    ? `Listening closely (${voiceLang})...`
    : aiLoading
      ? 'Checking your numbers...'
      : speakingMsgId
        ? 'Talking with you...'
        : happyPulse
          ? 'Awesome! Saved that for you!'
          : 'Your money buddy · Online';

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = nameDraft.trim().slice(0, 24) || 'Devey';
    onUpdateAssistantSettings({ assistantName: cleaned, assistantAutoSpeak: autoSpeak });
    setEditingName(false);
  };

  const flushVoiceAndSend = () => {
    if (voiceAutoSentRef.current) return;
    const spokenText = voiceTranscriptRef.current.trim();
    if (!spokenText) return;
    voiceAutoSentRef.current = true;
    stopListening();
    setLiveTranscript('');
    setInput('');
    voiceTranscriptRef.current = '';
    baseInputRef.current = '';
    void sendMessageRef.current(spokenText);
  };

  const transcribeRecordedBlob = async (blob: Blob, mimeType: string) => {
    if (!blob || blob.size < 400) {
      setVoiceError('No speech detected. Tap the mic and try again.');
      return;
    }
    setIsTranscribing(true);
    setVoiceError(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const comma = result.indexOf(',');
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = () => reject(new Error('Could not read recorded audio.'));
        reader.readAsDataURL(blob);
      });

      const resp = await fetch('/api/ai/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType,
          lang: voiceLang,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        transcript?: string;
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not transcribe voice.');
      }
      const transcript = (data.transcript ?? '').trim();
      if (!transcript) {
        setVoiceError('No speech detected. Tap the mic and speak clearly.');
        return;
      }
      setLiveTranscript(transcript);
      void sendMessageRef.current(transcript);
    } catch (err) {
      setVoiceError(
        err instanceof Error
          ? err.message
          : 'Could not transcribe voice. Try typing below instead.'
      );
    } finally {
      setIsTranscribing(false);
    }
  };

  const startMediaRecorderFallback = async (): Promise<boolean> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setVoiceError('Voice recording is not supported in this browser. Type your message below.');
      return false;
    }
    try {
      stopMicMonitor();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const ctx = ensureAudioContext();
      if (ctx) {
        try {
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.72;
          source.connect(analyser);
          micSourceRef.current = source;
          setMicAnalyser(analyser);
        } catch {
          setMicAnalyser(null);
        }
      }

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedType = preferredTypes.find((t) => {
        try {
          return MediaRecorder.isTypeSupported(t);
        } catch {
          return false;
        }
      });
      const recorder = supportedType
        ? new MediaRecorder(stream, { mimeType: supportedType })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      discardRecordingRef.current = false;
      usingRecorderRef.current = true;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          recordedChunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = () => {
        const shouldDiscard = discardRecordingRef.current;
        const mime = recorder.mimeType || supportedType || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        recordedChunksRef.current = [];
        mediaRecorderRef.current = null;
        usingRecorderRef.current = false;
        stopMicMonitor();
        setIsListening(false);
        if (!shouldDiscard) {
          void transcribeRecordedBlob(blob, mime);
        }
      };

      recorder.start();
      setIsListening(true);
      setVoiceError(null);
      return true;
    } catch (err) {
      stopMicMonitor();
      setIsListening(false);
      usingRecorderRef.current = false;
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        const inIframe = typeof window !== 'undefined' && window.self !== window.top;
        setVoiceError(
          inIframe
            ? 'Microphone is blocked in this preview frame. Open the app in its own browser tab or allow mic access.'
            : 'Microphone permission is blocked. Tap the lock icon in your browser address bar to allow it.'
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setVoiceError('No microphone detected on this device.');
      } else {
        setVoiceError('Could not access the microphone. Allow mic permission or type below.');
      }
      return false;
    }
  };

  const handleToggleVoiceInput = () => {
    setVoiceError(null);
    if (isListening) {
      // If using MediaRecorder fallback, stop & transcribe what was recorded
      if (usingRecorderRef.current && mediaRecorderRef.current) {
        discardRecordingRef.current = false;
        try {
          mediaRecorderRef.current.stop();
        } catch {
          stopListening();
        }
        return;
      }
      // If user already spoke words via Web Speech, tapping mic sends right away
      if (voiceTranscriptRef.current.trim()) {
        flushVoiceAndSend();
      } else {
        stopListening();
      }
      return;
    }

    // Open Devey's full Voice Stage immediately so portrait & spectrum are always visible
    setVoiceModeOpen(true);
    stopSpeaking();
    unlockAudioForGesture();

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      void startMediaRecorderFallback();
      return;
    }

    baseInputRef.current = input.trim();
    voiceTranscriptRef.current = '';
    voiceAutoSentRef.current = false;
    setLiveTranscript('');

    const recognition = new Ctor();
    recognition.lang = voiceLang;
    recognition.continuous = false;
    recognition.interimResults = true;
    let fellBackToRecorder = false;

    recognition.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += transcript;
        } else {
          interimChunk += transcript;
        }
      }
      const spoken = `${finalChunk} ${interimChunk}`.trim();
      if (spoken) {
        const combined = baseInputRef.current ? `${baseInputRef.current} ${spoken}` : spoken;
        voiceTranscriptRef.current = combined;
        setLiveTranscript(combined);
        setInput(combined);

        if (voiceSilenceTimerRef.current !== null) {
          window.clearTimeout(voiceSilenceTimerRef.current);
        }
        const pauseMs = finalChunk.trim() ? 850 : 1900;
        voiceSilenceTimerRef.current = window.setTimeout(() => {
          flushVoiceAndSend();
        }, pauseMs);
      }
    };

    recognition.onerror = (event) => {
      const code = event.error;
      if (
        code === 'not-allowed' ||
        code === 'service-not-allowed' ||
        code === 'network' ||
        code === 'audio-capture'
      ) {
        // Do NOT stay stuck on a dead-end error — try single-stream MediaRecorder + Gemini transcription
        fellBackToRecorder = true;
        recognitionRef.current = null;
        try {
          recognition.stop();
        } catch {
          // Ignore
        }
        setIsListening(false);
        void startMediaRecorderFallback();
        return;
      }
      if (code === 'no-speech') {
        setVoiceError('No speech detected. Tap the mic and try again.');
      } else if (code !== 'aborted') {
        setVoiceError('Could not capture voice input. Try again or type below.');
      }
      stopListening();
    };

    recognition.onend = () => {
      if (fellBackToRecorder) return;
      const hasSpoken = Boolean(voiceTranscriptRef.current.trim());
      if (hasSpoken && !voiceAutoSentRef.current) {
        flushVoiceAndSend();
      } else {
        stopMicMonitor();
        setIsListening(false);
        recognitionRef.current = null;
      }
    };

    try {
      recognitionRef.current = recognition;
      setIsListening(true);
      // Do NOT open a second concurrent getUserMedia stream here — it aborts SpeechRecognition on mobile browsers.
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setIsListening(false);
      void startMediaRecorderFallback();
    }
  };

  const handleApplyLocal = () => {
    if (!localPreview.action) return;
    const action = localPreview.action;
    const textSent = input.trim();
    onApplyAction(action);
    triggerHappy();
    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: textSent,
        timestamp: nowTimeLabel(),
      },
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: `Nice move! I logged "${action.title}" right away. Your ledger is looking sharper already!`,
        timestamp: nowTimeLabel(),
        actions: [action],
        appliedIndexes: [0],
        suggestions: ['Check my budget', 'View savings progress'],
      },
    ]);
    setInput('');
  };

  const sendMessage = async (rawPrompt: string) => {
    const trimmed = rawPrompt.trim();
    if (!trimmed || aiLoading) return;

    stopListening();
    stopSpeaking();
    setVoiceError(null);

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: nowTimeLabel(),
    };

    const historyPayload = messages
      .filter((m) => !m.isError)
      .slice(-30)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setAiLoading(true);
    if (autoSpeak) {
      unlockAudioForGesture();
    }

    // Build rich, compact financial context so Devey answers smartly with exact personal numbers
    const monthTxs = state.transactions
      .filter((t) => t.date.startsWith(state.activeMonth))
      .sort((a, b) => b.date.localeCompare(a.date));
    const categoryTotals = new Map<string, { category: string; currency: string; total: number }>();
    for (const tx of monthTxs) {
      if (tx.type !== 'expense') continue;
      const key = `${tx.currency}:${tx.category}`;
      const existing = categoryTotals.get(key);
      if (existing) {
        existing.total += tx.amount;
      } else {
        categoryTotals.set(key, { category: tx.category, currency: tx.currency, total: tx.amount });
      }
    }
    const topCategories = Array.from(categoryTotals.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
    const recentTransactions = monthTxs.slice(0, 8).map((t) => ({
      title: t.title,
      amount: t.amount,
      currency: t.currency,
      type: t.type,
      category: t.category,
      date: t.date,
    }));
    const upcomingBills = state.tasks
      .filter((t) => !t.completed)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 5)
      .map((t) => ({
        title: t.title,
        amount: t.amount,
        currency: t.currency,
        dueDate: t.dueDate,
      }));
    const savingsRate =
      metrics.ntdIncome > 0
        ? Math.round(((metrics.ntdIncome - metrics.ntdExpense) / metrics.ntdIncome) * 100)
        : 0;

    const requestBody = JSON.stringify({
      prompt: trimmed,
      assistantName: displayName,
      includeAudio: false,
      lang: voiceLang,
      voiceId: DEFAULT_FREE_VOICE_ID,
      history: historyPayload,
      context: {
        activeMonth: state.activeMonth,
        exchangeRate: state.fx.rate,
        ntdIncome: metrics.ntdIncome,
        ntdExpense: metrics.ntdExpense,
        ntdBudget: state.budgets.ntdMonthlyBudget,
        remainingNtdBudget: state.budgets.ntdMonthlyBudget - metrics.ntdExpense,
        phpVaultTotal: metrics.totalPhpVaultBalance,
        phpExpense: metrics.phpExpense,
        phpBudget: state.budgets.phpMonthlyBudget,
        remainingPhpBudget: state.budgets.phpMonthlyBudget - metrics.phpExpense,
        remittedThisMonthNtd: metrics.ntdRemitted,
        monthlyRemittanceTargetNtd: state.budgets.monthlyRemittanceTargetNtd,
        savingsRate,
        topCategories,
        recentTransactions,
        upcomingBills,
        pendingBills,
        goals: state.goals.map((g) => ({
          id: g.id,
          title: g.title,
          currency: g.currency,
          current: g.currentAmount,
          target: g.targetAmount,
          progressPct: g.targetAmount > 0 ? Math.round((g.currentAmount / g.targetAmount) * 100) : 0,
        })),
      },
    });

    const chatController = new AbortController();
    const chatTimeout = window.setTimeout(() => chatController.abort(), 16000);
    try {
      let res = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: chatController.signal,
        body: requestBody,
      });

      if (res.status === 429 || res.status === 502 || res.status === 503) {
        await new Promise((r) => setTimeout(r, 550));
        res = await fetch('/api/ai/assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: chatController.signal,
          body: requestBody,
        });
      }
      window.clearTimeout(chatTimeout);

      const rawText = await res.text();
      let data: {
        reply?: string;
        actions?: ParsedAiAction[];
        suggestions?: string[];
        speechLocale?: string;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = { error: 'Devey had trouble reaching the server just now. Please try again.' };
      }

      const msgId = `a-${Date.now()}`;
      if (!res.ok) {
        setAiLoading(false);
        const offline = parseLocalFinanceInput(trimmed, state.goals);
        setMessages((prev) => [
          ...prev,
          {
            id: msgId,
            role: 'assistant',
            text: offline.action
              ? `${data.error || 'Hang on — my connection hiccuped for a second.'} I still caught your entry offline though! Tap Apply below to save it.`
              : data.error || 'My connection hiccuped for a second. Try sending that again — I am right here!',
            timestamp: nowTimeLabel(),
            actions: offline.action ? [offline.action] : [],
            isError: !offline.action,
            suggestions: offline.action
              ? undefined
              : ['Kamusta ang budget ko?', 'Pila na akong gastos?', 'How am I doing?'],
          },
        ]);
      } else {
        const replyText = data.reply ?? 'All set! What would you like to do next?';
        const assistantMsg: ChatMessage = {
          id: msgId,
          role: 'assistant',
          text: replyText,
          timestamp: nowTimeLabel(),
          actions: Array.isArray(data.actions) ? data.actions : [],
          suggestions: Array.isArray(data.suggestions) ? data.suggestions : [],
        };

        let appended = false;
        const appendOnce = () => {
          if (appended) return;
          appended = true;
          setAiLoading(false);
          setMessages((prev) => [...prev, assistantMsg]);
        };

        if (autoSpeak) {
          // Hold displaying the message until Devey's voice starts playing so text reveals in sync with speech
          const cleaned = cleanTextForSpeech(replyText);
          const replyLocale = detectSpeechLocale(cleaned, data.speechLocale || voiceLang);
          const voiceIdForReply =
            replyLocale === 'fil-PH'
              ? 'angelo'
              : replyLocale === 'zh-TW'
                ? 'yunxi'
                : DEFAULT_FREE_VOICE_ID;
          const revealSafetyTimer = window.setTimeout(() => {
            appendOnce();
          }, 4500);
          const appendSynced = () => {
            window.clearTimeout(revealSafetyTimer);
            appendOnce();
          };
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            speakWithWebFallback(cleaned, msgId, {
              syncText: replyText,
              onStart: appendSynced,
            });
          } else {
            const ttsCtrl = new AbortController();
            ttsAbortRef.current = ttsCtrl;
            const ttsTimer = window.setTimeout(() => ttsCtrl.abort(), 14000);
            void (async () => {
              try {
                const ttsRes = await fetch('/api/ai/tts', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ text: cleaned, lang: replyLocale, voiceId: voiceIdForReply }),
                  signal: ttsCtrl.signal,
                });
                window.clearTimeout(ttsTimer);
                if (!ttsRes.ok) throw new Error('TTS request failed');
                const ttsData = (await ttsRes.json()) as { audioBase64?: string; mimeType?: string };
                if (ttsCtrl.signal.aborted || !ttsData.audioBase64) {
                  appendSynced();
                  return;
                }
                const objectUrl = base64ToBlobUrl(ttsData.audioBase64, ttsData.mimeType || 'audio/mpeg');
                audioCacheRef.current.set(`${voiceIdForReply}:${msgId}`, objectUrl);
                // Seed reveal length at start so the very first frame never flashes the full silent reply
                setSyncReveal({ msgId, length: computeSyncedRevealLength(replyText, 0.05) });
                const played = await playAudioUrl(objectUrl, msgId, {
                  syncText: replyText,
                  onStart: appendSynced,
                });
                if (!played && !ttsCtrl.signal.aborted) {
                  speakWithWebFallback(cleaned, msgId, {
                    syncText: replyText,
                    onStart: appendSynced,
                  });
                }
              } catch {
                window.clearTimeout(ttsTimer);
                if (ttsCtrl.signal.aborted) {
                  appendSynced();
                  return;
                }
                speakWithWebFallback(cleaned, msgId, {
                  syncText: replyText,
                  onStart: appendSynced,
                });
              } finally {
                window.clearTimeout(ttsTimer);
                window.clearTimeout(revealSafetyTimer);
                appendOnce();
                if (ttsAbortRef.current === ttsCtrl) ttsAbortRef.current = null;
              }
            })();
          }
        } else {
          appendOnce();
        }
      }
    } catch {
      const offline = parseLocalFinanceInput(trimmed, state.goals);
      const offlineMsgId = `a-${Date.now()}`;
      const offlineText = offline.action
        ? 'Looks like your connection paused for a moment, so I logged your entry locally. Tap Apply below to save it!'
        : "Sorry, my connection blinked for a second. Try asking me again — or type an expense and I'll save it offline!";
      const offlineMsg: ChatMessage = {
        id: offlineMsgId,
        role: 'assistant',
        text: offlineText,
        timestamp: nowTimeLabel(),
        actions: offline.action ? [offline.action] : [],
        isError: !offline.action,
      };
      setAiLoading(false);
      setMessages((prev) => [...prev, offlineMsg]);
      // Only speak fallback via safe non-Indian neural/device voice
      if (autoSpeak && typeof navigator !== 'undefined' && navigator.onLine) {
        speakText(offlineText, offlineMsgId);
      } else if (autoSpeak) {
        speakWithWebFallback(cleanTextForSpeech(offlineText), offlineMsgId, {
          syncText: offlineText,
        });
      }
    } finally {
      window.clearTimeout(chatTimeout);
    }
  };
  sendMessageRef.current = sendMessage;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage(input);
    }
  };

  const handleApplyMsgAction = (msgId: string, action: ParsedAiAction, idx: number) => {
    onApplyAction(action);
    triggerHappy();
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              appliedIndexes: m.appliedIndexes?.includes(idx)
                ? m.appliedIndexes
                : [...(m.appliedIndexes ?? []), idx],
            }
          : m
      )
    );
  };

  const lastAssistantSuggestions =
    messages.length > 0 && messages[messages.length - 1].role === 'assistant'
      ? messages[messages.length - 1].suggestions ?? []
      : [];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-modal-title"
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bl-sheet-enter w-full sm:max-w-xl h-[100dvh] sm:h-[82dvh] sm:max-h-[740px] rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800/90 bg-slate-50 dark:bg-[#090F1E] shadow-2xl overflow-hidden flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:pt-0 sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Atmospheric Personal Assistant Header */}
        <div className="relative px-4 sm:px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-[#0B1222] backdrop-blur-md shrink-0 overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_10%_0%,rgba(14,165,233,0.09),transparent_55%)] dark:bg-[radial-gradient(circle_at_10%_0%,rgba(56,189,248,0.22),transparent_55%)]"
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <DeveyAvatar mood={deveyMood} size="md" showStatusDot={!voiceModeOpen} />
              <div className="min-w-0 flex-1">
                {editingName ? (
                  <form onSubmit={handleSaveName} className="flex items-center gap-1.5 flex-wrap">
                    <input
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      maxLength={24}
                      autoFocus
                      aria-label="Assistant name"
                      placeholder="Name your assistant"
                      className="px-2.5 py-1 text-sm font-semibold rounded-lg border border-sky-500 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 w-40"
                    />
                    <button
                      type="submit"
                      className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(assistantName);
                        setEditingName(false);
                      }}
                      className="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <h2
                      id="ai-modal-title"
                      className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-50 truncate"
                    >
                      {displayName}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setNameDraft(displayName);
                        setEditingName(true);
                      }}
                      aria-label="Rename AI assistant"
                      title="Rename assistant"
                      className="p-1 rounded-md text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                )}
                <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate mt-0.5">
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isListening
                        ? 'bg-rose-500 animate-pulse'
                        : aiLoading
                          ? 'bg-sky-400 animate-pulse'
                          : 'bg-emerald-500'
                    }`}
                  />
                  <span className="truncate">{statusText}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopSpeaking();
                    setMessages([]);
                  }}
                  aria-label="Clear chat conversation"
                  title="New chat"
                  className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (autoSpeak) stopSpeaking();
                  onUpdateAssistantSettings({
                    assistantName: displayName,
                    assistantAutoSpeak: !autoSpeak,
                  });
                }}
                aria-label={autoSpeak ? 'Mute Devey voice' : 'Unmute Devey voice'}
                title={
                  autoSpeak
                    ? 'Free gentle voice: On (tap to mute)'
                    : 'Voice muted (tap to turn on)'
                }
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  autoSpeak
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10'
                }`}
              >
                {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close AI Assistant"
                className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-slate-100/80 dark:bg-white/8 hover:bg-slate-200 dark:hover:bg-white/15 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Compact voice language bar */}
          <div className="relative mt-2.5 flex items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-500 dark:text-slate-400 truncate">
              English · Taglish · 中文 · 1 NT$ = ₱{state.fx.rate.toFixed(4)}
            </span>
            <div
              role="group"
              aria-label="Voice recognition language"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shrink-0"
            >
              {VOICE_LANGS.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => setVoiceLang(l.code)}
                  className={`px-2 py-0.5 text-[10px] font-semibold rounded-md transition-colors cursor-pointer ${
                    voiceLang === l.code
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-50 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Voice Conversation Stage OR Conversational Chat Thread */}
        {voiceModeOpen ? (
          (() => {
            const lastUser = [...messages].reverse().find((m) => m.role === 'user');
            const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
            const isSyncingLast =
              Boolean(lastAssistant) &&
              syncReveal !== null &&
              syncReveal.msgId === lastAssistant?.id &&
              syncReveal.length < (lastAssistant?.text.length ?? 0);
            const stageReply = aiLoading
              ? ''
              : lastAssistant
                ? isSyncingLast && syncReveal !== null
                  ? lastAssistant.text.slice(0, syncReveal.length)
                  : lastAssistant.text
                : '';
            return (
              <DeveyVoiceStage
                displayName={displayName}
                mood={deveyMood}
                isListening={isListening}
                isTranscribing={isTranscribing}
                isThinking={aiLoading}
                isSpeaking={Boolean(speakingMsgId)}
                voiceLang={voiceLang}
                liveTranscript={liveTranscript}
                lastUserPrompt={lastUser?.text ?? ''}
                replyText={stageReply}
                replyActions={!aiLoading && !isSyncingLast ? lastAssistant?.actions : undefined}
                appliedIndexes={lastAssistant?.appliedIndexes}
                voiceError={voiceError}
                micAnalyser={micAnalyser}
                outputAnalyser={outputAnalyser}
                onMicTap={handleToggleVoiceInput}
                onStopSpeaking={stopSpeaking}
                onBackToChat={() => {
                  stopListening();
                  setVoiceModeOpen(false);
                }}
                onApplyAction={(act, idx) => {
                  if (lastAssistant) handleApplyMsgAction(lastAssistant.id, act, idx);
                }}
              />
            );
          })()
        ) : (
        <>
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-4">
          {/* Character Greeting Showcase */}
          {messages.length === 0 ? (
            <div className="rounded-3xl border border-slate-200/80 dark:border-slate-800/90 bg-white dark:bg-[#111B33] p-5 shadow-sm text-center space-y-4">
              <div className="flex flex-col items-center gap-2.5">
                <DeveyAvatar mood={isListening ? 'listening' : happyPulse ? 'happy' : 'happy'} size="lg" />
                <div className="space-y-1">
                  <p className="text-base font-semibold text-slate-900 dark:text-slate-50">
                    Hey! I’m {displayName}
                  </p>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-300 max-w-sm mx-auto leading-relaxed">
                    Your cheerful Taiwan–Philippines money buddy. Tell me what you spent, check your FX budget, or just say hi!
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-center text-[11px]">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 py-2 px-1.5">
                  <p className="text-slate-400">NTD spent</p>
                  <p className="font-mono-num font-semibold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                    {formatCurrency(metrics.ntdExpense, 'NTD')}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 py-2 px-1.5">
                  <p className="text-slate-400">PHP vault</p>
                  <p className="font-mono-num font-semibold text-emerald-600 dark:text-emerald-400 truncate mt-0.5">
                    {formatCurrency(metrics.totalPhpVaultBalance, 'PHP')}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 py-2 px-1.5">
                  <p className="text-slate-400">Bills left</p>
                  <p className="font-mono-num font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                    {pendingBills} due
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                {STARTER_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => void sendMessage(sample)}
                    className="px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-[#0B1428] border border-slate-200 dark:border-slate-700/80 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-300 transition-colors cursor-pointer"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5">
              <DeveyAvatar mood="idle" size="sm" />
              <div className="max-w-[86%] rounded-2xl rounded-tl-md bg-white dark:bg-[#121D35] border border-slate-200/80 dark:border-slate-800 px-4 py-2.5 text-sm text-slate-800 dark:text-slate-100 leading-relaxed shadow-xs">
                Hey! I’m <strong className="font-semibold">{displayName}</strong> — ready to help you stay on top of your NTD &amp; PHP money goals!
              </div>
            </div>
          )}

          {/* Conversation Messages */}
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[82%] space-y-1 flex flex-col items-end">
                    <div className="rounded-2xl rounded-br-md bg-gradient-to-br from-sky-500 to-cyan-600 text-white px-4 py-2.5 text-sm leading-relaxed shadow-sm">
                      {msg.text}
                    </div>
                    {msg.timestamp && (
                      <span className="text-[10px] text-slate-400 px-1">{msg.timestamp}</span>
                    )}
                  </div>
                </div>
              );
            }

            const isMsgSpeaking = speakingMsgId === msg.id;
            const isSyncingThisMsg = syncReveal?.msgId === msg.id && syncReveal.length < msg.text.length;
            const visibleText = isSyncingThisMsg ? msg.text.slice(0, syncReveal.length) : msg.text;
            return (
              <div key={msg.id} className="flex items-start gap-2.5">
                <DeveyAvatar mood={isMsgSpeaking ? 'speaking' : msg.appliedIndexes?.length ? 'happy' : 'idle'} size="sm" />
                <div className="max-w-[86%] space-y-2 min-w-0">
                  <div
                    className={`rounded-2xl rounded-tl-md px-4 py-3 text-sm leading-relaxed border shadow-xs ${
                      msg.isError
                        ? 'bg-rose-50 dark:bg-rose-950/35 border-rose-200 dark:border-rose-500/30 text-rose-800 dark:text-rose-200'
                        : 'bg-white dark:bg-[#121D35] border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <p>
                      {visibleText}
                      {isSyncingThisMsg && (
                        <span
                          aria-hidden="true"
                          className="inline-block w-1.5 h-3.5 ml-1 rounded-xs bg-sky-500/80 align-middle animate-pulse"
                        />
                      )}
                    </p>

                    {/* Inline One-Tap Action Cards */}
                    {!isSyncingThisMsg && msg.actions && msg.actions.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        {msg.actions.map((act, idx) => {
                          const isApplied = msg.appliedIndexes?.includes(idx) ?? false;
                          return (
                            <div
                              key={`${act.title}-${idx}`}
                              className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0D1526] px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {act.title}
                                </p>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
                                  {act.actionType === 'add_task'
                                    ? `Reminder · Due ${act.dueDate ?? 'soon'}`
                                    : act.actionType === 'add_goal_deposit'
                                      ? 'Goal Deposit'
                                      : `${act.txType ?? 'expense'} · ${act.category ?? 'Other'}`}
                                  {typeof act.amount === 'number'
                                    ? ` · ${formatCurrency(act.amount, act.currency)}`
                                    : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={isApplied}
                                onClick={() => handleApplyMsgAction(msg.id, act, idx)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                                  isApplied
                                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                    : 'bg-sky-600 hover:bg-sky-500 text-white'
                                }`}
                              >
                                {isApplied ? (
                                  <>
                                    <Check className="w-3.5 h-3.5" />
                                    Saved
                                  </>
                                ) : (
                                  <>
                                    Apply
                                    <ArrowRight className="w-3 h-3" />
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Bubble footer: timestamp + Read Aloud button */}
                  <div className="flex items-center gap-2 px-1">
                    {msg.timestamp && (
                      <span className="text-[10px] text-slate-400">{msg.timestamp}</span>
                    )}
                    {!msg.isError && (
                      <button
                        type="button"
                        onClick={() =>
                          isMsgSpeaking ? stopSpeaking() : speakText(msg.text, msg.id)
                        }
                        className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
                      >
                        {isMsgSpeaking ? (
                          <>
                            <Square className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-3 h-3" />
                            <span>Listen</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Animated Typing Indicator */}
          {aiLoading && (
            <div className="flex items-start gap-2.5">
              <DeveyAvatar mood="thinking" size="sm" />
              <div className="rounded-2xl rounded-tl-md bg-white dark:bg-[#121D35] border border-slate-200/80 dark:border-slate-800 px-4 py-3 shadow-xs">
                <div className="flex items-center gap-2 h-4" aria-label={`${displayName} is replying`}>
                  <div className="flex items-center gap-1.5">
                    {[0, 0.16, 0.32].map((d, idx) => (
                      <span
                        key={idx}
                        className="bl-typing-dot w-1.5 h-1.5 rounded-full bg-sky-500 dark:bg-sky-400"
                        style={{ animationDelay: `${d}s` }}
                      />
                    ))}
                  </div>
                  {autoSpeak && (
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Syncing voice...
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Contextual follow-up chips */}
          {!aiLoading && lastAssistantSuggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pl-9">
              {lastAssistantSuggestions.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => void sendMessage(chip)}
                  className="px-3 py-1 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-xs font-medium text-sky-700 dark:text-sky-300 transition-colors cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
          )}

          <div ref={threadEndRef} />
        </div>

        {/* Sticky Bottom Chat Composer */}
        <div className="shrink-0 border-t border-slate-200/80 dark:border-slate-800/80 bg-white/95 dark:bg-[#0B1222]/95 backdrop-blur-md px-3.5 sm:px-4 pt-2.5 pb-3 space-y-2">
          {/* Instant Offline Log Floating Action Strip */}
          {input.trim().length > 0 && localPreview.action && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-1.5">
              <div className="min-w-0 flex items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-200">
                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="truncate">{localPreview.summary}</span>
              </div>
              <button
                type="button"
                onClick={handleApplyLocal}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Log now
              </button>
            </div>
          )}

          {voiceError && (
            <p role="alert" className="text-[11px] text-amber-700 dark:text-amber-300 px-1">
              {voiceError}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex items-end gap-2">
            <button
              type="button"
              onClick={handleToggleVoiceInput}
              aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
              title={
                speechSupported
                  ? isListening
                    ? 'Stop listening'
                    : 'Speak to assistant'
                  : 'Voice input unavailable in this browser'
              }
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 transition-all cursor-pointer ${
                isListening
                  ? 'bg-rose-600 text-white shadow-[0_0_16px_rgba(244,63,94,0.5)] animate-pulse'
                  : speechSupported
                    ? 'bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500 hover:text-sky-500'
                    : 'bg-slate-100 dark:bg-slate-800/50 text-slate-400'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <textarea
              ref={inputRef}
              id="ai-prompt-input"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isListening
                  ? 'Listening... speak naturally'
                  : `Message ${displayName}...`
              }
              className={`flex-1 min-h-[40px] max-h-28 px-3.5 py-2.5 text-sm rounded-2xl border bg-slate-100/80 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 resize-none leading-snug ${
                isListening
                  ? 'border-rose-500 focus:ring-rose-500'
                  : 'border-slate-200 dark:border-slate-700 focus:ring-sky-500'
              }`}
            />

            <button
              type="submit"
              disabled={!input.trim() || aiLoading}
              aria-label={`Send message to ${displayName}`}
              className="w-10 h-10 rounded-2xl bg-gradient-to-br from-sky-500 to-emerald-500 hover:from-sky-400 hover:to-emerald-400 disabled:opacity-40 text-white flex items-center justify-center shrink-0 shadow-sm active:scale-95 transition-all cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
        </>
        )}
      </div>
    </div>,
    document.body
  );
};
