import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Clock, Minus, Plus, Settings2, Trash2, X } from 'lucide-react';
import type { GoalVisualStyle, GoalVisualType, SavingsGoal } from '../types';
import {
  formatCurrency,
  formatGoalEntryNote,
  getLastGoalDeposit,
  getSortedGoalDeposits,
  isGoalWithdrawalNote,
  ntdToPhp,
  phpToNtd,
} from '../utils/finance';
import { BankLogoBadge, CurrencyFlagBadge } from './Logos';
import { GoalVisual3D } from './GoalVisual3D';
import { GoalVisualPicker } from './GoalVisualPicker';
import { DepositMoneyPopup, type DepositPopupEvent } from './DepositMoneyPopup';
import {
  computeJarFillPercent,
  computeJarFillRatio,
  computeMilestoneState,
  computeNextEncouragement,
} from '../utils/savingsJar';
import {
  getGoalStyleMeta,
  getGoalVisualMeta,
  sanitizeGoalVisualStyle,
  sanitizeGoalVisualType,
} from '../utils/goalVisual';
import {
  breakDownCurrency,
  type CurrencyBreakdownItem,
  summarizeDepositBreakdown,
} from '../utils/currencyDetails';

interface GoalHistoryModalProps {
  goal: SavingsGoal | null;
  exchangeRate: number;
  isDark?: boolean;
  onClose: () => void;
  onDepositGoal: (goalId: string, amount: number, date: string, note?: string) => void;
  onWithdrawGoal: (goalId: string, amount: number, date: string, note?: string) => void;
  onDeleteDeposit: (goalId: string, depositId: string) => void;
  onUpdateGoalVisual?: (
    goalId: string,
    visualType: GoalVisualType,
    visualStyle?: GoalVisualStyle
  ) => void;
}

