import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  ExternalLink,
  FileText,
  Fingerprint,
  HelpCircle,
  KeyRound,
  Lock,
  Mail,
  Palette,
  Phone,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react';
import type { AppState, ThemeId, UserProfileData } from '../types';
import type { SupportInfoTab } from './SupportInfoModal';
import { CurrencyFlagBadge } from './Logos';
import { PWAInstallButton } from './PWAInstallButton';
import { THEME_OPTIONS } from '../utils/themes';
import {
  AVATAR_PRESETS,
  compressAvatarFile,
  formatBiometricError,
  getBiometricStatus,
  hashPin,
  registerBiometricCredential,
  validatePinFormat,
  validateUsername,
  verifyBiometricCredential,
  type BiometricStatus,
} from '../utils/security';
import { changeLocalAccountPassword, MIN_PASSWORD_LENGTH } from '../utils/localAuth';
import { UserAvatar } from './UserAvatar';

type ProfileTab = 'profile' | 'themes' | 'security' | 'settings';

interface ProfileSettingsModalProps {
  open: boolean;
  initialTab?: ProfileTab;
  uid: string;
  profile: UserProfileData;
  currentTheme: ThemeId;
  onClose: () => void;
  onSelectTheme: (theme: ThemeId) => void;
  onSaveProfile: (next: Pick<UserProfileData, 'displayName' | 'username' | 'phoneNumber' | 'photoUrl' | 'avatarPreset'>) => void;
  onSaveSecurity: (next: Pick<UserProfileData, 'lockEnabled' | 'pinHash' | 'pinSalt' | 'biometricEnabled' | 'biometricCredentialId'>) => void;
  onLockNow: () => void;
  onOpenBudgetModal: () => void;
  onOpenSupportInfo?: (tab: SupportInfoTab) => void;
  onOpenTutorial?: () => void;
  onOpenPrivacy?: () => void;
  localEncryptionActive?: boolean;
  localAccountUid?: string | null;
  fx?: AppState['fx'];
  rateRefreshing?: boolean;
  onRefreshRate?: () => void;
  onSaveManualRate?: (rate: number) => void;
  appVersion?: string;
  hasUnreadUpdate?: boolean;
  onExportJson: () => void;
  onTriggerImport: () => void;
  onSignOut: () => void;
}

