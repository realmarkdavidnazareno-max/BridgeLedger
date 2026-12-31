import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Feather,
  List,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import type { JournalBookSettings, JournalEntry } from '../types';
import { CommunityPhotoLightbox } from './CommunityPhotoCollage';
import { CommunityVideoPlayer } from './CommunityVideoPlayer';
import {
  formatShortDateLabel,
  formatWeekdayShort,
  getJournalEntryMediaLabel,
  getJournalEntryPhotos,
  getJournalMoodDisplay,
  JOURNAL_MOOD_META,
  sanitizeJournalMedia,
} from '../utils/journal';
import {
  buildBookPages,
  findPageIndexForEntry,
  getJournalDateSpanLabel,
  JOURNAL_COVER_PALETTES,
  type BookPage,
} from '../utils/journalBook';
import { verifyPinHash } from '../utils/security';

interface JournalBook3DProps {
  entries: JournalEntry[];
  settings: JournalBookSettings;
  isLocked: boolean;
  onUnlock: () => void;
  onLockNow: () => void;
  onOpenSettings: () => void;
  onWriteNew: () => void;
  onEditEntry: (entry: JournalEntry) => void;
  onDeleteEntry: (id: string) => void;
}

const COVER_OPEN_MS = 780;
const LEAF_FLIP_MS = 580;

