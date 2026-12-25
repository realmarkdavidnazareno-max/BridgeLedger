import React, { useEffect, useState } from 'react';
import type { CurrencyDenominationMeta } from '../utils/currencyDetails';
import { getBanknoteImageUrl } from '../lib/banknoteAssets';

interface CurrencyNoteArtProps {
  meta: CurrencyDenominationMeta;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Renders sleek modern Taiwan NTD and Philippine PHP banknote artwork matching
 * the bright clean contemporary style (white-margin framing, left numerals,
 * security threads, foil stripes), plus finely milled metallic coins.
 */
export const CurrencyNoteArt: React.FC<CurrencyNoteArtProps> = ({
  meta,
  size = 'md',
  className = '',
}) => {
  const imageUrl = meta.kind === 'coin' ? null : getBanknoteImageUrl(meta.currency, meta.value);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl]);

  if (meta.kind === 'coin') {
    const dim =
      size === 'sm'
        ? 'w-10 h-10 text-[10px]'
        : size === 'lg'
          ? 'w-16 h-16 text-base'
          : 'w-12 h-12 text-xs';
    return (
      <div
        className={`relative rounded-full shrink-0 flex flex-col items-center justify-center font-mono-num font-extrabold shadow-[0_6px_14px_-4px_rgba(0,0,0,0.65)] border-2 border-amber-200/80 select-none ${dim} ${className}`}
        style={{
          background: `radial-gradient(circle at 30% 26%, ${meta.accentHex} 0%, ${meta.bgMid} 44%, ${meta.bgEnd} 86%, ${meta.bgStart} 100%)`,
          color: meta.inkHex,
        }}
        aria-label={meta.label}
      >
        <div className="absolute inset-[3px] rounded-full border border-dashed border-amber-100/55 pointer-events-none" />
        <div className="absolute inset-[6px] rounded-full border border-white/25 pointer-events-none" />
        <span className="leading-none tracking-tight drop-shadow-sm">
          {meta.currency === 'PHP' ? '₱' : '$'}
          {meta.value}
        </span>
      </div>
    );
  }

  const dims =
    size === 'sm'
      ? 'w-[92px] h-[46px]'
      : size === 'lg'
        ? 'w-[184px] h-[92px]'
        : 'w-[124px] h-[62px]';

  if (imageUrl && !imgFailed) {
    return (
      <div
        className={`relative rounded-[4px] shrink-0 overflow-hidden shadow-[0_8px_18px_-6px_rgba(0,0,0,0.65)] ring-1 ring-white/40 bg-white select-none ${dims} ${className}`}
        aria-label={meta.label}
      >
        <img
          src={imageUrl}
          alt={meta.label}
          referrerPolicy="no-referrer"
          draggable={false}
          loading="eager"
          decoding="sync"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover block"
        />
      </div>
    );
  }

  // Secondary denominations (₱100, ₱50, ₱20, NT$200, NT$2000) styled in matching bright modern layout
  const isPhp = meta.currency === 'PHP';
  return (
    <div
      className={`relative rounded-[4px] shrink-0 overflow-hidden shadow-[0_8px_18px_-6px_rgba(0,0,0,0.6)] ring-1 ring-slate-300/70 bg-white select-none ${dims} ${className}`}
      style={{
        background: `linear-gradient(100deg, ${meta.accentHex} 0%, #f8fafc 42%, ${meta.bgMid}38 72%, ${meta.accentHex} 100%)`,
        color: meta.bgStart,
      }}
      aria-label={meta.label}
    >
      {/* Crisp vertical color bar on left edge */}
      <div
        className="absolute inset-y-0 left-0 w-[26%]"
        style={{ background: `linear-gradient(180deg, ${meta.bgMid}55, ${meta.bgMid}22)` }}
      />
      {/* Diagonal geometric accent triangle (modern NGC feel) */}
      <div
        className="absolute right-[10%] top-[18%] w-[42%] h-[64%] opacity-25 pointer-events-none"
        style={{
          background: meta.bgMid,
          clipPath: 'polygon(0 0, 100% 50%, 0 100%)',
        }}
      />
      {/* Dashed vertical security thread */}
      <div
        className="absolute inset-y-0 right-[24%] w-[3px] pointer-events-none opacity-80"
        style={{
          backgroundImage: `repeating-linear-gradient(to bottom, #1e293b 0px, #1e293b 5px, transparent 5px, transparent 9px)`,
        }}
      />
      {/* Tiny round blue seal */}
      <div
        className="absolute top-[22%] right-[10%] rounded-full border border-sky-700/60 bg-sky-600/85"
        style={{ width: size === 'sm' ? '10px' : size === 'lg' ? '20px' : '14px', height: size === 'sm' ? '10px' : size === 'lg' ? '20px' : '14px' }}
      />
      {/* Large left denomination numeral */}
      <span
        className={`absolute left-[6%] top-1/2 -translate-y-1/2 font-extrabold leading-none tracking-tight ${
          isPhp ? '-rotate-90 origin-center' : ''
        }`}
        style={{
          fontSize: size === 'sm' ? '11px' : size === 'lg' ? '20px' : '14px',
          color: meta.bgStart,
        }}
      >
        {meta.value}
      </span>
      {/* Subtle header micro-mark */}
      <span
        className="absolute top-[4px] right-[6px] font-bold tracking-wider uppercase opacity-75"
        style={{ fontSize: size === 'sm' ? '5px' : size === 'lg' ? '8px' : '6px' }}
      >
        {isPhp ? 'PILIPINAS' : '中央銀行'}
      </span>
      {/* Bottom-right crisp numeral */}
      <span
        className="absolute bottom-[3px] right-[6px] font-mono-num font-extrabold leading-none opacity-90"
        style={{ fontSize: size === 'sm' ? '8px' : size === 'lg' ? '14px' : '10px' }}
      >
        {meta.value}
      </span>
    </div>
  );
};
