import React, { useEffect, useMemo, useRef } from 'react';
import type { Currency } from '../types';
import { formatCurrency } from '../utils/finance';
import type { CurrencyBreakdownItem } from '../utils/currencyDetails';
import { CurrencyNoteArt } from './CurrencyNoteArt';

export interface DepositPopupEvent {
  key: number;
  goalTitle: string;
  currency: Currency;
  amount: number;
  prevPct: number;
  nextPct: number;
  breakdown: CurrencyBreakdownItem[];
}

interface DepositMoneyPopupProps {
  event: DepositPopupEvent | null;
  isDark?: boolean;
  /** Compact scaling when mounted over the pinned goal sheet 3D jar */
  compact?: boolean;
  onDismiss: () => void;
}

const PLUNGE_DURATION_MS = 1480;
const STAGGER_MS = 85;
const AMOUNT_DURATION_MS = 1680;

const SPARKLES = [
  { x: -46, y: -34, delay: 140, size: 7 },
  { x: 48, y: -38, delay: 175, size: 8 },
  { x: -24, y: -54, delay: 220, size: 6 },
  { x: 26, y: -52, delay: 260, size: 6 },
  { x: -58, y: -6, delay: 290, size: 5 },
  { x: 60, y: -10, delay: 320, size: 5 },
  { x: -16, y: -16, delay: 420, size: 7 },
  { x: 18, y: -20, delay: 455, size: 6 },
];

/**
 * Pure zero-box in-jar money pop-up: fans the real modern NTD / PHP banknotes
 * or coins above the open 3D jar mouth with a curved 3D flutter, golden sparkles,
 * soft rim shimmer, and crisp floating "+amount" label before plunging inside.
 */
