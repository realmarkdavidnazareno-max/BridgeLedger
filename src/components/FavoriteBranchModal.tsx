import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ExternalLink,
  History,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatCurrency } from '../utils/finance';
import {
  applyNewBranchRate,
  computeBranchPayout,
  evaluateBranchRateStatus,
  FAVORITE_BRANCH_LOGO,
  parseBranchRateText,
  sanitizeBranchFee,
  sanitizeBranchName,
  sanitizeBranchRate,
  type FavoriteBranchState,
} from '../utils/favoriteBranch';
import { formatRelativeUpdateTime } from '../utils/journal';

import { BankLogoBadge } from './Logos';
import type { ChannelComparisonRow } from '../utils/remittance';

interface FavoriteBranchCardProps {
  branch: FavoriteBranchState;
  liveRate: number;
  sendNtd: number;
  onOpenEditor: () => void;
  onQuickLog?: (selectedChannel?: ChannelComparisonRow) => void;
  channels?: ChannelComparisonRow[];
  selectedChannelId?: string;
  onSelectChannel?: (channelId: string) => void;
  compact?: boolean;
}

export const FavoriteBranchCard: React.FC<FavoriteBranchCardProps> = ({
  branch,
  liveRate,
  sendNtd,
  onOpenEditor,
  onQuickLog,
  channels,
  selectedChannelId,
  onSelectChannel,
  compact = false,
}) => {
  const status = useMemo(
    () => evaluateBranchRateStatus(branch, liveRate),
    [branch, liveRate]
  );
  const selectedChannel = useMemo(() => {
    if (!channels || channels.length === 0 || !selectedChannelId) return undefined;
    return channels.find((c) => c.id === selectedChannelId);
  }, [channels, selectedChannelId]);

  const isFavoriteSelected = !selectedChannel || selectedChannel.isFavoriteBranch;

  const branchPayout = useMemo(
    () => computeBranchPayout(sendNtd, status.effectiveRate, branch.feeNtd),
    [sendNtd, status.effectiveRate, branch.feeNtd]
  );

  const effectiveRate = isFavoriteSelected ? status.effectiveRate : selectedChannel.effectiveRate;
  const feeNtd = isFavoriteSelected ? branch.feeNtd : selectedChannel.feeNtd;
  const netPhp = isFavoriteSelected ? branchPayout.netPhp : selectedChannel.netPhp;
  const diffPerNtd = isFavoriteSelected
    ? status.diffPerNtd
    : Number((effectiveRate - liveRate).toFixed(4));
  const spreadPct = isFavoriteSelected ? status.spreadPct : selectedChannel.spreadPct;
  const updatedLabel =
    isFavoriteSelected && branch.updatedAt ? formatRelativeUpdateTime(branch.updatedAt) : null;

  const statusDotClass =
    !isFavoriteSelected || status.mode === 'actual' || status.mode === 'estimated'
      ? 'bg-emerald-500'
      : 'bg-amber-500';
  const statusTextClass =
    !isFavoriteSelected || status.mode === 'actual' || status.mode === 'estimated'
      ? 'text-emerald-600 dark:text-emerald-400'
      : 'text-amber-600 dark:text-amber-400';
  const statusLabel = !isFavoriteSelected
    ? `Est. · ${selectedChannel.eta}`
    : status.mode === 'actual'
      ? 'Actual rate'
      : status.mode === 'stale'
        ? '>24h old'
        : 'Live FX';

  const displayName = isFavoriteSelected ? branch.name : selectedChannel.name;
  const activeValue = selectedChannel?.id ?? 'favorite-branch';

  return (
    <div
      className={`rounded-xl border border-sky-500/25 bg-gradient-to-r from-sky-500/7 via-transparent to-rose-500/5 dark:from-sky-500/12 dark:to-rose-500/9 ${
        compact ? 'p-2.5 sm:p-3' : 'p-3 sm:p-3.5'
      } flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
    >
      <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
        <div className="shrink-0 mt-0.5 sm:mt-0">
          {isFavoriteSelected ? (
            <span className="block w-8 h-8 rounded-full overflow-hidden bg-white ring-1.5 ring-sky-500/25 dark:ring-white/20 shadow-xs">
              <img
                src={FAVORITE_BRANCH_LOGO}
                alt={branch.name}
                className="w-full h-full object-cover select-none"
                draggable={false}
              />
            </span>
          ) : (
            <BankLogoBadge
              name={selectedChannel.logoName}
              size="sm"
              customImgSrc={selectedChannel.customImgSrc}
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {channels && channels.length > 1 && onSelectChannel ? (
              <select
                aria-label="Choose remittance app"
                value={activeValue}
                onChange={(e) => onSelectChannel(e.target.value)}
                className="max-w-full sm:max-w-[220px] truncate rounded-lg border border-slate-200/90 dark:border-white/15 bg-white/85 dark:bg-slate-900/80 px-2 py-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500 cursor-pointer"
              >
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </select>
            ) : (
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {displayName}
              </h3>
            )}
            <span
              className={`inline-flex items-center gap-1 text-[10.5px] font-medium whitespace-nowrap ${statusTextClass}`}
            >
              <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${statusDotClass}`} />
              {statusLabel}
            </span>
          </div>

          <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
            <span className="text-sm font-bold font-mono-num text-slate-900 dark:text-slate-50 leading-tight">
              1 NTD ={' '}
              <span
                className={
                  isFavoriteSelected && status.mode === 'actual'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-sky-600 dark:text-sky-400'
                }
              >
                {effectiveRate.toFixed(4)} PHP
              </span>
            </span>
            <span className="text-[10.5px] font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {diffPerNtd >= 0 ? '+' : ''}
              {diffPerNtd.toFixed(4)} ({spreadPct > 0 ? `-${spreadPct.toFixed(2)}%` : `+${Math.abs(spreadPct).toFixed(2)}%`})
            </span>
          </div>

          <p className="mt-0.5 text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
            {formatCurrency(sendNtd, 'NTD')} →{' '}
            <span className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
              {formatCurrency(netPhp, 'PHP')}
            </span>
            {' · '}
            {feeNtd === 0 ? 'Free' : `Fee NT$${feeNtd}`}
            {updatedLabel ? ` · ${updatedLabel}` : ''}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
        <button
          type="button"
          onClick={onOpenEditor}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 active:scale-[0.98] text-white text-[11px] font-medium transition-all whitespace-nowrap cursor-pointer"
        >
          <Pencil className="w-3 h-3" />
          {status.hasActualRate ? 'Update' : 'Calibrate'}
        </button>
        {onQuickLog && (
          <button
            type="button"
            onClick={() => onQuickLog(selectedChannel)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bl-card-inset text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            Log
          </button>
        )}
      </div>
    </div>
  );
};

interface FavoriteBranchModalProps {
  open: boolean;
  branch: FavoriteBranchState;
  liveRate: number;
  onClose: () => void;
  onSave: (next: FavoriteBranchState) => void;
}

const OFFICIAL_LINKS = [
  { label: 'feetw.com', url: 'https://feetw.com/' },
  { label: 'feemobiletw.com', url: 'https://feemobiletw.com/' },
  { label: 'Far East Express FB', url: 'https://www.facebook.com/FarEastExpress/' },
] as const;

export const FavoriteBranchModal: React.FC<FavoriteBranchModalProps> = ({
  open,
  branch,
  liveRate,
  onClose,
  onSave,
}) => {
  const [nameInput, setNameInput] = useState(branch.name);
  const [rateInput, setRateInput] = useState(
    branch.rate !== null ? branch.rate.toFixed(4) : ''
  );
  const [feeInput, setFeeInput] = useState(String(branch.feeNtd));
  const [sourceNote, setSourceNote] = useState(branch.sourceNote || 'Branch app');
  const [pasteText, setPasteText] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [readingImage, setReadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setNameInput(branch.name);
    setRateInput(branch.rate !== null ? branch.rate.toFixed(4) : '');
    setFeeInput(String(branch.feeNtd));
    setSourceNote(branch.sourceNote || 'Branch app');
    setPasteText('');
    setFeedback(null);
    setReadingImage(false);
  }, [open, branch]);

  if (!open) return null;

  const previewRate = sanitizeBranchRate(rateInput);
  const previewFee = sanitizeBranchFee(feeInput);
  const previewPayout =
    previewRate !== null ? computeBranchPayout(10000, previewRate, previewFee) : null;
  const previewSpreadPct =
    previewRate !== null && liveRate > 0
      ? Number((((liveRate - previewRate) / liveRate) * 100).toFixed(2))
      : null;

  const handleParsePaste = () => {
    const parsed = parseBranchRateText(pasteText);
    if (parsed.rate === null) {
      setFeedback({
        kind: 'err',
        text: 'Could not spot a rate. Try something like "1.9250 fee 100" or "10000 = 19250".',
      });
      return;
    }
    setRateInput(parsed.rate.toFixed(4));
    if (parsed.feeNtd !== null) {
      setFeeInput(String(parsed.feeNtd));
    }
    setSourceNote(parsed.note || 'Pasted rate text');
    setFeedback({
      kind: 'ok',
      text: `Detected 1 NTD = ${parsed.rate.toFixed(4)} PHP${
        parsed.feeNtd !== null ? ` · Fee NT$${parsed.feeNtd}` : ''
      }. Click Save to apply.`,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setFeedback({ kind: 'err', text: 'Please upload a JPG, PNG, or WebP screenshot.' });
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setFeedback({ kind: 'err', text: 'Image must be 4 MB or smaller.' });
      return;
    }

    setReadingImage(true);
    setFeedback(null);

    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = typeof reader.result === 'string' ? reader.result : '';
          const idx = res.indexOf(',');
          resolve(idx >= 0 ? res.slice(idx + 1) : res);
        };
        reader.onerror = () => reject(new Error('read_error'));
        reader.readAsDataURL(file);
      });

      const resp = await fetch('/api/rates/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType: file.type }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        rate?: number;
        feeNtd?: number | null;
        branchName?: string | null;
        note?: string | null;
        error?: string;
      };

      if (!resp.ok || typeof data.rate !== 'number') {
        setFeedback({
          kind: 'err',
          text: data.error || 'Could not read a rate from that screenshot. Enter it manually below.',
        });
        return;
      }

      setRateInput(data.rate.toFixed(4));
      if (typeof data.feeNtd === 'number') setFeeInput(String(data.feeNtd));
      if (data.branchName) setNameInput(sanitizeBranchName(data.branchName));
      setSourceNote(data.note || 'Screenshot read');
      setFeedback({
        kind: 'ok',
        text: `Read 1 NTD = ${data.rate.toFixed(4)} PHP from screenshot. Review and click Save.`,
      });
    } catch {
      setFeedback({
        kind: 'err',
        text: 'Network error reading screenshot. Paste text or enter the rate manually.',
      });
    } finally {
      setReadingImage(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeName = sanitizeBranchName(nameInput);
    const safeFee = sanitizeBranchFee(feeInput);

    if (!rateInput.trim()) {
      onSave({
        ...branch,
        name: safeName,
        feeNtd: safeFee,
      });
      onClose();
      return;
    }

    const safeRate = sanitizeBranchRate(rateInput);
    if (safeRate === null) {
      setFeedback({ kind: 'err', text: 'Enter a valid NTD → PHP rate between 0.50 and 10.00.' });
      return;
    }

    const next = applyNewBranchRate(branch, {
      name: safeName,
      rate: safeRate,
      feeNtd: safeFee,
      sourceNote: sourceNote.trim() || 'Branch app',
    });
    onSave(next);
    onClose();
  };

  const handleRevertToEstimate = () => {
    onSave({
      ...branch,
      name: sanitizeBranchName(nameInput),
      rate: null,
      feeNtd: sanitizeBranchFee(feeInput),
      updatedAt: null,
      sourceNote: '',
    });
    onClose();
  };

  const handleDeleteHistoryItem = (id: string) => {
    onSave({
      ...branch,
      history: branch.history.filter((h) => h.id !== id),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Update favorite remittance branch rate"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bl-card rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full overflow-hidden bg-white ring-1 ring-slate-200 dark:ring-white/20 shrink-0">
              <img
                src={FAVORITE_BRANCH_LOGO}
                alt={branch.name}
                className="w-full h-full object-cover"
              />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                {nameInput.trim() || branch.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live mid-market: <span className="font-mono-num">1 NTD = {liveRate.toFixed(4)} PHP</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close branch rate modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Honest explanation */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300 space-y-2">
            <p>
              Taiwan remittance branches do not provide a public rate API, so their counter/app rate cannot be pulled directly. Upload a screenshot of today’s posted rate, paste the text, or type the exact number below so your app tracks the real payout.
            </p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {OFFICIAL_LINKS.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                >
                  {link.label}
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          </div>

          {/* Screenshot / Paste quick readers */}
          <div className="space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={readingImage}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-sky-500/45 bg-sky-500/6 hover:bg-sky-500/12 text-xs font-medium text-sky-700 dark:text-sky-300 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Camera className="w-4 h-4 shrink-0" />
              {readingImage ? 'Reading screenshot...' : 'Scan Rate Screenshot (JPG, PNG, or WebP)'}
            </button>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder='Paste rate message (e.g. "Today rate 1.9250 fee NT$80")'
                aria-label="Paste branch rate message"
                className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Read
              </button>
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded-lg px-3 py-2 text-xs border ${
                feedback.kind === 'ok'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Direct Fields */}
          <div className="space-y-3.5">
            <div>
              <label
                htmlFor="fav-branch-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Branch Name
              </label>
              <input
                id="fav-branch-name"
                type="text"
                maxLength={40}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="e.g. FeeMobile (FEE Remit)"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="fav-branch-rate"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Actual Rate (PHP per 1 NTD)
                </label>
                <input
                  id="fav-branch-rate"
                  type="number"
                  step="0.0001"
                  min="0.5"
                  max="10"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  placeholder={liveRate.toFixed(4)}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label
                  htmlFor="fav-branch-fee"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Service Fee (NT$)
                </label>
                <input
                  id="fav-branch-fee"
                  type="number"
                  step="1"
                  min="0"
                  max="5000"
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="fav-branch-note"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Source Note (optional)
              </label>
              <input
                id="fav-branch-note"
                type="text"
                maxLength={80}
                value={sourceNote}
                onChange={(e) => setSourceNote(e.target.value)}
                placeholder="e.g. Branch receipt, Facebook post, App quote"
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {previewPayout && previewSpreadPct !== null && (
              <div className="rounded-xl bl-card-inset p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400">NT$10,000 payout: </span>
                  <span className="font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(previewPayout.netPhp, 'PHP')}
                  </span>
                </div>
                <span className="font-mono-num text-[11px] text-slate-600 dark:text-slate-300">
                  {previewSpreadPct > 0
                    ? `${previewSpreadPct}% below mid-market`
                    : `${Math.abs(previewSpreadPct)}% above mid-market`}
                </span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            {branch.rate !== null ? (
              <button
                type="button"
                onClick={handleRevertToEstimate}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Auto-track Live FX
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                Save Branch Rate
              </button>
            </div>
          </div>

          {/* History */}
          {branch.history.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <History className="w-3.5 h-3.5 text-sky-500" />
                Recent Actual Rates ({branch.history.length})
              </div>
              <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {branch.history.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg bl-card-inset px-3 py-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setRateInput(item.rate.toFixed(4));
                        setFeeInput(String(item.feeNtd));
                        setSourceNote(item.note || 'History rate');
                      }}
                      className="text-left min-w-0 flex-1 cursor-pointer hover:text-sky-600 dark:hover:text-sky-400 transition-colors"
                    >
                      <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                        {item.rate.toFixed(4)} PHP
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                        {' '}· {item.feeNtd === 0 ? 'Free' : `NT$${item.feeNtd}`}
                      </span>
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {formatRelativeUpdateTime(item.recordedAt)}
                        {item.note ? ` · ${item.note}` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistoryItem(item.id)}
                      aria-label={`Remove saved rate ${item.rate.toFixed(4)}`}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
