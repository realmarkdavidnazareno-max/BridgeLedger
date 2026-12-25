import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, RefreshCw, Sparkles, X } from 'lucide-react';
import { APP_VERSION, type ReleaseNote } from '../utils/appUpdates';

export interface LiveUpdateInfo {
  version: string;
  date?: string;
  title?: string;
  summary?: string;
}

interface WhatsNewPopupModalProps {
  open: boolean;
  releases: ReleaseNote[];
  liveUpdate: LiveUpdateInfo | null;
  onDismiss: () => void;
  onViewAll: () => void;
  onReloadForUpdate: () => void;
}

export const WhatsNewPopupModal: React.FC<WhatsNewPopupModalProps> = ({
  open,
  releases,
  liveUpdate,
  onDismiss,
  onViewAll,
  onReloadForUpdate,
}) => {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onDismiss]);

  if (!open || typeof document === 'undefined') return null;

  const primaryRelease = releases[0];
  const displayVersion = liveUpdate?.version || primaryRelease?.version || APP_VERSION;
  const displayDate = liveUpdate?.date || primaryRelease?.date || '';
  const displayTitle =
    liveUpdate?.title || primaryRelease?.title || "What's New in BudgetLedger";
  const displaySummary =
    liveUpdate?.summary ||
    primaryRelease?.summary ||
    'New features, improvements, and fixes are ready.';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="whats-new-popup-title"
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onDismiss}
    >
      <div
        className="bl-sheet-enter w-full sm:max-w-md max-h-[88dvh] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden flex flex-col pb-[env(safe-area-inset-bottom)] sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 bg-gradient-to-br from-sky-500/12 via-emerald-500/8 to-transparent">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 mt-0.5">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-sky-600 dark:text-sky-400">
                  {liveUpdate ? 'New Update Available' : 'Latest News & Updates'}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-mono-num font-bold">
                  v{displayVersion}
                </span>
              </div>
              <h2
                id="whats-new-popup-title"
                className="text-base font-bold text-slate-900 dark:text-slate-50 mt-0.5 leading-snug"
              >
                {displayTitle}
              </h2>
              {displayDate && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {displayDate}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close update news"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto overscroll-contain">
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {displaySummary}
          </p>

          {!liveUpdate && releases.length > 0 && (
            <div className="space-y-4">
              {releases.map((rel) => (
                <div
                  key={rel.version}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 space-y-2.5"
                >
                  {releases.length > 1 && (
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {rel.title}
                      </p>
                      <span className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
                        v{rel.version}
                      </span>
                    </div>
                  )}
                  <ul className="space-y-2">
                    {rel.highlights.map((item, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}

          {liveUpdate && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200 leading-relaxed">
              A newer version of BudgetLedger has been published. Tap{' '}
              <strong>Update &amp; Reload Now</strong> to load the latest features and fixes right
              away.
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2.5 shrink-0 bg-white dark:bg-[#0F172A]">
          {liveUpdate ? (
            <>
              <button
                type="button"
                onClick={onDismiss}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Later
              </button>
              <button
                type="button"
                onClick={onReloadForUpdate}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors active:scale-[0.98] cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Update &amp; Reload Now</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onViewAll}
                className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                All Updates
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="flex-1 py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors active:scale-[0.98] cursor-pointer"
              >
                Got It
              </button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
