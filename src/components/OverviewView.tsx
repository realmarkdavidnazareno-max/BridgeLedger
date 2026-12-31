import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AppState, Currency, TabId, TaskItem } from '../types';
import {
  formatCurrency,
  formatMonthLabel,
  computeCashFlowTrend,
  computeCategoryBreakdown,
  computeMonthlyMetrics,
  phpToNtd,
} from '../utils/finance';
import {
  BankLogoBadge,
  CategoryIconBadge,
  CurrencyFlagBadge,
} from './Logos';
import { getThemePolarity } from '../utils/themes';
import {
  compareRemittanceChannels,
  getOverviewRemittanceQuotes,
} from '../utils/remittance';
import { formatRelativeUpdateTime } from '../utils/journal';
import type { FavoriteBranchState } from '../utils/favoriteBranch';
import { FavoriteBranchCard } from './FavoriteBranchModal';

interface OverviewViewProps {
  state: AppState;
  favoriteBranch?: FavoriteBranchState;
  rateRefreshing?: boolean;
  pendingTaskCount?: number;
  onRefreshRate?: () => void;
  onUseAutoLiveRate?: () => void;
  onOpenFavoriteBranch?: () => void;
  onOpenSettings?: () => void;
  onNavigate: (tab: TabId) => void;
  onOpenBudgetModal: () => void;
  onQuickRemittance: (
    ntdAmount: number,
    note: string,
    opts?: { title?: string; lockedRate?: number; convertedPhpAmount?: number }
  ) => void;
  onPayAndLogTask: (task: TaskItem) => void;
}

const SLIDE_LABELS = ['TW Living', 'Net Worth', 'PH Vault', 'Remittance'] as const;

const ProgressRing: React.FC<{
  pct: number;
  size?: number;
  strokeWidth?: number;
  colorClass?: string;
}> = ({ pct, size = 48, strokeWidth = 4.5, colorClass = 'text-sky-500' }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ - (clamped / 100) * circ;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-200/80 dark:text-white/10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className={`${colorClass} transition-all duration-300`}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold font-mono-num text-slate-700 dark:text-slate-200">
        {Math.round(clamped)}%
      </span>
    </div>
  );
};