export const JournalBook3D: React.FC<JournalBook3DProps> = ({
  entries,
  settings,
  isLocked,
  onUnlock,
  onLockNow,
  onOpenSettings,
  onWriteNew,
  onEditEntry,
  onDeleteEntry,
}) => {
  const palette = JOURNAL_COVER_PALETTES[settings.coverTheme];
  const pages = useMemo(() => buildBookPages(entries), [entries]);
  const dateSpan = useMemo(() => getJournalDateSpanLabel(entries), [entries]);

  const [isOpen, setIsOpen] = useState(false);
  const [isOpeningCover, setIsOpeningCover] = useState(false);
  const [pageIdx, setPageIdx] = useState(0);
  const [flipState, setFlipState] = useState<{
    dir: 'next' | 'prev';
    from: BookPage;
    to: BookPage;
  } | null>(null);
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [shakeCover, setShakeCover] = useState(false);
  const [lightboxState, setLightboxState] = useState<{
    photos: string[];
    initialIndex: number;
    caption?: string;
  } | null>(null);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const timerRef = useRef<number | null>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);

  const safePageIdx = Math.min(pageIdx, Math.max(0, pages.length - 1));
  const currentPage = pages[safePageIdx] ?? pages[0];

  // Force book physically closed when locked
  useEffect(() => {
    if (isLocked) {
      setIsOpen(false);
      setIsOpeningCover(false);
      setFlipState(null);
    }
  }, [isLocked]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  useEffect(() => {
    if (showPinPrompt) {
      const id = window.setTimeout(() => pinInputRef.current?.focus(), 60);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [showPinPrompt]);

  const startOpenAnimation = () => {
    setShowPinPrompt(false);
    setPinInput('');
    setPinError(null);
    setIsOpeningCover(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setIsOpeningCover(false);
      setIsOpen(true);
    }, COVER_OPEN_MS);
  };

  const handleCoverAction = () => {
    if (isOpeningCover) return;
    if (isLocked) {
      setShowPinPrompt(true);
      setPinError(null);
      return;
    }
    startOpenAnimation();
  };

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings.pinHash || !settings.pinSalt) {
      onUnlock();
      startOpenAnimation();
      return;
    }
    setVerifying(true);
    setPinError(null);
    try {
      const ok = await verifyPinHash(pinInput, settings.pinHash, settings.pinSalt);
      if (!ok) {
        setPinError('Incorrect PIN. Try again.');
        setPinInput('');
        setShakeCover(true);
        window.setTimeout(() => setShakeCover(false), 380);
        return;
      }
      onUnlock();
      startOpenAnimation();
    } finally {
      setVerifying(false);
    }
  };

  const turnToPage = (targetIndex: number) => {
    const clamped = Math.max(0, Math.min(pages.length - 1, targetIndex));
    if (clamped === safePageIdx || flipState) return;
    const dir = clamped > safePageIdx ? 'next' : 'prev';
    const from = pages[safePageIdx];
    const to = pages[clamped];
    setFlipState({ dir, from, to });
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setPageIdx(clamped);
      setFlipState(null);
    }, LEAF_FLIP_MS);
  };

  // Keyboard arrow navigation when book is open
  useEffect(() => {
    if (!isOpen || isLocked) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' && safePageIdx < pages.length - 1) {
        e.preventDefault();
        turnToPage(safePageIdx + 1);
      } else if (e.key === 'ArrowLeft' && safePageIdx > 0) {
        e.preventDefault();
        turnToPage(safePageIdx - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const getPageLabel = (page: BookPage): string => {
    if (page.kind === 'title') return 'Cover';
    if (page.kind === 'contents') return 'Contents';
    return `p. ${page.pageNum} of ${entries.length}`;
  };

  const renderPageContent = (page: BookPage) => {
    if (page.kind === 'title') {
      return (
        <div className="h-full flex flex-col items-center justify-between text-center py-4 sm:py-6 px-2">
          <p className="text-[10px] font-mono-num tracking-[0.22em] uppercase text-stone-500 dark:text-slate-400">
            Ex Libris
          </p>

          <div className="space-y-3.5 max-w-[260px]">
            <div
              className="w-10 h-px mx-auto"
              style={{ background: palette.borderColor }}
            />
            <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-stone-900 dark:text-slate-50 leading-tight text-balance">
              {settings.title}
            </h3>
            <p className="font-editorial italic text-sm text-stone-600 dark:text-slate-300">
              by {settings.author}
            </p>
            <div
              className="w-10 h-px mx-auto"
              style={{ background: palette.borderColor }}
            />
            <p className="text-xs text-stone-500 dark:text-slate-400 font-mono-num">
              {page.totalEntries} {page.totalEntries === 1 ? 'page' : 'pages'} · {dateSpan}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-2 w-full max-w-[240px] sm:max-w-none sm:w-auto">
            <button
              type="button"
              onClick={onWriteNew}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Write New Page</span>
            </button>
            <button
              type="button"
              onClick={() => turnToPage(1)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-stone-300/80 dark:border-white/15 text-stone-700 dark:text-slate-200 hover:bg-stone-200/50 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer"
            >
              <List className="w-3.5 h-3.5" />
              <span>Contents</span>
            </button>
          </div>
        </div>
      );
    }

    if (page.kind === 'contents') {
      return (
        <div className="h-full flex flex-col min-h-0">
          <div className="pb-2.5 mb-2 border-b border-stone-300/60 dark:border-white/10 shrink-0">
            <h3 className="font-editorial text-lg font-semibold text-stone-900 dark:text-slate-50">
              Contents
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-slate-400">
              Tap any entry to flip straight to its page.
            </p>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain pr-1">
            {page.entries.length === 0 ? (
              <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center gap-2.5 py-8">
                <Feather className="w-5 h-5 text-amber-500" />
                <p className="font-editorial text-sm text-stone-700 dark:text-slate-200">
                  Every story begins with a blank page.
                </p>
                <p className="text-xs text-stone-500 dark:text-slate-400 max-w-[220px]">
                  Tap Write to record your first entry, photo, or video.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-stone-300/45 dark:divide-white/8">
                {page.entries.map((entry, idx) => {
                  const mediaLabel = getJournalEntryMediaLabel(entry);
                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        onClick={() => turnToPage(findPageIndexForEntry(pages, entry.id))}
                        className="w-full py-2.5 flex items-baseline justify-between gap-3 text-left group cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-editorial text-sm text-stone-800 dark:text-slate-100 group-hover:text-amber-700 dark:group-hover:text-amber-300 truncate transition-colors">
                            {entry.title}
                          </p>
                          <p className="text-[10px] font-mono-num text-stone-500 dark:text-slate-400">
                            {entry.date}
                            {mediaLabel ? ` · ${mediaLabel}` : ''}
                          </p>
                        </div>
                        <span className="text-[11px] font-mono-num text-stone-400 dark:text-slate-500 shrink-0">
                          p. {idx + 1}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-stone-300/40 dark:border-white/8 text-[10px] font-mono-num text-stone-400 dark:text-slate-500 shrink-0">
            <span>Table of Contents</span>
            <span>i</span>
          </div>
        </div>
      );
    }

    // Single Entry Page (1 entry per page, scrollable body inside fixed phone-friendly height)
    const { entry, pageNum } = page;
    const moodMeta = JOURNAL_MOOD_META[entry.mood];
    const media = sanitizeJournalMedia(entry);
    const photos = getJournalEntryPhotos(media);

    return (
      <article className="h-full flex flex-col min-h-0">
        {/* Page Header */}
        <div className="flex items-start justify-between gap-2 pb-2.5 mb-2.5 border-b border-stone-300/60 dark:border-white/10 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500 dark:text-slate-400 font-mono-num">
              <span>{formatWeekdayShort(entry.date)}</span>
              <span aria-hidden="true">·</span>
              <span>{formatShortDateLabel(entry.date)}</span>
              <span aria-hidden="true">·</span>
              <span className={moodMeta.colorClass}>{getJournalMoodDisplay(entry)}</span>
            </div>
            <h3 className="font-editorial mt-0.5 text-lg sm:text-xl font-semibold text-stone-900 dark:text-slate-50 leading-snug text-balance">
              {entry.title}
            </h3>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onEditEntry(entry)}
              aria-label={`Edit ${entry.title}`}
              className="p-1.5 rounded-lg text-stone-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-stone-200/60 dark:hover:bg-white/10 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteEntry(entry.id)}
              aria-label={`Delete ${entry.title}`}
              className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-stone-200/60 dark:hover:bg-white/10 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Scrollable Entry Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-3 pr-1">
          {entry.content && (
            <p className="text-[13.5px] sm:text-sm text-stone-700 dark:text-slate-200 whitespace-pre-wrap leading-[28px] font-editorial">
              {entry.content}
            </p>
          )}

          {media.mediaType === 'video' && (
            <div className="rounded-xl overflow-hidden bg-black ring-1 ring-black/15 dark:ring-white/10">
              <CommunityVideoPlayer
                src={media.mediaUrl}
                compact
                className="w-full max-h-[210px] object-contain bg-black"
              />
            </div>
          )}

          {photos.length > 0 && (
            <div
              className={`grid gap-1.5 ${
                photos.length === 1
                  ? 'grid-cols-1'
                  : photos.length === 2 || photos.length === 4
                    ? 'grid-cols-2'
                    : 'grid-cols-3'
              }`}
            >
              {photos.map((url, idx) => (
                <button
                  key={`${entry.id}-book-img-${idx}`}
                  type="button"
                  onClick={() =>
                    setLightboxState({
                      photos,
                      initialIndex: idx,
                      caption: entry.title,
                    })
                  }
                  aria-label={`Open photo ${idx + 1} from ${entry.title}`}
                  className={`relative overflow-hidden rounded-lg bg-stone-200/70 dark:bg-white/5 ring-1 ring-black/8 dark:ring-white/10 cursor-pointer ${
                    photos.length === 1 ? 'h-44 sm:h-52' : 'aspect-square'
                  }`}
                >
                  <img
                    src={url}
                    alt={`${entry.title} — photo ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}

          {entry.gratitude && (
            <div className="pt-2.5 border-t border-amber-500/25 text-xs text-stone-700 dark:text-amber-200 italic font-editorial">
              Highlight: {entry.gratitude}
            </div>
          )}
        </div>

        {/* Page Footer */}
        <div className="flex items-center justify-between pt-2.5 mt-2 border-t border-stone-300/40 dark:border-white/8 text-[10px] font-mono-num text-stone-400 dark:text-slate-500 shrink-0">
          <span className="truncate">{settings.title}</span>
          <span>p. {pageNum}</span>
        </div>
      </article>
    );
  };

  // Closed Hardcover Stage (fitted cleanly for phone screens too)
  if (!isOpen) {
    return (
      <section className="bl-card rounded-2xl p-4 sm:p-7 flex flex-col items-center gap-4 sm:gap-6">
        <div className="w-full flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {isLocked ? 'Locked volume' : 'Closed volume'} · {entries.length}{' '}
            {entries.length === 1 ? 'page' : 'pages'}
          </div>
          {!isLocked && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bl-card-inset text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white whitespace-nowrap cursor-pointer"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Customize</span>
            </button>
          )}
        </div>

        <div className="bl-book-stage w-full flex flex-col lg:flex-row items-center justify-center gap-5 sm:gap-8 py-2 sm:py-5">
          {/* 3D Hardcover Book Object */}
          <div className={`relative ${shakeCover ? 'bl-book-shake' : ''}`}>
            {/* Soft studio desk shadow beneath the standing volume */}
            <div
              className="bl-book-desk-shadow absolute -bottom-5 left-3 right-0 h-10 rounded-full"
              aria-hidden="true"
            />
            <div
              role="button"
              tabIndex={0}
              onClick={handleCoverAction}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleCoverAction();
                }
              }}
              aria-label={
                isLocked
                  ? `Unlock ${settings.title} by ${settings.author}`
                  : `Open ${settings.title} by ${settings.author}`
              }
              className={`relative w-[224px] h-[308px] sm:w-[278px] sm:h-[382px] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-r-xl ${
                isOpeningCover ? 'bl-book-preserve' : 'bl-book-cover-tilt'
              }`}
            >
              {/* Back hardcover board edge peeking out */}
              <div
                className="absolute top-[2px] -bottom-[6px] left-[2px] right-[-10px] rounded-r-xl rounded-l-[3px] shadow-2xl"
                style={{ background: palette.spineBg }}
                aria-hidden="true"
              />
              {/* Bottom gilded page block thickness */}
              <div
                className="absolute bottom-[-4px] left-[16px] right-[-7px] h-[10px] rounded-b-sm bl-book-bottom-edge"
                aria-hidden="true"
              />
              {/* Right gilded page block visible as cover swings open */}
              <div
                className="absolute inset-y-[5px] left-[16px] right-[-8px] rounded-r-lg bl-book-page-block-edge"
                aria-hidden="true"
              />
              {/* Silk burgundy ribbon bookmark peeking from bottom */}
              <div
                className="bl-book-ribbon absolute -bottom-8 left-[38%] w-4 sm:w-5 h-11 z-10 pointer-events-none"
                aria-hidden="true"
              />
              {/* Soft inner first page glimpsed during cover swing */}
              <div
                className="absolute inset-y-[7px] left-[18px] right-[2px] rounded-r-md bl-book-paper-right flex flex-col items-center justify-center px-6 text-center gap-2"
                aria-hidden="true"
              >
                <span className="text-[9px] font-mono-num tracking-[0.26em] uppercase text-stone-400">
                  Ex Libris
                </span>
                <p className="font-editorial italic text-sm sm:text-base text-stone-600 dark:text-slate-300">
                  {settings.title}
                </p>
                <div className="w-8 h-px bg-amber-600/40" />
              </div>

              {/* Swinging Hardcover Front Board */}
              <div
                className={`absolute inset-0 rounded-r-xl rounded-l-[5px] shadow-[0_28px_52px_-20px_rgba(12,8,4,0.72),inset_-2px_0_0_rgba(255,255,255,0.12)] overflow-hidden ${
                  isOpeningCover ? 'bl-book-cover-opening' : ''
                }`}
                style={{ background: palette.coverBg }}
              >
                <div className="absolute inset-0 bl-book-grain pointer-events-none" />

                {/* Left spine with curved sheen, hinge groove, and corded raised ribs */}
                <div
                  className="absolute left-0 top-0 bottom-0 w-7 sm:w-8 flex flex-col justify-between py-9"
                  style={{ background: palette.spineBg }}
                  aria-hidden="true"
                >
                  {[0, 1, 2, 3, 4].map((rib) => (
                    <span
                      key={rib}
                      className="block w-full h-[3px] shadow-[0_1px_1px_rgba(0,0,0,0.45),0_-1px_1px_rgba(255,255,255,0.18)] opacity-60"
                      style={{ background: palette.accent }}
                    />
                  ))}
                </div>
                <div
                  className="bl-book-spine-groove absolute left-6 sm:left-7 top-0 bottom-0 w-2.5 pointer-events-none"
                  aria-hidden="true"
                />

                {/* Inner double debossed foil border + corner brackets */}
                <div
                  className="absolute inset-y-4 right-4 left-10 sm:inset-y-5 sm:right-5 sm:left-12 border flex flex-col items-center justify-between px-3 py-5 sm:px-4 sm:py-7 text-center shadow-[inset_0_0_0_1px_rgba(0,0,0,0.2)]"
                  style={{ borderColor: palette.borderColor }}
                >
                  <div
                    className="absolute inset-[4px] border opacity-55 pointer-events-none"
                    style={{ borderColor: palette.borderColor }}
                    aria-hidden="true"
                  />
                  {/* Corner foil flourishes */}
                  <span className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-2 border-l-2 opacity-75" style={{ borderColor: palette.accent }} aria-hidden="true" />
                  <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t-2 border-r-2 opacity-75" style={{ borderColor: palette.accent }} aria-hidden="true" />
                  <span className="absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b-2 border-l-2 opacity-75" style={{ borderColor: palette.accent }} aria-hidden="true" />
                  <span className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b-2 border-r-2 opacity-75" style={{ borderColor: palette.accent }} aria-hidden="true" />

                  <p
                    className="relative text-[9.5px] font-mono-num tracking-[0.22em] uppercase"
                    style={{ color: palette.mutedText }}
                  >
                    {dateSpan}
                  </p>

                  <div className="relative space-y-2.5 w-full">
                    <div className="flex items-center justify-center gap-1.5 opacity-80">
                      <span className="w-5 h-px" style={{ background: palette.borderColor }} />
                      <Feather className="w-3.5 h-3.5" style={{ color: palette.accent }} />
                      <span className="w-5 h-px" style={{ background: palette.borderColor }} />
                    </div>
                    <h3
                      className="font-editorial text-xl sm:text-[26px] font-semibold leading-tight text-balance drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]"
                      style={{ color: palette.textColor }}
                    >
                      {settings.title}
                    </h3>
                    <div
                      className="w-10 h-px mx-auto"
                      style={{ background: palette.borderColor }}
                    />
                    <p
                      className="font-editorial italic text-xs sm:text-sm truncate"
                      style={{ color: palette.mutedText }}
                    >
                      {settings.author}
                    </p>
                  </div>

                  <p
                    className="relative text-[9.5px] font-mono-num tracking-[0.18em] uppercase"
                    style={{ color: palette.mutedText }}
                  >
                    {entries.length} {entries.length === 1 ? 'Page' : 'Pages'}
                  </p>
                </div>

                {/* Right-edge Brass Clasp & Lock when Lock Enabled */}
                {settings.lockEnabled && (
                  <div
                    className="absolute right-0 top-1/2 -translate-y-1/2 w-9 h-12 sm:w-10 sm:h-14 rounded-l-lg shadow-xl flex items-center justify-center border-y border-l border-black/30"
                    style={{ background: palette.claspMetal }}
                    aria-hidden="true"
                  >
                    {isLocked ? (
                      <Lock className="w-4 h-4 text-stone-950" />
                    ) : (
                      <LockOpen className="w-4 h-4 text-stone-950" />
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Companion Panel: Open CTA or PIN Unlock */}
          <div className="w-full max-w-xs space-y-3 text-center lg:text-left">
            <div className="space-y-0.5">
              <h3 className="font-editorial text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-50 text-balance">
                {settings.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                By {settings.author} · {dateSpan}
              </p>
            </div>

            {isLocked && showPinPrompt ? (
              <form onSubmit={handleVerifyPin} className="space-y-3 text-left">
                <div>
                  <label
                    htmlFor="book-unlock-pin"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Enter your PIN to unlock this book
                  </label>
                  <input
                    ref={pinInputRef}
                    id="book-unlock-pin"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••"
                    className="w-full px-3 py-2.5 text-center text-base font-mono-num tracking-[0.35em] rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
                {pinError && (
                  <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                    {pinError}
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={verifying || pinInput.length < 4}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-xs font-semibold disabled:opacity-45 whitespace-nowrap cursor-pointer"
                  >
                    <LockOpen className="w-3.5 h-3.5" />
                    <span>{verifying ? 'Unlocking…' : 'Unlock & Open'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowPinPrompt(false);
                      setPinInput('');
                      setPinError(null);
                    }}
                    className="px-3 py-2.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2">
                <button
                  type="button"
                  onClick={handleCoverAction}
                  disabled={isOpeningCover}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-sm font-semibold shadow-sm whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  {isLocked ? (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Unlock Book</span>
                    </>
                  ) : (
                    <>
                      <BookOpen className="w-4 h-4" />
                      <span>Open Book</span>
                    </>
                  )}
                </button>
                {!isLocked && (
                  <button
                    type="button"
                    onClick={onWriteNew}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold bl-card-inset text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Write Page</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  // Open Single-Page Animated 3D Book (fits cleanly on cellphone screens)
  const canPrev = safePageIdx > 0;
  const canNext = safePageIdx < pages.length - 1;
  const basePage = flipState
    ? flipState.dir === 'next'
      ? flipState.to
      : flipState.from
    : currentPage;

  const adjacentLeftPage = safePageIdx > 0 ? pages[safePageIdx - 1] : null;

  return (
    <section className="space-y-3 max-w-[980px] mx-auto w-full bl-book-spread-enter">
      {/* Compact Book Toolbar */}
      <div className="bl-card rounded-xl px-3.5 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-editorial text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {settings.title}
          </p>
          <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
            {getPageLabel(currentPage)} · {safePageIdx + 1} / {pages.length}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onWriteNew}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Write</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Customize book"
            className="p-1.5 rounded-lg bl-card-inset text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
          </button>
          {settings.lockEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              aria-label="Lock book"
              className="p-1.5 rounded-lg bl-card-inset text-amber-700 dark:text-amber-300 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            className="px-2 py-1.5 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {/* Realistic Hardcover Frame — 2-page spread on desktop, single-page curl on phone */}
      <div
        className="w-full overflow-visible rounded-2xl p-[8px] sm:p-3.5 shadow-[0_32px_60px_-24px_rgba(12,8,4,0.68)] relative"
        style={{ background: palette.coverBg }}
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchStartRef.current = t ? { x: t.clientX, y: t.clientY } : null;
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          if (!start) return;
          const t = e.changedTouches[0];
          if (!t) return;
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
            if (dx < 0 && canNext) turnToPage(safePageIdx + 1);
            else if (dx > 0 && canPrev) turnToPage(safePageIdx - 1);
          }
        }}
      >
        <div className="absolute inset-0 rounded-2xl bl-book-grain pointer-events-none" aria-hidden="true" />
        {/* Silk bookmark ribbon hanging out bottom center on desktop, right edge on mobile */}
        <div
          className="bl-book-ribbon absolute -bottom-7 left-[18%] lg:left-1/2 lg:-translate-x-1/2 w-4 h-10 z-30 pointer-events-none"
          aria-hidden="true"
        />

        {/* Desktop Realistic Two-Page Open Spread */}
        <div className="hidden lg:grid lg:grid-cols-2 relative h-[min(68dvh,590px)] min-h-[480px] rounded-lg overflow-hidden shadow-inner">
          {/* Left Page (Previous page or bookplate) */}
          <div className="relative bl-book-paper-left bl-book-stack-left p-6 overflow-hidden border-r border-stone-300/60 dark:border-slate-800/80">
            {adjacentLeftPage ? (
              <div className="opacity-95 h-full">{renderPageContent(adjacentLeftPage)}</div>
            ) : (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 space-y-3 text-stone-500 dark:text-slate-400">
                <Feather className="w-6 h-6 text-amber-600/70" />
                <p className="text-[10px] font-mono-num tracking-[0.26em] uppercase">Ex Libris</p>
                <h4 className="font-editorial text-2xl font-semibold text-stone-800 dark:text-slate-100">
                  {settings.title}
                </h4>
                <div className="w-12 h-px bg-amber-600/40" />
                <p className="font-editorial italic text-sm">{settings.author}</p>
                <p className="text-[11px] font-mono-num opacity-75">{dateSpan}</p>
              </div>
            )}
          </div>

          {/* Center Stitched Spine Gutter Crease */}
          <div
            className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-8 z-20"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(28,18,8,0.16) 44%, rgba(18,12,6,0.34) 50%, rgba(28,18,8,0.16) 56%, transparent 100%)',
            }}
            aria-hidden="true"
          />

          {/* Right Page (Current active page with smooth 3D turning leaf) */}
          <div className="relative bl-book-stage bl-book-preserve">
            <div className="absolute inset-0 bl-book-paper-right bl-book-stack-right p-6 overflow-hidden">
              {renderPageContent(basePage)}
            </div>

            {flipState && flipState.dir === 'next' && (
              <div
                className="absolute inset-0 bl-book-paper-right p-6 shadow-2xl bl-book-single-leaf-next pointer-events-none z-20 overflow-hidden"
                aria-hidden="true"
              >
                {renderPageContent(flipState.from)}
              </div>
            )}

            {flipState && flipState.dir === 'prev' && (
              <div
                className="absolute inset-0 bl-book-paper-right p-6 shadow-2xl bl-book-single-leaf-prev pointer-events-none z-20 overflow-hidden"
                aria-hidden="true"
              >
                {renderPageContent(flipState.to)}
              </div>
            )}
          </div>
        </div>

        {/* Mobile / Tablet Single-Page Hardcover Frame */}
        <div className="lg:hidden relative">
          <div
            className="absolute -left-1 top-0 bottom-0 w-[10px] rounded-l-md pointer-events-none"
            style={{ background: palette.spineBg }}
            aria-hidden="true"
          />
          <div className="bl-book-stage relative w-full h-[min(60dvh,510px)] min-h-[360px] bl-book-preserve ml-1">
            <div className="absolute inset-0 bl-book-paper-right bl-book-single-stack rounded-r-lg rounded-l-[2px] p-4 sm:p-6 overflow-hidden">
              {renderPageContent(basePage)}
            </div>

            {flipState && flipState.dir === 'next' && (
              <div
                className="absolute inset-0 bl-book-paper-right rounded-r-lg rounded-l-[2px] p-4 sm:p-6 shadow-2xl bl-book-single-leaf-next pointer-events-none z-20 overflow-hidden"
                aria-hidden="true"
              >
                {renderPageContent(flipState.from)}
              </div>
            )}

            {flipState && flipState.dir === 'prev' && (
              <div
                className="absolute inset-0 bl-book-paper-right rounded-r-lg rounded-l-[2px] p-4 sm:p-6 shadow-2xl bl-book-single-leaf-prev pointer-events-none z-20 overflow-hidden"
                aria-hidden="true"
              >
                {renderPageContent(flipState.to)}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Page-Turn Controls */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => turnToPage(safePageIdx - 1)}
          disabled={!canPrev || Boolean(flipState)}
          className="inline-flex items-center gap-1 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold bl-card text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 whitespace-nowrap cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Prev</span>
        </button>

        <button
          type="button"
          onClick={() => turnToPage(1)}
          disabled={Boolean(flipState)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono-num text-slate-500 dark:text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
        >
          <List className="w-3.5 h-3.5" />
          <span>
            {safePageIdx + 1} / {pages.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => turnToPage(safePageIdx + 1)}
          disabled={!canNext || Boolean(flipState)}
          className="inline-flex items-center gap-1 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold bl-card text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 whitespace-nowrap cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {lightboxState && (
        <CommunityPhotoLightbox
          photos={lightboxState.photos}
          initialIndex={lightboxState.initialIndex}
          caption={lightboxState.caption}
          authorName={settings.author}
          onClose={() => setLightboxState(null)}
        />
      )}
    </section>
  );
};