export const ProfileSettingsModal: React.FC<ProfileSettingsModalProps> = ({
  open,
  initialTab = 'profile',
  uid,
  profile,
  currentTheme,
  onClose,
  onSelectTheme,
  onSaveProfile,
  onSaveSecurity,
  onLockNow,
  onOpenBudgetModal,
  onOpenSupportInfo,
  onOpenTutorial,
  onOpenPrivacy,
  localEncryptionActive = false,
  localAccountUid = null,
  fx,
  rateRefreshing = false,
  onRefreshRate,
  onSaveManualRate,
  appVersion,
  hasUnreadUpdate = false,
  onExportJson,
  onTriggerImport,
  onSignOut,
}) => {
  const [tab, setTab] = useState<ProfileTab>(initialTab);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [phoneNumber, setPhoneNumber] = useState(profile.phoneNumber);
  const [photoUrl, setPhotoUrl] = useState(profile.photoUrl);
  const [avatarPreset, setAvatarPreset] = useState(profile.avatarPreset);
  const [profileMsg, setProfileMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Security states
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [secMsg, setSecMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [bioStatus, setBioStatus] = useState<BiometricStatus | null>(null);
  const [bioBusy, setBioBusy] = useState(false);

  // FX rate editing inside Settings
  const [editingRate, setEditingRate] = useState(false);
  const [rateInput, setRateInput] = useState(fx ? String(fx.rate) : '1.82');

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setDisplayName(profile.displayName);
    setUsername(profile.username);
    setPhoneNumber(profile.phoneNumber);
    setPhotoUrl(profile.photoUrl);
    setAvatarPreset(profile.avatarPreset);
    setProfileMsg(null);
    setSecMsg(null);
    setNewPin('');
    setConfirmPin('');
    setEditingRate(false);
    if (fx) setRateInput(String(fx.rate));

    let active = true;
    void getBiometricStatus().then((status) => {
      if (active) setBioStatus(status);
    });
    return () => {
      active = false;
    };
  }, [open, initialTab, profile, fx]);

  if (!open) return null;

  const hasPin = Boolean(profile.pinHash && profile.pinSalt);
  const hasBiometric = Boolean(profile.biometricEnabled && profile.biometricCredentialId);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileMsg(null);
    try {
      const compressed = await compressAvatarFile(file);
      setPhotoUrl(compressed);
      setProfileMsg({ tone: 'ok', text: 'Photo ready — click Save Profile to apply.' });
    } catch (err) {
      setProfileMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not load image.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setProfileMsg({ tone: 'err', text: 'Display name cannot be empty.' });
      return;
    }
    const uCheck = validateUsername(username);
    if (!uCheck.ok) {
      setProfileMsg({ tone: 'err', text: uCheck.error || 'Invalid username.' });
      return;
    }
    onSaveProfile({
      displayName: trimmedName,
      username: uCheck.normalized,
      phoneNumber: phoneNumber.trim(),
      photoUrl,
      avatarPreset,
    });
    setUsername(uCheck.normalized);
    setProfileMsg({ tone: 'ok', text: 'Profile updated and saved to your account.' });
  };

  const handleSavePin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    const check = validatePinFormat(newPin);
    if (!check.ok) {
      setSecMsg({ tone: 'err', text: check.error || 'Invalid PIN.' });
      return;
    }
    if (newPin !== confirmPin) {
      setSecMsg({ tone: 'err', text: 'PIN confirmation does not match.' });
      return;
    }
    try {
      const { hash, salt } = await hashPin(newPin);
      onSaveSecurity({
        lockEnabled: true,
        pinHash: hash,
        pinSalt: salt,
        biometricEnabled: profile.biometricEnabled,
        biometricCredentialId: profile.biometricCredentialId,
      });
      setNewPin('');
      setConfirmPin('');
      setSecMsg({ tone: 'ok', text: 'Security PIN saved securely (salted hash) and App Lock enabled.' });
    } catch {
      setSecMsg({ tone: 'err', text: 'Could not hash PIN in this browser.' });
    }
  };

  const handleRemovePin = () => {
    onSaveSecurity({
      lockEnabled: hasBiometric ? profile.lockEnabled : false,
      pinHash: '',
      pinSalt: '',
      biometricEnabled: profile.biometricEnabled,
      biometricCredentialId: profile.biometricCredentialId,
    });
    setSecMsg({ tone: 'ok', text: 'Security PIN removed.' });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!localAccountUid) return;
    setSecMsg(null);
    if (!currentPassword) {
      setSecMsg({ tone: 'err', text: 'Enter your current password first.' });
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setSecMsg({ tone: 'err', text: `New password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setSecMsg({ tone: 'err', text: 'New passwords do not match.' });
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await changeLocalAccountPassword({
        uid: localAccountUid,
        currentPassword,
        newPassword,
      });
      if (!res.ok) {
        setSecMsg({ tone: 'err', text: res.error });
        return;
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setSecMsg({ tone: 'ok', text: 'Offline login password updated securely on this device.' });
    } catch (err) {
      setSecMsg({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Could not update your login password right now.',
      });
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleSetupBiometric = async () => {
    setSecMsg(null);
    setBioBusy(true);
    try {
      const credId = await registerBiometricCredential(uid, profile.username, profile.displayName);
      onSaveSecurity({
        lockEnabled: true,
        pinHash: profile.pinHash,
        pinSalt: profile.pinSalt,
        biometricEnabled: true,
        biometricCredentialId: credId,
      });
      setSecMsg({
        tone: 'ok',
        text: 'Fingerprint / Face Scan registered and App Lock enabled! We recommend also setting a backup PIN.',
      });
    } catch (err) {
      setSecMsg({
        tone: 'err',
        text: formatBiometricError(err, bioStatus ?? undefined),
      });
    } finally {
      setBioBusy(false);
    }
  };

  const handleTestBiometric = async () => {
    if (!profile.biometricCredentialId) return;
    setSecMsg(null);
    setBioBusy(true);
    try {
      const ok = await verifyBiometricCredential(profile.biometricCredentialId);
      setSecMsg({
        tone: ok ? 'ok' : 'err',
        text: ok ? 'Biometric scan verified successfully!' : 'Verification failed.',
      });
    } catch (err) {
      setSecMsg({
        tone: 'err',
        text: formatBiometricError(err, bioStatus ?? undefined),
      });
    } finally {
      setBioBusy(false);
    }
  };

  const handleRemoveBiometric = () => {
    onSaveSecurity({
      lockEnabled: hasPin ? profile.lockEnabled : false,
      pinHash: profile.pinHash,
      pinSalt: profile.pinSalt,
      biometricEnabled: false,
      biometricCredentialId: '',
    });
    setSecMsg({ tone: 'ok', text: 'Biometric unlock removed.' });
  };

  const tabs: Array<{ id: ProfileTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'profile', label: 'Profile', icon: UserIcon },
    { id: 'themes', label: 'Themes', icon: Palette },
    { id: 'security', label: 'Security', icon: Shield },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bl-sidebar-bg bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              photoUrl={photoUrl}
              displayName={displayName}
              email={profile.email}
              avatarPreset={avatarPreset}
              size="md"
            />
            <div className="min-w-0">
              <h2 id="profile-modal-title" className="font-display text-base font-bold text-slate-900 dark:text-white truncate">
                {displayName || 'Account'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {username ? `@${username}` : profile.email || profile.phoneNumber}
                {profile.email ? ` · ${profile.email}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile settings"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-2 sm:px-6 pt-2 border-b border-slate-200 dark:border-slate-800 grid grid-cols-4 gap-0.5 sm:gap-1 shrink-0">
          {tabs.map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 px-1 sm:px-3.5 py-2 sm:py-2.5 text-[11px] sm:text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-sky-500 text-sky-600 dark:text-sky-400'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {/* PROFILE TAB */}
          {tab === 'profile' && (
            <form onSubmit={handleSaveProfileSubmit} className="space-y-6">
              {/* Avatar Picker */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <UserAvatar
                  photoUrl={photoUrl}
                  displayName={displayName}
                  email={profile.email}
                  avatarPreset={avatarPreset}
                  size="xl"
                />
                <div className="flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition-colors cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Upload Photo
                    </button>
                    {photoUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoUrl('')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Use Initials
                      </button>
                    )}
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoSelect}
                      className="hidden"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Fallback avatar color
                    </p>
                    <div className="flex items-center gap-2">
                      {AVATAR_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setAvatarPreset(preset.id);
                            setPhotoUrl('');
                          }}
                          title={preset.label}
                          aria-label={`Choose ${preset.label} avatar color`}
                          className={`w-6 h-6 rounded-full ${preset.className} flex items-center justify-center ring-2 transition-transform cursor-pointer ${
                            avatarPreset === preset.id && !photoUrl
                              ? 'ring-sky-500 scale-110'
                              : 'ring-transparent opacity-80 hover:opacity-100'
                          }`}
                        >
                          {avatarPreset === preset.id && !photoUrl && (
                            <Check className="w-3 h-3 text-white" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="prof-display-name" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Display Name
                  </label>
                  <input
                    id="prof-display-name"
                    type="text"
                    value={displayName}
                    maxLength={120}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Your name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="prof-username" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Username
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">@</span>
                    <input
                      id="prof-username"
                      type="text"
                      value={username}
                      maxLength={30}
                      onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9._-]/g, '').toLowerCase())}
                      placeholder="yourhandle"
                      className="w-full pl-7 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="prof-email" className="text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-slate-400" />
                    Email Address
                  </label>
                  <input
                    id="prof-email"
                    type="text"
                    readOnly
                    value={
                      profile.email ||
                      (localAccountUid
                        ? 'Offline username & password account'
                        : 'Signed in via phone number')
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/70 text-sm text-slate-500 dark:text-slate-400 cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="prof-phone" className="text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-400" />
                    Mobile Phone
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    maxLength={20}
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+63 917 123 4567"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              {profileMsg && (
                <p
                  role="status"
                  className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                    profileMsg.tone === 'ok'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {profileMsg.text}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  Save Profile
                </button>
              </div>
            </form>
          )}

          {/* THEMES TAB */}
          {tab === 'themes' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Choose Workspace Theme</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Your theme syncs automatically to your account across devices.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {THEME_OPTIONS.map((t) => {
                  const active = currentTheme === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onSelectTheme(t.id)}
                      aria-pressed={active}
                      className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                        active
                          ? 'border-sky-500 ring-2 ring-sky-500/25 bg-sky-500/5'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      {/* Mini Theme Preview */}
                      <div
                        className="h-16 rounded-lg border p-2 flex flex-col justify-between mb-3 overflow-hidden"
                        style={{
                          backgroundColor: t.swatches.bg,
                          borderColor: t.swatches.border,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span
                            className="h-2 w-10 rounded-full opacity-80"
                            style={{ backgroundColor: t.swatches.text }}
                          />
                          <span
                            className="h-2.5 w-6 rounded-full"
                            style={{ backgroundColor: t.swatches.accent }}
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <span
                            className="h-5 rounded"
                            style={{ backgroundColor: t.swatches.surface, border: `1px solid ${t.swatches.border}` }}
                          />
                          <span
                            className="h-5 rounded col-span-2"
                            style={{ backgroundColor: t.swatches.surface, border: `1px solid ${t.swatches.border}` }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-slate-900 dark:text-white">{t.name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{t.description}</p>
                        </div>
                        {active && (
                          <span className="w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* SECURITY TAB */}
          {tab === 'security' && (
            <div className="space-y-6">
              {secMsg && (
                <p
                  role="status"
                  className={`text-xs font-medium px-3.5 py-2.5 rounded-lg border ${
                    secMsg.tone === 'ok'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {secMsg.text}
                </p>
              )}

              {/* App Lock Toggle */}
              <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                    <Lock className="w-4 h-4 text-sky-500" />
                    Require PIN or Biometric Lock
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Locks your financial dashboard whenever you return to this app.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {(hasPin || hasBiometric) && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLockNow();
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      Lock Now
                    </button>
                  )}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={profile.lockEnabled}
                    disabled={!hasPin && !hasBiometric}
                    onClick={() =>
                      onSaveSecurity({
                        lockEnabled: !profile.lockEnabled,
                        pinHash: profile.pinHash,
                        pinSalt: profile.pinSalt,
                        biometricEnabled: profile.biometricEnabled,
                        biometricCredentialId: profile.biometricCredentialId,
                      })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 disabled:opacity-40 cursor-pointer ${
                      profile.lockEnabled ? 'bg-sky-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        profile.lockEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Login Password Section (for offline device vault accounts) */}
              {localAccountUid && (
                <form
                  onSubmit={(e) => void handleChangePassword(e)}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3.5"
                >
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                      <Lock className="w-4 h-4 text-sky-500" />
                      Offline Vault Password
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {`Change the offline login password for @${profile.username || 'your account'} (saved as a salted hash on this device).`}
                    </p>
                  </div>

                  <input
                    type="password"
                    autoComplete="current-password"
                    placeholder="Current password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder={`New password (min ${MIN_PASSWORD_LENGTH} chars)`}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <input
                      type="password"
                      autoComplete="new-password"
                      placeholder="Confirm new password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={passwordBusy || !currentPassword || !newPassword || !confirmNewPassword}
                    className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    {passwordBusy ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              )}

              {/* Password PIN Section */}
              <form
                onSubmit={handleSavePin}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-amber-500" />
                      Security PIN (4–6 Digits)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Stored only as a salted SHA-256 hash — never saved in plain text.
                    </p>
                  </div>
                  {hasPin && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      Enabled
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder={hasPin ? 'New PIN (4–6 digits)' : 'Enter PIN (4–6 digits)'}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="Confirm PIN"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-num tracking-widest text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={newPin.length < 4 || confirmPin.length < 4}
                    className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    {hasPin ? 'Update PIN' : 'Set Security PIN'}
                  </button>
                  {hasPin && (
                    <button
                      type="button"
                      onClick={handleRemovePin}
                      className="px-3 py-1.5 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-medium cursor-pointer"
                    >
                      Remove PIN
                    </button>
                  )}
                </div>
              </form>

              {/* Biometric Scan Section */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white inline-flex items-center gap-2">
                      <Fingerprint className="w-4 h-4 text-emerald-500" />
                      Biometric Scan (Fingerprint / Face ID)
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Uses this device’s built-in Face ID, Windows Hello Face, or fingerprint directly (no QR code).
                    </p>
                  </div>
                  {hasBiometric && (
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                      Active
                    </span>
                  )}
                </div>

                {bioStatus && !bioStatus.available && (
                  <div className="space-y-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3.5 py-2.5 leading-relaxed">
                    <p>{bioStatus.reason}</p>
                    {bioStatus.policyBlocked && bioStatus.inIframe && (
                      <a
                        href={typeof window !== 'undefined' ? window.location.href : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open BudgetLedger in a new tab to enable Fingerprint / Face ID
                      </a>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!bioStatus?.available || bioBusy}
                    onClick={() => void handleSetupBiometric()}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Fingerprint className="w-3.5 h-3.5" />
                    {bioBusy
                      ? 'Waiting...'
                      : bioStatus === null
                        ? 'Checking sensor...'
                        : hasBiometric
                          ? 'Re-register Biometric'
                          : 'Enable Fingerprint / Face Scan'}
                  </button>
                  {hasBiometric && (
                    <>
                      <button
                        type="button"
                        disabled={!bioStatus?.available || bioBusy}
                        onClick={() => void handleTestBiometric()}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                      >
                        Test Scan
                      </button>
                      <button
                        type="button"
                        onClick={handleRemoveBiometric}
                        className="px-3 py-1.5 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-medium cursor-pointer"
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SETTINGS TAB */}
          {tab === 'settings' && (
            <div className="space-y-4">
              {/* Live Exchange Rate Control */}
              {fx && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <span className="inline-flex -space-x-1">
                        <CurrencyFlagBadge currency="NTD" size="sm" />
                        <CurrencyFlagBadge currency="PHP" size="sm" />
                      </span>
                      FX · {fx.source}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {onSaveManualRate && (
                        <button
                          type="button"
                          onClick={() => {
                            setRateInput(String(fx.rate));
                            setEditingRate((v) => !v);
                          }}
                          className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline px-1.5 py-1 cursor-pointer"
                        >
                          {editingRate ? 'Cancel' : 'Edit'}
                        </button>
                      )}
                      {onRefreshRate && (
                        <button
                          type="button"
                          onClick={onRefreshRate}
                          disabled={rateRefreshing}
                          aria-label="Refresh live NTD to PHP exchange rate"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${rateRefreshing ? 'animate-spin' : ''}`} />
                        </button>
                      )}
                    </div>
                  </div>

                  {editingRate && onSaveManualRate ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const val = Number(rateInput);
                        if (!Number.isFinite(val) || val <= 0.1 || val > 20) return;
                        onSaveManualRate(val);
                        setEditingRate(false);
                      }}
                      className="flex items-center gap-2"
                    >
                      <input
                        type="number"
                        step="0.0001"
                        min="0.1"
                        max="20"
                        aria-label="Custom NTD to PHP rate"
                        value={rateInput}
                        onChange={(e) => setRateInput(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer shrink-0"
                      >
                        Set
                      </button>
                    </form>
                  ) : (
                    <p className="text-base font-mono-num font-bold text-slate-900 dark:text-slate-100">
                      1 NTD = {fx.rate.toFixed(4)} PHP
                    </p>
                  )}
                </div>
              )}

              {/* Install App Button (auto-hides when already installed) */}
              <PWAInstallButton variant="compact" />

              {/* Theme & Budget Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setTab('themes')}
                  className="flex items-center gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-violet-500/10 text-violet-500 flex items-center justify-center shrink-0">
                    <Palette className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      Theme
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {THEME_OPTIONS.find((t) => t.id === currentTheme)?.name ?? 'Customize look'}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBudgetModal();
                  }}
                  className="flex items-center gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-lg bg-sky-500/10 text-sky-500 flex items-center justify-center shrink-0">
                    <Sliders className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      Budget Caps
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Limits &amp; starting balances
                    </p>
                  </div>
                </button>
              </div>

              {/* Backups */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={onExportJson}
                  className="flex items-center gap-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                    <Download className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      Export
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      JSON backup
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onTriggerImport}
                  className="flex items-center gap-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-500 flex items-center justify-center shrink-0">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      Import
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Restore file
                    </p>
                  </div>
                </button>
              </div>

              {/* Privacy & Encryption */}
              {onOpenPrivacy && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPrivacy();
                  }}
                  className="w-full flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        Privacy &amp; Encryption
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        AES-256 protection &amp; locked backups
                      </p>
                    </div>
                  </div>
                  {localEncryptionActive && (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      Active
                    </span>
                  )}
                </button>
              )}

              {onOpenTutorial && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenTutorial();
                  }}
                  className="w-full flex items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                      <HelpCircle className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        App Tutorial
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Step-by-step walkthrough for every feature
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-sky-600 dark:text-sky-400 shrink-0">
                    Open
                  </span>
                </button>
              )}

              {onOpenSupportInfo && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSupportInfo('updates');
                    }}
                    className="flex items-center justify-between gap-2.5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-sky-500/10 text-sky-500 flex items-center justify-center shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          What&apos;s New
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {appVersion ? `Version ${appVersion} · Updates` : 'Update settings'}
                        </p>
                      </div>
                    </div>
                    {hasUnreadUpdate && (
                      <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                        New
                      </span>
                    )}
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSupportInfo('help');
                      }}
                      className="flex flex-col items-start justify-center gap-1 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                    >
                      <HelpCircle className="w-4 h-4 text-emerald-500" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Get Help
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenSupportInfo('terms');
                      }}
                      className="flex flex-col items-start justify-center gap-1 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 text-left transition-colors cursor-pointer"
                    >
                      <FileText className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        Terms
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Signed in as{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-200">
                    {profile.email ||
                      profile.phoneNumber ||
                      (profile.username ? `@${profile.username}` : profile.displayName)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSignOut();
                  }}
                  className="px-4 py-2 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