export const OverviewView: React.FC<OverviewViewProps> = ({
  state,
  favoriteBranch,
  rateRefreshing = false,
  onRefreshRate,
  onUseAutoLiveRate,
  onOpenFavoriteBranch,
  onNavigate,
  onOpenBudgetModal,
  onQuickRemittance,
  onPayAndLogTask,
}) => {
  const [chartMode, setChartMode] = useState<'NTD' | 'PHP'>('NTD');
  const [categoryCurrency, setCategoryCurrency] = useState<'ALL' | Currency>('ALL');
  const [overviewSendNtd, setOverviewSendNtd] = useState<number>(10000);
  const [selectedRemitAppId, setSelectedRemitAppId] = useState<string>(() => {
    try {
      return window.localStorage.getItem('bl_overview_remit_app_v1') || 'favorite-branch';
    } catch {
      return 'favorite-branch';
    }
  });
  const [activeSlide, setActiveSlide] = useState(0);
  const [clockTick, setClockTick] = useState(0);

  const handleSelectRemitApp = useCallback((channelId: string) => {
    setSelectedRemitAppId(channelId);
    try {
      window.localStorage.setItem('bl_overview_remit_app_v1', channelId);
    } catch {
      // Ignore storage errors
    }
  }, []);

  React.useEffect(() => {
    const id = window.setInterval(() => setClockTick((t) => t + 1), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const deckRef = useRef<HTMLDivElement | null>(null);

  const allRemitChannels = useMemo(
    () => compareRemittanceChannels(overviewSendNtd, state.fx.rate, undefined, favoriteBranch),
    [overviewSendNtd, state.fx.rate, favoriteBranch]
  );

  const overviewRemitQuotes = useMemo(
    () => getOverviewRemittanceQuotes(overviewSendNtd, state.fx.rate, favoriteBranch),
    [overviewSendNtd, state.fx.rate, favoriteBranch]
  );

  const rateUpdatedLabel = useMemo(
    () => formatRelativeUpdateTime(state.fx.fetchedAt || state.fx.updatedAt),
    [state.fx.fetchedAt, state.fx.updatedAt, clockTick]
  );

  const metrics = useMemo(() => computeMonthlyMetrics(state), [state]);
  const trendRaw = useMemo(
    () => computeCashFlowTrend(state.transactions, state.fx.rate),
    [state.transactions, state.fx.rate]
  );

  // Enrich trend rows with savings / retention rate percentage & net surplus for the infographic
  const infographicData = useMemo(() => {
    return trendRaw.map((pt) => {
      const ntdSurplus = Math.max(0, pt.ntdIncome - pt.ntdExpense);
      const ntdSavePct = pt.ntdIncome > 0 ? Math.round((ntdSurplus / pt.ntdIncome) * 100) : 0;
      const phpRetained = Math.max(0, pt.phpInflow - pt.phpExpense);
      const phpRetainPct = pt.phpInflow > 0 ? Math.round((phpRetained / pt.phpInflow) * 100) : 0;
      return {
        ...pt,
        ntdSurplus,
        ntdSavePct,
        phpRetained,
        phpRetainPct,
      };
    });
  }, [trendRaw]);

  const infographicTotals = useMemo(() => {
    let ntdIn = 0;
    let ntdExp = 0;
    let ntdRemit = 0;
    let phpIn = 0;
    let phpExp = 0;
    for (const pt of infographicData) {
      ntdIn += pt.ntdIncome;
      ntdExp += pt.ntdExpense;
      ntdRemit += pt.ntdRemitted;
      phpIn += pt.phpInflow;
      phpExp += pt.phpExpense;
    }
    const ntdNetSaved = ntdIn - ntdExp;
    const ntdSaveRate = ntdIn > 0 ? Math.round((ntdNetSaved / ntdIn) * 100) : 0;
    const phpNetRetained = phpIn - phpExp;
    const phpRetainRate = phpIn > 0 ? Math.round((phpNetRetained / phpIn) * 100) : 0;
    return {
      months: infographicData.length,
      ntdIn,
      ntdExp,
      ntdRemit,
      ntdNetSaved,
      ntdSaveRate,
      phpIn,
      phpExp,
      phpNetRetained,
      phpRetainRate,
    };
  }, [infographicData]);

  // Active month money-flow allocation segments
  const allocationSegments = useMemo(() => {
    if (chartMode === 'NTD') {
      const total = Math.max(metrics.ntdIncome, metrics.ntdExpense + metrics.ntdRemitted, 1);
      const livingPct = Math.round((metrics.ntdExpense / total) * 100);
      const remitPct = Math.round((metrics.ntdRemitted / total) * 100);
      const keptVal = Math.max(0, metrics.ntdIncome - metrics.ntdExpense - metrics.ntdRemitted);
      const keptPct = Math.max(0, 100 - livingPct - remitPct);
      return [
        { label: 'Living Spend', amount: metrics.ntdExpense, pct: livingPct, color: 'bg-amber-500', dot: 'bg-amber-500' },
        { label: 'Remitted to PH', amount: metrics.ntdRemitted, pct: remitPct, color: 'bg-emerald-500', dot: 'bg-emerald-500' },
        { label: 'Kept in Taiwan', amount: keptVal, pct: keptPct, color: 'bg-sky-500', dot: 'bg-sky-500' },
      ];
    }
    const inflow = metrics.phpIncome + metrics.phpRemittedIn;
    const total = Math.max(inflow, metrics.phpExpense, 1);
    const expPct = Math.round((metrics.phpExpense / total) * 100);
    const retainedVal = Math.max(0, inflow - metrics.phpExpense);
    const retainedPct = Math.max(0, 100 - expPct);
    return [
      { label: 'Family & PH Bills', amount: metrics.phpExpense, pct: expPct, color: 'bg-rose-500', dot: 'bg-rose-500' },
      { label: 'Added to Vault', amount: retainedVal, pct: retainedPct, color: 'bg-emerald-500', dot: 'bg-emerald-500' },
    ];
  }, [chartMode, metrics]);

  const categories = useMemo(
    () =>
      computeCategoryBreakdown(
        state.transactions,
        state.activeMonth,
        state.fx.rate,
        categoryCurrency
      ),
    [state.transactions, state.activeMonth, state.fx.rate, categoryCurrency]
  );

  const pendingTasks = useMemo(
    () =>
      state.tasks
        .filter((t) => !t.completed)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 4),
    [state.tasks]
  );

  const remitProgressPct =
    state.budgets.monthlyRemittanceTargetNtd > 0
      ? Math.min(
          100,
          Math.round((metrics.ntdRemitted / state.budgets.monthlyRemittanceTargetNtd) * 100)
        )
      : 0;

  const isDark = getThemePolarity(state.theme) === 'dark';
  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.14)' : '#CBD5E1';
  const axisTick = isDark ? '#94A3B8' : '#64748B';

  const handleDeckScroll = useCallback(() => {
    const el = deckRef.current;
    if (!el) return;
    const children = Array.from(el.children) as HTMLElement[];
    if (children.length === 0) return;
    const centerX = el.scrollLeft + el.clientWidth / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    children.forEach((child, idx) => {
      const childCenter = child.offsetLeft + child.offsetWidth / 2;
      const dist = Math.abs(childCenter - centerX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    setActiveSlide(bestIdx);
  }, []);

  const scrollToSlide = (idx: number) => {
    const el = deckRef.current;
    if (!el) return;
    const target = el.children[idx] as HTMLElement | undefined;
    if (!target) return;
    el.scrollTo({
      left: Math.max(0, target.offsetLeft - (el.clientWidth - target.offsetWidth) / 2),
      behavior: 'smooth',
    });
    setActiveSlide(idx);
  };

  const ntdRingColor =
    metrics.ntdBudgetUsedPct >= 95
      ? 'text-rose-500'
      : metrics.ntdBudgetUsedPct >= 75
        ? 'text-amber-500'
        : 'text-sky-500';

  const heroCard = (
    <div
      data-tour="overview-hero-mobile"
      className="bl-hero-card rounded-2xl p-5 flex flex-col justify-between gap-5 relative overflow-hidden text-white min-h-[188px]"
    >
      {/* Subtle geometric arc watermark (pure vector, zero clutter) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 180"
        className="absolute -right-8 -top-6 w-56 h-40 pointer-events-none opacity-60"
      >
        <circle cx="240" cy="60" r="76" fill="none" stroke="white" strokeOpacity="0.09" strokeWidth="1" />
        <circle cx="240" cy="60" r="112" fill="none" stroke="white" strokeOpacity="0.06" strokeWidth="1" />
        <circle cx="240" cy="60" r="148" fill="none" stroke="white" strokeOpacity="0.04" strokeWidth="1" />
      </svg>

      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-white/70">
            Combined Net Worth · {formatMonthLabel(state.activeMonth)}
          </p>
          <p className="mt-1.5 text-[28px] sm:text-3xl font-bold tracking-tight font-mono-num text-white leading-none truncate">
            {formatCurrency(metrics.combinedNetWorthPhp, 'PHP')}
          </p>
          <p className="mt-2 text-xs font-mono-num text-white/75">
            ≈ {formatCurrency(metrics.combinedNetWorthNtd, 'NTD')} · 1 NTD = {state.fx.rate.toFixed(3)} PHP
          </p>
        </div>
        <span
          aria-hidden="true"
          className="w-9 h-9 rounded-xl bg-white/12 border border-white/15 inline-flex items-center justify-center shrink-0 backdrop-blur-xs"
        >
          <TrendingUp className="w-4 h-4 text-emerald-300" />
        </span>
      </div>

      <div className="relative flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/12">
        <div className="flex items-center gap-2 text-xs text-white/80">
          <span className="font-semibold font-mono-num text-emerald-300">
            {metrics.savingsRatePct}%
          </span>
          <span>savings rate</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onNavigate('ledger')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/14 hover:bg-white/22 active:scale-95 text-[11px] font-medium text-white transition-all whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log
          </button>
          <button
            type="button"
            onClick={() => onNavigate('remittances')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/14 hover:bg-white/22 active:scale-95 text-[11px] font-medium text-white transition-all whitespace-nowrap cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Remit
          </button>
          <button
            type="button"
            onClick={onOpenBudgetModal}
            aria-label="Edit monthly budget caps"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 active:scale-95 text-[11px] font-medium text-white/90 transition-all whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Caps
          </button>
        </div>
      </div>
    </div>
  );

  const twLivingCard = (
    <div className="bl-card bl-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 min-h-[188px] h-full">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CurrencyFlagBadge currency="NTD" size="sm" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              Taiwan Living
            </p>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight font-mono-num text-slate-900 dark:text-slate-50 truncate">
            {formatCurrency(metrics.ntdExpense, 'NTD')}
          </p>
          <p className="mt-1 text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
            Cap {formatCurrency(state.budgets.ntdMonthlyBudget, 'NTD')}
          </p>
        </div>
        <ProgressRing pct={metrics.ntdBudgetUsedPct} colorClass={ntdRingColor} />
      </div>

      <div className="pt-3 border-t border-slate-200/60 dark:border-white/8 flex items-center justify-between gap-2 text-xs font-mono-num">
        <span className="text-slate-500 dark:text-slate-400 truncate">
          In {formatCurrency(metrics.ntdIncome, 'NTD')}
        </span>
        <button
          type="button"
          onClick={onOpenBudgetModal}
          className="text-sky-600 dark:text-sky-400 font-sans font-medium hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Adjust
        </button>
      </div>
    </div>
  );

  const phVaultCard = (
    <div className="bl-card bl-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 min-h-[188px] h-full">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <CurrencyFlagBadge currency="PHP" size="sm" />
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              Philippines Vault
            </p>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight font-mono-num text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(metrics.totalPhpVaultBalance, 'PHP')}
          </p>
          <p className="mt-1 text-[11px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
            ≈ {formatCurrency(phpToNtd(metrics.totalPhpVaultBalance, state.fx.rate), 'NTD')}
          </p>
        </div>
      </div>

      <div className="pt-3 border-t border-slate-200/60 dark:border-white/8 space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-500 dark:text-slate-400">Net flow</span>
          <span
            className={`font-mono-num font-semibold ${
              metrics.phpNet >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {metrics.phpNet >= 0 ? '+' : ''}
            {formatCurrency(metrics.phpNet, 'PHP')}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-500 dark:text-slate-400">PH bills & support</span>
          <span className="font-mono-num text-slate-700 dark:text-slate-200">
            {formatCurrency(metrics.phpExpense, 'PHP')}
          </span>
        </div>
      </div>
    </div>
  );

  const remittanceCard = (
    <div className="bl-card bl-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4 min-h-[188px] h-full">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex -space-x-1.5 shrink-0">
              <CurrencyFlagBadge currency="NTD" size="sm" />
              <CurrencyFlagBadge currency="PHP" size="sm" />
            </span>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
              Remittance Bridge
            </p>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight font-mono-num text-sky-600 dark:text-sky-400 truncate">
            {formatCurrency(metrics.ntdRemitted, 'NTD')}
          </p>
          <p className="mt-1 text-[11px] font-mono-num text-emerald-600 dark:text-emerald-400 truncate">
            +{formatCurrency(metrics.phpRemittedIn, 'PHP')} credited to PH
          </p>
        </div>
        <ProgressRing pct={remitProgressPct} colorClass="text-emerald-500" />
      </div>

      <div className="pt-3 border-t border-slate-200/60 dark:border-white/8 flex items-center justify-between gap-2 text-xs font-mono-num">
        <span className="text-slate-500 dark:text-slate-400 truncate">
          Goal {formatCurrency(state.budgets.monthlyRemittanceTargetNtd, 'NTD')}
        </span>
        <button
          type="button"
          onClick={() => onNavigate('remittances')}
          className="text-sky-600 dark:text-sky-400 font-sans font-medium hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Send FX
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* MOBILE & TABLET: Swipeable Overview Card Deck with Peek & Interactive Indicators */}
      <section aria-label="Swipeable wealth summary" className="xl:hidden space-y-2.5">
        <div
          ref={deckRef}
          data-swipe-ignore="true"
          data-testid="overview-card-deck"
          onScroll={handleDeckScroll}
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory -mx-3.5 sm:-mx-6 px-3.5 sm:px-6 pb-1 bl-no-scrollbar"
        >
          <div className="w-[88%] sm:w-[68%] md:w-[56%] shrink-0 snap-center">{twLivingCard}</div>
          <div className="w-[88%] sm:w-[68%] md:w-[56%] shrink-0 snap-center">{heroCard}</div>
          <div className="w-[88%] sm:w-[68%] md:w-[56%] shrink-0 snap-center">{phVaultCard}</div>
          <div className="w-[88%] sm:w-[68%] md:w-[56%] shrink-0 snap-center">{remittanceCard}</div>
        </div>

        {/* Interactive Swipe Slide Indicators + Quick Jump Labels */}
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Overview cards">
            {SLIDE_LABELS.map((label, idx) => {
              const active = activeSlide === idx;
              return (
                <button
                  key={label}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Show ${label} card`}
                  onClick={() => scrollToSlide(idx)}
                  className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                    active
                      ? 'w-6 bg-sky-500'
                      : 'w-1.5 bg-slate-300 dark:bg-slate-600 hover:bg-slate-400'
                  }`}
                />
              );
            })}
          </div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {SLIDE_LABELS[activeSlide]} · Swipe cards
          </span>
        </div>
      </section>

      {/* DESKTOP: Executive Wealth Banner + 3 Spacious Equal Wallet Cards */}
      <section aria-label="Monthly Financial Summary" className="hidden xl:flex flex-col gap-4">
        <div
          data-tour="overview-hero-desktop"
          className="bl-hero-card rounded-2xl px-7 py-5 flex items-center justify-between gap-6 relative overflow-hidden text-white"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 420 140"
            className="absolute right-0 top-0 h-full w-80 pointer-events-none opacity-60"
          >
            <circle cx="310" cy="70" r="68" fill="none" stroke="white" strokeOpacity="0.09" strokeWidth="1" />
            <circle cx="310" cy="70" r="108" fill="none" stroke="white" strokeOpacity="0.06" strokeWidth="1" />
            <circle cx="310" cy="70" r="148" fill="none" stroke="white" strokeOpacity="0.04" strokeWidth="1" />
          </svg>

          <div className="relative flex items-center gap-5 min-w-0">
            <span
              aria-hidden="true"
              className="w-12 h-12 rounded-2xl bg-white/12 border border-white/15 inline-flex items-center justify-center shrink-0 backdrop-blur-xs"
            >
              <TrendingUp className="w-5 h-5 text-emerald-300" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-medium text-white/70">
                Combined Net Worth · {formatMonthLabel(state.activeMonth)} ·{' '}
                <span className="font-mono-num text-emerald-300 font-semibold">
                  {metrics.savingsRatePct}% savings rate
                </span>
              </p>
              <div className="mt-1 flex items-baseline gap-3.5 flex-wrap">
                <p className="text-3xl font-bold tracking-tight font-mono-num text-white leading-none">
                  {formatCurrency(metrics.combinedNetWorthPhp, 'PHP')}
                </p>
                <span className="text-xs font-mono-num text-white/75">
                  ≈ {formatCurrency(metrics.combinedNetWorthNtd, 'NTD')} · 1 NTD ={' '}
                  {state.fx.rate.toFixed(4)} PHP
                </span>
              </div>
            </div>
          </div>

          <div className="relative flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/24 active:scale-95 text-xs font-semibold text-white transition-all whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Entry
            </button>
            <button
              type="button"
              onClick={() => onNavigate('remittances')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/24 active:scale-95 text-xs font-semibold text-white transition-all whitespace-nowrap cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Send FX
            </button>
            <button
              type="button"
              onClick={onOpenBudgetModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 active:scale-95 text-xs font-medium text-white/90 transition-all whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Budget Caps
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 items-stretch">
          {twLivingCard}
          {phVaultCard}
          {remittanceCard}
        </div>
      </section>

      {/* Live NTD ⇄ PHP Conversion & Daily Taiwan Remittance Rates */}
      <section
        aria-label="Live NTD to PHP exchange rate and Taiwan remittance rates"
        className="bl-card rounded-2xl p-3 sm:p-4 space-y-2.5 sm:space-y-3"
      >
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center -space-x-1.5 shrink-0">
              <CurrencyFlagBadge currency="NTD" size="sm" />
              <CurrencyFlagBadge currency="PHP" size="sm" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <p className="text-sm sm:text-base font-bold font-mono-num text-slate-900 dark:text-slate-50 leading-none">
                  1 NTD ={' '}
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {state.fx.rate.toFixed(4)} PHP
                  </span>
                </p>
                <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                  1 PHP = {(1 / state.fx.rate).toFixed(4)} NTD
                </span>
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${
                      state.fx.source === 'manual'
                        ? 'bg-amber-500'
                        : state.fx.source === 'live'
                          ? 'bg-emerald-500'
                          : 'bg-sky-500'
                    }`}
                  />
                  {state.fx.source === 'manual'
                    ? 'Manual rate'
                    : state.fx.source === 'live'
                      ? 'Auto live · 60s'
                      : 'Retrying FX'}
                </span>
                <span>· {rateUpdatedLabel}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-start gap-2 w-full xl:w-auto">
            <div
              role="group"
              aria-label="Preview send amount in NTD"
              className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bl-card-inset"
            >
              {[5000, 10000, 20000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setOverviewSendNtd(amt)}
                  className={`px-2 py-1 rounded-md text-[10.5px] font-mono-num font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    overviewSendNtd === amt
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  NT${amt / 1000}k
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              {state.fx.source === 'manual' && onUseAutoLiveRate && (
                <button
                  type="button"
                  onClick={onUseAutoLiveRate}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer"
                >
                  Auto Live
                </button>
              )}

              {onRefreshRate && (
                <button
                  type="button"
                  onClick={onRefreshRate}
                  disabled={rateRefreshing}
                  aria-label="Refresh live exchange rate"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bl-card-inset text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${rateRefreshing ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{rateRefreshing ? 'Updating...' : 'Refresh'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate('remittances')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 transition-colors whitespace-nowrap cursor-pointer"
              >
                Compare all
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Selectable Remittance App Rate Card */}
        {favoriteBranch && onOpenFavoriteBranch && (
          <FavoriteBranchCard
            branch={favoriteBranch}
            liveRate={state.fx.rate}
            sendNtd={overviewSendNtd}
            channels={allRemitChannels}
            selectedChannelId={selectedRemitAppId}
            onSelectChannel={handleSelectRemitApp}
            onOpenEditor={onOpenFavoriteBranch}
            onQuickLog={(picked) => {
              const targetRow =
                picked ??
                allRemitChannels.find((c) => c.id === 'favorite-branch') ??
                allRemitChannels[0];
              if (!targetRow) return;
              onQuickRemittance(
                overviewSendNtd,
                `${targetRow.name} · Fee ${
                  targetRow.feeNtd === 0 ? 'Free' : `NT$${targetRow.feeNtd}`
                } · ${
                  targetRow.isFavoriteBranch && targetRow.branchMode === 'actual'
                    ? 'Actual branch rate'
                    : 'Est. rate'
                }`,
                {
                  title: `Remittance via ${targetRow.name}`,
                  lockedRate: targetRow.effectiveRate,
                  convertedPhpAmount: targetRow.netPhp,
                }
              );
            }}
            compact
          />
        )}

        {/* Everyday Taiwan → PH Remittance Provider Estimates */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-1.5 sm:gap-2">
          {overviewRemitQuotes.map((ch, idx) => {
            const shortLabel = ch.isFavoriteBranch
              ? /\bfee\b|feemobile|far\s*east/i.test(ch.name)
                ? 'FeeMobile'
                : ch.name.slice(0, 14)
              : ch.name
                  .replace(' (FEE Remit)', '')
                  .replace(' (EUI)', '')
                  .replace(' → PH Wire', '')
                  .replace(' → PH Bank', '')
                  .replace('QPay → SeaBank', 'QPay')
                  .replace('RemitApp → Maya', 'RemitApp');
            const isSelected = ch.id === selectedRemitAppId;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => handleSelectRemitApp(ch.id)}
                className={`text-left rounded-lg p-2 sm:p-2.5 border transition-colors cursor-pointer ${
                  isSelected
                    ? 'border-sky-500/60 bg-sky-500/10'
                    : idx === 0
                      ? 'border-emerald-500/35 bg-emerald-500/6 hover:bg-emerald-500/10'
                      : 'border-slate-200/80 dark:border-white/8 bl-card-inset hover:border-sky-500/35'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <BankLogoBadge
                    name={ch.logoName}
                    size="sm"
                    customImgSrc={ch.customImgSrc}
                  />
                  <span className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {shortLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-xs sm:text-sm font-bold font-mono-num text-slate-900 dark:text-slate-50 leading-none">
                  {formatCurrency(ch.netPhp, 'PHP')}
                </p>
                <p className="mt-0.5 text-[10px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
                  {ch.effectiveRate.toFixed(3)} · {ch.feeNtd === 0 ? 'Free' : `NT$${ch.feeNtd}`}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Analytics Row: Full-Width Cash Flow Infographic */}
      <section className="bl-card rounded-2xl p-4 sm:p-6 flex flex-col gap-4 sm:gap-5">
        {/* Upgraded Multi-Layer Cash Flow & Remittance Infographic */}
        <div className="flex flex-col gap-4 sm:gap-5">
          {/* Header + Currency Toggle */}
          <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
            <div className="flex items-start gap-2.5 sm:gap-3">
              <CurrencyFlagBadge currency={chartMode} size="md" />
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                  Cash Flow & Remittance History
                </h2>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {infographicTotals.months}-month inflow trend, spending bars, and{' '}
                  {chartMode === 'NTD' ? 'savings rate curve' : 'vault retention curve'}
                </p>
              </div>
            </div>

            <div
              role="group"
              aria-label="Chart currency view"
              className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bl-card-inset w-full sm:w-auto"
            >
              <button
                type="button"
                onClick={() => setChartMode('NTD')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartMode === 'NTD'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <CurrencyFlagBadge currency="NTD" size="sm" />
                Taiwan (NTD)
              </button>
              <button
                type="button"
                onClick={() => setChartMode('PHP')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartMode === 'PHP'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <CurrencyFlagBadge currency="PHP" size="sm" />
                Philippines (PHP)
              </button>
            </div>
          </div>

          {/* Infographic Totals Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 pt-0.5">
            {chartMode === 'NTD' ? (
              <>
                <div className="rounded-xl bl-card-inset px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Total Inflow ({infographicTotals.months} mo)
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono-num text-sky-600 dark:text-sky-400">
                    {formatCurrency(infographicTotals.ntdIn, 'NTD')}
                  </p>
                </div>
                <div className="rounded-xl bl-card-inset px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Living Spend
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono-num text-amber-600 dark:text-amber-400">
                    {formatCurrency(infographicTotals.ntdExp, 'NTD')}
                  </p>
                </div>
                <div className="rounded-xl bl-card-inset px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Remitted to PH
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono-num text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(infographicTotals.ntdRemit, 'NTD')}
                  </p>
                </div>
                <div className="rounded-xl bl-card-inset px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Avg. Savings Rate
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono-num text-indigo-600 dark:text-indigo-400">
                    {infographicTotals.ntdSaveRate}%
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-xl bl-card-inset px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Total Vault Inflow
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono-num text-emerald-600 dark:text-emerald-400">
                    {formatCurrency(infographicTotals.phpIn, 'PHP')}
                  </p>
                </div>
                <div className="rounded-xl bl-card-inset px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    PH Expenses
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono-num text-rose-600 dark:text-rose-400">
                    {formatCurrency(infographicTotals.phpExp, 'PHP')}
                  </p>
                </div>
                <div className="rounded-xl bl-card-inset px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Net Retained
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono-num text-sky-600 dark:text-sky-400">
                    {formatCurrency(infographicTotals.phpNetRetained, 'PHP')}
                  </p>
                </div>
                <div className="rounded-xl bl-card-inset px-3.5 py-2.5">
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Retention Ratio
                  </p>
                  <p className="mt-0.5 text-sm font-semibold font-mono-num text-indigo-600 dark:text-indigo-400">
                    {infographicTotals.phpRetainRate}%
                  </p>
                </div>
              </>
            )}
          </div>

          {/* Inline Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            {chartMode === 'NTD' ? (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1.5 rounded-full bg-sky-500" aria-hidden="true" />
                  Income Curve
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" aria-hidden="true" />
                  NTD Living
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" aria-hidden="true" />
                  Remitted to PH
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 rounded-full bg-indigo-400" aria-hidden="true" />
                  Savings Rate (%)
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  Vault Inflow Curve
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" aria-hidden="true" />
                  PH Expenses
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 rounded-full bg-indigo-400" aria-hidden="true" />
                  Retention Rate (%)
                </span>
              </>
            )}
          </div>

          {/* Multi-layer ComposedChart (Area + Bars + Rate Line) */}
          <div className="h-[210px] sm:h-[250px] w-full" data-swipe-ignore="true">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={infographicData}
                margin={{ top: 8, right: 4, left: -18, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="cf-income-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0EA5E9" stopOpacity={0.38} />
                    <stop offset="100%" stopColor="#0EA5E9" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="cf-php-grad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity={0.38} />
                    <stop offset="100%" stopColor="#10B981" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="cf-amber-bar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FBBF24" />
                    <stop offset="100%" stopColor="#D97706" />
                  </linearGradient>
                  <linearGradient id="cf-emerald-bar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#34D399" />
                    <stop offset="100%" stopColor="#059669" />
                  </linearGradient>
                  <linearGradient id="cf-rose-bar" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FB7185" />
                    <stop offset="100%" stopColor="#E11D48" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisTick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="money"
                  width={48}
                  tick={{ fill: axisTick, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    v >= 1000 ? `${Math.round(v / 1000)}k` : String(v)
                  }
                />
                <YAxis
                  yAxisId="pct"
                  orientation="right"
                  width={34}
                  domain={[0, 100]}
                  tick={{ fill: isDark ? '#818CF8' : '#4F46E5', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `${v}%`}
                />
                <Tooltip
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.10)' : 'rgba(15,23,42,0.05)' }}
                  contentStyle={{
                    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                    borderColor: isDark ? 'rgba(148,163,184,0.2)' : '#E2E8F0',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: isDark ? '#F8FAFC' : '#0F172A',
                    boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.25)',
                  }}
                  formatter={(value: unknown, name: unknown) => {
                    const label = String(name);
                    if (label.includes('%')) return [`${value}%`, label];
                    return [formatCurrency(Number(value) || 0, chartMode), label];
                  }}
                />
                {chartMode === 'NTD' ? (
                  <>
                    <Area
                      yAxisId="money"
                      type="monotone"
                      dataKey="ntdIncome"
                      name="NTD Income"
                      stroke="#0EA5E9"
                      strokeWidth={2.5}
                      fill="url(#cf-income-grad)"
                    />
                    <Bar
                      yAxisId="money"
                      dataKey="ntdExpense"
                      name="NTD Living"
                      fill="url(#cf-amber-bar)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={24}
                    />
                    <Bar
                      yAxisId="money"
                      dataKey="ntdRemitted"
                      name="Remitted to PH"
                      fill="url(#cf-emerald-bar)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={24}
                    />
                    <Line
                      yAxisId="pct"
                      type="monotone"
                      dataKey="ntdSavePct"
                      name="Savings Rate (%)"
                      stroke="#818CF8"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#818CF8', stroke: isDark ? '#0F172A' : '#FFFFFF', strokeWidth: 2 }}
                      activeDot={{ r: 6 }}
                    />
                  </>
                ) : (
                  <>
                    <Area
                      yAxisId="money"
                      type="monotone"
                      dataKey="phpInflow"
                      name="PHP Vault Inflow"
                      stroke="#10B981"
                      strokeWidth={2.5}
                      fill="url(#cf-php-grad)"
                    />
                    <Bar
                      yAxisId="money"
                      dataKey="phpExpense"
                      name="PH Expenses"
                      fill="url(#cf-rose-bar)"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={34}
                    />
                    <Line
                      yAxisId="pct"
                      type="monotone"
                      dataKey="phpRetainPct"
                      name="Retention Rate (%)"
                      stroke="#818CF8"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#818CF8', stroke: isDark ? '#0F172A' : '#FFFFFF', strokeWidth: 2 }}
                      activeDot={{ r: 6 }}
                    />
                  </>
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Active Month Flow Allocation Infographic Bar */}
          <div className="pt-4 border-t border-slate-200/60 dark:border-white/8 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                {formatMonthLabel(state.activeMonth)} {chartMode} Flow Breakdown
              </span>
              <span className="font-mono-num text-slate-500 dark:text-slate-400">
                {chartMode === 'NTD'
                  ? `From ${formatCurrency(metrics.ntdIncome, 'NTD')} income`
                  : `From ${formatCurrency(metrics.phpIncome + metrics.phpRemittedIn, 'PHP')} inflow`}
              </span>
            </div>

            <div className="h-3 w-full rounded-full bg-slate-200/70 dark:bg-white/8 overflow-hidden flex gap-0.5">
              {allocationSegments.map((seg) =>
                seg.pct > 0 ? (
                  <div
                    key={seg.label}
                    className={`${seg.color} h-full transition-all duration-500 first:rounded-l-full last:rounded-r-full`}
                    style={{ width: `${seg.pct}%` }}
                    title={`${seg.label}: ${formatCurrency(seg.amount, chartMode)} (${seg.pct}%)`}
                  />
                ) : null
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
              {allocationSegments.map((seg) => (
                <div key={seg.label} className="inline-flex items-center gap-1.5">
                  <span className={`w-2 h-2 rounded-full ${seg.dot}`} aria-hidden="true" />
                  <span className="text-slate-600 dark:text-slate-300">{seg.label}</span>
                  <span className="font-mono-num font-medium text-slate-900 dark:text-slate-100">
                    {formatCurrency(seg.amount, chartMode)}
                  </span>
                  <span className="font-mono-num text-slate-400">({seg.pct}%)</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Row: Category Spending Breakdown + Upcoming Bills & Goals */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Category Breakdown with Category Logos */}
        <div className="bl-card rounded-2xl p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Spending by Category
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {formatMonthLabel(state.activeMonth)} expense distribution
              </p>
            </div>
            <div
              role="group"
              aria-label="Category currency filter"
              className="inline-flex items-center gap-1 p-1 rounded-xl bl-card-inset"
            >
              {(['ALL', 'NTD', 'PHP'] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCategoryCurrency(cur)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    categoryCurrency === cur
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {cur === 'ALL' ? 'Combined' : cur}
                </button>
              ))}
            </div>
          </div>

          {categories.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No expenses recorded for {formatMonthLabel(state.activeMonth)}.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('ledger')}
                className="mt-3 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Open Expense Ledger
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {categories.slice(0, 6).map((item) => (
                <div key={item.category} className="flex items-center gap-3">
                  <CategoryIconBadge category={item.category} size="md" />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {item.category}
                      </span>
                      <span className="text-xs font-mono-num text-slate-400 dark:text-slate-400 shrink-0 sm:hidden">
                        {item.sharePct}%
                      </span>
                      <div className="hidden sm:flex items-center gap-2 shrink-0 text-xs font-mono-num text-slate-600 dark:text-slate-300">
                        {item.ntdAmount > 0 && <span>{formatCurrency(item.ntdAmount, 'NTD')}</span>}
                        {item.ntdAmount > 0 && item.phpAmount > 0 && (
                          <span className="text-slate-400">·</span>
                        )}
                        {item.phpAmount > 0 && <span>{formatCurrency(item.phpAmount, 'PHP')}</span>}
                        <span className="text-slate-400 dark:text-slate-500 w-9 text-right">
                          {item.sharePct}%
                        </span>
                      </div>
                    </div>
                    <div className="flex sm:hidden items-center gap-1.5 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                      {item.ntdAmount > 0 && <span>{formatCurrency(item.ntdAmount, 'NTD')}</span>}
                      {item.ntdAmount > 0 && item.phpAmount > 0 && <span>·</span>}
                      {item.phpAmount > 0 && <span>{formatCurrency(item.phpAmount, 'PHP')}</span>}
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200/70 dark:bg-white/8 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500"
                        style={{ width: `${Math.max(4, item.sharePct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Upcoming Bills & Savings Goals Snapshot */}
        <div className="bl-card rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-5 sm:gap-6">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Upcoming Bills & Reminders
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('tasks')}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                View all
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {pendingTasks.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                All bills and reminders are settled for now.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200/60 dark:divide-white/8">
                {pendingTasks.map((task) => (
                  <li key={task.id} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <CategoryIconBadge category={task.category} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                          {task.title}
                        </p>
                        <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          Due {task.dueDate} · {task.category}
                          {task.priority === 'high' ? ' · High' : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2.5 pl-10 sm:pl-0 shrink-0">
                      {typeof task.amount === 'number' && task.amount > 0 && (
                        <span className="text-xs font-mono-num font-semibold text-slate-700 dark:text-slate-200">
                          {formatCurrency(task.amount, task.currency)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onPayAndLogTask(task)}
                        aria-label={`Mark "${task.title}" paid and log`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bl-card-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-emerald-500/15 hover:text-emerald-600 dark:hover:text-emerald-300 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Pay
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Top 2 Goals Snapshot */}
          <div className="pt-5 border-t border-slate-200/60 dark:border-white/8">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Top Savings Milestones
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('goals')}
                className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                Manage goals
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-3">
              {state.goals.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  No savings goals yet. Create your first milestone in Goals.
                </p>
              ) : (
                state.goals.slice(0, 2).map((goal) => {
                  const pct =
                    goal.targetAmount > 0
                      ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100))
                      : 0;
                  return (
                    <div key={goal.id} className="flex items-center gap-3">
                      <BankLogoBadge name={goal.institution || goal.title} size="sm" />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-200 truncate">
                            {goal.title}
                          </span>
                          <span className="font-mono-num text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 shrink-0">
                            {formatCurrency(goal.currentAmount, goal.currency)} /{' '}
                            {formatCurrency(goal.targetAmount, goal.currency)} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200/70 dark:bg-white/8 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              goal.region === 'PH'
                                ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                                : 'bg-gradient-to-r from-sky-500 to-cyan-400'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
