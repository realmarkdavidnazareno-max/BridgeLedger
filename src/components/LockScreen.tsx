import React, { useEffect, useState } from 'react';
import { ExternalLink, Fingerprint, KeyRound, LogOut, ScanFace, ShieldCheck } from 'lucide-react';
import type { UserProfileData } from '../types';
import {
  formatBiometricError,
  getBiometricStatus,
  verifyBiometricCredential,
  verifyPinHash,
  type BiometricStatus,
} from '../utils/security';
import { BrandLogo } from './Logos';
import { UserAvatar } from './UserAvatar';

interface LockScreenProps {
  profile: UserProfileData;
  onUnlock: () => void;
  onSignOut: () => void;
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;

export const LockScreen: React.FC<LockScreenProps> = ({ profile, onUnlock, onSignOut }) => {
  const hasPin = Boolean(profile.pinHash && profile.pinSalt);
  const hasBiometric = Boolean(profile.biometricEnabled && profile.biometricCredentialId);

  const [mode, setMode] = useState<'pin' | 'biometric'>(hasBiometric ? 'biometric' : 'pin');
  const [pin, setPin] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldown, setCooldown] = useState(0);
  const [bioStatus, setBioStatus] = useState<BiometricStatus | null>(null);

  useEffect(() => {
    let active = true;
    void getBiometricStatus().then((status) => {
      if (!active) return;
      setBioStatus(status);
      // If biometric is blocked in an embedded preview and user has a PIN, focus PIN smoothly
      if (!status.available && hasPin) {
        setMode('pin');
      }
    });
    return () => {
      active = false;
    };
  }, [hasPin]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPin || !profile.pinHash || !profile.pinSalt || cooldown > 0) return;
    if (!/^\d{4,6}$/.test(pin)) {
      setError('Enter your 4 to 6 digit security PIN.');
      return;
    }

    setError(null);
    setChecking(true);
    try {
      const ok = await verifyPinHash(pin, profile.pinHash, profile.pinSalt);
      if (ok) {
        setPin('');
        setFailedAttempts(0);
        onUnlock();
      } else {
        const nextCount = failedAttempts + 1;
        setFailedAttempts(nextCount);
        setPin('');
        if (nextCount >= MAX_ATTEMPTS) {
          setCooldown(LOCKOUT_SECONDS);
          setFailedAttempts(0);
          setError(`Too many attempts. Please wait ${LOCKOUT_SECONDS}s before trying again.`);
        } else {
          setError(`Incorrect PIN. ${MAX_ATTEMPTS - nextCount} attempts left before cooldown.`);
        }
      }
    } catch {
      setError('Could not verify PIN right now.');
    } finally {
      setChecking(false);
    }
  };

  const handleBiometricUnlock = async () => {
    if (!hasBiometric || !profile.biometricCredentialId) return;
    setError(null);
    setChecking(true);
    try {
      const ok = await verifyBiometricCredential(profile.biometricCredentialId);
      if (ok) {
        onUnlock();
      } else {
        setError('Biometric verification was not completed.');
      }
    } catch (err) {
      setError(formatBiometricError(err, bioStatus ?? undefined));
      if (hasPin && bioStatus?.policyBlocked) {
        setMode('pin');
      }
    } finally {
      setChecking(false);
    }
  };

  const bioChecking = bioStatus === null;
  const bioReady = Boolean(bioStatus?.available);
  const currentUrl = typeof window !== 'undefined' ? window.location.href : '';

  return (
    <div className="min-h-screen bl-app-bg bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center px-6 pt-[calc(env(safe-area-inset-top)+2rem)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
      <div
        aria-hidden="true"
        className="lg:hidden fixed top-0 inset-x-0 h-[env(safe-area-inset-top)] bg-[#0B1120] z-30 pointer-events-none"
      />
      <div className="w-full max-w-sm space-y-6">
        <div className="flex items-center justify-center gap-2.5">
          <BrandLogo className="w-9 h-9 shadow-md" />
          <span className="font-display text-lg font-bold tracking-tight">BudgetLedger</span>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bl-sidebar-bg bg-white dark:bg-[#111827] p-7 shadow-2xl space-y-6">
          {/* User Identity */}
          <div className="flex flex-col items-center text-center space-y-2.5">
            <UserAvatar
              photoUrl={profile.photoUrl}
              displayName={profile.displayName}
              email={profile.email}
              avatarPreset={profile.avatarPreset}
              size="lg"
            />
            <div>
              <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {profile.displayName}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {profile.username ? `@${profile.username}` : profile.email || profile.phoneNumber}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 border border-emerald-500/20">
              <ShieldCheck className="w-3.5 h-3.5" />
              Workspace Locked
            </span>
          </div>

          {/* Method Switcher */}
          {hasPin && hasBiometric && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('biometric');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'biometric'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <Fingerprint className="w-3.5 h-3.5" />
                Biometric
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('pin');
                  setError(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'pin'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                PIN Code
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          {/* Biometric Scan View */}
          {mode === 'biometric' && hasBiometric && (
            <div className="space-y-3 text-center">
              <button
                type="button"
                onClick={() => void handleBiometricUnlock()}
                disabled={checking || bioChecking || !bioReady}
                className="w-full flex flex-col items-center justify-center gap-3 py-6 px-4 rounded-xl border border-dashed border-sky-500/40 bg-sky-500/5 hover:bg-sky-500/10 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <div className="w-14 h-14 rounded-2xl bg-sky-500/15 text-sky-500 dark:text-sky-400 flex items-center justify-center">
                  {checking ? (
                    <ScanFace className="w-7 h-7 animate-pulse" />
                  ) : (
                    <Fingerprint className="w-7 h-7" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {checking
                      ? 'Scanning...'
                      : bioChecking
                        ? 'Checking biometric sensor...'
                        : bioReady
                          ? 'Tap to Scan Fingerprint / Face'
                          : 'Biometric Unavailable Here'}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {bioChecking
                      ? 'Detecting Face ID, Touch ID, or Windows Hello...'
                      : bioReady
                        ? 'Uses this device’s Face Scan, Touch ID, or Windows Hello (no QR code)'
                        : bioStatus?.reason}
                  </p>
                </div>
              </button>

              {bioStatus?.policyBlocked && bioStatus.inIframe && currentUrl && (
                <a
                  href={currentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 w-full py-2.5 px-3 rounded-xl border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/15 text-xs font-semibold transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in New Tab to Use Biometrics
                </a>
              )}
            </div>
          )}

          {/* PIN Entry View */}
          {mode === 'pin' && hasPin && (
            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="unlock-pin-input"
                  className="text-xs font-medium text-slate-600 dark:text-slate-300 block text-center"
                >
                  Enter your 4–6 digit security PIN
                </label>
                <input
                  id="unlock-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••••"
                  disabled={cooldown > 0 || checking}
                  className="w-full text-center tracking-[0.6em] font-mono-num text-xl py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-50"
                />
              </div>

              <button
                type="submit"
                disabled={checking || cooldown > 0 || pin.length < 4}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {cooldown > 0
                  ? `Wait ${cooldown}s`
                  : checking
                    ? 'Verifying...'
                    : 'Unlock Workspace'}
              </button>
            </form>
          )}

          {/* Escape hatch: Sign out */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-center">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Forgot PIN? Sign out & switch account
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
