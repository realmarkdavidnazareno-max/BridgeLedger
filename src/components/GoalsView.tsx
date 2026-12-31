import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Clock, Heart, History, Plus, RotateCcw, Settings2, Sparkles, Trash2, X } from 'lucide-react';
import type { Currency, GoalVisualStyle, GoalVisualType, SavingsGoal } from '../types';
import {
  formatCurrency,
  getLastGoalDeposit,
  isGoalWithdrawalNote,
  ntdToPhp,
  phpToNtd,
} from '../utils/finance';
import {
  computeJarFillPercent,
  computeJarFillRatio,
  computeMilestoneState,
  computeNextEncouragement,
} from '../utils/savingsJar';
import {
  getGoalStyleMeta,
  getGoalVesselWord,
  getGoalVisualMeta,
  inferGoalVisualFromTitle,
  sanitizeGoalVisualStyle,
  sanitizeGoalVisualType,
} from '../utils/goalVisual';
import {
  breakDownCurrency,
  type CurrencyBreakdownItem,
  getPreferredDenomOptions,
} from '../utils/currencyDetails';
import { getCurrencyBanknoteImageUrls } from '../lib/banknoteAssets';
import { BANK_QUICK_PICKS } from '../utils/bankBrand';
import { BankLogoBadge, CurrencyFlagBadge } from './Logos';
import { GoalHistoryModal } from './GoalHistoryModal';
import { GoalVisual3D } from './GoalVisual3D';
import { GoalVisualIcon, GoalVisualPicker } from './GoalVisualPicker';
import { DepositMoneyPopup, type DepositPopupEvent } from './DepositMoneyPopup';

interface GoalsViewProps {
  goals: SavingsGoal[];
  exchangeRate: number;
  theme?: 'dark' | 'light';
  onAddGoal: (goal: Omit<SavingsGoal, 'id'>) => void;
  onDepositGoal: (goalId: string, amount: number, date?: string, note?: string) => void;
  onWithdrawGoal: (goalId: string, amount: number, date?: string, note?: string) => void;
  onDeleteDeposit: (goalId: string, depositId: string) => void;
  onDeleteGoal: (goalId: string) => void;
  onUpdateGoalVisual?: (
    goalId: string,
    visualType: GoalVisualType,
    visualStyle?: GoalVisualStyle
  ) => void;
  onOpenCouples365?: () => void;
}

function monthsRemaining(targetDate: string): number {
  const now = new Date();
  const target = new Date(targetDate);
  if (Number.isNaN(target.getTime())) return 1;
  const diff =
    (target.getFullYear() - now.getFullYear()) * 12 + (target.getMonth() - now.getMonth());
  return Math.max(1, diff);
}

