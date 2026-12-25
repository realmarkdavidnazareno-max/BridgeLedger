import React, { useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  FileLock2,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';

interface PrivacyModalProps {
  open: boolean;
  onClose: () => void;
  canExportEncrypted?: boolean;
  onExportEncrypted?: (passphrase: string) => Promise<void>;
  localEncryptionActive?: boolean;
}

export const PrivacyModal: React.FC<PrivacyModalProps> = ({
  open,
  onClose,
  canExportEncrypted = false,
  onExportEncrypted,
  localEncryptionActive = false,
}) => {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportDone, setExportDone] = useState(false);

  if (!open) return null;

  const handleEncryptedExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError(null);
    setExportDone(false);

    if (passphrase.length < 6) {
      setExportError('Use at least 6 characters for your backup passphrase.');
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setExportError('Passphrases do not match.');
      return;
    }
    if (!onExportEncrypted) return;

    setExporting(true);
    try {
      await onExportEncrypted(passphrase);
      setPassphrase('');
      setConfirmPassphrase('');
      setExportDone(true);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Could not create encrypted backup.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bl-popover-enter w-full sm:max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2
                id="privacy-modal-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-50 truncate"
              >
                Privacy & Encryption
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                How BudgetLedger keeps your money data private
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy and encryption details"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          <div className="space-y-2.5">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 p-3.5 flex items-start gap-3">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Encrypted Connection & Owner-Only Access
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  All traffic is protected over HTTPS, and your account data is isolated so only
                  your signed-in profile can read or edit it.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 flex items-start gap-3">
              <FileLock2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    AES-256-GCM Device Encryption
                  </p>
                  {localEncryptionActive && (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                      Active
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  Local phone workspaces and password-protected backup exports use AES-256-GCM
                  encryption with a device-bound key stored safely inside your browser keystore.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 flex items-start gap-3">
              <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Hashed PIN & On-Device Biometrics
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  Your PIN is never saved in plain text — it is protected with salted PBKDF2-SHA256
                  hashing. Face ID / Fingerprint stays strictly on your device.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 flex items-start gap-3">
              <EyeOff className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  No Ads, No Data Selling
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  BudgetLedger never sells or shares your balances, expenses, or remittance history
                  with advertisers.
                </p>
              </div>
            </div>
          </div>

          {canExportEncrypted && onExportEncrypted && (
            <form
              onSubmit={(e) => void handleEncryptedExport(e)}
              className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3.5 space-y-2.5"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Download Encrypted Backup
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Lock your exported file with a passphrase so nobody else can read it. You can
                  restore it anytime with Import.
                </p>
              </div>

              <input
                type="password"
                aria-label="Backup encryption passphrase"
                placeholder="Passphrase (min 6 characters)"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <input
                type="password"
                aria-label="Confirm backup encryption passphrase"
                placeholder="Confirm passphrase"
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                autoComplete="new-password"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />

              {exportError && (
                <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                  {exportError}
                </p>
              )}
              {exportDone && (
                <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Encrypted backup downloaded. Remember your passphrase to restore it.
                </p>
              )}

              <button
                type="submit"
                disabled={exporting}
                className="bl-accent-btn w-full py-2 rounded-xl text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {exporting ? 'Encrypting...' : 'Export AES-256 Encrypted Backup'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
