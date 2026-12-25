import React, { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, ShieldAlert, X } from 'lucide-react';
import type { SocialReportReason } from '../types';
import { submitSocialReport } from '../lib/socialStore';

export interface SocialReportTarget {
  targetType: 'post' | 'user';
  targetId: string;
  targetUserId?: string;
  label: string;
}

interface CommunityReportModalProps {
  reporterUid: string;
  target: SocialReportTarget | null;
  onClose: () => void;
  onToast: (message: string) => void;
}

const REPORT_REASONS: Array<{ id: SocialReportReason; label: string; desc: string }> = [
  { id: 'harassment', label: 'Harassment or abuse', desc: 'Bullying, threats, or personal attacks.' },
  { id: 'inappropriate', label: 'Inappropriate content', desc: 'Explicit, offensive, or harmful material.' },
  { id: 'spam', label: 'Spam or scam', desc: 'Misleading links, phishing, or repeated junk.' },
  { id: 'impersonation', label: 'Impersonation', desc: 'Pretending to be someone else.' },
  { id: 'other', label: 'Other safety concern', desc: 'Something else that violates community safety.' },
];

export const CommunityReportModal: React.FC<CommunityReportModalProps> = ({
  reporterUid,
  target,
  onClose,
  onToast,
}) => {
  const [reason, setReason] = useState<SocialReportReason>('harassment');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (target) {
      setReason('harassment');
      setDetails('');
      setSubmitting(false);
    }
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await submitSocialReport(reporterUid, {
        targetType: target.targetType,
        targetId: target.targetId,
        targetUserId: target.targetUserId,
        reason,
        details,
      });
      onToast('Report submitted. Thank you for helping keep Community safe.');
      onClose();
    } catch {
      onToast('Could not submit report right now. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bl-card rounded-2xl w-full max-w-md overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="report-modal-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-50 truncate"
              >
                Report {target.targetType === 'post' ? 'post' : 'user'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {target.label}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Why are you reporting this?
            </legend>
            {REPORT_REASONS.map((opt) => {
              const checked = reason === opt.id;
              return (
                <label
                  key={opt.id}
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl cursor-pointer transition-colors ${
                    checked
                      ? 'bg-rose-500/10 ring-1 ring-rose-500/40'
                      : 'bl-card-inset hover:bg-slate-100/70 dark:hover:bg-white/5'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-reason"
                    value={opt.id}
                    checked={checked}
                    onChange={() => setReason(opt.id)}
                    className="mt-0.5 accent-rose-500"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {opt.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                  </div>
                </label>
              );
            })}
          </fieldset>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Extra context (optional)
            </span>
            <textarea
              rows={2}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Share any helpful details…"
              className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </label>

          <div className="flex items-start gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
            <span>Reports are kept private and are never shown to the person you report.</span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-3.5 py-2 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{submitting ? 'Submitting…' : 'Submit report'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