export const DepositMoneyPopup: React.FC<DepositMoneyPopupProps> = ({
  event,
  isDark = true,
  compact = false,
  onDismiss,
}) => {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const pieces = useMemo(() => {
    if (!event) return [];
    const list: Array<{
      meta: CurrencyBreakdownItem['meta'];
      id: string;
      rot: number;
      arcX: number;
      tilt: number;
      delay: number;
    }> = [];
    const cap = compact ? 4 : 5;
    let countAdded = 0;
    for (const item of event.breakdown) {
      const take = Math.min(item.count, Math.max(0, cap - countAdded));
      for (let i = 0; i < take; i++) {
        list.push({
          meta: item.meta,
          id: `${event.key}-${item.meta.value}-${i}`,
          rot: 0,
          arcX: 0,
          tilt: i % 2 === 0 ? 1 : -1,
          delay: countAdded * STAGGER_MS,
        });
        countAdded++;
      }
      if (countAdded >= cap) break;
    }

    const mid = (list.length - 1) / 2;
    list.forEach((p, idx) => {
      const offset = idx - mid;
      p.rot = list.length === 1 ? -5 : offset * (compact ? 9 : 10);
      p.arcX = list.length === 1 ? 0 : offset * (compact ? 11 : 18);
      p.tilt = idx % 2 === 0 ? 1 : -1;
    });
    return list;
  }, [event, compact]);

  const dismissDelayMs = useMemo(() => {
    if (!event) return 0;
    const lastDelay = pieces.length > 0 ? pieces[pieces.length - 1].delay : 0;
    return Math.max(AMOUNT_DURATION_MS, lastDelay + PLUNGE_DURATION_MS) + 140;
  }, [event, pieces]);

  useEffect(() => {
    if (!event) return;
    const t = window.setTimeout(() => {
      onDismissRef.current();
    }, dismissDelayMs);
    return () => window.clearTimeout(t);
  }, [event?.key, dismissDelayMs]);

  if (!event) return null;

  const isPhp = event.currency === 'PHP';
  const allCoins = pieces.length > 0 && pieces.every((p) => p.meta.kind === 'coin');
  const spacingClass = allCoins
    ? pieces.length >= 2
      ? compact
        ? '-space-x-3'
        : '-space-x-2'
      : ''
    : pieces.length >= 5
      ? '-space-x-[62px]'
      : pieces.length === 4
        ? compact
          ? '-space-x-[60px]'
          : '-space-x-[54px]'
        : pieces.length >= 2
          ? compact
            ? '-space-x-[48px]'
            : '-space-x-10'
          : '';

  const amountColorClass = isDark
    ? isPhp
      ? 'text-emerald-300'
      : 'text-amber-300'
    : isPhp
      ? 'text-emerald-700'
      : 'text-amber-700';

  const glowColor = isPhp
    ? isDark
      ? 'rgba(52, 211, 153, 0.42)'
      : 'rgba(16, 185, 129, 0.34)'
    : isDark
      ? 'rgba(251, 191, 36, 0.44)'
      : 'rgba(245, 158, 11, 0.34)';

  const sparkColor = isPhp ? (isDark ? '#6EE7B7' : '#059669') : isDark ? '#FDE68A' : '#D97706';

  const amountShadow = isDark
    ? `0 2px 12px rgba(0,0,0,0.92), 0 0 22px ${glowColor}`
    : '0 2px 10px rgba(255,255,255,0.96), 0 0 14px rgba(255,255,255,0.92), 0 1px 2px rgba(15,23,42,0.32)';

  const dropPx = compact ? 52 : 84;
  const sparkScale = compact ? 0.62 : 1;

  return (
    <div
      key={event.key}
      role="status"
      aria-live="polite"
      aria-label={`+${formatCurrency(event.amount, event.currency)} added to jar`}
      data-deposit-popup="true"
      className={`pointer-events-none absolute inset-x-0 z-20 flex flex-col items-center justify-start ${
        compact ? '-top-0.5' : '-top-2.5 sm:-top-3'
      }`}
    >
      {/* Crisp floating +amount text cleanly above the lifting banknotes (zero box/card) */}
      <span
        className={`bl-jar-amount-float relative z-30 font-mono-num font-extrabold tracking-tight leading-none whitespace-nowrap ${
          compact ? 'text-sm sm:text-base' : 'text-xl sm:text-2xl'
        } ${amountColorClass}`}
        style={{ textShadow: amountShadow }}
      >
        +{formatCurrency(event.amount, event.currency)}
      </span>

      {/* Soft luminous mouth shimmer & delicate celebration sparkles */}
      <div className="relative flex items-center justify-center w-full" aria-hidden="true">
        <span
          className="bl-jar-rim-glow absolute rounded-full blur-md"
          style={{
            top: compact ? 38 : 66,
            width: compact ? 64 : 116,
            height: compact ? 18 : 28,
            background: `radial-gradient(ellipse at center, ${glowColor} 0%, transparent 72%)`,
          }}
        />
        {SPARKLES.map((sp, i) => (
          <svg
            key={i}
            viewBox="0 0 16 16"
            className="bl-jar-sparkle absolute"
            style={
              {
                top: compact ? 26 : 42,
                width: Math.max(5, sp.size * (compact ? 0.85 : 1.15)),
                height: Math.max(5, sp.size * (compact ? 0.85 : 1.15)),
                color: i % 3 === 0 ? '#FEF3C7' : sparkColor,
                animationDelay: `${sp.delay}ms`,
                '--sp-x': `${Math.round(sp.x * sparkScale)}px`,
                '--sp-y': `${Math.round(sp.y * sparkScale)}px`,
              } as React.CSSProperties
            }
          >
            <path
              fill="currentColor"
              d="M8 0L9.8 6.2L16 8L9.8 9.8L8 16L6.2 9.8L0 8L6.2 6.2Z"
            />
          </svg>
        ))}
      </div>

      {/* Pure real banknotes / coins lifting, fluttering in 3D, and plunging inside the open jar */}
      {pieces.length > 0 && (
        <div
          className={`flex items-center justify-center max-w-full ${
            compact
              ? 'mt-2.5 scale-[0.58] sm:scale-[0.72] origin-top'
              : `mt-4 ${!allCoins && pieces.length >= 4 ? 'scale-[0.9] sm:scale-[0.96]' : ''}`
          } ${spacingClass}`}
        >
          {pieces.map((piece, idx) => (
            <div
              key={piece.id}
              className="bl-jar-money-plunge shrink-0 drop-shadow-[0_10px_14px_rgba(0,0,0,0.34)]"
              style={
                {
                  animationDelay: `${piece.delay}ms`,
                  zIndex: idx + 1,
                  '--bill-rot': `${piece.rot}deg`,
                  '--bill-x': `${piece.arcX}px`,
                  '--bill-tilt': piece.tilt,
                  '--bill-drop': `${dropPx}px`,
                } as React.CSSProperties
              }
            >
              <CurrencyNoteArt
                meta={piece.meta}
                size={pieces.length === 1 ? 'md' : 'sm'}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
