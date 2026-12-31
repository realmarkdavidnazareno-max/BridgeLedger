import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Transaction } from '../types';
import { formatCurrency, ntdToPhp, phpToNtd } from '../utils/finance';
import {
  compareRemittanceChannels,
  computeRemittanceStats,
  DEFAULT_TARGET_REMITTANCE_RATE,
  evaluateFxAlert,
  type ChannelComparisonRow,
} from '../utils/remittance';
import { BankLogoBadge, CurrencyFlagBadge } from './Logos';
import type { FavoriteBranchState } from '../utils/favoriteBranch';
import { FavoriteBranchCard } from './FavoriteBranchModal';
import { RemitInfographics } from './RemitInfographics';

interface RemittancesViewProps {
  transactions: Transaction[];
  liveRate: number;
  rateProvider?: string;
  rateUpdatedAt?: string;
  rateSource?: string;
  rateRefreshing?: boolean;
  onRefreshRate?: () => void;
  targetRate: number;
  activeMonth: string;
  theme: 'dark' | 'light';
  favoriteBranch?: FavoriteBranchState;
  onOpenFavoriteBranch?: () => void;
  notificationsEnabled?: boolean;
  onOpenNotifications?: () => void;
  onUpdateTargetRate: (rate: number) => void;
  onLogRemittance: (tx: Omit<Transaction, 'id'>) => void;
  onDeleteTransaction: (id: string) => void;
}

const TARGET_PRESETS = [1.8, 1.85, 1.9, 1.95, 2.0];
const SEND_PRESETS = [5000, 10000, 15000, 20000, 30000];

