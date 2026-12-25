import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'compact' }) => {
  const { isInstallable, isInstalled, isIOS, inIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copied, setCopied] = useState(false);
  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  // Hide automatically when already running as an installed standalone app
  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    if (!currentUrl || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  };

  return (
    <>
      {variant === 'card' ? (
        <button
          type="button"
          onClick={() => void handleClick()}
          className="w-full py-2 px-3 rounded-xl border border-slate-700/80 bg-slate-900/60 hover:bg-slate-800/80 text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>{isInstallable ? 'Install Android / Desktop App' : 'Install as Android / Phone App'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleClick()}
          aria-label="Install BudgetLedger app"
          className="w-full flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-xs font-medium text-sky-700 dark:text-sky-300 transition-colors whitespace-nowrap cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install Android / Phone App</span>
        </button>
      )}

      {showGuide && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install BudgetLedger"
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] text-left text-slate-900 dark:text-slate-100 p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Install BudgetLedger on Android</h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Full-screen app with shortcuts, offline cache & live 60s FX
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {inIframe && currentUrl && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-2">
                <p className="text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                  You are viewing an embedded preview. Open BudgetLedger in Chrome directly first
                  to install it and enable Fingerprint / Face ID unlock.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={currentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>Open Tab</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 dark:text-amber-100 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{copied ? 'Copied' : 'Copy Link'}</span>
                  </button>
                </div>
              </div>
            )}

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-sky-500">1.</span>
                  <span>
                    Tap the <Share className="w-3.5 h-3.5 inline mx-0.5 text-sky-500" />{' '}
                    <strong>Share</strong> button in Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-sky-500">2.</span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-mono-num font-bold text-sky-500">3.</span>
                  <span>
                    Open <strong>BudgetLedger</strong> from your Home Screen and turn on{' '}
                    <strong>Face ID</strong> in Profile → Security.
                  </span>
                </li>
              </ol>
            ) : (
              <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                <p>
                  <strong>On Android (Chrome):</strong> Tap the <strong>⋮ menu</strong> →{' '}
                  <strong>Install app</strong> (or <strong>Add to Home screen</strong>). Long-press
                  the app icon later for quick shortcuts to Remittances, Ledger, Journal, and
                  Calculator.
                </p>
                <p>
                  <strong>Need an APK / Play Store file?</strong> Paste this app&apos;s published
                  HTTPS URL into <strong>pwabuilder.com</strong> to download a signed Android
                  package, or sync to GitHub and build locally with the included{' '}
                  <code className="text-[11px] font-mono">capacitor.config.json</code>.
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  <strong>iPhone / Desktop:</strong> Safari Share → Add to Home Screen, or Chrome /
                  Edge address-bar install icon.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
