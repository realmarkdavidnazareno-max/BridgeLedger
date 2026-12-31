import React, { useRef, useState } from 'react';
import { ArrowUpRight, BellRing, X } from 'lucide-react';
import type { AlertTone } from '../utils/alerts';
import { BrandLogo } from './Logos';

export interface NativeBannerPayload {
  title: string;
  body: string;
  tone: AlertTone;
  category?: string;
  actionLabel?: string;
  onActivate: () => void;
  onDismiss: () => void;
}

const TONE_ACCENT: Record<
  AlertTone,
  { dot: string; chip: string; actionBtn: string; ring: string }
> = {
  emerald: {
    dot: 'bg-emerald-400',
    chip: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
    actionBtn: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
    ring: 'border-emerald-400/30',
  },
  amber: {
    dot: 'bg-amber-400',
    chip: 'bg-amber-500/20 text-amber-300 border-amber-400/30',
    actionBtn: 'bg-amber-400 hover:bg-amber-300 text-slate-950',
    ring: 'border-amber-400/30',
  },
  rose: {
    dot: 'bg-rose-400',
    chip: 'bg-rose-500/20 text-rose-300 border-rose-400/30',
    actionBtn: 'bg-rose-500 hover:bg-rose-400 text-white',
    ring: 'border-rose-400/30',
  },
  sky: {
    dot: 'bg-sky-400',
    chip: 'bg-sky-500/20 text-sky-300 border-sky-400/30',
    actionBtn: 'bg-sky-500 hover:bg-sky-400 text-slate-950',
    ring: 'border-sky-400/30',
  },
};

export const NativeNotificationBanner: React.FC<NativeBannerPayload> = ({
  title,
  body,
  tone,
  category,
  actionLabel,
  onActivate,
  onDismiss,
}) => {
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [swipingUp, setSwipingUp] = useState(false);
  const accent = TONE_ACCENT[tone];

  return (
    <div
      role="alert"
      data-testid="native-notification-banner"
      onTouchStart={(e) => {
        const touch = e.touches[0];
        if (!touch) return;
        touchStartRef.current = { x: touch.clientX, y: touch.clientY };
      }}
      onTouchMove={(e) => {
        const start = touchStartRef.current;
        const touch = e.touches[0];
        if (!start || !touch) return;
        const dy = touch.clientY - start.y;
        const dx = touch.clientX - start.x;
        if (dy < -14) {
          setSwipingUp(true);
        }
        if (dy < -36 || Math.abs(dx) > 76) {
          touchStartRef.current = null;
          setSwipingUp(false);
          onDismiss();
        }
      }}
      onTouchEnd={() => {
        touchStartRef.current = null;
        setSwipingUp(false);
      }}
      className={`bl-banner-enter fixed top-[calc(0.65rem+env(safe-area-inset-top))] inset-x-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-[430px] z-[80] rounded-[22px] border ${accent.ring} bg-slate-900/95 backdrop-blur-xl text-white shadow-[0_22px_50px_-12px_rgba(2,6,23,0.78)] transition-transform duration-150 ${
        swipingUp ? '-translate-y-2 opacity-85' : 'translate-y-0 opacity-100'
      }`}
    >
      {/* Subtle Native Grabber Bar */}
      <div className="pt-1.5 flex justify-center" aria-hidden="true">
        <span className="w-8 h-1 rounded-full bg-white/25" />
      </div>

      <div className="px-3.5 pt-1.5 pb-3 flex items-start gap-3">
        <button
          type="button"
          onClick={onActivate}
          className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
        >
          <div className="relative shrink-0 mt-0.5">
            <BrandLogo className="w-10 h-10 rounded-2xl shadow-md ring-1 ring-white/15" />
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full ring-2 ring-slate-900 ${accent.dot}`}
            />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 inline-flex items-center gap-1 truncate">
                  <BellRing className="w-2.5 h-2.5 opacity-80 shrink-0" />
                  <span>BudgetLedger</span>
                </span>
                {category && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold leading-none shrink-0 whitespace-nowrap ${accent.chip}`}
                  >
                    {category}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-medium text-slate-400 shrink-0">now</span>
            </div>

            <p className="text-[13px] font-bold text-white leading-snug truncate mt-0.5">
              {title}
            </p>
            <p className="text-[11.5px] text-slate-200/95 leading-snug line-clamp-2 mt-0.5">
              {body}
            </p>
          </div>
        </button>

        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification banner"
            className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/12 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>

          {actionLabel && (
            <button
              type="button"
              onClick={onActivate}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-xs transition-transform active:scale-95 cursor-pointer ${accent.actionBtn}`}
            >
              <span>{actionLabel}</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