export const GoalHistoryModal: React.FC<GoalHistoryModalProps> = ({
  goal,
  exchangeRate,
  isDark = true,
  onClose,
  onDepositGoal,
  onWithdrawGoal,
  onDeleteDeposit,
  onUpdateGoalVisual,
}) => {
  const [entryMode, setEntryMode] = useState<'deposit' | 'withdraw'>('deposit');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showShapePicker, setShowShapePicker] = useState(false);
  const [depositPulse, setDepositPulse] = useState<{
    key: number;
    amount: number;
    targetAmount: number;
    breakdown?: CurrencyBreakdownItem[];
  } | null>(null);
  const [popupEvent, setPopupEvent] = useState<DepositPopupEvent | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!goal) return;
    setEntryMode('deposit');
    setAmount(goal.currency === 'PHP' ? '5000' : '2000');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setError(null);
    setShowShapePicker(false);
    setDepositPulse(null);
    setPopupEvent(null);
    if (scrollBodyRef.current) scrollBodyRef.current.scrollTop = 0;
  }, [goal?.id]);

  useEffect(() => {
    if (!goal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [goal, onClose]);

  if (!goal || typeof document === 'undefined') return null;

  const deposits = getSortedGoalDeposits(goal);
  const lastDeposit = getLastGoalDeposit(goal);
  const fillRatio = computeJarFillRatio(goal.currentAmount, goal.targetAmount);
  const pct = computeJarFillPercent(goal.currentAmount, goal.targetAmount);
  const milestone = computeMilestoneState(pct);
  const encouragement = computeNextEncouragement(
    goal.currentAmount,
    goal.targetAmount,
    goal.currency
  );
  const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
  const convertedCurrent =
    goal.currency === 'PHP'
      ? formatCurrency(phpToNtd(goal.currentAmount, exchangeRate), 'NTD')
      : formatCurrency(ntdToPhp(goal.currentAmount, exchangeRate), 'PHP');
  const quickAmounts = goal.currency === 'PHP' ? [1000, 2000, 5000] : [500, 1000, 2000];

  const triggerDeposit = (numericAmt: number, customNote?: string, dismissKeyboard = false) => {
    const safeDate = date || new Date().toISOString().slice(0, 10);
    const breakdown = breakDownCurrency(numericAmt, goal.currency);
    if (dismissKeyboard && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const prevPct = computeJarFillPercent(goal.currentAmount, goal.targetAmount);
    const nextPct = computeJarFillPercent(goal.currentAmount + numericAmt, goal.targetAmount);
    onDepositGoal(goal.id, numericAmt, safeDate, customNote);
    const launchPulse = () => {
      const nextKey = Date.now() + Math.floor(Math.random() * 1000);
      setDepositPulse({
        key: nextKey,
        amount: numericAmt,
        targetAmount: goal.targetAmount,
        breakdown,
      });
      setPopupEvent({
        key: nextKey,
        goalTitle: goal.title,
        currency: goal.currency,
        amount: numericAmt,
        prevPct,
        nextPct,
        breakdown,
      });
    };
    if (dismissKeyboard) {
      window.setTimeout(launchPulse, 90);
    } else {
      launchPulse();
    }
    setNote('');
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawAmt = Number(amount);
    if (!Number.isFinite(rawAmt) || rawAmt === 0) {
      setError('Enter a valid non-zero amount (use −3000 or Withdraw to decrease).');
      return;
    }
    if (!date) {
      setError('Pick the date for this entry.');
      return;
    }

    const isWithdraw = entryMode === 'withdraw' || rawAmt < 0;
    const absAmt = Math.abs(rawAmt);

    if (isWithdraw) {
      if (goal.currentAmount <= 0) {
        setError('This goal currently has a zero balance.');
        return;
      }
      if (absAmt > goal.currentAmount) {
        setError(
          `You only have ${formatCurrency(goal.currentAmount, goal.currency)} available in this goal to withdraw.`
        );
        return;
      }
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      onWithdrawGoal(goal.id, absAmt, date, note.trim() || undefined);
      setNote('');
      setAmount('');
      setError(null);
      return;
    }

    triggerDeposit(absAmt, note.trim() || undefined, true);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-history-title"
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bl-sheet-enter w-full sm:max-w-xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] rounded-none sm:rounded-2xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1526] shadow-2xl overflow-hidden flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:pt-0 sm:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800/90 flex items-center justify-between gap-3 shrink-0 bg-white/95 dark:bg-[#0D1526]/95 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <BankLogoBadge name={goal.institution || goal.title} size="md" />
            <div className="min-w-0">
              <h2
                id="goal-history-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                {goal.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5">
                <CurrencyFlagBadge currency={goal.currency} size="sm" />
                <span className="truncate">
                  {goal.institution ?? (goal.region === 'PH' ? 'Philippines Vault' : 'Taiwan Reserve')} · Target {goal.targetDate}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close goal deposit history"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-transform shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pinned 3D Savings Jar Stage (extra top clearance keeps +amount animation unclipped) */}
        <div
          className={`shrink-0 px-3.5 sm:px-6 pt-6 sm:pt-7 pb-3 border-b border-slate-200 dark:border-slate-800 grid grid-cols-[132px_1fr] sm:grid-cols-[172px_1fr] gap-3 sm:gap-4 items-center ${
            isDark
              ? 'bg-[radial-gradient(circle_at_24%_45%,rgba(251,191,36,0.14)_0%,rgba(13,21,38,0.96)_55%,rgba(13,21,38,1)_100%)]'
              : 'bg-[radial-gradient(circle_at_24%_45%,rgba(254,243,199,0.72)_0%,rgba(241,245,249,0.96)_58%,rgba(255,255,255,1)_100%)]'
          }`}
        >
          <div className="flex flex-col items-center">
            <div className="relative w-[132px] h-[150px] sm:w-[168px] sm:h-[188px]">
              <DepositMoneyPopup
                event={popupEvent}
                isDark={isDark}
                compact
                onDismiss={() => setPopupEvent(null)}
              />
              <GoalVisual3D
                visualType={goal.visualType}
                visualStyle={goal.visualStyle}
                fillRatio={fillRatio}
                region={goal.region}
                isDark={isDark}
                balanceAmount={goal.currentAmount}
                depositPulse={depositPulse}
                label={goal.title}
                size="compact"
                className="w-full h-full"
              />
            </div>
            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
              <span>Drag to spin</span>
              {onUpdateGoalVisual && (
                <button
                  type="button"
                  onClick={() => setShowShapePicker((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-slate-300/80 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Settings2 className="w-2.5 h-2.5" />
                  <span>
                    {getGoalVisualMeta(goal.visualType).label} ·{' '}
                    {getGoalStyleMeta(goal.visualType, goal.visualStyle).label}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 sm:space-y-2.5 min-w-0">
            <div className="flex items-baseline justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                  {milestone.label}
                </p>
                <p className="text-xl sm:text-2xl font-semibold font-mono-num text-slate-900 dark:text-slate-50 truncate">
                  {formatCurrency(goal.currentAmount, goal.currency)}
                </p>
              </div>
              <span className="text-xs sm:text-sm font-mono-num font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                {pct}%
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  goal.region === 'PH' ? 'bg-emerald-500' : 'bg-sky-500'
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>

            <div className="space-y-0.5 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
              <p className="truncate">
                of {formatCurrency(goal.targetAmount, goal.currency)} · ≈ {convertedCurrent}
              </p>
              {goal.currentAmount > 0 && (
                <p className="text-[11px] text-amber-600 dark:text-amber-400 truncate">
                  {summarizeDepositBreakdown(
                    breakDownCurrency(goal.currentAmount, goal.currency),
                    goal.currency
                  )}
                </p>
              )}
              <p className="font-sans text-[11px] text-slate-600 dark:text-slate-300 truncate">
                {remaining > 0 ? encouragement : milestone.encouragement}
              </p>
            </div>

            {/* Instant quick-deposit chips right next to the jar */}
            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              {quickAmounts.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => triggerDeposit(amt, 'Quick deposit')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold font-mono-num active:scale-95 transition-transform cursor-pointer ${
                    goal.region === 'PH'
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                      : 'bg-sky-600 hover:bg-sky-500 text-white'
                  }`}
                >
                  +{formatCurrency(amt, goal.currency)}
                </button>
              ))}
            </div>

            {lastDeposit && (() => {
              const lastIsWithdraw = isGoalWithdrawalNote(lastDeposit.note);
              return (
                <div className="hidden sm:flex pt-1.5 border-t border-slate-200/80 dark:border-slate-800 items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    {lastIsWithdraw ? 'Last withdrawal' : 'Last deposit'}
                  </span>
                  <span
                    className={`font-mono-num font-medium truncate ${
                      lastIsWithdraw
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {lastDeposit.date} · {lastIsWithdraw ? '-' : '+'}
                    {formatCurrency(Math.abs(lastDeposit.amount), goal.currency)}
                  </span>
                </div>
              );
            })()}
          </div>
        </div>

        {showShapePicker && onUpdateGoalVisual && (
          <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/75 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                Customize 3D Goal Shape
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
              region={goal.region}
              value={sanitizeGoalVisualType(goal.visualType)}
              styleValue={sanitizeGoalVisualStyle(goal.visualStyle)}
              onChange={(next) => {
                onUpdateGoalVisual(goal.id, next, sanitizeGoalVisualStyle(goal.visualStyle));
              }}
              onStyleChange={(nextStyle) => {
                onUpdateGoalVisual(goal.id, sanitizeGoalVisualType(goal.visualType), nextStyle);
              }}
            />
          </div>
        )}

        {/* Scrollable Deposit/Withdraw Form & History */}
        <div ref={scrollBodyRef} className="flex-1 p-4 sm:p-6 space-y-5 overflow-y-auto overscroll-contain">
          {lastDeposit && (() => {
            const lastIsWithdraw = isGoalWithdrawalNote(lastDeposit.note);
            return (
              <div className="sm:hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <Clock className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                  {lastIsWithdraw ? 'Last withdrawal' : 'Last deposit'}
                </span>
                <span
                  className={`font-mono-num font-medium truncate ${
                    lastIsWithdraw
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {lastDeposit.date} · {lastIsWithdraw ? '-' : '+'}
                  {formatCurrency(Math.abs(lastDeposit.amount), goal.currency)}
                </span>
              </div>
            );
          })()}

          {/* Log New Deposit / Withdraw Form */}
          <form onSubmit={handleSubmit} noValidate className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {entryMode === 'withdraw' ? 'Withdraw / Spend from Goal' : 'Record New Deposit'}
              </h3>
              <div
                role="group"
                aria-label="Choose deposit or withdraw"
                className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80"
              >
                <button
                  type="button"
                  onClick={() => {
                    setEntryMode('deposit');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    entryMode === 'deposit'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  Deposit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryMode('withdraw');
                    setError(null);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    entryMode === 'withdraw'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Minus className="w-3 h-3" />
                  Withdraw
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
              >
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="hist-amount"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Amount ({goal.currency})
                </label>
                <input
                  id="hist-amount"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={entryMode === 'withdraw' ? 'e.g., 3000' : 'e.g., 2000 or -3000'}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label
                  htmlFor="hist-date"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  {entryMode === 'withdraw' ? 'Withdraw Date' : 'Deposit Date'}
                </label>
                <input
                  id="hist-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div>
                <label
                  htmlFor="hist-note"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1"
                >
                  Note (optional)
                </label>
                <input
                  id="hist-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    entryMode === 'withdraw' ? 'e.g., Emergency spend' : 'e.g., Payday transfer'
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <button
              type="submit"
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-white text-xs font-medium transition-colors cursor-pointer ${
                entryMode === 'withdraw' || Number(amount) < 0
                  ? 'bg-rose-600 hover:bg-rose-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {entryMode === 'withdraw' || Number(amount) < 0 ? (
                <>
                  <Minus className="w-3.5 h-3.5" />
                  Save Withdrawal to History
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  Save Deposit to History
                </>
              )}
            </button>
          </form>

          {/* Deposit History Timeline */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Deposit History ({deposits.length})
              </h3>
            </div>

            {deposits.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No deposits logged yet. Add your first deposit above to start tracking your timeline.
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {deposits.map((dep, idx) => {
                  const isWithdraw = isGoalWithdrawalNote(dep.note);
                  const displayNote = formatGoalEntryNote(dep.note);
                  return (
                    <li
                      key={dep.id}
                      className="px-4 py-3 flex items-center justify-between gap-3 bg-white dark:bg-[#111827] hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${
                            isWithdraw
                              ? idx === 0
                                ? 'bg-rose-500 ring-4 ring-rose-500/15'
                                : 'bg-rose-400/70'
                              : idx === 0
                                ? 'bg-emerald-500 ring-4 ring-emerald-500/15'
                                : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {displayNote}
                            {isWithdraw && (
                              <span className="ml-1.5 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                Withdrawn
                              </span>
                            )}
                            {idx === 0 && (
                              <span
                                className={`ml-2 text-[11px] font-normal ${
                                  isWithdraw
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-emerald-600 dark:text-emerald-400'
                                }`}
                              >
                                Latest
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400 mt-0.5 inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {dep.date}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-sm font-mono-num font-semibold ${
                            isWithdraw
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {isWithdraw ? '-' : '+'}
                          {formatCurrency(Math.abs(dep.amount), goal.currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteDeposit(goal.id, dep.id)}
                          aria-label={`Remove ${isWithdraw ? 'withdrawal' : 'deposit'} from ${dep.date}`}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
