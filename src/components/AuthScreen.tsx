import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Lock,
  ShieldCheck,
  User,
  UserPlus,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { signInWithPopup, type User as FirebaseUser } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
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
  onGoogleAuthenticated?: (user: FirebaseUser) => void;
}

const GoogleMark: React.FC = () => (
  <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12Z"
    />
    <path
      fill="#34A853"
      d="M3.5 7.7 6.7 10c.9-2.2 3-3.8 5.3-3.8 1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4c-3.7 0-6.9 2.1-8.5 5.3Z"
    />
    <path
      fill="#FBBC05"
      d="M12 21.6c2.6 0 4.9-.9 6.5-2.4l-3-2.5c-.8.6-1.9 1.1-3.5 1.1-2.6 0-4.9-1.8-5.6-4.2l-3.2 2.5c1.6 3.3 5 5.5 8.8 5.5Z"
    />
    <path
      fill="#4285F4"
      d="M21.2 12.2c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.3-1.1 2.4-2.1 3.1l3 2.5c1.7-1.6 2.8-4 2.8-7.9Z"
    />
  </svg>
);

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onLocalAuthenticated,
  onGoogleAuthenticated,
}) => {
  const [remembered, setRemembered] = useState<RememberedAccount | null>(() =>
    loadRememberedAccount()
  );
  const [localAccounts, setLocalAccounts] = useState<LocalAccountPublic[]>(() =>
    listLocalAccounts()
  );
  const [mode, setMode] = useState<AuthMode>('signin');
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [googleBusy, setGoogleBusy] = useState(false);

  // Username & Password form state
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
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Support / privacy modals
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportTab, setSupportTab] = useState<SupportInfoTab>('help');
  const [updateSettings, setUpdateSettings] = useState<UpdateSettings>(() => loadUpdateSettings());

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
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

  const handleSignIn = async (e: React.FormEvent) => {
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

  const handleGoogleSignIn = async () => {
    clearFeedback();
    if (!isOnline) {
      setError('You are currently offline. Sign in with your username and password to open your saved ledger.');
      return;
    }
    setGoogleBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      onGoogleAuthenticated?.(cred.user);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setInfo('Google sign-in was cancelled.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup blocked by browser. Allow pop-ups for this site or sign in with your username and password.');
      } else if (code === 'auth/network-request-failed') {
        setError('Network unavailable. You can still sign in with your username and password offline.');
      } else {
        setError('Could not sign in with Google right now. Try again or use your username and password.');
      }
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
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
            <span className="ml-1">Private Offline-Ready Workspace</span>
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-normal text-white leading-[1.18]">
            Separate Taiwan living from your Philippines savings vault.
          </h1>

          <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
            Sign in with Google or with your own username and password. Track daily NTD spending,
            monitor remittance rates, manage bills, and plan savings goals online or offline.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-4 space-y-1.5">
              <WifiOff className="w-4 h-4 text-sky-400" />
              <p className="text-xs font-semibold text-slate-100">Works Offline</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Log in and track expenses anytime, even with no internet connection.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-4 space-y-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <p className="text-xs font-semibold text-slate-100">Encrypted Vault</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Salted password protection plus optional PIN or Face/Fingerprint lock.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/50 p-4 space-y-1.5">
              <Wallet className="w-4 h-4 text-indigo-400" />
              <p className="text-xs font-semibold text-slate-100">Clean Fresh Start</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Every new account opens with NT$0, ₱0, and no sample goals.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 pt-4 lg:pt-0">
          <p className="text-[11px] font-medium text-slate-400">
            Supports presets and logos for popular PH & TW banks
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

      {/* Right Sign-In / Sign-Up Card Column */}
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
          {remembered && mode === 'signin' && (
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
                    Welcome back, {remembered.username ? `@${remembered.username}` : remembered.displayName}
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
                        {remembered.provider === 'google'
                          ? remembered.email || 'Google account'
                          : 'Offline account on this device'}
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
              {mode === 'signup' ? <UserPlus className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <h2 className="font-display text-xl font-bold text-white">
              {mode === 'signup' ? 'Create Account' : 'Sign in to BudgetLedger'}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              {mode === 'signup'
                ? 'Choose a username and password, or continue with Google.'
                : 'Use Google or your username & password—works offline too.'}
            </p>
          </div>

          {!isOnline && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-200 leading-snug"
            >
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>You&apos;re offline. Sign in with your username and password to open your saved ledger.</span>
            </div>
          )}

          {/* Google Sign-In Option */}
          <button
            type="button"
            disabled={googleBusy || submitting}
            onClick={() => void handleGoogleSignIn()}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-900 text-sm font-semibold transition-colors shadow-sm inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:cursor-not-allowed"
          >
            <GoogleMark />
            <span>{googleBusy ? 'Connecting to Google...' : 'Continue with Google'}</span>
          </button>

          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-slate-800" />
            <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
              or username &amp; password
            </span>
            <span className="h-px flex-1 bg-slate-800" />
          </div>

          {/* Mode Toggle */}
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

          {/* Saved Account Quick-Picker (when multiple accounts exist on device) */}
          {mode === 'signin' && localAccounts.length > 1 && (
            <div className="space-y-1.5">
              <p className="text-[10px] font-medium text-slate-400">Accounts on this device</p>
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

          {/* SIGN IN FORM */}
          {mode === 'signin' && (
            <form onSubmit={(e) => void handleSignIn(e)} className="space-y-3.5">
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
                    : 'Sign In'}
              </button>

              {localAccounts.length === 0 && (
                <p className="text-[11px] text-center text-slate-400">
                  New to this device?{' '}
                  <button
                    type="button"
                    onClick={() => switchMode('signup')}
                    className="text-sky-400 hover:text-sky-300 font-medium underline cursor-pointer"
                  >
                    Create your account
                  </button>
                </p>
              )}
            </form>
          )}

          {/* CREATE ACCOUNT FORM */}
          {mode === 'signup' && (
            <form onSubmit={(e) => void handleSignUp(e)} className="space-y-3">
              <div className="rounded-xl border border-sky-500/30 bg-sky-950/35 px-3 py-2 text-[11px] text-sky-200 leading-relaxed">
                Already have saved data with Google? Tap <strong className="text-white">Continue with Google</strong> above first—you&apos;ll create a username &amp; password linked to your existing data.
              </div>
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

              <p className="text-[11px] text-slate-400 leading-relaxed text-center">
                Remember your password—offline accounts are saved encrypted on this device without
                an email reset server.
              </p>
            </form>
          )}

          <div className="pt-3 border-t border-slate-800 space-y-2.5 text-center">
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-slate-300 inline-flex items-center justify-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5 text-emerald-400" />
                <span>
                  {mode === 'signup' ? 'Offline-ready private vault' : 'Works even without internet'}
                </span>
              </p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {mode === 'signup'
                  ? 'Zero pre-loaded balances, bills, plans, or savings goals.'
                  : 'Use Encrypted Backups in Settings to move data across phones.'}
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
            <span>AES-256 Encrypted Privacy & Security</span>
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
