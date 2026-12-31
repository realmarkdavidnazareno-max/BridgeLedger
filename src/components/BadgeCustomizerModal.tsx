import React, { useEffect, useState } from 'react';
import { Loader2, Palette, Sparkles, Trash2, X } from 'lucide-react';
import type { BadgeDisplayStyle, BadgeType, SocialProfile, VerifiedBadge } from '../types';
import type { CustomBadgeInput } from '../lib/adminStore';
import {
  BADGE_COLOR_SWATCHES,
  BADGE_PRESETS,
  CUSTOM_EMOJI_SUGGESTIONS,
  getBadgePreset,
  normalizeBadgeColor,
} from '../utils/badges';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge as VerifiedBadgeIcon } from './VerifiedBadge';

interface BadgeCustomizerModalProps {
  member: SocialProfile;
  existingBadge?: VerifiedBadge;
  saving?: boolean;
  onClose: () => void;
  onSave: (config: CustomBadgeInput) => Promise<void>;
  onRemove?: () => Promise<void>;
}

export const BadgeCustomizerModal: React.FC<BadgeCustomizerModalProps> = ({
  member,
  existingBadge,
  saving = false,
  onClose,
  onSave,
  onRemove,
}) => {
  const [badgeType, setBadgeType] = useState<BadgeType>(existingBadge?.badgeType || 'cinnamoroll');
  const [badgeStyle, setBadgeStyle] = useState<BadgeDisplayStyle>(
    existingBadge?.badgeStyle || (existingBadge ? 'icon' : 'pill')
  );
  const [customLabel, setCustomLabel] = useState(existingBadge?.customLabel || '');
  const [customIcon, setCustomIcon] = useState(existingBadge?.customIcon || '☁️');
  const [customColor, setCustomColor] = useState(existingBadge?.customColor || '');
  const [note, setNote] = useState(existingBadge?.note || '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const activePreset = getBadgePreset(badgeType);
  const previewColor = normalizeBadgeColor(customColor) || undefined;
  const previewBadge: Partial<VerifiedBadge> = {
    badgeType,
    badgeStyle,
    customLabel: customLabel.trim() || undefined,
    customIcon: badgeType === 'custom' ? customIcon.trim() || '⭐' : undefined,
    customColor: badgeType === 'custom' ? previewColor || '#6366F1' : previewColor,
    note: note.trim() || undefined,
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (customColor.trim() && !normalizeBadgeColor(customColor)) {
      setError('Color must be a valid hex code like #38BDF8.');
      return;
    }
    try {
      await onSave({
        badgeType,
        badgeStyle,
        customLabel: customLabel.trim() || undefined,
        customIcon: badgeType === 'custom' ? customIcon.trim() || '⭐' : undefined,
        customColor:
          badgeType === 'custom' ? normalizeBadgeColor(customColor) || '#6366F1' : previewColor,
        note: note.trim() || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save badge.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Customize badge for ${member.displayName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="w-full sm:max-w-2xl max-h-[92vh] sm:rounded-3xl rounded-t-3xl border border-white/10 bg-slate-900 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-400/25 via-fuchsia-400/25 to-pink-400/25 border border-white/15 flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-sky-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Customize Badge
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                For {member.displayName} (@{member.username || member.uid.slice(0, 8)})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close badge customizer"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Live Preview Banner (both light Community card & dark view) */}
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                Live Preview
              </span>
              <span className="text-[11px] text-slate-400">
                {activePreset.description}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Community Feed Light Preview */}
              <div className="rounded-xl bg-[#FCFDFB] text-slate-900 border border-slate-200 px-3.5 py-2.5 flex items-center gap-2.5 shadow-sm">
                <UserAvatar
                  photoUrl={member.photoUrl}
                  displayName={member.displayName}
                  avatarPreset={member.avatarPreset}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-slate-900 truncate max-w-[120px]">
                      {member.displayName}
                    </span>
                    <VerifiedBadgeIcon
                      badge={previewBadge}
                      size={badgeStyle === 'pill' ? 'xs' : 'sm'}
                    />
                  </div>
                  <p className="text-[10.5px] text-slate-500">Community feed preview</p>
                </div>
              </div>

              {/* Profile Header / Featured Preview */}
              <div className="rounded-xl bg-slate-900 text-white border border-white/15 px-3.5 py-2.5 flex items-center gap-3">
                <VerifiedBadgeIcon badge={previewBadge} displayStyle="icon" size="lg" />
                <div className="min-w-0 space-y-1">
                  <p className="text-[10px] text-slate-400 uppercase tracking-wide font-medium">
                    Profile badge
                  </p>
                  <VerifiedBadgeIcon badge={previewBadge} displayStyle="pill" size="sm" />
                </div>
              </div>
            </div>
          </div>

          {/* Preset Gallery Grid */}
          <div className="space-y-2.5">
            <label className="text-xs font-semibold text-slate-200 flex items-center justify-between">
              <span>Choose a Badge Design</span>
              <span className="text-[11px] font-normal text-slate-400">
                12 creative styles
              </span>
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {BADGE_PRESETS.map((preset) => {
                const selected = badgeType === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setBadgeType(preset.id);
                      if (preset.id === 'custom' && !customColor) {
                        setCustomColor('#F472B6');
                      }
                    }}
                    className={`rounded-2xl p-2.5 border text-center flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                      selected
                        ? 'border-sky-400 bg-sky-500/15 ring-2 ring-sky-400/40 scale-[1.02]'
                        : 'border-white/10 bg-slate-950/40 hover:bg-white/5 hover:border-white/25'
                    }`}
                  >
                    <VerifiedBadgeIcon
                      badge={{
                        badgeType: preset.id,
                        customIcon: preset.id === 'custom' ? customIcon || '⭐' : undefined,
                        customColor: preset.id === 'custom' ? previewColor || '#F472B6' : undefined,
                      }}
                      displayStyle="icon"
                      size="lg"
                    />
                    <span className="text-[11px] font-semibold text-white leading-tight truncate w-full">
                      {preset.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Display Style Toggle */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-200 block">Display Style</span>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    id: 'pill' as const,
                    title: 'Glossy Pill',
                    desc: 'Shows emblem + custom label beside name',
                  },
                  {
                    id: 'icon' as const,
                    title: 'Emblem Only',
                    desc: 'Clean compact icon beside name (hover shows label)',
                  },
                ] as const
              ).map((opt) => {
                const active = badgeStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBadgeStyle(opt.id)}
                    className={`text-left rounded-xl p-3 border transition-colors cursor-pointer ${
                      active
                        ? 'border-emerald-400/70 bg-emerald-500/10'
                        : 'border-white/10 bg-slate-950/40 hover:bg-white/5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{opt.title}</span>
                      <VerifiedBadgeIcon
                        badge={{ ...previewBadge, badgeStyle: opt.id }}
                        displayStyle={opt.id}
                        size="xs"
                      />
                    </div>
                    <p className="mt-1 text-[10.5px] text-slate-400 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Label + Custom Emoji */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="badge-custom-label" className="text-xs font-semibold text-slate-200">
                Badge Label <span className="text-slate-500 font-normal">(optional)</span>
              </label>
              <input
                id="badge-custom-label"
                type="text"
                maxLength={28}
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                placeholder={activePreset.defaultLabel}
                className="w-full px-3 py-2 rounded-xl border border-white/10 bg-slate-950/70 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <p className="text-[10.5px] text-slate-500">
                Up to 28 characters · e.g. &ldquo;Cinnamoroll&rdquo;, &ldquo;Otaku&rdquo;, &ldquo;Founder&rdquo;
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="badge-note" className="text-xs font-semibold text-slate-200">
                Tooltip / Admin Note <span className="text-slate-500 font-normal">(optional)</span>
              </label>
              <input
                id="badge-note"
                type="text"
                maxLength={160}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Awarded by Admin"
                className="w-full px-3 py-2 rounded-xl border border-white/10 bg-slate-950/70 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
              />
              <p className="text-[10.5px] text-slate-500">Shown when hovering the badge.</p>
            </div>
          </div>

          {/* Emoji Picker (for Custom badge) */}
          {badgeType === 'custom' && (
            <div className="space-y-2 rounded-2xl border border-indigo-400/25 bg-indigo-500/5 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="badge-custom-icon" className="text-xs font-semibold text-indigo-200">
                  Custom Emoji / Symbol
                </label>
                <input
                  id="badge-custom-icon"
                  type="text"
                  maxLength={16}
                  value={customIcon}
                  onChange={(e) => setCustomIcon(e.target.value)}
                  className="w-24 text-center px-2 py-1 rounded-lg border border-white/15 bg-slate-950 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-400"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CUSTOM_EMOJI_SUGGESTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setCustomIcon(emoji)}
                    className={`w-8 h-8 rounded-lg text-base flex items-center justify-center border transition-transform hover:scale-110 cursor-pointer ${
                      customIcon === emoji
                        ? 'border-indigo-400 bg-indigo-500/25'
                        : 'border-white/10 bg-slate-950/60 hover:bg-white/10'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Color Accent Swatches + Hex Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-sky-300" />
                <span>
                  {badgeType === 'custom' ? 'Badge Color' : 'Optional Pill Tint Color'}
                </span>
              </label>
              {customColor && badgeType !== 'custom' && (
                <button
                  type="button"
                  onClick={() => setCustomColor('')}
                  className="text-[11px] text-slate-400 hover:text-white underline cursor-pointer"
                >
                  Reset preset color
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {BADGE_COLOR_SWATCHES.map((hex) => {
                const selected = customColor.toUpperCase() === hex.toUpperCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select color ${hex}`}
                    onClick={() => setCustomColor(hex)}
                    className={`w-7 h-7 rounded-full border-2 transition-transform hover:scale-110 cursor-pointer ${
                      selected ? 'border-white scale-110 ring-2 ring-white/30' : 'border-white/25'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
              <div className="flex items-center gap-1.5 ml-auto">
                <input
                  type="color"
                  aria-label="Custom color picker"
                  value={normalizeBadgeColor(customColor) || activePreset.accentColor}
                  onChange={(e) => setCustomColor(e.target.value.toUpperCase())}
                  className="w-8 h-8 rounded-lg border border-white/15 bg-transparent cursor-pointer"
                />
                <input
                  type="text"
                  maxLength={7}
                  value={customColor}
                  onChange={(e) => setCustomColor(e.target.value.toUpperCase())}
                  placeholder={activePreset.accentColor}
                  className="w-24 px-2 py-1.5 rounded-lg border border-white/10 bg-slate-950 text-[11px] font-mono-num text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/10">
            {existingBadge && onRemove ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void onRemove()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove Badge</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-white/10 hover:bg-white/5 text-slate-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-pink-500 hover:brightness-110 text-white text-xs font-bold shadow-lg cursor-pointer disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{existingBadge ? 'Save Badge' : 'Grant Badge'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