export const GoalsView: React.FC<GoalsViewProps> = ({
  goals,
  exchangeRate,
  theme = 'dark',
  onAddGoal,
  onDepositGoal,
  onWithdrawGoal,
  onDeleteDeposit,
  onDeleteGoal,
  onUpdateGoalVisual,
  onOpenCouples365,
}) => {
  const isDark = theme === 'dark';
  const [regionFilter, setRegionFilter] = useState<'ALL' | 'PH' | 'TW'>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedGoalId, setSelectedGoalId] = useState<string | null>(null);
  const [featuredGoalId, setFeaturedGoalId] = useState<string | null>(null);
  const [showShapePicker, setShowShapePicker] = useState(false);

  // Create form state
  const [title, setTitle] = useState('');
  const [region, setRegion] = useState<'PH' | 'TW'>('PH');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [targetDate, setTargetDate] = useState('2027-12-01');
  const [institution, setInstitution] = useState('');
  const [visualType, setVisualType] = useState<GoalVisualType>('jar');
  const [visualStyle, setVisualStyle] = useState<GoalVisualStyle>('classic');
  const [visualManuallyPicked, setVisualManuallyPicked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Inline deposit state per goal
  const [depositingId, setDepositingId] = useState<string | null>(null);
  const [depositInput, setDepositInput] = useState('');

  // Quick deposit state inside the 3D Jar card
  const [heroCustomOpen, setHeroCustomOpen] = useState(false);
  const [heroCustomAmount, setHeroCustomAmount] = useState('');
  const [preferredDenom, setPreferredDenom] = useState<number | 'auto'>('auto');
  const [popupEvent, setPopupEvent] = useState<DepositPopupEvent | null>(null);
  const [depositPulse, setDepositPulse] = useState<{
    key: number;
    goalId: string;
    amount: number;
    targetAmount: number;
    breakdown?: CurrencyBreakdownItem[];
  } | null>(null);
  const [depositFeedback, setDepositFeedback] = useState<string | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const pulseSeqRef = useRef(0);
  const jarAnchorRef = useRef<HTMLDivElement | null>(null);

  const handleDismissPopup = useCallback(() => {
    setPopupEvent(null);
  }, []);

  useEffect(() => {
    if (!depositFeedback) return;
    const t = window.setTimeout(() => setDepositFeedback(null), 2800);
    return () => window.clearTimeout(t);
  }, [depositFeedback]);

  const selectedGoal = useMemo(
    () => goals.find((g) => g.id === selectedGoalId) ?? null,
    [goals, selectedGoalId]
  );

  const filtered = useMemo(
    () => goals.filter((g) => regionFilter === 'ALL' || g.region === regionFilter),
    [goals, regionFilter]
  );

  const featuredGoal = useMemo(() => {
    if (featuredGoalId) {
      const match = filtered.find((g) => g.id === featuredGoalId);
      if (match) return match;
    }
    return filtered[0] ?? goals[0] ?? null;
  }, [featuredGoalId, filtered, goals]);

  useEffect(() => {
    setPreferredDenom('auto');
    if (!featuredGoal) return;
    const urls = getCurrencyBanknoteImageUrls(featuredGoal.currency);
    urls.forEach((url) => {
      const img = new Image();
      img.decoding = 'sync';
      img.src = url;
    });
  }, [featuredGoal?.currency]);

  const triggerAnimatedDeposit = (
    goal: SavingsGoal,
    amount: number,
    date?: string,
    note?: string,
    denomOverride?: number | 'auto'
  ) => {
    const safeDate = date || new Date().toISOString().slice(0, 10);
    const denomChoice =
      denomOverride !== undefined
        ? denomOverride
        : goal.id === featuredGoal?.id
          ? preferredDenom
          : 'auto';
    const breakdown = breakDownCurrency(amount, goal.currency, denomChoice);
    const prevPct = computeJarFillPercent(goal.currentAmount, goal.targetAmount);
    const nextPct = computeJarFillPercent(goal.currentAmount + amount, goal.targetAmount);

    onDepositGoal(goal.id, amount, safeDate, note);
    setFeaturedGoalId(goal.id);
    pulseSeqRef.current += 1;
    const nextKey = pulseSeqRef.current;
    setDepositPulse({
      key: nextKey,
      goalId: goal.id,
      amount,
      targetAmount: goal.targetAmount,
      breakdown,
    });
    setPopupEvent({
      key: nextKey,
      goalTitle: goal.title,
      currency: goal.currency,
      amount,
      prevPct,
      nextPct,
      breakdown,
    });

    // On short mobile viewports, gently bring the jar back into view if scrolled off
    if (jarAnchorRef.current) {
      const rect = jarAnchorRef.current.getBoundingClientRect();
      if (rect.bottom < 80 || rect.top > window.innerHeight - 80) {
        jarAnchorRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }

    const reachedFull = nextPct >= 100 && prevPct < 100;
    const vesselWord = getGoalVesselWord(goal.visualType);
    setDepositFeedback(
      reachedFull
        ? `Goal reached! Your ${vesselWord} is now 100% full.`
        : `+${formatCurrency(amount, goal.currency)} added to your ${vesselWord}`
    );
  };

  const totals = useMemo(() => {
    let phpCurrent = 0;
    let phpTarget = 0;
    let ntdCurrent = 0;
    let ntdTarget = 0;
    for (const g of goals) {
      if (g.currency === 'PHP') {
        phpCurrent += g.currentAmount;
        phpTarget += g.targetAmount;
      } else {
        ntdCurrent += g.currentAmount;
        ntdTarget += g.targetAmount;
      }
    }
    return { phpCurrent, phpTarget, ntdCurrent, ntdTarget };
  }, [goals]);

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    const targetVal = Number(targetAmount);
    const currentVal = Number(currentAmount) || 0;
    if (!title.trim()) {
      setError('Enter a goal name.');
      return;
    }
    if (!Number.isFinite(targetVal) || targetVal <= 0) {
      setError('Target amount must be a positive number.');
      return;
    }

    const currency: Currency = region === 'PH' ? 'PHP' : 'NTD';
    const today = new Date().toISOString().slice(0, 10);
    onAddGoal({
      title: title.trim(),
      region,
      currency,
      targetAmount: targetVal,
      currentAmount: Math.max(0, currentVal),
      targetDate,
      institution: institution.trim() || undefined,
      visualType,
      visualStyle,
      depositHistory:
        currentVal > 0
          ? [{ id: `dep-${Date.now()}`, date: today, amount: currentVal, note: 'Initial balance' }]
          : [],
    });

    setTitle('');
    setTargetAmount('');
    setCurrentAmount('');
    setInstitution('');
    setVisualType('jar');
    setVisualStyle('classic');
    setVisualManuallyPicked(false);
    setError(null);
    setShowCreate(false);
  };

  const handleConfirmDeposit = (goalId: string) => {
    const rawVal = Number(depositInput);
    if (!Number.isFinite(rawVal) || rawVal === 0) return;
    const goal = goals.find((g) => g.id === goalId);
    const today = new Date().toISOString().slice(0, 10);
    if (rawVal < 0) {
      const withdrawAmt = Math.abs(rawVal);
      if (goal && withdrawAmt > goal.currentAmount) {
        onWithdrawGoal(goalId, goal.currentAmount, today, 'Quick withdrawal');
      } else if (withdrawAmt > 0) {
        onWithdrawGoal(goalId, withdrawAmt, today, 'Quick withdrawal');
      }
    } else if (goal) {
      triggerAnimatedDeposit(goal, rawVal, today, 'Quick deposit');
    } else {
      onDepositGoal(goalId, rawVal, today, 'Quick deposit');
    }
    setDepositingId(null);
    setDepositInput('');
  };

  const handleHeroCustomDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!featuredGoal) return;
    const val = Number(heroCustomAmount);
    if (!Number.isFinite(val) || val <= 0) return;
    triggerAnimatedDeposit(featuredGoal, val, new Date().toISOString().slice(0, 10), 'Jar deposit');
    setHeroCustomAmount('');
    setHeroCustomOpen(false);
  };

  const featuredFillRatio = featuredGoal
    ? computeJarFillRatio(featuredGoal.currentAmount, featuredGoal.targetAmount)
    : 0;
  const featuredPct = featuredGoal
    ? computeJarFillPercent(featuredGoal.currentAmount, featuredGoal.targetAmount)
    : 0;
  const featuredMilestone = computeMilestoneState(featuredPct);
  const featuredVisualType = sanitizeGoalVisualType(featuredGoal?.visualType);
  const featuredVisualStyle = sanitizeGoalVisualStyle(featuredGoal?.visualStyle);
  const featuredVesselWord = getGoalVesselWord(featuredVisualType);
  const featuredEncouragement = featuredGoal
    ? computeNextEncouragement(
        featuredGoal.currentAmount,
        featuredGoal.targetAmount,
        featuredGoal.currency
      )
    : 'Create a savings goal to watch your custom 3D model grow with every deposit.';
  const quickAmounts = featuredGoal?.currency === 'PHP' ? [500, 1000, 5000] : [500, 1000, 2000];
  const heroDenomOptions = featuredGoal ? getPreferredDenomOptions(featuredGoal.currency) : [];
  const heroPulse =
    featuredGoal && depositPulse && depositPulse.goalId === featuredGoal.id
      ? {
          key: depositPulse.key,
          amount: depositPulse.amount,
          targetAmount: depositPulse.targetAmount,
          breakdown: depositPulse.breakdown,
        }
      : null;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Totals Strip (2-col compact on mobile instead of taking half the iPhone screen) */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
        <div className="bl-card rounded-2xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4 min-w-0">
          <div className="flex items-start sm:items-center gap-2.5 sm:gap-3.5 min-w-0">
            <div className="shrink-0 mt-0.5 sm:mt-0">
              <CurrencyFlagBadge currency="PHP" size="md" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                PH Goals · PHP
              </p>
              <p className="mt-0.5 sm:mt-1 text-lg sm:text-2xl font-bold font-mono-num text-emerald-600 dark:text-emerald-400 truncate">
                {formatCurrency(totals.phpCurrent, 'PHP')}
              </p>
            </div>
          </div>
          <p className="text-[11px] sm:text-xs font-mono-num text-slate-500 dark:text-slate-400 sm:text-right truncate">
            of {formatCurrency(totals.phpTarget, 'PHP')}
          </p>
        </div>

        <div className="bl-card rounded-2xl p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4 min-w-0">
          <div className="flex items-start sm:items-center gap-2.5 sm:gap-3.5 min-w-0">
            <div className="shrink-0 mt-0.5 sm:mt-0">
              <CurrencyFlagBadge currency="NTD" size="md" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                TW Goals · NTD
              </p>
              <p className="mt-0.5 sm:mt-1 text-lg sm:text-2xl font-bold font-mono-num text-sky-600 dark:text-sky-400 truncate">
                {formatCurrency(totals.ntdCurrent, 'NTD')}
              </p>
            </div>
          </div>
          <p className="text-[11px] sm:text-xs font-mono-num text-slate-500 dark:text-slate-400 sm:text-right truncate">
            of {formatCurrency(totals.ntdTarget, 'NTD')}
          </p>
        </div>
      </div>

      {/* Couples 365 Challenge Shortcut */}
      {onOpenCouples365 && (
        <button
          type="button"
          onClick={onOpenCouples365}
          className="w-full rounded-2xl border border-rose-500/25 bg-gradient-to-r from-rose-500/10 via-pink-500/10 to-sky-500/10 hover:from-rose-500/15 hover:to-sky-500/15 px-3.5 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-pink-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Heart className="w-4 h-4 fill-white/80" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-50 truncate">
                Couples 365 Savings Challenge
              </p>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 truncate">
                Save together from Jan 1 to Dec 31 with instant partner alerts
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-rose-500/25 text-[11px] sm:text-xs font-semibold text-rose-600 dark:text-rose-300 shrink-0 group-hover:translate-x-0.5 transition-transform">
            Open
            <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </button>
      )}

      {/* Featured 3D Savings Jar Spotlight */}
      <section
        aria-label="Interactive 3D savings jar"
        className="bl-card rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-[minmax(250px,310px)_1fr]"
      >
        <div
          data-swipe-ignore="true"
          className={`relative flex flex-col items-center justify-center px-3 pt-1.5 pb-2.5 sm:px-4 sm:pt-3 sm:pb-3.5 ${
            isDark
              ? 'bg-[radial-gradient(circle_at_50%_42%,rgba(251,191,36,0.12)_0%,rgba(15,23,42,0.92)_52%,rgba(2,6,23,0.98)_100%)]'
              : 'bg-[radial-gradient(circle_at_50%_38%,rgba(254,243,199,0.72)_0%,rgba(241,245,249,0.92)_58%,rgba(226,232,240,0.95)_100%)]'
          } border-b lg:border-b-0 lg:border-r border-slate-200/70 dark:border-slate-800/80`}
        >
          <div
            ref={jarAnchorRef}
            data-tour="goals-stage"
            data-swipe-ignore="true"
            className="relative w-full max-w-[270px] sm:max-w-[285px] h-[185px] sm:h-[220px] lg:h-[255px]"
          >
            <DepositMoneyPopup
              event={popupEvent}
              isDark={isDark}
              onDismiss={handleDismissPopup}
            />
            <GoalVisual3D
              visualType={featuredVisualType}
              visualStyle={featuredVisualStyle}
              fillRatio={featuredFillRatio}
              region={featuredGoal?.region ?? 'PH'}
              isDark={isDark}
              balanceAmount={featuredGoal?.currentAmount ?? 0}
              depositPulse={heroPulse}
              replayKey={replayKey}
              label={featuredGoal?.title ?? 'Savings'}
              size="hero"
              className="w-full h-full"
            />
          </div>
          <div className="mt-0.5 sm:mt-1 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span>Drag to spin</span>
            {featuredGoal && onUpdateGoalVisual && (
              <button
                type="button"
                onClick={() => setShowShapePicker((v) => !v)}
                className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg font-medium border border-slate-300/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Settings2 className="w-3 h-3" />
                <span>
                  {getGoalVisualMeta(featuredVisualType).label} ·{' '}
                  {getGoalStyleMeta(featuredVisualType, featuredVisualStyle).label}
                </span>
              </button>
            )}
            {featuredGoal && featuredGoal.currentAmount > 0 && (
              <button
                type="button"
                onClick={() => setReplayKey((k) => k + 1)}
                className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Replay Fill
              </button>
            )}
          </div>
          {featuredGoal && showShapePicker && onUpdateGoalVisual && (
            <div className="mt-2.5 w-full max-w-[310px] p-2.5 rounded-xl bl-card-inset space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Customize 3D shape & style
                </span>
                <button
                  type="button"
                  onClick={() => setShowShapePicker(false)}
                  className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Close shape picker"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <GoalVisualPicker
                compact
                region={featuredGoal.region}
                value={featuredVisualType}
                styleValue={featuredVisualStyle}
                onChange={(next) => {
                  onUpdateGoalVisual(featuredGoal.id, next, featuredVisualStyle);
                }}
                onStyleChange={(nextStyle) => {
                  onUpdateGoalVisual(featuredGoal.id, featuredVisualType, nextStyle);
                }}
              />
            </div>
          )}
        </div>

        <div className="p-3.5 sm:p-6 flex flex-col justify-between gap-3 sm:gap-4 min-w-0">
          {featuredGoal ? (
            <>
              <div className="space-y-2 sm:space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <BankLogoBadge
                      name={featuredGoal.institution || featuredGoal.title}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {featuredMilestone.label} · {featuredGoal.region === 'PH' ? 'Philippines' : 'Taiwan'}
                      </p>
                      <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-50 truncate">
                        {featuredGoal.title}
                      </h2>
                    </div>
                  </div>
                  <span
                    className={`text-2xl sm:text-3xl font-bold font-mono-num shrink-0 ${
                      featuredGoal.region === 'PH'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-sky-600 dark:text-sky-400'
                    }`}
                  >
                    {featuredPct}%
                  </span>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono-num">
                    <span className="text-xl sm:text-2xl font-semibold text-slate-900 dark:text-slate-50">
                      {formatCurrency(featuredGoal.currentAmount, featuredGoal.currency)}
                    </span>
                    <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      of {formatCurrency(featuredGoal.targetAmount, featuredGoal.currency)}
                    </span>
                  </div>

                  <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        featuredGoal.region === 'PH'
                          ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                          : 'bg-gradient-to-r from-sky-600 to-sky-400'
                      }`}
                      style={{ width: `${featuredPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                  <p className="text-slate-600 dark:text-slate-300">
                    {featuredEncouragement}
                  </p>
                  {depositFeedback && (
                    <span
                      role="status"
                      aria-live="polite"
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400"
                    >
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      {depositFeedback}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/80">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Drop a quick deposit into your {featuredVesselWord}
                    </p>
                    <div
                      role="group"
                      aria-label="Choose bill or coin denomination to deposit"
                      className="flex flex-nowrap items-center gap-1 overflow-x-auto max-w-full"
                    >
                      <span className="text-[11px] text-slate-400 dark:text-slate-500 mr-0.5 shrink-0">
                        As {featuredGoal.currency === 'PHP' ? '₱' : 'NT$'}:
                      </span>
                      {heroDenomOptions.map((opt) => {
                        const active = preferredDenom === opt.value;
                        const compactLabel =
                          opt.value === 'auto' ? 'Auto' : opt.value.toLocaleString('en-US');
                        return (
                          <button
                            key={String(opt.value)}
                            type="button"
                            aria-label={opt.label}
                            onClick={() => setPreferredDenom(opt.value)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-mono-num font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              active
                                ? featuredGoal.region === 'PH'
                                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {compactLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-2">
                    {quickAmounts.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() =>
                          triggerAnimatedDeposit(
                            featuredGoal,
                            amt,
                            new Date().toISOString().slice(0, 10),
                            'Quick jar deposit'
                          )
                        }
                        className={`min-h-[42px] px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-semibold font-mono-num transition-transform active:scale-[0.97] cursor-pointer whitespace-nowrap ${
                          featuredGoal.region === 'PH'
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : 'bg-sky-600 hover:bg-sky-500 text-white'
                        }`}
                      >
                        +{formatCurrency(amt, featuredGoal.currency)}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setHeroCustomOpen((open) => !open);
                        setHeroCustomAmount(featuredGoal.currency === 'PHP' ? '2500' : '1500');
                      }}
                      className="col-span-2 sm:col-span-1 min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Custom Amount
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedGoalId(featuredGoal.id)}
                      className="col-span-1 min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <History className="w-3.5 h-3.5" />
                      History
                    </button>
                  </div>

                  {heroCustomOpen && (
                    <form
                      onSubmit={handleHeroCustomDeposit}
                      className="mt-2.5 flex items-center gap-2 max-w-sm"
                    >
                      <input
                        type="number"
                        min="1"
                        step="any"
                        aria-label={`Custom jar deposit (${featuredGoal.currency})`}
                        value={heroCustomAmount}
                        onChange={(e) => setHeroCustomAmount(e.target.value)}
                        placeholder={`Amount (${featuredGoal.currency})`}
                        className="flex-1 min-w-0 px-3 py-2 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                      <button
                        type="submit"
                        className="min-h-[38px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Drop In
                      </button>
                    </form>
                  )}
                </div>

                {filtered.length > 1 && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800/70">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                      Switch goal
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {filtered.map((g) => {
                        const active = g.id === featuredGoal.id;
                        const gPct = computeJarFillPercent(g.currentAmount, g.targetAmount);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            onClick={() => setFeaturedGoalId(g.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            {g.title} · {gPct}%
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-start justify-center gap-3 py-4">
              <h2 className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-50">
                Start filling your first savings jar
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md">
                {featuredEncouragement}
              </p>
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="bl-accent-btn mt-1 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create Your First Goal
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Filter & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="group"
          aria-label="Filter goals by region"
          className="inline-flex items-center gap-1 p-1 rounded-xl bl-card-inset w-full sm:w-auto"
        >
          {(
            [
              ['ALL', 'All Goals'],
              ['PH', 'PH (PHP)'],
              ['TW', 'TW (NTD)'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setRegionFilter(val)}
              className={`flex-1 sm:flex-none px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                regionFilter === val
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((s) => !s)}
          className="bl-accent-btn w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl text-white text-xs font-semibold active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          New Savings Goal
        </button>
      </div>

      {/* Create Goal Form */}
      {showCreate && (
        <form
          onSubmit={handleCreateGoal}
          noValidate
          className="bl-card rounded-2xl border-sky-500/40 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Create Savings Goal
            </h2>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              aria-label="Close goal form"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label htmlFor="goal-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Goal Title
              </label>
              <input
                id="goal-title"
                type="text"
                value={title}
                onChange={(e) => {
                  const next = e.target.value;
                  setTitle(next);
                  if (!visualManuallyPicked) {
                    setVisualType(inferGoalVisualFromTitle(next));
                  }
                }}
                placeholder="e.g., House Downpayment, Car, or Japan Trip"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="goal-region" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Vault Region & Currency
              </label>
              <select
                id="goal-region"
                value={region}
                onChange={(e) => setRegion(e.target.value as 'PH' | 'TW')}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="PH">Philippines (PHP ₱)</option>
                <option value="TW">Taiwan (NTD NT$)</option>
              </select>
            </div>

            <div>
              <label htmlFor="goal-bank" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Bank / Vault Account (optional)
              </label>
              <div className="flex items-center gap-2">
                <BankLogoBadge name={institution || (region === 'PH' ? 'BDO' : 'Richart')} size="sm" />
                <input
                  id="goal-bank"
                  type="text"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  placeholder="e.g., BDO, BPI, GoTyme, GCash, Richart"
                  className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div>
              <label htmlFor="goal-target" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Target Amount ({region === 'PH' ? 'PHP' : 'NTD'})
              </label>
              <input
                id="goal-target"
                type="number"
                min="1"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="goal-current" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Saved So Far ({region === 'PH' ? 'PHP' : 'NTD'})
              </label>
              <input
                id="goal-current"
                type="number"
                min="0"
                value={currentAmount}
                onChange={(e) => setCurrentAmount(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="goal-date" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Target Date
              </label>
              <input
                id="goal-date"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                3D Goal Shape
              </p>
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                {getGoalVisualMeta(visualType).hint}
              </span>
            </div>
            <GoalVisualPicker
              region={region}
              value={visualType}
              styleValue={visualStyle}
              onChange={(next) => {
                setVisualType(next);
                setVisualManuallyPicked(true);
              }}
              onStyleChange={setVisualStyle}
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Quick-select {region === 'PH' ? 'Philippine' : 'Taiwan'} bank logo
            </p>
            <div className="flex flex-wrap gap-1.5">
              {BANK_QUICK_PICKS.filter((b) => b.region === region).map((bank) => {
                const selected = institution.toLowerCase() === bank.label.toLowerCase();
                return (
                  <button
                    key={bank.id}
                    type="button"
                    onClick={() => setInstitution(bank.label)}
                    className={`inline-flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                      selected
                        ? 'border-sky-500 bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <BankLogoBadge name={bank.label} size="sm" />
                    <span>{bank.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
            >
              Create Goal
            </button>
          </div>
        </form>
      )}

      {/* Goals Grid — Tap any goal card header to inspect its deposit history */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((goal) => {
          const pct =
            goal.targetAmount > 0
              ? Math.min(100, Math.round((goal.currentAmount / goal.targetAmount) * 100))
              : 0;
          const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
          const months = monthsRemaining(goal.targetDate);
          const monthlyPace = Math.ceil(remaining / months);
          const lastDeposit = getLastGoalDeposit(goal);
          const convertedCurrent =
            goal.currency === 'PHP'
              ? formatCurrency(phpToNtd(goal.currentAmount, exchangeRate), 'NTD')
              : formatCurrency(ntdToPhp(goal.currentAmount, exchangeRate), 'PHP');

          return (
            <div
              key={goal.id}
              className="bl-card bl-card-interactive rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 sm:gap-5"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedGoalId(goal.id)}
                  className="flex items-start gap-3 text-left min-w-0 flex-1 group"
                  aria-label={`View deposit history for "${goal.title}"`}
                >
                  <BankLogoBadge name={goal.institution || goal.title} size="md" />
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors truncate flex items-center gap-1.5">
                      <span className="truncate">{goal.title}</span>
                      {goal.visualType && goal.visualType !== 'jar' && (
                        <GoalVisualIcon
                          type={goal.visualType}
                          className={`w-3.5 h-3.5 shrink-0 ${
                            goal.region === 'PH' ? 'text-emerald-500' : 'text-sky-500'
                          }`}
                        />
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {goal.institution ?? (goal.region === 'PH' ? 'Philippines Vault' : 'Taiwan Reserve')} · Target {goal.targetDate}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteGoal(goal.id)}
                  aria-label={`Delete goal "${goal.title}"`}
                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedGoalId(goal.id)}
                className="text-left space-y-2.5 w-full group"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-semibold font-mono-num text-slate-900 dark:text-slate-50">
                    {formatCurrency(goal.currentAmount, goal.currency)}
                  </span>
                  <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                    of {formatCurrency(goal.targetAmount, goal.currency)} ({pct}%)
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      goal.region === 'PH'
                        ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                        : 'bg-gradient-to-r from-sky-600 to-sky-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  <span>Equiv. {convertedCurrent}</span>
                  <span>
                    {remaining > 0
                      ? `Need ${formatCurrency(monthlyPace, goal.currency)}/mo (${months} mo)`
                      : 'Goal reached'}
                  </span>
                </div>

                <div className="pt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  {lastDeposit ? (
                    <span className="font-mono-num truncate">
                      {isGoalWithdrawalNote(lastDeposit.note) ? 'Last withdrawal ' : 'Last deposit '}
                      {lastDeposit.date} ({isGoalWithdrawalNote(lastDeposit.note) ? '-' : '+'}
                      {formatCurrency(Math.abs(lastDeposit.amount), goal.currency)})
                    </span>
                  ) : (
                    <span>No deposits recorded yet</span>
                  )}
                </div>
              </button>

              {/* Bottom Action Bar */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80">
                {depositingId === goal.id ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      aria-label={`Deposit or withdraw amount for ${goal.title}`}
                      value={depositInput}
                      onChange={(e) => setDepositInput(e.target.value)}
                      placeholder={`+${goal.currency} or -amt`}
                      className="flex-1 min-w-0 w-full px-2.5 sm:px-3 py-1.5 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleConfirmDeposit(goal.id)}
                      className={`shrink-0 px-3 sm:px-3.5 py-1.5 rounded-lg text-white text-xs font-medium whitespace-nowrap cursor-pointer ${
                        Number(depositInput) < 0
                          ? 'bg-rose-600 hover:bg-rose-500'
                          : 'bg-emerald-600 hover:bg-emerald-500'
                      }`}
                    >
                      {Number(depositInput) < 0 ? 'Deduct' : 'Add'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDepositingId(null);
                        setDepositInput('');
                      }}
                      className="shrink-0 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedGoalId(goal.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
                    >
                      <History className="w-3.5 h-3.5" />
                      History ({goal.depositHistory?.length ?? 0})
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDepositingId(goal.id);
                        setDepositInput(goal.currency === 'PHP' ? '5000' : '2000');
                      }}
                      aria-label={`Add deposit to "${goal.title}"`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Deposit
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Tap-to-Open Goal Deposit History Modal */}
      <GoalHistoryModal
        goal={selectedGoal}
        exchangeRate={exchangeRate}
        isDark={isDark}
        onClose={() => setSelectedGoalId(null)}
        onDepositGoal={(goalId, amount, date, note) => {
          const goal = goals.find((g) => g.id === goalId);
          if (goal) {
            triggerAnimatedDeposit(goal, amount, date, note);
          } else {
            onDepositGoal(goalId, amount, date, note);
          }
        }}
        onWithdrawGoal={onWithdrawGoal}
        onDeleteDeposit={onDeleteDeposit}
        onUpdateGoalVisual={onUpdateGoalVisual}
      />
    </div>
  );
};
