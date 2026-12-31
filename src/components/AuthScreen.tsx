import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import {
  Cloud,
  Database,
  Eye,
  EyeOff,
  Fingerprint,
  HardDrive,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
  UserPlus,
  WifiOff,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import {
  fetchStorageInfo,
  syncFirebaseSession,
  type LaptopStorageInfo,
} from '../lib/laptopClient';
import type { RememberedAccount } from '../types';
import {
  authenticateLocalAccount,
  listLocalAccounts,
  MIN_PASSWORD_LENGTH,
  registerLocalAccount,
  type LocalAccountPublic,
  type LocalCredentialProvider,
} from '../utils/localAuth';
import {
  clearRememberedAccount,
  loadRememberedAccount,
  validateUsername,
} from '../utils/security';
import { BankLogoBadge, BrandLogo, CurrencyFlagBadge } from './Logos';
import { PWAInstallButton } from './PWAInstallButton';
import { PrivacyModal } from './PrivacyModal';
import { SupportInfoModal, type SupportInfoTab } from './SupportInfoModal';
import {
  APP_VERSION,
  loadUpdateSettings,
  saveUpdateSettings,
  type UpdateSettings,
} from '../utils/appUpdates';
import { UserAvatar } from './UserAvatar';

const FEATURED_BANKS = [
  'BDO',
  'BPI',
  'GoTyme Bank',
  'SeaBank',
  'Maya Savings',
  'Pag-IBIG MP2',
  'LINE Bank',
  'CTBC Bank',
];

type AuthMode = 'signin' | 'signup';
type AuthScope = 'google' | 'offline';

export interface VerifiedLocalAuthResult {
  uid: string;
  username: string;
  displayName: string;
  email?: string;
  linkedProvider?: LocalCredentialProvider;
  isNewAccount: boolean;
}

interface AuthScreenProps {
  onLocalAuthenticated: (result: VerifiedLocalAuthResult) => void;
}

function formatDiskBytes(bytes?: number | null): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return null;
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(gb >= 100 ? 0 : 1)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} MB`;
}

function formatFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google sign-in popup was closed before completing.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Popup was blocked by your browser. Allow popups for this site and try again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error contacting Google. Switch to Offline Vault below if disconnected.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not authorized in Firebase Auth settings.';
  }
  return err instanceof Error && err.message
    ? err.message
    : 'Could not sign in with Google. Please try again.';
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onLocalAuthenticated }) => {
  const [remembered, setRemembered] = useState<RememberedAccount | null>(() =>
    loadRememberedAccount()
  );
  const [localAccounts, setLocalAccounts] = useState<LocalAccountPublic[]>(() =>
    listLocalAccounts()
  );
  const [storageInfo, setStorageInfo] = useState<LaptopStorageInfo | null>(null);
  const [serverReachable, setServerReachable] = useState<boolean>(true);
  const [scope, setScope] = useState<AuthScope>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'google'
  );
  const [mode, setMode] = useState<AuthMode>(() =>
    listLocalAccounts().length === 0 ? 'signup' : 'signin'
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  // Offline username & password form state
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState(() => {
    const rem = loadRememberedAccount();
    if (rem?.username) return rem.username;
    const existing = listLocalAccounts();
    return existing[0]?.username ?? '';
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Support / privacy modals
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportTab, setSupportTab] = useState<SupportInfoTab>('help');
  const [updateSettings, setUpdateSettings] = useState<UpdateSettings>(() => loadUpdateSettings());

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setScope('google');
    };
    const onOffline = () => {
      setIsOnline(false);
      setScope('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void fetchStorageInfo()
      .then((stats) => {
        if (!active) return;
        setStorageInfo(stats);
        setServerReachable(true);
      })
      .catch(() => {
        if (!active) return;
        setServerReachable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const openSupport = (tab: SupportInfoTab) => {
    setSupportTab(tab);
    setSupportOpen(true);
  };

  const handleUpdateSettingsChange = (patch: Partial<UpdateSettings>) => {
    setUpdateSettings((prev) => {
      const next = { ...prev, ...patch };
      saveUpdateSettings(next);
      return next;
    });
  };

  const handleMarkUpdatesRead = () => {
    handleUpdateSettingsChange({ lastSeenVersion: APP_VERSION });
  };

  const clearFeedback = () => {
    setError(null);
    setInfo(null);
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    clearFeedback();
    if (nextMode === 'signin' && !username.trim()) {
      const existing = listLocalAccounts();
      if (existing[0]?.username) setUsername(existing[0].username);
    }
  };

  const handleGoogleSignIn = async () => {
    clearFeedback();
    if (googleBusy) return;
    setGoogleBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await syncFirebaseSession(cred.user).catch(() => undefined);
    } catch (err) {
      setError(formatFirebaseAuthError(err));
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleOfflineSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    if (cooldown > 0) return;

    const uCheck = validateUsername(username);
    if (!uCheck.ok) {
      setError(uCheck.error || 'Please enter a valid username.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await authenticateLocalAccount({
        username: uCheck.normalized,
        password,
      });
      if (!result.ok) {
        if (result.retryAfterSeconds && result.retryAfterSeconds > 0) {
          setCooldown(result.retryAfterSeconds);
        }
        setPassword('');
        setError(result.error);
        return;
      }

      setPassword('');
      onLocalAuthenticated({
        uid: result.account.uid,
        username: result.account.username,
        displayName: result.account.displayName,
        email: result.account.email,
        linkedProvider: result.account.linkedProvider,
        isNewAccount: false,
      });
    } catch {
      setError('Could not verify your login on this device. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOfflineSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const uCheck = validateUsername(username);
    if (!uCheck.ok) {
      setError(uCheck.error || 'Please enter a valid username.');
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (!password.trim()) {
      setError('Password cannot be only spaces.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match. Please re-type your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerLocalAccount({
        username: uCheck.normalized,
        password,
        displayName: displayName.trim() || uCheck.normalized,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setLocalAccounts(listLocalAccounts());
      setPassword('');
      setConfirmPassword('');
      onLocalAuthenticated({
        uid: result.account.uid,
        username: result.account.username,
        displayName: result.account.displayName,
        email: '',
        linkedProvider: 'local',
        isNewAccount: true,
      });
    } catch {
      setError('Could not create your offline account on this device. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const hasQuickLock = Boolean(remembered && (remembered.hasPin || remembered.hasBiometric));
  const freeDiskStr = formatDiskBytes(storageInfo?.diskFreeBytes);

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col lg:flex-row">
      {/* Solid top safe-area guard prevents iOS status bar blur/overlap when scrolling */}
      <div
        aria-hidden="true"
        className="lg:hidden fixed top-0 inset-x-0 h-[env(safe-area-inset-top)] bg-[#0B1120] z-30 pointer-events-none"
      />

      {/* Left Brand / Value Column */}
      <section className="order-2 lg:order-1 flex-1 flex flex-col justify-between p-8 pb-[calc(env(safe-area-inset-bottom)+2rem)] sm:p-12 lg:p-16 bg-gradient-to-br from-[#0F172A] via-[#0B1120] to-[#0B1E2E] border-t lg:border-t-0 lg:border-r border-slate-800/80">
        <div className="hidden lg:flex items-center gap-3">
          <BrandLogo className="w-10 h-10 shrink-0 shadow-md" />
          <div>
            <p className="font-display font-bold text-lg text-white leading-tight tracking-tight">
              BudgetLedger
            </p>
            <p className="text-[11px] font-medium text-sky-400/90 leading-tight mt-0.5">
              Taiwan NTD · Philippines PHP
            </p>
          </div>
        </div>

        <div className="max-w-lg py-6 lg:py-0 space-y-6">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-300">
            <CurrencyFlagBadge currency="NTD" size="sm" />
            <span className="text-slate-500">↔</span>
            <CurrencyFlagBadge currency="PHP" size="sm" />
            <span className="ml-1">Free Google Sign-In · Laptop Server</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-normal text-white leading-[1.18]">
            Separate Taiwan living from your Philippines savings vault.
          </h1>

          <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
            Sign in for free with your Google account while your personal ledger, bills, goals,
            Couples 365, and Corridor Circle community run on your laptop disk server with zero
            database quota fees.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-4 space-y-1.5">
              <Cloud className="w-4 h-4 text-sky-400" />
              <p className="text-xs font-semibold text-slate-100">Free Google Sign-In</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Verified Google identity links your laptop session with zero Firebase DB usage.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-4 space-y-1.5">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              <p className="text-xs font-semibold text-slate-100">Laptop Disk Server</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Personal ledger, Couples 365, feeds, and media live on your laptop drive.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-4 space-y-1.5">
              <ShieldCheck className="w-4 h-4 text-indigo-400" />
              <p className="text-xs font-semibold text-slate-100">Encrypted Privacy</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Strict owner checks, AES-256 offline cache, plus PIN &amp; Face/Fingerprint lock.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 pt-4 lg:pt-0">
          <p className="text-[11px] font-medium text-slate-400">
            Supports presets and logos for popular PH &amp; TW banks
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {FEATURED_BANKS.map((bank) => (
              <span key={bank} title={bank} className="inline-flex">
                <BankLogoBadge name={bank} size="sm" />
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* Right Sign-In Card Column */}
      <section className="order-1 lg:order-2 w-full lg:w-[480px] shrink-0 flex flex-col items-center justify-center px-6 pb-6 pt-[calc(env(safe-area-inset-top)+1.5rem)] sm:px-10 sm:py-6 bg-[#0B1120]">
        <div className="flex lg:hidden items-center gap-3 mb-5 self-center">
          <BrandLogo className="w-10 h-10 shrink-0 shadow-md" />
          <div>
            <p className="font-display font-bold text-lg text-white leading-tight tracking-tight">
              BudgetLedger
            </p>
            <p className="text-[11px] font-medium text-sky-400/90 leading-tight mt-0.5">
              Taiwan NTD · Philippines PHP
            </p>
          </div>
        </div>

        <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-[#111827] p-5 sm:p-6 shadow-2xl space-y-4">
          {/* Welcome back banner for returning user */}
          {remembered && (
            <div className="flex items-center justify-between gap-2.5 p-3 rounded-xl border border-slate-800 bg-slate-900/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <UserAvatar
                  photoUrl={remembered.photoUrl}
                  displayName={remembered.displayName}
                  email={remembered.email}
                  avatarPreset={remembered.avatarPreset}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    Welcome back,{' '}
                    {remembered.username ? `@${remembered.username}` : remembered.displayName}
                  </p>
                  <p className="text-[10px] text-slate-400 truncate inline-flex items-center gap-1">
                    {hasQuickLock ? (
                      <>
                        {remembered.hasBiometric ? (
                          <Fingerprint className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <KeyRound className="w-3 h-3 text-emerald-400" />
                        )}
                        <span>PIN / Bio lock ready after sign-in</span>
                      </>
                    ) : (
                      <span>
                        {remembered.email
                          ? remembered.email
                          : scope === 'google'
                            ? 'Google account · Laptop Server'
                            : 'Offline vault on this device'}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearRememberedAccount();
                  setRemembered(null);
                  setUsername('');
                  setPassword('');
                  clearFeedback();
                }}
                className="text-[10px] font-medium text-slate-400 hover:text-slate-200 shrink-0 cursor-pointer"
              >
                Switch
              </button>
            </div>
          )}

          {/* Header */}
          <div className="space-y-1.5 text-center">
            <div className="w-11 h-11 mx-auto rounded-2xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center text-sky-400">
              {scope === 'offline' && mode === 'signup' ? (
                <UserPlus className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              {scope === 'google'
                ? 'Sign in to BudgetLedger'
                : mode === 'signup'
                  ? 'Create Offline Account'
                  : 'Offline Device Vault'}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              {scope === 'google'
                ? 'Free Google Sign-In · Personal, Couples 365 & Circle on Laptop Disk.'
                : 'Offline Mode — saved encrypted in this browser.'}
            </p>
          </div>

          {!isOnline && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-200 leading-snug"
            >
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>
                You appear offline. Sign in with your Offline Device Vault credentials below.
              </span>
            </div>
          )}

          {/* Laptop Disk Server Summary */}
          {scope === 'google' && (
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 space-y-1.5 text-[11px]">
              <div className="flex items-center justify-between gap-2 text-sky-200">
                <span className="inline-flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Google Sign-In</span>
                </span>
                <span className="font-medium text-sky-300">Free Auth (0 DB quota)</span>
              </div>
              <div className="flex items-center justify-between gap-2 text-emerald-200">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span className="truncate font-mono text-[10px]">
                    {storageInfo?.dbDir || (serverReachable ? 'laptop-db' : 'Server offline')}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-[10px] text-emerald-300/90">
                  {freeDiskStr ? `${freeDiskStr} free` : serverReachable ? 'Laptop Disk' : 'Offline'}
                </span>
              </div>
            </div>
          )}

          {/* Feedback Banners */}
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200 leading-relaxed"
            >
              {error}
            </div>
          )}
          {info && (
            <div
              role="status"
              className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200 leading-relaxed"
            >
              {info}
            </div>
          )}

          {/* PRIMARY: GOOGLE SIGN IN */}
          {scope === 'google' && (
            <div className="space-y-3">
              <button
                type="button"
                disabled={googleBusy || !isOnline}
                onClick={() => void handleGoogleSignIn()}
                className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-900 text-sm font-semibold transition-colors shadow-sm flex items-center justify-center gap-2.5 cursor-pointer disabled:cursor-not-allowed"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{googleBusy ? 'Connecting with Google...' : 'Continue with Google'}</span>
              </button>

              <p className="text-[11px] text-slate-400 leading-relaxed text-center">
                Signs in securely with your Google account and automatically links your Corridor
                Circle laptop storage session.
              </p>
            </div>
          )}

          {/* SECONDARY: OFFLINE DEVICE VAULT */}
          {scope === 'offline' && (
            <>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'signin'
                      ? 'bg-slate-800 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mode === 'signup'
                      ? 'bg-slate-800 text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {mode === 'signin' && localAccounts.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-medium text-slate-400">
                    Offline accounts on this device
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {localAccounts.map((acc) => {
                      const active = username.trim().toLowerCase() === acc.username;
                      return (
                        <button
                          key={acc.uid}
                          type="button"
                          onClick={() => {
                            setUsername(acc.username);
                            setPassword('');
                            clearFeedback();
                          }}
                          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                              : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          @{acc.username}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {mode === 'signin' ? (
                <form onSubmit={(e) => void handleOfflineSignIn(e)} className="space-y-3.5">
                  <div className="space-y-1">
                    <label htmlFor="auth-username" className="text-[11px] font-medium text-slate-300">
                      Username
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        maxLength={30}
                        required
                        value={username}
                        onChange={(e) =>
                          setUsername(e.target.value.replace(/[^a-zA-Z0-9._@-]/g, '').toLowerCase())
                        }
                        placeholder="yourhandle"
                        className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="auth-password" className="text-[11px] font-medium text-slate-300">
                      Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="auth-password"
                        name="password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        maxLength={128}
                        required
                        disabled={cooldown > 0 || submitting}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500 disabled:opacity-50"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || cooldown > 0 || !username.trim() || !password}
                    className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed"
                  >
                    {cooldown > 0
                      ? `Wait ${cooldown}s`
                      : submitting
                        ? 'Signing in...'
                        : 'Sign In Offline'}
                  </button>
                </form>
              ) : (
                <form onSubmit={(e) => void handleOfflineSignUp(e)} className="space-y-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="signup-display-name"
                      className="text-[11px] font-medium text-slate-300"
                    >
                      Display Name (optional)
                    </label>
                    <input
                      id="signup-display-name"
                      type="text"
                      autoComplete="name"
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g., Mark"
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="signup-username"
                      className="text-[11px] font-medium text-slate-300"
                    >
                      Username
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">
                        @
                      </span>
                      <input
                        id="signup-username"
                        name="username"
                        type="text"
                        autoComplete="username"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        maxLength={30}
                        required
                        value={username}
                        onChange={(e) =>
                          setUsername(e.target.value.replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase())
                        }
                        placeholder="yourhandle"
                        className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="signup-password"
                      className="text-[11px] font-medium text-slate-300"
                    >
                      Password (min {MIN_PASSWORD_LENGTH} characters)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-password"
                        name="new-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        maxLength={128}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="signup-confirm-password"
                      className="text-[11px] font-medium text-slate-300"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="signup-confirm-password"
                        name="confirm-password"
                        type={showConfirmPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        maxLength={128}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-type your password"
                        className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || !username.trim() || !password || !confirmPassword}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed"
                  >
                    {submitting ? 'Creating Account...' : 'Create Offline Account'}
                  </button>
                </form>
              )}
            </>
          )}

          {/* Switch between Google Hybrid Sign-In and Offline Device-Only Vault */}
          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-center">
            <button
              type="button"
              onClick={() => {
                clearFeedback();
                setScope((prev) => (prev === 'google' ? 'offline' : 'google'));
              }}
              className="text-[11px] font-medium text-sky-400 hover:text-sky-300 transition-colors cursor-pointer"
            >
              {scope === 'google'
                ? 'Need device-only mode? Use Offline Vault'
                : 'Back to Google Sign-In'}
            </button>
          </div>

          <div className="pt-2 border-t border-slate-800 space-y-2.5 text-center">
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-slate-300 inline-flex items-center justify-center gap-1.5">
                <Database className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {scope === 'google'
                    ? 'Free Google Sign-In · All Data on Laptop Disk'
                    : 'Offline-ready encrypted vault'}
                </span>
              </p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Zero pre-loaded balances. Export encrypted backups anytime in Settings.
              </p>
            </div>
            <PWAInstallButton variant="card" />
          </div>
        </div>

        <div className="mt-4 flex flex-col items-center gap-1.5 text-center">
          <button
            type="button"
            onClick={() => setPrivacyOpen(true)}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-400/90 hover:text-emerald-300 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>AES-256 Encrypted Privacy &amp; Security</span>
          </button>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
            <button
              type="button"
              onClick={() => openSupport('help')}
              className="hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Get Help
            </button>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <button
              type="button"
              onClick={() => openSupport('updates')}
              className="hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              What&apos;s New
            </button>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <button
              type="button"
              onClick={() => openSupport('terms')}
              className="hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Terms &amp; Conditions
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Developed by{' '}
            <span className="font-semibold text-slate-300">Nazareno Finance Industry</span>
          </p>
        </div>
      </section>

      <PrivacyModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
      <SupportInfoModal
        open={supportOpen}
        initialTab={supportTab}
        onClose={() => setSupportOpen(false)}
        updateSettings={updateSettings}
        onChangeUpdateSettings={handleUpdateSettingsChange}
        onMarkUpdatesRead={handleMarkUpdatesRead}
        onOpenPrivacy={() => setPrivacyOpen(true)}
      />
    </div>
  );
};