export const RemittancesView: React.FC<RemittancesViewProps> = ({
  transactions,
  liveRate,
  rateProvider,
  rateUpdatedAt,
  rateSource,
  rateRefreshing = false,
  onRefreshRate,
  targetRate,
  activeMonth,
  theme,
  favoriteBranch,
  onOpenFavoriteBranch,
  notificationsEnabled = false,
  onOpenNotifications,
  onUpdateTargetRate,
  onLogRemittance,
  onDeleteTransaction,
}) => {
  const [targetInput, setTargetInput] = useState<string>(
    String(targetRate > 0 ? targetRate : DEFAULT_TARGET_REMITTANCE_RATE)
  );
  const [sendAmountInput, setSendAmountInput] = useState<string>('15000');
  const [selectedChannelId, setSelectedChannelId] = useState<string>(() => {
    try {
      return window.localStorage.getItem('bl_overview_remit_app_v1') || 'favorite-branch';
    } catch {
      return 'favorite-branch';
    }
  });
  const [fxAmount, setFxAmount] = useState<string>('15000');
  const [fxDirection, setFxDirection] = useState<'NTD_TO_PHP' | 'PHP_TO_NTD'>('NTD_TO_PHP');

  const handleSelectChannel = (channelId: string) => {
    setSelectedChannelId(channelId);
    try {
      window.localStorage.setItem('bl_overview_remit_app_v1', channelId);
    } catch {
      // Ignore storage errors
    }
  };

  const safeTarget = targetRate > 0 ? targetRate : DEFAULT_TARGET_REMITTANCE_RATE;
  const sendAmountNtd = Math.max(0, Number(sendAmountInput) || 0);
  const parsedFxInput = Math.max(0, Number(fxAmount) || 0);
  const convertedValue =
    fxDirection === 'NTD_TO_PHP'
      ? ntdToPhp(parsedFxInput, liveRate)
      : phpToNtd(parsedFxInput, liveRate);

  const stats = useMemo(
    () => computeRemittanceStats(transactions, liveRate),
    [transactions, liveRate]
  );

  const alert = useMemo(
    () => evaluateFxAlert(liveRate, safeTarget, stats.weightedAvgRate),
    [liveRate, safeTarget, stats.weightedAvgRate]
  );

  const channels = useMemo(
    () => compareRemittanceChannels(sendAmountNtd, liveRate, undefined, favoriteBranch),
    [sendAmountNtd, liveRate, favoriteBranch]
  );

  const chartData = useMemo(() => {
    // Chronological oldest -> newest for trend line
    return [...stats.entries].reverse().map((e) => ({
      date: e.date,
      label: e.date.slice(5), // MM-DD
      title: e.title,
      lockedRate: e.lockedRate,
      amountNtd: e.amountNtd,
      receivedPhp: e.receivedPhp,
    }));
  }, [stats.entries]);

  const yDomain = useMemo<[number, number]>(() => {
    const vals = [liveRate, safeTarget, ...chartData.map((d) => d.lockedRate)].filter(
      (n) => Number.isFinite(n) && n > 0
    );
    if (vals.length === 0) return [1.7, 2.0];
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const pad = Math.max(0.025, (max - min) * 0.28);
    return [Number((min - pad).toFixed(3)), Number((max + pad).toFixed(3))];
  }, [chartData, liveRate, safeTarget]);

  const handleSaveTarget = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(targetInput);
    if (!Number.isFinite(parsed) || parsed <= 0.5 || parsed >= 10) return;
    onUpdateTargetRate(Number(parsed.toFixed(4)));
  };

  const handleSelectTargetPreset = (rate: number) => {
    setTargetInput(rate.toFixed(2));
    onUpdateTargetRate(rate);
  };

  const handleLogViaChannel = (channel: ChannelComparisonRow) => {
    if (sendAmountNtd <= 0) return;
    const today = new Date().toISOString().slice(0, 10);
    const date = today.startsWith(activeMonth) ? today : `${activeMonth}-15`;
    onLogRemittance({
      title: `Remittance via ${channel.name}`,
      amount: sendAmountNtd,
      currency: 'NTD',
      type: 'remittance',
      category: 'Remittance',
      date,
      lockedRate: channel.effectiveRate,
      convertedPhpAmount: channel.netPhp,
      note: `Fee ${formatCurrency(channel.feeNtd, 'NTD')} · Spread ${channel.spreadPct}% · ${channel.eta}`,
    });
  };

  const handleLogRemitFromConverter = () => {
    const ntdVal =
      fxDirection === 'NTD_TO_PHP'
        ? parsedFxInput
        : Math.round(phpToNtd(parsedFxInput, liveRate));
    if (ntdVal <= 0) return;
    const today = new Date().toISOString().slice(0, 10);
    const date = today.startsWith(activeMonth) ? today : `${activeMonth}-15`;
    onLogRemittance({
      title: 'PH Remittance Transfer',
      amount: ntdVal,
      currency: 'NTD',
      type: 'remittance',
      category: 'Remittance',
      date,
      lockedRate: liveRate,
      convertedPhpAmount: Math.round(ntdToPhp(ntdVal, liveRate)),
      note: `Converted at 1 NTD = ${liveRate.toFixed(4)} PHP`,
    });
  };

  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisTick = isDark ? '#94A3B8' : '#64748B';
  const isSendReady = alert.status === 'send';

  return (
    <div className="space-y-6">
      {/* Compact Live FX Timing Signal & Target Rate Alert */}
      <section
        data-tour="remit-alert"
        className={`rounded-xl border px-3 py-2.5 sm:px-4 sm:py-2.5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5 ${
          isSendReady
            ? 'border-emerald-500/35 bg-emerald-50/75 dark:bg-emerald-950/25'
            : 'border-amber-500/35 bg-amber-50/65 dark:bg-amber-950/20'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
              isSendReady
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            }`}
          >
            {isSendReady ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <BellRing className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h2 className="text-xs sm:text-[13px] font-bold text-slate-900 dark:text-slate-100 leading-tight">
                {isSendReady ? 'Target reached' : 'Waiting for target'}
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono-num font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                <CurrencyFlagBadge currency="NTD" size="sm" />1 =
                <CurrencyFlagBadge currency="PHP" size="sm" />
                {liveRate.toFixed(4)}
              </span>
              <span
                className={`text-[10.5px] font-mono-num font-semibold whitespace-nowrap ${
                  isSendReady
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-amber-700 dark:text-amber-300'
                }`}
              >
                ({alert.gapToTarget >= 0 ? '+' : ''}
                {alert.gapToTarget.toFixed(4)} vs target)
              </span>
              {rateProvider && (
                <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                  · {rateSource === 'live' ? 'Live' : 'Cached'} · {rateProvider}
                  {rateUpdatedAt ? ` · ${rateUpdatedAt.slice(0, 16)}` : ''}
                </span>
              )}
              {onRefreshRate && (
                <button
                  type="button"
                  onClick={onRefreshRate}
                  disabled={rateRefreshing}
                  aria-label="Refresh live exchange rate"
                  title="Refresh live exchange rate"
                  className="p-1 rounded-md text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${rateRefreshing ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <form onSubmit={handleSaveTarget} className="flex items-center gap-1.5">
            <label
              htmlFor="fx-target-rate"
              className="text-[11px] font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap"
            >
              Target
            </label>
            <input
              id="fx-target-rate"
              type="number"
              step="0.01"
              min="0.5"
              max="10"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              className="w-[70px] px-2 py-1 text-xs font-mono-num rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            <button
              type="submit"
              className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-sky-600 hover:bg-slate-800 dark:hover:bg-sky-500 text-white text-[11px] font-semibold whitespace-nowrap cursor-pointer"
            >
              Set
            </button>
          </form>

          <div
            className="hidden sm:flex items-center gap-1"
            role="group"
            aria-label="Quick target FX presets"
          >
            {TARGET_PRESETS.map((preset) => {
              const active = Math.abs(safeTarget - preset) < 0.0005;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleSelectTargetPreset(preset)}
                  className={`px-2 py-1 text-[10.5px] font-mono-num font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-900/70 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  {preset.toFixed(2)}
                </button>
              );
            })}
          </div>
          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                notificationsEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300 hover:bg-sky-500/20'
              }`}
            >
              <BellRing className="w-3 h-3 shrink-0" />
              <span>{notificationsEnabled ? 'ON' : 'Alert'}</span>
            </button>
          )}
        </div>
      </section>

      {/* Favorite Remittance Branch Spotlight */}
      {favoriteBranch && onOpenFavoriteBranch && (
        <section aria-label="Favorite remittance branch">
          <FavoriteBranchCard
            branch={favoriteBranch}
            liveRate={liveRate}
            sendNtd={sendAmountNtd > 0 ? sendAmountNtd : 10000}
            channels={channels}
            selectedChannelId={selectedChannelId}
            onSelectChannel={handleSelectChannel}
            onOpenEditor={onOpenFavoriteBranch}
            onQuickLog={(picked) => {
              const targetRow =
                picked ?? channels.find((c) => c.id === 'favorite-branch') ?? channels[0];
              if (targetRow) handleLogViaChannel(targetRow);
            }}
            compact
          />
        </section>
      )}

      {/* Infographic Graphs & Smart Remittance Tips */}
      <RemitInfographics
        channels={channels}
        sendAmountNtd={sendAmountNtd > 0 ? sendAmountNtd : 10000}
        liveRate={liveRate}
        alert={alert}
        weightedAvgRate={stats.weightedAvgRate}
        selectedChannelId={selectedChannelId}
        theme={theme}
      />

      {/* FX Bridge Converter (moved from Overview) */}
      <section className="bl-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5 sm:gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center -space-x-1.5 shrink-0">
              <CurrencyFlagBadge
                currency={fxDirection === 'NTD_TO_PHP' ? 'NTD' : 'PHP'}
                size="sm"
              />
              <CurrencyFlagBadge
                currency={fxDirection === 'NTD_TO_PHP' ? 'PHP' : 'NTD'}
                size="sm"
              />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 leading-tight">
                FX Bridge Converter
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                1 NTD = {liveRate.toFixed(4)} PHP · 1 PHP = {(1 / liveRate).toFixed(4)} NTD
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              setFxDirection((d) => (d === 'NTD_TO_PHP' ? 'PHP_TO_NTD' : 'NTD_TO_PHP'))
            }
            aria-label="Swap conversion direction"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Swap
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div>
            <label
              htmlFor="fx-converter-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              {fxDirection === 'NTD_TO_PHP' ? 'Send from Taiwan (NTD)' : 'Target in Philippines (PHP)'}
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-mono-num text-slate-400">
                {fxDirection === 'NTD_TO_PHP' ? 'NT$' : '₱'}
              </span>
              <input
                id="fx-converter-input"
                type="number"
                min="0"
                step="100"
                value={fxAmount}
                onChange={(e) => setFxAmount(e.target.value)}
                className="w-full pl-11 pr-4 py-2 rounded-xl bl-card-inset text-base font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="rounded-xl bg-gradient-to-br from-sky-500/10 via-transparent to-emerald-500/12 border border-sky-500/15 dark:border-white/10 px-3.5 py-2 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {fxDirection === 'NTD_TO_PHP' ? 'Estimated PHP received' : 'Required Taiwan NTD'}
              </p>
              <p className="text-lg sm:text-xl font-bold font-mono-num text-emerald-600 dark:text-emerald-400 leading-tight">
                {formatCurrency(
                  convertedValue,
                  fxDirection === 'NTD_TO_PHP' ? 'PHP' : 'NTD',
                  2
                )}
              </p>
            </div>
            <CurrencyFlagBadge
              currency={fxDirection === 'NTD_TO_PHP' ? 'PHP' : 'NTD'}
              size="md"
            />
          </div>

          <button
            type="button"
            onClick={handleLogRemitFromConverter}
            disabled={parsedFxInput <= 0}
            className="w-full lg:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-emerald-600 hover:from-sky-500 hover:to-emerald-500 active:scale-[0.99] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shadow-sm cursor-pointer"
          >
            <span>Log as PH Remittance</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-4 sm:flex sm:flex-wrap gap-2">
          {[5000, 10000, 15000, 20000].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setFxDirection('NTD_TO_PHP');
                setFxAmount(String(preset));
              }}
              className="py-1 px-3 rounded-lg text-xs font-mono-num bl-card-inset text-slate-700 dark:text-slate-200 hover:border-sky-500/40 transition-colors whitespace-nowrap cursor-pointer"
            >
              NT${(preset / 1000).toFixed(0)}k
            </button>
          ))}
        </div>
      </section>

      {/* 4 Summary KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bl-card rounded-2xl p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <CurrencyFlagBadge currency="NTD" size="sm" />
            <span>Total Remitted (NTD)</span>
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono-num text-slate-900 dark:text-slate-50">
            {formatCurrency(stats.totalSentNtd, 'NTD')}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Across {stats.count} {stats.count === 1 ? 'transfer' : 'transfers'}
          </p>
        </div>

        <div className="bl-card rounded-2xl p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <CurrencyFlagBadge currency="PHP" size="sm" />
            <span>Total Credited (PHP)</span>
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono-num text-emerald-600 dark:text-emerald-400">
            {formatCurrency(stats.totalReceivedPhp, 'PHP')}
          </p>
          <p className="mt-1 text-xs font-mono-num text-slate-500 dark:text-slate-400">
            {stats.totalDeltaVsLivePhp >= 0 ? '+' : ''}
            {formatCurrency(stats.totalDeltaVsLivePhp, 'PHP')} vs today&apos;s rate
          </p>
        </div>

        <div className="bl-card rounded-2xl p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <TrendingUp className="w-4 h-4 text-sky-500" />
            <span>Avg. Locked Rate</span>
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono-num text-sky-600 dark:text-sky-400">
            {stats.weightedAvgRate > 0 ? stats.weightedAvgRate.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs font-mono-num text-slate-500 dark:text-slate-400">
            PHP per 1 NTD weighted
          </p>
        </div>

        <div className="bl-card rounded-2xl p-5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            <Send className="w-4 h-4 text-indigo-500" />
            <span>Best Locked Rate</span>
          </div>
          <p className="mt-2 text-2xl font-semibold font-mono-num text-slate-900 dark:text-slate-50">
            {stats.bestRate > 0 ? stats.bestRate.toFixed(4) : '—'}
          </p>
          <p className="mt-1 text-xs font-mono-num text-slate-500 dark:text-slate-400 truncate">
            {stats.bestEntry
              ? `${stats.bestEntry.date} · low ${stats.lowestRate.toFixed(4)}`
              : 'Log your first transfer'}
          </p>
        </div>
      </section>

      {/* Main Analytics Split: Locked Rate Trend + Channel Fee Comparator */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Locked FX Rate History Chart */}
        <div className="xl:col-span-7 bl-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Locked FX Rate History
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Compare each transfer&apos;s locked rate against your alert target and today&apos;s live rate.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" aria-hidden="true" />
                Locked
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-sky-500" aria-hidden="true" />
                Live
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-t border-dashed border-emerald-500" aria-hidden="true" />
                Target
              </span>
            </div>
          </div>

          {chartData.length === 0 ? (
            <div className="h-[260px] flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400">
              Log a remittance from the comparator on the right to start plotting your rate trend.
            </div>
          ) : (
            <>
              <div className="h-[340px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 12, right: 16, left: -4, bottom: 0 }}>
                  <defs>
                    <linearGradient id="remit-rate-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366F1" stopOpacity={0.34} />
                      <stop offset="100%" stopColor="#6366F1" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: axisTick, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={yDomain}
                    tick={{ fill: axisTick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) => v.toFixed(2)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E2E8F0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: isDark ? '#F8FAFC' : '#0F172A',
                    }}
                    labelFormatter={(_label: unknown, payload: ReadonlyArray<{ payload?: { date?: string; title?: string } }>) => {
                      const row = payload?.[0]?.payload;
                      return row ? `${row.date} · ${row.title}` : String(_label);
                    }}
                    formatter={(val: unknown) => [`1 NTD = ${Number(val).toFixed(4)} PHP`, 'Locked Rate']}
                  />
                  <ReferenceLine
                    y={safeTarget}
                    stroke="#10B981"
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    label={{
                      value: `Target ${safeTarget.toFixed(2)}`,
                      position: 'insideTopRight',
                      fill: isDark ? '#34D399' : '#059669',
                      fontSize: 11,
                    }}
                  />
                  <ReferenceLine
                    y={liveRate}
                    stroke="#0EA5E9"
                    strokeWidth={1.5}
                    label={{
                      value: `Live ${liveRate.toFixed(3)}`,
                      position: 'insideBottomRight',
                      fill: isDark ? '#38BDF8' : '#0284C7',
                      fontSize: 11,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="lockedRate"
                    name="Locked Rate"
                    stroke="#6366F1"
                    strokeWidth={2.5}
                    fill="url(#remit-rate-grad)"
                    dot={{ r: 5, fill: '#6366F1', stroke: isDark ? '#111827' : '#FFFFFF', strokeWidth: 2 }}
                    activeDot={{ r: 6.5 }}
                  />
                </ComposedChart>
              </ResponsiveContainer>
              </div>
              {channels.length > 0 && (
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 px-3 py-2 border border-slate-100 dark:border-slate-800/80">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Best Channel Net</p>
                    <p className="mt-0.5 font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(channels[0].netPhp, 'PHP')}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 px-3 py-2 border border-slate-100 dark:border-slate-800/80">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Saved vs Bank Wire</p>
                    <p className="mt-0.5 font-mono-num font-semibold text-sky-600 dark:text-sky-400">
                      +{formatCurrency(channels[0].advantageVsWorstPhp, 'PHP')}
                    </p>
                  </div>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-900/60 px-3 py-2 border border-slate-100 dark:border-slate-800/80">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Effective Rate</p>
                    <p className="mt-0.5 font-mono-num font-semibold text-indigo-600 dark:text-indigo-400">
                      {channels[0].effectiveRate.toFixed(4)}
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Transfer Channel & Fee Comparator */}
        <div className="xl:col-span-5 bl-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-col gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Daily Taiwan → PH Rates
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Est. payout from live FX (FeeMobile, PhilMoney, QPay, Wise & banks) minus typical fees and spreads. Confirm exact quote before sending.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[140px]">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono-num text-slate-400">
                  NT$
                </span>
                <input
                  id="comparator-send-ntd"
                  type="number"
                  min="100"
                  step="500"
                  aria-label="Send amount in NTD for channel comparison"
                  value={sendAmountInput}
                  onChange={(e) => setSendAmountInput(e.target.value)}
                  className="w-full pl-11 pr-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {SEND_PRESETS.map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setSendAmountInput(String(amt))}
                    className={`px-2 py-1.5 text-[11px] font-mono-num rounded-md border transition-colors ${
                      sendAmountNtd === amt
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {amt / 1000}k
                  </button>
                ))}
              </div>
            </div>
          </div>

          <ul className="space-y-2">
            {channels.map((ch, idx) => (
              <li
                key={ch.id}
                className={`rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 transition-colors ${
                  idx === 0
                    ? 'border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <BankLogoBadge
                    name={ch.logoName}
                    size="sm"
                    customImgSrc={ch.customImgSrc}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {ch.name}
                      </span>
                      {ch.isActualBranchRate && ch.branchMode === 'actual' && (
                        <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                          Actual
                        </span>
                      )}
                      {idx === 0 && (
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                          Best
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate font-mono-num">
                      Fee {ch.feeNtd === 0 ? 'Free' : `NT$${ch.feeNtd}`} · {ch.spreadPct >= 0 ? `${ch.spreadPct}%` : `+${Math.abs(ch.spreadPct)}%`} · {ch.eta}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pt-1.5 sm:pt-0 border-t border-slate-200/60 dark:border-slate-800/70 sm:border-t-0">
                  <div className="text-left sm:text-right">
                    <p className="text-xs font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                      {formatCurrency(ch.netPhp, 'PHP')}
                    </p>
                    <p className="text-[10px] font-mono-num text-emerald-600 dark:text-emerald-400">
                      {ch.advantageVsWorstPhp > 0
                        ? `+₱${ch.advantageVsWorstPhp.toLocaleString()} vs wire`
                        : `Rate ${ch.effectiveRate.toFixed(3)}`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLogViaChannel(ch)}
                    disabled={sendAmountNtd <= 0}
                    aria-label={`Log remittance via ${ch.name}`}
                    className="min-h-[34px] px-3 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Log
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Full Remittance Log Table */}
      <section className="bl-card rounded-2xl overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Remittance Log ({stats.count})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Every cross-border Taiwan → Philippines transfer synced with your Expense Ledger.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono-num whitespace-nowrap shrink-0">
            <Clock className="w-3.5 h-3.5 text-sky-500" />
            Live {liveRate.toFixed(4)}
          </span>
        </div>

        {stats.entries.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No remittances logged yet. Pick a channel above and click <strong>Log</strong> to record one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Transfer / Channel</th>
                  <th className="py-3 px-4 text-right">Sent (NTD)</th>
                  <th className="py-3 px-4 text-right">Locked Rate</th>
                  <th className="py-3 px-4 text-right">Received (PHP)</th>
                  <th className="py-3 px-4 text-right">vs Live Rate</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {stats.entries.map((entry) => (
                  <tr
                    key={entry.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {entry.date}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5 min-w-[200px]">
                        <BankLogoBadge name={`${entry.title} ${entry.note ?? ''}`} size="sm" />
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {entry.title}
                          </p>
                          {entry.note && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[280px]">
                              {entry.note}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(entry.amountNtd, 'NTD')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-indigo-600 dark:text-indigo-400 font-semibold whitespace-nowrap">
                      {entry.lockedRate.toFixed(4)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {formatCurrency(entry.receivedPhp, 'PHP')}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono-num font-medium whitespace-nowrap ${
                        entry.deltaVsLivePhp >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {entry.deltaVsLivePhp >= 0 ? '+' : ''}
                      {formatCurrency(entry.deltaVsLivePhp, 'PHP')}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteTransaction(entry.id)}
                        aria-label={`Delete remittance "${entry.title}"`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
