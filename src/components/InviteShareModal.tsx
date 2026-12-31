import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  MessageCircle,
  Send,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { trackInviteShare } from '../lib/analytics';

interface InviteShareModalProps {
  open: boolean;
  onClose: () => void;
  onToast?: (message: string, tone?: 'info' | 'error') => void;
}

const INVITE_CODE_KEY = 'bl_public_invite_code_v1';

function getOrCreatePublicInviteCode(): string {
  try {
    const existing = window.localStorage.getItem(INVITE_CODE_KEY);
    if (existing && /^[a-z0-9]{6,12}$/.test(existing)) return existing;
    const bytes = new Uint8Array(4);
    crypto.getRandomValues(bytes);
    const code = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(INVITE_CODE_KEY, code);
    return code;
  } catch {
    return 'friends';
  }
}

export const InviteShareModal: React.FC<InviteShareModalProps> = ({
  open,
  onClose,
  onToast,
}) => {
  const [copied, setCopied] = useState(false);

  const inviteUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    const code = getOrCreatePublicInviteCode();
    return `${window.location.origin}/?ref=${code}`;
  }, []);

  const shareText =
    'Track NTD & PHP budgets, savings goals, bills, and live remittances with me on BudgetLedger.';

  if (!open) return null;

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      trackInviteShare();
      onToast?.('Invite link copied!');
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      onToast?.('Could not copy link automatically. Select and copy it below.', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) {
      await handleCopy();
      return;
    }
    try {
      await navigator.share({
        title: 'Join me on BudgetLedger',
        text: shareText,
        url: inviteUrl,
      });
      trackInviteShare();
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        await handleCopy();
      }
    }
  };

  const encodedUrl = encodeURIComponent(inviteUrl);
  const encodedText = encodeURIComponent(`${shareText} ${inviteUrl}`);

  const quickChannels = [
    {
      label: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      icon: Users,
    },
    {
      label: 'LINE',
      href: `https://social-plugins.line.me/lineit/share?url=${encodedUrl}`,
      icon: MessageCircle,
    },
    {
      label: 'WhatsApp',
      href: `https://wa.me/?text=${encodedText}`,
      icon: Send,
    },
    {
      label: 'X / Post',
      href: `https://twitter.com/intent/tweet?text=${encodedText}`,
      icon: Share2,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-share-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Share2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="invite-share-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-50 truncate"
              >
                Invite &amp; Share
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Bring friends from Taiwan &amp; the Philippines
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invite dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Share your personal invite link so friends can track budgets, bills, savings goals, and NTD ↔ PHP remittances together. Your email and account details are never included in the link.
          </p>

          {/* Invite Link Copy Row */}
          <div className="space-y-1.5">
            <label
              htmlFor="invite-share-link-input"
              className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400"
            >
              Your invite link
            </label>
            <div className="flex items-center gap-2">
              <input
                id="invite-share-link-input"
                type="text"
                readOnly
                value={inviteUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
              <button
                type="button"
                onClick={() => void handleCopy()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 hover:opacity-90'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          {/* Primary Native Share Button */}
          {canNativeShare && (
            <button
              type="button"
              onClick={() => void handleNativeShare()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition-colors"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share from this device</span>
            </button>
          )}

          {/* Quick Share Channels */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Share directly on
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {quickChannels.map(({ label, href, icon: Icon }) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => trackInviteShare()}
                  className="flex flex-col items-center justify-center gap-1.5 px-2 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <Icon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>{label}</span>
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
