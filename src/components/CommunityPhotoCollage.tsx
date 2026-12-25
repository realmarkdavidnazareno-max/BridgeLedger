import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Images,
  Trash2,
  X,
} from 'lucide-react';
import type { SocialCollageLayout } from '../types';
import {
  COLLAGE_LAYOUT_OPTIONS,
  getVisibleTileLimit,
  MAX_COLLAGE_PHOTOS,
  resolveEffectiveCollageLayout,
  sanitizeCollageLayout,
  type ResolvedCollageLayout,
} from '../utils/collage';

interface CommunityPhotoLightboxProps {
  photos: ReadonlyArray<string>;
  initialIndex: number;
  caption?: string;
  authorName?: string;
  onClose: () => void;
}

export const CommunityPhotoLightbox: React.FC<CommunityPhotoLightboxProps> = ({
  photos,
  initialIndex,
  caption,
  authorName,
  onClose,
}) => {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(photos.length - 1, initialIndex))
  );
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    setIndex(Math.max(0, Math.min(photos.length - 1, initialIndex)));
  }, [initialIndex, photos.length]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight' && photos.length > 1) {
        event.preventDefault();
        setIndex((prev) => (prev + 1) % photos.length);
      } else if (event.key === 'ArrowLeft' && photos.length > 1) {
        event.preventDefault();
        setIndex((prev) => (prev - 1 + photos.length) % photos.length);
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose, photos.length]);

  if (photos.length === 0) return null;

  const activePhoto = photos[index] || photos[0];
  const goPrev = () => setIndex((prev) => (prev - 1 + photos.length) % photos.length);
  const goNext = () => setIndex((prev) => (prev + 1) % photos.length);

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Photo gallery viewer (${index + 1} of ${photos.length})`}
      className="fixed inset-0 z-[120] flex flex-col bg-[#050505]/95 backdrop-blur-md text-white select-none"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 border-b border-white/10 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-mono-num font-semibold tracking-wide text-white/90 shrink-0">
            {index + 1} / {photos.length}
          </span>
          {authorName && (
            <span className="text-xs text-white/65 truncate border-l border-white/15 pl-3">
              {authorName}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photo viewer"
          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Main Stage */}
      <div
        className="relative flex-1 min-h-0 flex items-center justify-center px-3 py-4 sm:px-14"
        onClick={onClose}
        onTouchStart={(e) => {
          touchStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = touchStartXRef.current;
          touchStartXRef.current = null;
          if (startX === null || photos.length <= 1) return;
          const endX = e.changedTouches[0]?.clientX ?? startX;
          const delta = endX - startX;
          if (delta <= -45) goNext();
          else if (delta >= 45) goPrev();
        }}
      >
        {photos.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            aria-label="Previous photo"
            className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/12 hover:bg-white/24 text-white items-center justify-center transition-colors cursor-pointer z-10"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={activePhoto}
          alt={
            caption
              ? `${caption.slice(0, 80)} (${index + 1} of ${photos.length})`
              : `Photo ${index + 1} of ${photos.length}`
          }
          referrerPolicy="no-referrer"
          onClick={(e) => e.stopPropagation()}
          className="max-h-full max-w-full object-contain rounded-xl shadow-2xl"
        />

        {photos.length > 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            aria-label="Next photo"
            className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/12 hover:bg-white/24 text-white items-center justify-center transition-colors cursor-pointer z-10"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Caption & Thumbnail Filmstrip */}
      {(caption || photos.length > 1) && (
        <div
          className="px-4 py-3 sm:px-6 border-t border-white/10 space-y-2.5 shrink-0 bg-black/50"
          onClick={(e) => e.stopPropagation()}
        >
          {caption && (
            <p className="text-xs sm:text-sm text-white/85 text-center max-w-2xl mx-auto line-clamp-2">
              {caption}
            </p>
          )}
          {photos.length > 1 && (
            <div className="flex items-center justify-center gap-2 overflow-x-auto py-0.5">
              {photos.map((url, idx) => (
                <button
                  key={`${idx}-${url.slice(0, 24)}`}
                  type="button"
                  onClick={() => setIndex(idx)}
                  aria-label={`Jump to photo ${idx + 1}`}
                  aria-current={idx === index ? 'true' : undefined}
                  className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-lg overflow-hidden shrink-0 transition-all cursor-pointer ${
                    idx === index
                      ? 'ring-2 ring-amber-400 opacity-100 scale-105'
                      : 'opacity-50 hover:opacity-85 ring-1 ring-white/15'
                  }`}
                >
                  <img
                    src={url}
                    alt={`Thumbnail ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

const CollageLayoutGlyph: React.FC<{ layout: SocialCollageLayout; active: boolean }> = ({
  layout,
  active,
}) => {
  const fill = active ? 'currentColor' : 'currentColor';
  const dim = active ? 0.92 : 0.65;
  switch (layout) {
    case 'grid':
      return (
        <svg viewBox="0 0 18 14" className="w-4 h-3.5 shrink-0" aria-hidden="true">
          <rect x="1" y="1" width="7" height="5.2" rx="1.2" fill={fill} opacity={dim} />
          <rect x="10" y="1" width="7" height="5.2" rx="1.2" fill={fill} opacity={dim} />
          <rect x="1" y="7.8" width="7" height="5.2" rx="1.2" fill={fill} opacity={dim} />
          <rect x="10" y="7.8" width="7" height="5.2" rx="1.2" fill={fill} opacity={dim} />
        </svg>
      );
    case 'split':
      return (
        <svg viewBox="0 0 18 14" className="w-4 h-3.5 shrink-0" aria-hidden="true">
          <rect x="1" y="1" width="7.2" height="12" rx="1.2" fill={fill} opacity={dim} />
          <rect x="9.8" y="1" width="7.2" height="12" rx="1.2" fill={fill} opacity={dim} />
        </svg>
      );
    case 'spotlight':
      return (
        <svg viewBox="0 0 18 14" className="w-4 h-3.5 shrink-0" aria-hidden="true">
          <rect x="1" y="1" width="16" height="7" rx="1.2" fill={fill} opacity={dim} />
          <rect x="1" y="9.4" width="4.5" height="3.6" rx="1" fill={fill} opacity={dim} />
          <rect x="6.75" y="9.4" width="4.5" height="3.6" rx="1" fill={fill} opacity={dim} />
          <rect x="12.5" y="9.4" width="4.5" height="3.6" rx="1" fill={fill} opacity={dim} />
        </svg>
      );
    case 'mosaic':
      return (
        <svg viewBox="0 0 18 14" className="w-4 h-3.5 shrink-0" aria-hidden="true">
          <rect x="1" y="1" width="9.5" height="6.2" rx="1.2" fill={fill} opacity={dim} />
          <rect x="12" y="1" width="5" height="6.2" rx="1.2" fill={fill} opacity={dim} />
          <rect x="1" y="8.6" width="4.6" height="4.4" rx="1" fill={fill} opacity={dim} />
          <rect x="6.7" y="8.6" width="4.6" height="4.4" rx="1" fill={fill} opacity={dim} />
          <rect x="12.4" y="8.6" width="4.6" height="4.4" rx="1" fill={fill} opacity={dim} />
        </svg>
      );
    case 'strip':
      return (
        <svg viewBox="0 0 18 14" className="w-4 h-3.5 shrink-0" aria-hidden="true">
          <rect x="1" y="2" width="10.5" height="10" rx="1.4" fill={fill} opacity={dim} />
          <rect x="13" y="2" width="4" height="10" rx="1.2" fill={fill} opacity={dim * 0.7} />
        </svg>
      );
    case 'auto':
    default:
      return (
        <svg viewBox="0 0 18 14" className="w-4 h-3.5 shrink-0" aria-hidden="true">
          <rect x="1" y="1" width="9.5" height="12" rx="1.2" fill={fill} opacity={dim} />
          <rect x="12" y="1" width="5" height="5.2" rx="1.1" fill={fill} opacity={dim} />
          <rect x="12" y="7.8" width="5" height="5.2" rx="1.1" fill={fill} opacity={dim} />
        </svg>
      );
  }
};

export interface CommunityPhotoCollageProps {
  photos: ReadonlyArray<string>;
  layout?: SocialCollageLayout;
  caption?: string;
  authorName?: string;
  editable?: boolean;
  compact?: boolean;
  onLayoutChange?: (next: SocialCollageLayout) => void;
  onRemovePhoto?: (index: number) => void;
  onReorderPhoto?: (fromIndex: number, toIndex: number) => void;
  onAddMorePhotos?: () => void;
  onClearAll?: () => void;
}

export const CommunityPhotoCollage: React.FC<CommunityPhotoCollageProps> = ({
  photos,
  layout = 'auto',
  caption,
  authorName,
  editable = false,
  compact = false,
  onLayoutChange,
  onRemovePhoto,
  onReorderPhoto,
  onAddMorePhotos,
  onClearAll,
}) => {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [stripActiveIdx, setStripActiveIdx] = useState(0);
  const stripRef = useRef<HTMLDivElement>(null);

  const safeLayout = sanitizeCollageLayout(layout);
  const resolved: ResolvedCollageLayout = resolveEffectiveCollageLayout(safeLayout, photos.length);
  const visibleLimit = getVisibleTileLimit(resolved, photos.length);
  const overflowCount = Math.max(0, photos.length - visibleLimit);

  if (photos.length === 0) return null;

  const handleTileClick = (idx: number) => {
    setLightboxIndex(idx);
  };

  const renderTile = (url: string, idx: number, extraClassName = '', isLastVisible = false) => {
    const showOverflow = isLastVisible && overflowCount > 0;
    return (
      <div
        key={`${idx}-${url.slice(0, 28)}`}
        className={`relative overflow-hidden rounded-xl bg-slate-900/5 dark:bg-white/[0.04] group ${extraClassName}`}
      >
        <button
          type="button"
          onClick={() => handleTileClick(idx)}
          aria-label={
            showOverflow
              ? `Open gallery: ${overflowCount} more photos`
              : `View photo ${idx + 1} of ${photos.length}`
          }
          className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 cursor-pointer"
        >
          <img
            src={url}
            alt={
              caption
                ? `${caption.slice(0, 70)} — photo ${idx + 1}`
                : `Photo ${idx + 1} by ${authorName || 'member'}`
            }
            loading="lazy"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
          {showOverflow && (
            <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px] flex flex-col items-center justify-center text-white">
              <span className="text-2xl sm:text-3xl font-bold font-mono-num tracking-tight">
                +{overflowCount}
              </span>
              <span className="text-[11px] font-medium text-white/85 mt-0.5">
                more {overflowCount === 1 ? 'photo' : 'photos'}
              </span>
            </div>
          )}
        </button>

        {editable && (
          <>
            <div className="absolute top-1.5 right-1.5 flex items-center gap-1 z-10">
              {onRemovePhoto && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemovePhoto(idx);
                  }}
                  aria-label={`Remove photo ${idx + 1}`}
                  title="Remove photo"
                  className="w-6 h-6 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {onReorderPhoto && photos.length > 1 && (
              <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1 z-10">
                <span className="px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-mono-num font-semibold">
                  {idx + 1}
                </span>
                {idx > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReorderPhoto(idx, idx - 1);
                    }}
                    aria-label={`Move photo ${idx + 1} earlier`}
                    title="Move earlier"
                    className="w-6 h-6 rounded-md bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                )}
                {idx < photos.length - 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onReorderPhoto(idx, idx + 1);
                    }}
                    aria-label={`Move photo ${idx + 1} later`}
                    title="Move later"
                    className="w-6 h-6 rounded-md bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const scrollStripBy = (dir: -1 | 1) => {
    const el = stripRef.current;
    if (!el) return;
    const step = Math.max(220, Math.round(el.clientWidth * 0.82));
    el.scrollBy({ left: dir * step, behavior: 'smooth' });
  };

  const handleStripScroll = () => {
    const el = stripRef.current;
    if (!el || photos.length <= 1) return;
    const maxScroll = Math.max(1, el.scrollWidth - el.clientWidth);
    const ratio = el.scrollLeft / maxScroll;
    const nextIdx = Math.round(ratio * (photos.length - 1));
    setStripActiveIdx(Math.max(0, Math.min(photos.length - 1, nextIdx)));
  };

  const renderCollageCanvas = () => {
    const visible = photos.slice(0, visibleLimit);
    const tallH = compact ? 'h-56 sm:h-64' : 'h-64 sm:h-80';
    const heroH = compact ? 'h-48 sm:h-56' : 'h-56 sm:h-68';
    const subH = compact ? 'h-24 sm:h-28' : 'h-28 sm:h-34';

    // 1. FILMSTRIP / HORIZONTAL GALLERY
    if (resolved === 'strip') {
      return (
        <div className="relative">
          <div
            ref={stripRef}
            onScroll={handleStripScroll}
            className="flex gap-2 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {photos.map((url, idx) => (
              <div
                key={`strip-${idx}-${url.slice(0, 24)}`}
                className={`snap-center shrink-0 ${
                  photos.length === 2 ? 'w-[84%] sm:w-[78%]' : 'w-[82%] sm:w-[74%]'
                } ${tallH}`}
              >
                {renderTile(url, idx, 'w-full h-full')}
              </div>
            ))}
          </div>

          {photos.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => scrollStripBy(-1)}
                aria-label="Scroll previous photo"
                className="hidden sm:flex absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white items-center justify-center backdrop-blur-xs transition-opacity cursor-pointer z-10"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollStripBy(1)}
                aria-label="Scroll next photo"
                className="hidden sm:flex absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white items-center justify-center backdrop-blur-xs transition-opacity cursor-pointer z-10"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/65 text-white text-[11px] font-mono-num font-semibold backdrop-blur-xs pointer-events-none">
                {stripActiveIdx + 1} / {photos.length}
              </div>
            </>
          )}
        </div>
      );
    }

    // 2. SPLIT (tall vertical editorial columns)
    if (resolved === 'split') {
      if (visible.length === 2) {
        return (
          <div className="grid grid-cols-2 gap-1.5">
            {visible.map((url, idx) => renderTile(url, idx, tallH, idx === visible.length - 1))}
          </div>
        );
      }
      if (visible.length === 3) {
        return (
          <div className="grid grid-cols-3 gap-1.5">
            {visible.map((url, idx) =>
              renderTile(
                url,
                idx,
                compact ? 'h-48 sm:h-56' : 'h-56 sm:h-72',
                idx === visible.length - 1
              )
            )}
          </div>
        );
      }
      return (
        <div className="grid grid-cols-2 gap-1.5">
          {visible.map((url, idx) =>
            renderTile(
              url,
              idx,
              compact ? 'h-40 sm:h-44' : 'h-44 sm:h-52',
              idx === visible.length - 1
            )
          )}
        </div>
      );
    }

    // 3. SPOTLIGHT (hero showcase + companion strip)
    if (resolved === 'spotlight') {
      if (visible.length === 2) {
        return (
          <div className="grid grid-cols-12 gap-1.5">
            {renderTile(visible[0], 0, `col-span-8 ${tallH}`)}
            {renderTile(visible[1], 1, `col-span-4 ${tallH}`, true)}
          </div>
        );
      }
      if (visible.length === 3) {
        return (
          <div className="grid grid-cols-12 grid-rows-2 gap-1.5">
            {renderTile(
              visible[0],
              0,
              `col-span-7 row-span-2 ${compact ? 'h-56 sm:h-64' : 'h-64 sm:h-80'}`
            )}
            {renderTile(visible[1], 1, 'col-span-5 h-full')}
            {renderTile(visible[2], 2, 'col-span-5 h-full', true)}
          </div>
        );
      }
      return (
        <div className="space-y-1.5">
          {renderTile(visible[0], 0, `w-full ${heroH}`)}
          <div className="grid grid-cols-3 gap-1.5">
            {visible.slice(1).map((url, offset) => {
              const idx = offset + 1;
              return renderTile(url, idx, subH, idx === visible.length - 1);
            })}
          </div>
        </div>
      );
    }

    // 4. MOSAIC (editorial bento)
    if (resolved === 'mosaic') {
      if (visible.length === 2) {
        return (
          <div className="grid grid-cols-12 gap-1.5">
            {renderTile(visible[0], 0, `col-span-7 ${tallH}`)}
            {renderTile(visible[1], 1, `col-span-5 ${tallH}`, true)}
          </div>
        );
      }
      if (visible.length === 3) {
        return (
          <div className="space-y-1.5">
            {renderTile(visible[0], 0, `w-full ${compact ? 'h-44 sm:h-52' : 'h-52 sm:h-60'}`)}
            <div className="grid grid-cols-12 gap-1.5">
              {renderTile(visible[1], 1, `col-span-7 ${compact ? 'h-32 sm:h-36' : 'h-36 sm:h-44'}`)}
              {renderTile(
                visible[2],
                2,
                `col-span-5 ${compact ? 'h-32 sm:h-36' : 'h-36 sm:h-44'}`,
                true
              )}
            </div>
          </div>
        );
      }
      if (visible.length === 4) {
        const rowH = compact ? 'h-36 sm:h-40' : 'h-40 sm:h-48';
        return (
          <div className="space-y-1.5">
            <div className="grid grid-cols-12 gap-1.5">
              {renderTile(visible[0], 0, `col-span-7 ${rowH}`)}
              {renderTile(visible[1], 1, `col-span-5 ${rowH}`)}
            </div>
            <div className="grid grid-cols-12 gap-1.5">
              {renderTile(visible[2], 2, `col-span-5 ${rowH}`)}
              {renderTile(visible[3], 3, `col-span-7 ${rowH}`, true)}
            </div>
          </div>
        );
      }
      // 5+ photos: classic 2-over-3 editorial mosaic
      return (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            {renderTile(visible[0], 0, compact ? 'h-40 sm:h-44' : 'h-44 sm:h-52')}
            {renderTile(visible[1], 1, compact ? 'h-40 sm:h-44' : 'h-44 sm:h-52')}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {visible.slice(2, 5).map((url, offset) => {
              const idx = offset + 2;
              return renderTile(url, idx, subH, idx === visible.length - 1);
            })}
          </div>
        </div>
      );
    }

    // 5. GRID (balanced uniform square grid, shows all up to 9 photos)
    const gridColsClass =
      visible.length === 2 || visible.length === 4 ? 'grid-cols-2' : 'grid-cols-3';
    return (
      <div className={`grid ${gridColsClass} gap-1.5`}>
        {visible.map((url, idx) =>
          renderTile(url, idx, 'aspect-square', idx === visible.length - 1)
        )}
      </div>
    );
  };

  return (
    <div className="space-y-2.5">
      {/* Editable Layout Toolbar (Composer Only) */}
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="radiogroup"
            aria-label="Collage layout"
            className="flex items-center gap-0.5 p-1 rounded-xl bg-slate-100/90 dark:bg-white/[0.06] ring-1 ring-black/6 dark:ring-white/10 overflow-x-auto max-w-full"
          >
            {COLLAGE_LAYOUT_OPTIONS.map((opt) => {
              const active = safeLayout === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onLayoutChange?.(opt.id)}
                  title={`${opt.label} · ${opt.shortHint}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer shrink-0 ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs ring-1 ring-black/8 dark:ring-white/12'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <CollageLayoutGlyph layout={opt.id} active={active} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-200">
              {photos.length}/{MAX_COLLAGE_PHOTOS}
            </span>
            {onAddMorePhotos && photos.length < MAX_COLLAGE_PHOTOS && (
              <button
                type="button"
                onClick={onAddMorePhotos}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-500/20 transition-colors cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            )}
            {onClearAll && (
              <button
                type="button"
                onClick={onClearAll}
                aria-label="Remove all collage photos"
                title="Clear all photos"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-500/10 font-medium transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Collage Frame */}
      <div className="p-1.5 rounded-2xl bg-white/80 dark:bg-white/[0.04] ring-1 ring-black/8 dark:ring-white/10">
        {renderCollageCanvas()}

        {/* Subtle Gallery Footer on Published Collages */}
        {!editable && photos.length > 1 && (
          <div className="flex items-center justify-between gap-2 px-1.5 pt-2 pb-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Images className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span className="font-mono-num">{photos.length} photos</span>
            </span>
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="font-semibold text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 transition-colors cursor-pointer"
            >
              View gallery
            </button>
          </div>
        )}
      </div>

      {/* Editable Order Strip when overflow hides tiles in preview so all 9 photos stay manageable */}
      {editable && overflowCount > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {photos.map((url, idx) => (
            <div
              key={`tray-${idx}-${url.slice(0, 20)}`}
              className="relative w-12 h-12 rounded-lg overflow-hidden shrink-0 ring-1 ring-black/10 dark:ring-white/15 group"
            >
              <img
                src={url}
                alt={`Collage slot ${idx + 1}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/70 text-white text-[9px] font-mono-num font-bold">
                {idx + 1}
              </span>
              {onRemovePhoto && (
                <button
                  type="button"
                  onClick={() => onRemovePhoto(idx)}
                  aria-label={`Remove photo ${idx + 1} from collage`}
                  className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Full-Screen Gallery Lightbox */}
      {lightboxIndex !== null && (
        <CommunityPhotoLightbox
          photos={photos}
          initialIndex={lightboxIndex}
          caption={caption}
          authorName={authorName}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
};
