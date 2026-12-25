import React, { useEffect, useRef } from 'react';
import { ArrowRight, Check, MessageSquare, Mic, MicOff, Square } from 'lucide-react';
import type { ParsedAiAction } from '../types';
import { formatCurrency } from '../utils/finance';
import type { DeveyMood } from './DeveyAvatar';

const DEVEY_PORTRAIT_SRC = '/assets/aistudio/image_0d1813df.webp';

interface DeveyVoiceStageProps {
  displayName: string;
  mood: DeveyMood;
  isListening: boolean;
  isTranscribing?: boolean;
  isThinking: boolean;
  isSpeaking: boolean;
  voiceLang: string;
  liveTranscript: string;
  lastUserPrompt: string;
  replyText: string;
  replyActions?: ParsedAiAction[];
  appliedIndexes?: number[];
  voiceError: string | null;
  micAnalyser: AnalyserNode | null;
  outputAnalyser: AnalyserNode | null;
  onMicTap: () => void;
  onStopSpeaking: () => void;
  onBackToChat: () => void;
  onApplyAction: (action: ParsedAiAction, idx: number) => void;
}

const BAR_COUNT = 28;

export const DeveyVoiceStage: React.FC<DeveyVoiceStageProps> = ({
  displayName,
  mood,
  isListening,
  isTranscribing = false,
  isThinking,
  isSpeaking,
  voiceLang,
  liveTranscript,
  lastUserPrompt,
  replyText,
  replyActions,
  appliedIndexes,
  voiceError,
  micAnalyser,
  outputAnalyser,
  onMicTap,
  onStopSpeaking,
  onBackToChat,
  onApplyAction,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live reactive voice spectrum canvas synced to microphone or Devey's output audio
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    const smoothBars = new Float32Array(BAR_COUNT).fill(0.1);
    const freqBuffer = new Uint8Array(128);

    const draw = (timeMs: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvas.clientWidth || 280;
      const cssH = canvas.clientHeight || 48;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const activeAnalyser = isListening ? micAnalyser : isSpeaking ? outputAnalyser : null;
      let hasLiveSignal = false;
      if (activeAnalyser && !prefersReduced) {
        activeAnalyser.getByteFrequencyData(freqBuffer);
        let energy = 0;
        for (let i = 0; i < 40; i += 1) energy += freqBuffer[i];
        hasLiveSignal = energy > 140;
      }

      const t = timeMs / 1000;
      const gap = 4;
      const barW = Math.max(2.5, (cssW - gap * (BAR_COUNT - 1)) / BAR_COUNT);
      const midY = cssH / 2;
      const center = (BAR_COUNT - 1) / 2;

      const grad = ctx.createLinearGradient(0, 0, cssW, 0);
      if (isListening) {
        grad.addColorStop(0, '#FB7185');
        grad.addColorStop(0.5, '#F43F5E');
        grad.addColorStop(1, '#FB923C');
      } else if (isThinking || isTranscribing) {
        grad.addColorStop(0, '#F59E0B');
        grad.addColorStop(0.5, '#FBBF24');
        grad.addColorStop(1, '#38BDF8');
      } else if (isSpeaking) {
        grad.addColorStop(0, '#38BDF8');
        grad.addColorStop(0.5, '#2DD4BF');
        grad.addColorStop(1, '#34D399');
      } else {
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.45)');
        grad.addColorStop(1, 'rgba(45, 212, 191, 0.45)');
      }
      ctx.fillStyle = grad;

      for (let i = 0; i < BAR_COUNT; i += 1) {
        const distFromCenter = Math.abs(i - center) / Math.max(1, center);
        const envelope = 1 - Math.pow(distFromCenter, 1.65) * 0.65;

        let target = 0.08;
        if (prefersReduced) {
          target =
            isListening || isSpeaking
              ? 0.38 * envelope
              : isThinking || isTranscribing
                ? 0.22 * envelope
                : 0.1;
        } else if (hasLiveSignal && activeAnalyser) {
          const bin = Math.min(48, Math.floor(distFromCenter * 28) + 2);
          const raw = freqBuffer[bin] / 255;
          target = Math.max(0.1, Math.min(1, raw * 1.15 * envelope + 0.06));
        } else if (isSpeaking) {
          const w1 = Math.sin(t * 9.5 + i * 0.62);
          const w2 = Math.sin(t * 15.2 - i * 0.41);
          const w3 = Math.cos(t * 5.3 + i * 0.25);
          target = Math.max(0.12, (0.48 + 0.28 * w1 + 0.16 * w2 + 0.1 * w3) * envelope);
        } else if (isListening) {
          const pulse = Math.sin(t * 7.2 + i * 0.55) * 0.22 + Math.cos(t * 4.1 - i * 0.3) * 0.15;
          target = Math.max(0.1, (0.34 + pulse) * envelope);
        } else if (isThinking || isTranscribing) {
          const wave = Math.sin(t * 4.2 - i * 0.38) * 0.5 + 0.5;
          target = (0.14 + wave * 0.3) * envelope;
        } else {
          const breathe = Math.sin(t * 2.1 + i * 0.3) * 0.5 + 0.5;
          target = 0.07 + breathe * 0.08 * envelope;
        }

        const lerp = target > smoothBars[i] ? 0.38 : 0.16;
        smoothBars[i] += (target - smoothBars[i]) * lerp;

        const barH = Math.max(4, smoothBars[i] * (cssH - 6));
        const x = i * (barW + gap);
        const y = midY - barH / 2;
        const r = Math.min(barW / 2, barH / 2);

        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, barW, barH, r);
        } else {
          ctx.rect(x, y, barW, barH);
        }
        ctx.fill();
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isListening, isTranscribing, isThinking, isSpeaking, micAnalyser, outputAnalyser]);

  const glowClass =
    mood === 'listening'
      ? 'bg-rose-500/30'
      : mood === 'thinking' || isTranscribing
        ? 'bg-amber-400/25'
        : mood === 'speaking'
          ? 'bg-sky-400/30'
          : mood === 'happy'
            ? 'bg-emerald-400/28'
            : 'bg-sky-500/18';

  const frameRingClass =
    mood === 'listening'
      ? 'ring-rose-400/80 shadow-[0_0_40px_rgba(244,63,94,0.35)]'
      : mood === 'thinking' || isTranscribing
        ? 'ring-amber-400/80 shadow-[0_0_36px_rgba(251,191,36,0.3)]'
        : mood === 'speaking'
          ? 'ring-sky-400/90 shadow-[0_0_42px_rgba(56,189,248,0.4)]'
          : 'ring-sky-400/50 shadow-[0_12px_36px_rgba(14,165,233,0.2)]';

  const stateHeadline = isListening
    ? `Listening (${voiceLang === 'zh-TW' ? '中文' : voiceLang === 'en-PH' ? 'EN-PH' : 'EN'})`
    : isTranscribing
      ? 'Transcribing your voice'
      : isThinking
        ? 'Preparing reply & voice'
        : isSpeaking
          ? `${displayName} is speaking`
          : 'Ready to talk';

  const stateSubline = isListening
    ? 'Tap the mic again when you finish speaking'
    : isTranscribing
      ? 'Converting your speech cleanly…'
      : isThinking
        ? 'Hold on just a moment…'
        : isSpeaking
          ? 'Tap Stop anytime to interrupt'
          : 'Tap the mic to talk with Devey';

  const portraitMotion = isSpeaking
    ? 'scale-[1.015]'
    : isListening
      ? 'scale-[1.01]'
      : 'bl-devey-bob';

  return (
    <div
      className="flex-1 min-h-0 flex flex-col bg-gradient-to-b from-slate-900 via-[#0B1426] to-[#080F1E] text-white"
      data-testid="devey-voice-stage"
    >
      {/* Scrollable Center Stage */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pt-5 pb-3 flex flex-col items-center justify-center">
        <div className="relative flex items-center justify-center shrink-0">
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-5 rounded-full ${glowClass} blur-3xl transition-colors duration-500`}
          />
          {(isListening || isSpeaking) && (
            <span
              aria-hidden="true"
              className={`bl-orb-pulse-ring pointer-events-none absolute -inset-3 rounded-full ${
                isListening ? 'bg-rose-500/22' : 'bg-sky-400/22'
              }`}
            />
          )}
          <div
            className={`relative w-36 h-36 sm:w-44 sm:h-44 rounded-full overflow-hidden ring-[3px] bg-slate-900 transition-all duration-300 ${frameRingClass} ${portraitMotion}`}
          >
            <img
              src={DEVEY_PORTRAIT_SRC}
              alt={`${displayName} face`}
              draggable={false}
              className="w-full h-full object-cover select-none pointer-events-none"
              style={{
                objectPosition: '54% 22%',
                transform: 'scale(2.15)',
                transformOrigin: '54% 25%',
              }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/12 via-transparent to-slate-950/22"
            />
          </div>
          <span
            aria-hidden="true"
            className={`absolute bottom-1.5 right-1.5 w-4 h-4 rounded-full ring-2 ring-[#0B1426] ${
              isListening
                ? 'bg-rose-400 animate-pulse'
                : isThinking || isTranscribing
                  ? 'bg-amber-400 animate-pulse'
                  : isSpeaking
                    ? 'bg-emerald-400 animate-pulse'
                    : 'bg-sky-400'
            }`}
          />
        </div>

        {/* Live Voice Spectrum Canvas */}
        <div className="w-full max-w-[280px] mt-4 shrink-0">
          <canvas
            ref={canvasRef}
            aria-label={`${displayName} voice spectrum`}
            className="w-full h-12 block"
          />
        </div>

        {/* Unboxed Status Typography */}
        <div className="text-center mt-1 space-y-0.5 max-w-xs shrink-0">
          <p className="text-sm font-semibold tracking-tight text-white">{stateHeadline}</p>
          <p className="text-xs text-slate-400">{stateSubline}</p>
        </div>

        {/* Live Spoken Transcript / Synchronized Reply Caption / Recovery Tip */}
        <div className="w-full max-w-sm mt-3 flex flex-col items-center justify-start gap-2 text-center">
          {voiceError && (
            <div
              role="alert"
              className="rounded-xl bg-amber-500/12 border border-amber-400/25 px-3.5 py-2.5 space-y-2 max-w-xs"
            >
              <p className="text-xs text-amber-200 leading-relaxed">{voiceError}</p>
              <button
                type="button"
                onClick={onBackToChat}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 text-[11px] font-semibold cursor-pointer transition-colors"
              >
                <MessageSquare className="w-3 h-3" />
                Type message instead
              </button>
            </div>
          )}

          {isListening && liveTranscript && (
            <p className="text-base font-medium text-white leading-snug">
              “{liveTranscript}”
            </p>
          )}

          {!isListening && lastUserPrompt && (
            <p className="text-xs text-slate-400 leading-snug line-clamp-2">
              You: “{lastUserPrompt}”
            </p>
          )}

          {!isListening && replyText && (
            <p className="text-[14px] sm:text-[15px] font-medium text-sky-100 leading-relaxed">
              {replyText}
              {isSpeaking && (
                <span
                  aria-hidden="true"
                  className="inline-block w-1.5 h-3.5 ml-1 rounded-xs bg-sky-400 align-middle animate-pulse"
                />
              )}
            </p>
          )}

          {/* Action card when Devey extracts an entry during voice conversation */}
          {!isListening && !isThinking && !isTranscribing && replyActions && replyActions.length > 0 && (
            <div className="w-full space-y-2 pt-1 text-left">
              {replyActions.map((act, idx) => {
                const isApplied = appliedIndexes?.includes(idx) ?? false;
                return (
                  <div
                    key={`${act.title}-${idx}`}
                    className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-700/80 bg-slate-800/70 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{act.title}</p>
                      <p className="text-[11px] text-slate-300 font-mono-num truncate">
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
                      onClick={() => onApplyAction(act, idx)}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isApplied
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-sky-500 hover:bg-sky-400 text-slate-950'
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
      </div>

      {/* Fixed Bottom Hands-Free Controls (never clipped on mobile viewports) */}
      <div className="shrink-0 flex items-center justify-center gap-6 px-5 pt-3 pb-5 border-t border-white/5 bg-[#080F1E]/95">
        <button
          type="button"
          onClick={onBackToChat}
          aria-label="Back to chat view"
          className="w-12 h-12 rounded-full bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
          title="Back to chat"
        >
          <MessageSquare className="w-5 h-5" />
        </button>

        {isSpeaking ? (
          <button
            type="button"
            onClick={onStopSpeaking}
            aria-label="Stop Devey speaking"
            className="w-15 h-15 rounded-full bg-rose-500 hover:bg-rose-400 text-white shadow-[0_0_28px_rgba(244,63,94,0.45)] flex items-center justify-center active:scale-95 transition-all cursor-pointer"
          >
            <Square className="w-5 h-5 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onMicTap}
            disabled={isThinking || isTranscribing}
            aria-label={isListening ? 'Send spoken message now' : 'Start speaking to Devey'}
            className={`w-15 h-15 rounded-full flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isListening
                ? 'bg-rose-500 hover:bg-rose-400 text-white shadow-[0_0_32px_rgba(244,63,94,0.6)] animate-pulse'
                : 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-[0_0_28px_rgba(56,189,248,0.4)]'
            }`}
          >
            {isListening ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
          </button>
        )}

        <div className="w-12 h-12" aria-hidden="true" />
      </div>
    </div>
  );
};
