import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, User, WifiOff } from 'lucide-react';
import type { UserProfileData } from '../types';
import {
  linkCredentialsToExistingAccount,
  MIN_PASSWORD_LENGTH,
  type LocalAccountPublic,
  type LocalCredentialProvider,
} from '../utils/localAuth';
import { validateUsername } from '../utils/security';
import { UserAvatar } from './UserAvatar';

interface UsernamePasswordSetupModalProps {
  open: boolean;
  uid: string;
  provider: LocalCredentialProvider;
  profile: UserProfileData;
  appVersion: string;
  onComplete: (account: LocalAccountPublic) => void;
  onSignOut: () => void;
}

function buildSuggestedUsername(profile: UserProfileData): string {
  const seed = (profile.username || profile.email?.split('@')[0] || profile.displayName || '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 30);
  return seed.length >= 3 ? seed : '';
}

export const UsernamePasswordSetupModal: React.FC<UsernamePasswordSetupModalProps> = ({
  open,
  uid,
  provider,
  profile,
  appVersion,
  onComplete,
  onSignOut,
}) => {
  const [username, setUsername] = useState(() => buildSuggestedUsername(profile));
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setUsername((prev) => prev || buildSuggestedUsername(profile));
    setError(null);
  }, [open, profile]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const userCheck = validateUsername(username);
    if (!userCheck.ok) {
      setError(userCheck.error || 'Please enter a valid username.');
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
      const result = await linkCredentialsToExistingAccount({
        uid,
        username: userCheck.normalized,
        password,
        displayName: profile.displayName,
        email: profile.email,
        provider,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setPassword('');
      setConfirmPassword('');
      onComplete(result.account);
    } catch {
      setError('Could not save your username and password on this device. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cred-setup-title"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-md p-0 sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        {/* Accent top bar */}
        <div className="px-5 pt-5 pb-4 bg-gradient-to-br from-sky-500/10 via-transparent to-emerald-500/10 border-b border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Required Update · v{appVersion}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              <WifiOff className="w-3 h-3" />
              <span>Offline Ready</span>
            </span>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="cred-setup-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white leading-snug"
              >
                Create Your Username &amp; Password
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-1">
                Required to keep your account accessible alongside{' '}
                {provider === 'google' ? 'Google Sign-In' : 'your existing login'}—even when
                you&apos;re offline. All your balances, goals, and notes stay untouched.
              </p>
            </div>
          </div>

          {/* Existing Account Identity Card */}
          <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-100/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
            <UserAvatar
              photoUrl={profile.photoUrl}
              displayName={profile.displayName}
              email={profile.email}
              avatarPreset={profile.avatarPreset}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {profile.displayName || 'Your Account'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {profile.email ||
                  (provider === 'google' ? 'Linked Google account' : profile.phoneNumber || 'Existing account')}
              </p>
            </div>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-3.5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-300 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-200 leading-relaxed"
            >
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="setup-username"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Username
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="setup-username"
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
                className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="setup-password"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Password (min {MIN_PASSWORD_LENGTH} characters)
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="setup-password"
                name="new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                maxLength={128}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a password"
                className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="setup-confirm-password"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Confirm Password
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="setup-confirm-password"
                name="confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                maxLength={128}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-type your password"
                className="w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || !username.trim() || !password || !confirmPassword}
            className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed"
          >
            {submitting ? 'Saving...' : 'Save & Continue'}
          </button>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center leading-relaxed">
            Stored only on this device as a salted hash. Use it anytime you want to sign in without
            Google or without internet.
          </p>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-center pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={onSignOut}
              className="text-[11px] font-medium text-slate-500 hover:text-rose-500 dark:text-slate-400 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              Sign out of this account
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
