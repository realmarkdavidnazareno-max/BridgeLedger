import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Check, Lock, LockOpen, ShieldCheck, X } from 'lucide-react';
import type { JournalBookSettings, JournalCoverTheme, JournalViewMode } from '../types';
import {
  JOURNAL_BOOK_LIMITS,
  JOURNAL_COVER_PALETTES,
  JOURNAL_COVER_THEME_LIST,
} from '../utils/journalBook';
import { hashPin, validatePinFormat, verifyPinHash } from '../utils/security';

interface JournalBookSettingsModalProps {
  open: boolean;
  settings: JournalBookSettings;
  onClose: () => void;
  onSave: (next: JournalBookSettings) => void;
}

type LockAction = 'keep' | 'set' | 'change' | 'remove';

export const JournalBookSettingsModal: React.FC<JournalBookSettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(settings.title);
  const [author, setAuthor] = useState(settings.author);
  const [coverTheme, setCoverTheme] = useState<JournalCoverTheme>(settings.coverTheme);
  const [viewMode, setViewMode] = useState<JournalViewMode>(settings.viewMode);
  const [lockAction, setLockAction] = useState<LockAction>('keep');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(settings.title);
    setAuthor(settings.author);
    setCoverTheme(settings.coverTheme);
    setViewMode(settings.viewMode);
    setLockAction('keep');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setError(null);
    setSaving(false);
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const previewPalette = JOURNAL_COVER_PALETTES[coverTheme];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim().slice(0, JOURNAL_BOOK_LIMITS.titleMax) || 'My Personal Journal';
    const cleanAuthor = author.trim().slice(0, JOURNAL_BOOK_LIMITS.authorMax) || 'Personal Author';

    let nextLockEnabled = settings.lockEnabled;
    let nextPinHash = settings.pinHash;
    let nextPinSalt = settings.pinSalt;

    try {
      setSaving(true);
      if (lockAction === 'set') {
        const fmt = validatePinFormat(newPin);
        if (!fmt.ok) {
          setError(fmt.error ?? 'Invalid PIN.');
          return;
        }
        if (newPin !== confirmPin) {
          setError('New PIN and confirmation do not match.');
          return;
        }
        const hashed = await hashPin(newPin);
        nextLockEnabled = true;
        nextPinHash = hashed.hash;
        nextPinSalt = hashed.salt;
      } else if (lockAction === 'change') {
        if (!settings.pinHash || !settings.pinSalt) {
          setError('Current lock credentials could not be read.');
          return;
        }
        const okCurrent = await verifyPinHash(currentPin, settings.pinHash, settings.pinSalt);
        if (!okCurrent) {
          setError('Current PIN is incorrect.');
          return;
        }
        const fmt = validatePinFormat(newPin);
        if (!fmt.ok) {
          setError(fmt.error ?? 'Invalid new PIN.');
          return;
        }
        if (newPin !== confirmPin) {
          setError('New PIN and confirmation do not match.');
          return;
        }
        const hashed = await hashPin(newPin);
        nextLockEnabled = true;
        nextPinHash = hashed.hash;
        nextPinSalt = hashed.salt;
      } else if (lockAction === 'remove') {
        if (settings.pinHash && settings.pinSalt) {
          const okCurrent = await verifyPinHash(currentPin, settings.pinHash, settings.pinSalt);
          if (!okCurrent) {
            setError('Enter your current PIN to remove the journal lock.');
            return;
          }
        }
        nextLockEnabled = false;
        nextPinHash = undefined;
        nextPinSalt = undefined;
      }

      onSave({
        title: cleanTitle,
        author: cleanAuthor,
        coverTheme,
        viewMode,
        lockEnabled: nextLockEnabled,
        ...(nextLockEnabled && nextPinHash && nextPinSalt
          ? { pinHash: nextPinHash, pinSalt: nextPinSalt }
          : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update book settings.');
    } finally {
      setSaving(false);
    }
  };

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="journal-book-settings-title"
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/12 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            <h2
              id="journal-book-settings-title"
              className="font-editorial text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              Customize Journal Book
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close book settings"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Live mini cover preview */}
          <div className="flex items-center justify-center py-3 rounded-xl bg-slate-100/80 dark:bg-slate-950/60">
            <div
              className="relative w-36 h-48 rounded-r-md rounded-l-[2px] flex flex-col justify-between p-3.5 shadow-xl bl-book-grain overflow-hidden"
              style={{
                background: previewPalette.coverBg,
                color: previewPalette.textColor,
              }}
            >
              <div
                className="absolute left-0 top-0 bottom-0 w-3 opacity-90"
                style={{ background: previewPalette.spineBg }}
              />
              <div
                className="ml-2 h-full flex flex-col items-center justify-between border px-2 py-3 text-center"
                style={{ borderColor: previewPalette.borderColor }}
              >
                <span className="text-[8px] tracking-[0.18em] uppercase" style={{ color: previewPalette.mutedText }}>
                  Journal
                </span>
                <div className="space-y-1.5 w-full">
                  <p className="font-editorial text-xs font-semibold leading-tight line-clamp-3">
                    {title.trim() || 'My Personal Journal'}
                  </p>
                  <div className="w-6 h-px mx-auto" style={{ background: previewPalette.borderColor }} />
                  <p className="text-[9px] truncate" style={{ color: previewPalette.mutedText }}>
                    {author.trim() || 'Personal Author'}
                  </p>
                </div>
                {(settings.lockEnabled && lockAction !== 'remove') || lockAction === 'set' ? (
                  <Lock className="w-3 h-3" style={{ color: previewPalette.accent }} />
                ) : (
                  <span className="w-2 h-2" />
                )}
              </div>
            </div>
          </div>

          {/* Book Title & Author */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="book-title-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Book title
              </label>
              <input
                id="book-title-input"
                type="text"
                maxLength={JOURNAL_BOOK_LIMITS.titleMax}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Life in Taiwan"
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-300/80 dark:border-white/12 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
            <div>
              <label
                htmlFor="book-author-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Author
              </label>
              <input
                id="book-author-input"
                type="text"
                maxLength={JOURNAL_BOOK_LIMITS.authorMax}
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Your name"
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-300/80 dark:border-white/12 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Cover Color Swatches */}
          <div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Cover binding
            </p>
            <div className="grid grid-cols-5 gap-2">
              {JOURNAL_COVER_THEME_LIST.map((palette) => {
                const active = coverTheme === palette.id;
                return (
                  <button
                    key={palette.id}
                    type="button"
                    onClick={() => setCoverTheme(palette.id)}
                    aria-pressed={active}
                    className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border transition-all cursor-pointer ${
                      active
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25'
                    }`}
                  >
                    <span
                      className="w-8 h-8 rounded-lg shadow-inner flex items-center justify-center ring-1 ring-black/15"
                      style={{ background: palette.coverBg }}
                    >
                      {active && (
                        <Check
                          className="w-3.5 h-3.5"
                          style={{ color: palette.accent }}
                        />
                      )}
                    </span>
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {palette.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Reading Style */}
          <div>
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Reading style
            </p>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
              {(
                [
                  { id: '2d', label: '2D Notepad' },
                  { id: '3d', label: '3D Book' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setViewMode(opt.id)}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    viewMode === opt.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Optional Journal Lock */}
          <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {settings.lockEnabled ? (
                  <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                ) : (
                  <LockOpen className="w-4 h-4 text-slate-400" />
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Journal Lock
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {settings.lockEnabled
                      ? 'Protected with a 4–6 digit PIN clasp.'
                      : 'Optional PIN lock to keep your book private.'}
                  </p>
                </div>
              </div>

              {!settings.lockEnabled ? (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setLockAction(lockAction === 'set' ? 'keep' : 'set');
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-200 hover:bg-amber-500/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lockAction === 'set' ? 'Cancel Lock' : 'Add Lock'}
                </button>
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setCurrentPin('');
                      setNewPin('');
                      setConfirmPin('');
                      setLockAction(lockAction === 'change' ? 'keep' : 'change');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 whitespace-nowrap cursor-pointer"
                  >
                    Change PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setCurrentPin('');
                      setLockAction(lockAction === 'remove' ? 'keep' : 'remove');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 whitespace-nowrap cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>

            {lockAction !== 'keep' && (
              <div className="space-y-2.5 pt-2">
                {(lockAction === 'change' || lockAction === 'remove') && (
                  <div>
                    <label
                      htmlFor="journal-current-pin"
                      className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Current PIN
                    </label>
                    <input
                      id="journal-current-pin"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="Enter current PIN"
                      className="w-full px-3 py-2 text-sm font-mono-num tracking-[0.25em] rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-300/80 dark:border-white/12 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                )}

                {(lockAction === 'set' || lockAction === 'change') && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="journal-new-pin"
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                      >
                        New PIN (4–6 digits)
                      </label>
                      <input
                        id="journal-new-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={newPin}
                        onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                        placeholder="••••"
                        className="w-full px-3 py-2 text-sm font-mono-num tracking-[0.25em] rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-300/80 dark:border-white/12 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="journal-confirm-pin"
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1"
                      >
                        Confirm PIN
                      </label>
                      <input
                        id="journal-confirm-pin"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={confirmPin}
                        onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ''))}
                        placeholder="••••"
                        className="w-full px-3 py-2 text-sm font-mono-num tracking-[0.25em] rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-300/80 dark:border-white/12 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                )}

                <p className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Your PIN is salted and hashed on this device before saving. Keep it somewhere safe so you can unlock your journal later.
                  </span>
                </p>
              </div>
            )}
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 whitespace-nowrap cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Book'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};
