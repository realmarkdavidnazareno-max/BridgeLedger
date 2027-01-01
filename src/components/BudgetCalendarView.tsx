import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  Lightbulb,
  Pencil,
  PiggyBank,
  Plus,
  ReceiptText,
  SlidersHorizontal,
  Target,
  TrendingDown,
  Wallet,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  TRANSACTION_CATEGORIES,
  type AppState,
  type Currency,
  type SavingsGoal,
  type TaskItem,
  type Transaction,
  type TransactionType,
} from '../types';
import { formatCurrency, formatMonthLabel, getLocalTodayIso } from '../utils/finance';
import {
  BUDGET_RULE_PRESETS,
  buildMonthlyBudgetCalendar,
  computeBudgetAnalytics,
  formatShortCurrency,
  loadTuitionPlan,
  saveTuitionPlan,
  shiftMonthKey,
  STUDENT_RULE_PRESETS,
  type BudgetProfileMode,
  type BudgetRuleId,
  type CalendarScope,
  type DaySpendStatus,
  type StudentBudgetRuleId,
  type TuitionPlan,
} from '../utils/budgetCalendar';
import { getThemePolarity } from '../utils/themes';
import { CategoryIconBadge } from './Logos';

interface BudgetCalendarViewProps {
  state: AppState;
  onSelectMonth: (month: string) => void;
  onOpenBudgetModal: () => void;
  onAddTransaction: (tx: Omit<Transaction, 'id'>) => void;
  onPayAndLogTask: (task: TaskItem) => void;
  onAddTask?: (task: Omit<TaskItem, 'id'>) => void;
  onAddGoal?: (goal: Omit<SavingsGoal, 'id'>) => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function formatCellFigure(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 10_000) return `${(abs / 1_000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  }
  return String(abs);
}

function getStatusClasses(status: DaySpendStatus, isSelected: boolean): string {
  if (isSelected) {
    return 'border-sky-500 bg-sky-500/12 ring-2 ring-sky-500/35';
  }
  switch (status) {
    case 'over':
      return 'border-rose-500/35 bg-rose-500/8 hover:border-rose-500/60';
    case 'near':
      return 'border-amber-500/35 bg-amber-500/8 hover:border-amber-500/60';
    case 'under':
      return 'border-emerald-500/30 bg-emerald-500/7 hover:border-emerald-500/55';
    case 'income':
      return 'border-sky-500/30 bg-sky-500/7 hover:border-sky-500/55';
    default:
      return 'border-slate-200/70 dark:border-white/8 hover:border-slate-300 dark:hover:border-white/20';
  }
}

export const BudgetCalendarView: React.FC<BudgetCalendarViewProps> = ({
  state,
  onSelectMonth,
  onOpenBudgetModal,
  onAddTransaction,
  onPayAndLogTask,
  onAddTask,
  onAddGoal,
}) => {
  const isDark = getThemePolarity(state.theme) === 'dark';
  const [scope, setScope] = useState<CalendarScope>('ALL');
  const [profileMode, setProfileMode] = useState<BudgetProfileMode>(() => {
    try {
      return window.localStorage.getItem('bl_budget_mode_v1') === 'student'
        ? 'student'
        : 'standard';
    } catch {
      return 'standard';
    }
  });
  const [ruleId, setRuleId] = useState<BudgetRuleId>('balanced');
  const [studentRuleId, setStudentRuleId] = useState<StudentBudgetRuleId>('tuition-focus');
  const [tuitionPlan, setTuitionPlan] = useState<TuitionPlan>(() => loadTuitionPlan());
  const [editingTuition, setEditingTuition] = useState(false);
  const [tuitionNotice, setTuitionNotice] = useState<string | null>(null);

  const handleSetProfileMode = (next: BudgetProfileMode) => {
    setProfileMode(next);
    try {
      window.localStorage.setItem('bl_budget_mode_v1', next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleUpdateTuitionPlan = (patch: Partial<TuitionPlan>) => {
    setTuitionPlan((prev) => {
      const next = { ...prev, ...patch };
      saveTuitionPlan(next);
      return next;
    });
  };

  const handleAddTuitionBill = () => {
    if (!onAddTask) return;
    const remaining = Math.max(0, tuitionPlan.amount - tuitionPlan.savedAmount);
    if (remaining <= 0) return;
    onAddTask({
      title: tuitionPlan.label.trim() || 'Semester Tuition Fee',
      dueDate: tuitionPlan.dueDate,
      amount: remaining,
      currency: tuitionPlan.currency,
      category: 'School',
      priority: 'high',
      completed: false,
      note: 'Added from Student Budget Planner',
    });
    setTuitionNotice('Tuition added to Bills & Tasks');
    window.setTimeout(() => setTuitionNotice(null), 2600);
  };

  const handleAddTuitionGoal = () => {
    if (!onAddGoal || tuitionPlan.amount <= 0) return;
    onAddGoal({
      title: tuitionPlan.label.trim() || 'Semester Tuition Fee',
      region: tuitionPlan.currency === 'NTD' ? 'TW' : 'PH',
      currency: tuitionPlan.currency,
      targetAmount: tuitionPlan.amount,
      currentAmount: Math.min(tuitionPlan.amount, Math.max(0, tuitionPlan.savedAmount)),
      targetDate: tuitionPlan.dueDate,
      visualType: 'education',
      visualStyle: 'classic',
      depositHistory:
        tuitionPlan.savedAmount > 0
          ? [
              {
                id: `dep-${Date.now()}`,
                date: getLocalTodayIso(),
                amount: tuitionPlan.savedAmount,
                note: 'Initial tuition fund',
              },
            ]
          : [],
    });
    setTuitionNotice('Tuition added to Savings Goals');
    window.setTimeout(() => setTuitionNotice(null), 2600);
  };

  const [todayStr, setTodayStr] = useState<string>(() => getLocalTodayIso());

  useEffect(() => {
    const syncToday = () => {
      const next = getLocalTodayIso();
      setTodayStr((prev) => (prev === next ? prev : next));
    };
    syncToday();
    const intervalId = window.setInterval(syncToday, 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncToday();
    };
    window.addEventListener('focus', syncToday);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncToday);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const [selectedDate, setSelectedDate] = useState<string>(() =>
    todayStr.startsWith(state.activeMonth) ? todayStr : `${state.activeMonth}-01`
  );

  // Quick-add form inside selected day inspector
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickType, setQuickType] = useState<Extract<TransactionType, 'expense' | 'income'>>('expense');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickAmount, setQuickAmount] = useState('');
  const [quickCurrency, setQuickCurrency] = useState<Currency>('NTD');
  const [quickCategory, setQuickCategory] = useState<string>('Food & Dining');

  const effectiveSelectedDate = selectedDate.startsWith(state.activeMonth)
    ? selectedDate
    : todayStr.startsWith(state.activeMonth)
      ? todayStr
      : `${state.activeMonth}-01`;

  const calendar = useMemo(
    () =>
      buildMonthlyBudgetCalendar({
        month: state.activeMonth,
        transactions: state.transactions,
        tasks: state.tasks,
        budgets: state.budgets,
        exchangeRate: state.fx.rate,
        scope,
        todayStr,
      }),
    [state.activeMonth, state.transactions, state.tasks, state.budgets, state.fx.rate, scope, todayStr]
  );

  const analytics = useMemo(
    () =>
      computeBudgetAnalytics({
        calendar,
        goals: state.goals,
        exchangeRate: state.fx.rate,
        scope,
        ruleId,
        mode: profileMode,
        studentRuleId,
        tuitionPlan,
      }),
    [calendar, state.goals, state.fx.rate, scope, ruleId, profileMode, studentRuleId, tuitionPlan]
  );

  const selectedCell = useMemo(
    () => calendar.cells.find((c) => c.date === effectiveSelectedDate) ?? calendar.cells[0],
    [calendar.cells, effectiveSelectedDate]
  );

  const monthHasEntries = useMemo(
    () =>
      calendar.cells.some(
        (c) =>
          c.expense > 0 ||
          c.income > 0 ||
          c.remittanceOut > 0 ||
          c.remittanceIn > 0 ||
          c.billsDue.length > 0
      ),
    [calendar.cells]
  );

  const nearestPopulatedMonth = useMemo(() => {
    if (monthHasEntries) return null;
    const counts = new Map<string, number>();
    for (const tx of state.transactions) {
      if (tx.date?.length >= 7) {
        const m = tx.date.slice(0, 7);
        counts.set(m, (counts.get(m) ?? 0) + 1);
      }
    }
    for (const task of state.tasks) {
      if (task.dueDate?.length >= 7) {
        const m = task.dueDate.slice(0, 7);
        counts.set(m, (counts.get(m) ?? 0) + 1);
      }
    }
    if (counts.size === 0) return null;
    const sorted = Array.from(counts.entries()).sort((a, b) => b[0].localeCompare(a[0]));
    return { month: sorted[0][0], count: sorted[0][1] };
  }, [monthHasEntries, state.transactions, state.tasks]);

  const currency = calendar.displayCurrency;
  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.14)' : '#CBD5E1';
  const axisTick = isDark ? '#94A3B8' : '#64748B';

  const handleJumpMonth = (delta: number) => {
    const next = shiftMonthKey(state.activeMonth, delta);
    onSelectMonth(next);
    setSelectedDate(todayStr.startsWith(next) ? todayStr : `${next}-01`);
  };

  const handleJumpToday = () => {
    const ym = todayStr.slice(0, 7);
    onSelectMonth(ym);
    setSelectedDate(todayStr);
  };

  const handleOpenQuickAdd = (type: Extract<TransactionType, 'expense' | 'income'>) => {
    setQuickType(type);
    setQuickCurrency(scope === 'PHP' ? 'PHP' : 'NTD');
    setQuickCategory(type === 'income' ? 'Salary & Bonus' : 'Food & Dining');
    setQuickOpen(true);
  };

  const handleSubmitQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(quickAmount);
    if (!quickTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
    onAddTransaction({
      title: quickTitle.trim(),
      amount: amt,
      currency: quickCurrency,
      type: quickType,
      category: quickCategory,
      date: effectiveSelectedDate,
    });
    setQuickTitle('');
    setQuickAmount('');
    setQuickOpen(false);
  };

  const splitRows =
    profileMode === 'student'
      ? [
          {
            key: 'tuition',
            label: `Tuition & School · ${
              analytics.tuitionReserve && analytics.tuitionReserve.monthlyReserveDisplay > 0
                ? 'Target'
                : `${analytics.studentRule.tuitionPct}%`
            }`,
            hint:
              analytics.tuitionReserve && analytics.tuitionReserve.remainingDisplay > 0
                ? `Save ${formatCurrency(analytics.tuitionReserve.monthlyReserveDisplay, currency)}/mo (${analytics.tuitionReserve.monthsLeft} mo left)`
                : 'Tuition, books, supplies & school fees',
            actual: analytics.actualTuition,
            recommended: analytics.recommendedTuition,
            barClass: 'bg-violet-500',
            overClass: 'bg-rose-500',
          },
          {
            key: 'needs',
            label: `Living & Needs · ${analytics.studentRule.needsPct}%`,
            hint: 'Dorm/rent, EasyCard, groceries & bills',
            actual: analytics.actualNeeds,
            recommended: analytics.recommendedNeeds,
            barClass: 'bg-sky-500',
            overClass: 'bg-rose-500',
          },
          {
            key: 'wants',
            label: `Food & Lifestyle · ${analytics.studentRule.wantsPct}%`,
            hint: 'Dining out, shopping, leisure & other',
            actual: analytics.actualWants,
            recommended: analytics.recommendedWants,
            barClass: 'bg-amber-500',
            overClass: 'bg-rose-500',
          },
          {
            key: 'savings',
            label: `Savings · ${analytics.studentRule.savingsPct}%`,
            hint: 'Emergency fund & personal goals',
            actual: analytics.actualSavings,
            recommended: analytics.recommendedSavings,
            barClass: 'bg-emerald-500',
            overClass: 'bg-emerald-500',
          },
        ]
      : [
          {
            key: 'needs',
            label: `Needs · ${analytics.rule.needsPct}%`,
            hint: 'Rent, groceries, transit, bills, family',
            actual: analytics.actualNeeds,
            recommended: analytics.recommendedNeeds,
            barClass: 'bg-sky-500',
            overClass: 'bg-rose-500',
          },
          {
            key: 'wants',
            label: `Wants · ${analytics.rule.wantsPct}%`,
            hint: 'Dining, shopping, leisure & other',
            actual: analytics.actualWants,
            recommended: analytics.recommendedWants,
            barClass: 'bg-amber-500',
            overClass: 'bg-rose-500',
          },
          {
            key: 'savings',
            label: `Savings · ${analytics.rule.savingsPct}%`,
            hint:
              analytics.totalGoalsMonthlyNeeded > 0
                ? `Goals need ${formatCurrency(analytics.totalGoalsMonthlyNeeded, currency)}/mo`
                : 'Unspent balance & goal deposits',
            actual: analytics.actualSavings,
            recommended: analytics.recommendedSavings,
            barClass: 'bg-emerald-500',
            overClass: 'bg-emerald-500',
          },
        ];

  const leadingEmptySlots = Array.from({ length: calendar.firstDayWeekday }, (_, i) => i);

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Controls Bar */}
      <section className="bl-card rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center justify-between md:justify-start gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleJumpMonth(-1)}
              aria-label="Previous month"
              className="p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-[130px] sm:min-w-[150px] text-center">
              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-50 leading-tight">
                {formatMonthLabel(calendar.month)}
              </p>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                {calendar.daysRemaining > 0
                  ? `${calendar.daysRemaining}d left in month`
                  : `${calendar.daysInMonth} days`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleJumpMonth(1)}
              aria-label="Next month"
              className="p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          {calendar.month !== todayStr.slice(0, 7) && (
            <button
              type="button"
              onClick={handleJumpToday}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 cursor-pointer"
            >
              Today
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2">
          <div
            role="group"
            aria-label="Budget profile mode"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bl-card-inset"
          >
            <button
              type="button"
              onClick={() => handleSetProfileMode('standard')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                profileMode === 'standard'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => handleSetProfileMode('student')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                profileMode === 'student'
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              Student
            </button>
          </div>

          <div
            role="group"
            aria-label="Calendar currency scope"
            className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bl-card-inset"
          >
            {(
              [
                ['ALL', 'Combined'],
                ['NTD', 'TW · NTD'],
                ['PHP', 'PH · PHP'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setScope(val)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  scope === val
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenBudgetModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-accent-btn text-white text-xs font-semibold whitespace-nowrap cursor-pointer active:scale-[0.98] transition-transform"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Edit Budget
          </button>
        </div>
      </section>

      {/* Student Mode: Tuition Fee Planner */}
      {profileMode === 'student' && analytics.tuitionReserve && (
        <section className="bl-card rounded-2xl p-4 border-violet-500/35 bg-gradient-to-r from-violet-500/7 via-transparent to-sky-500/7 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                <GraduationCap className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {tuitionPlan.label}
                  </h2>
                  <span className="text-[11px] font-mono-num text-violet-600 dark:text-violet-400 font-semibold">
                    Due {tuitionPlan.dueDate}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Save{' '}
                  <strong className="font-mono-num text-violet-700 dark:text-violet-300">
                    {formatCurrency(analytics.tuitionReserve.monthlyReserveDisplay, currency)}/mo
                  </strong>{' '}
                  (~{formatCurrency(analytics.tuitionReserve.weeklyReserveDisplay, currency)}/week) ·{' '}
                  {analytics.tuitionReserve.monthsLeft} mo / {analytics.tuitionReserve.weeksLeft} wk left
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setEditingTuition((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bl-card-inset text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-violet-600 dark:hover:text-violet-300 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                {editingTuition ? 'Done' : 'Edit Tuition'}
              </button>
              {onAddTask && analytics.tuitionReserve.remainingDisplay > 0 && (
                <button
                  type="button"
                  onClick={handleAddTuitionBill}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add Bill
                </button>
              )}
              {onAddGoal && tuitionPlan.amount > 0 && (
                <button
                  type="button"
                  onClick={handleAddTuitionGoal}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Target className="w-3 h-3" />
                  Add Goal
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
              <span>
                Saved {formatCurrency(analytics.tuitionReserve.savedDisplay, currency)} of{' '}
                {formatCurrency(analytics.tuitionReserve.totalDisplay, currency)}
              </span>
              <span className="font-semibold text-violet-600 dark:text-violet-400">
                {analytics.tuitionReserve.progressPct}% ready
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-600 to-sky-500 transition-all duration-300"
                style={{ width: `${analytics.tuitionReserve.progressPct}%` }}
              />
            </div>
            {tuitionNotice && (
              <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 pt-0.5">
                {tuitionNotice}
              </p>
            )}
          </div>

          {editingTuition && (
            <div className="pt-2 border-t border-slate-200/70 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Label
                </label>
                <input
                  type="text"
                  value={tuitionPlan.label}
                  onChange={(e) => handleUpdateTuitionPlan({ label: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Total Tuition
                </label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={tuitionPlan.amount}
                  onChange={(e) =>
                    handleUpdateTuitionPlan({ amount: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Already Saved
                </label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={tuitionPlan.savedAmount}
                  onChange={(e) =>
                    handleUpdateTuitionPlan({
                      savedAmount: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Currency
                </label>
                <select
                  value={tuitionPlan.currency}
                  onChange={(e) =>
                    handleUpdateTuitionPlan({ currency: e.target.value as Currency })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="NTD">NTD (NT$)</option>
                  <option value="PHP">PHP (₱)</option>
                </select>
              </div>
              <div>
                <label className="block text-[10.5px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Due Date
                </label>
                <input
                  type="date"
                  value={tuitionPlan.dueDate}
                  onChange={(e) => handleUpdateTuitionPlan({ dueDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <label className="sm:col-span-2 lg:col-span-5 inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={tuitionPlan.includeInSafeDaily}
                  onChange={(e) =>
                    handleUpdateTuitionPlan({ includeInSafeDaily: e.target.checked })
                  }
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                <span>Deduct monthly tuition reserve from my Safe Daily Spend allowance</span>
              </label>
            </div>
          )}
        </section>
      )}

      {/* 4 Key Savings & Expense Analytics KPIs */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bl-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <PiggyBank className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">Should Save / mo</span>
          </div>
          <p className="mt-1.5 text-lg sm:text-2xl font-bold font-mono-num text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(analytics.recommendedSavings, currency)}
          </p>
          <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
            {profileMode === 'student'
              ? `${analytics.studentRule.label} · ${analytics.basis === 'income' ? 'from income' : 'from budget'}`
              : `${analytics.rule.label} rule · ${analytics.basis === 'income' ? 'from income' : 'from budget'}`}
          </p>
        </div>

        <div className="bl-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <Wallet className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span className="truncate">Safe Daily Spend</span>
          </div>
          <p className="mt-1.5 text-lg sm:text-2xl font-bold font-mono-num text-sky-600 dark:text-sky-400 truncate">
            {formatCurrency(analytics.safeDailySpend, currency)}
          </p>
          <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
            {profileMode === 'student' && tuitionPlan.includeInSafeDaily && analytics.tuitionReserve
              ? 'After bills & tuition reserve'
              : `After ${formatCurrency(calendar.upcomingBillsTotal, currency)} unpaid bills`}
          </p>
        </div>

        <div className="bl-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <TrendingDown className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <span className="truncate">Month Expenses</span>
          </div>
          <p className="mt-1.5 text-lg sm:text-2xl font-bold font-mono-num text-slate-900 dark:text-slate-50 truncate">
            {formatCurrency(calendar.totalExpense, currency)}
          </p>
          <p className="mt-1 text-[10.5px] font-mono-num text-slate-500 dark:text-slate-400 truncate">
            {calendar.monthlyBudget > 0
              ? `${analytics.budgetUsedPct}% of ${formatCurrency(calendar.monthlyBudget, currency)}`
              : `Proj. ${formatCurrency(calendar.projectedMonthExpense, currency)}`}
          </p>
        </div>

        <div className="bl-card rounded-2xl p-3.5 sm:p-4">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <Target className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="truncate">Savings Health</span>
          </div>
          <p
            className={`mt-1.5 text-lg sm:text-2xl font-bold font-mono-num truncate ${
              analytics.savingsGap >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {analytics.actualSavingsRatePct}% saved
          </p>
          <p className="mt-1 text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
            {calendar.noSpendDays} no-spend day{calendar.noSpendDays === 1 ? '' : 's'}
            {calendar.overBudgetDays > 0 ? ` · ${calendar.overBudgetDays} high` : ''}
          </p>
        </div>
      </section>

      {/* Full-Screen Monthly Calendar Grid + Selected Day Inspector */}
      <section className="space-y-4">
        <div className="w-full bl-card rounded-2xl p-3 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-sky-500" />
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                Monthly Budget Calendar
              </h2>
              <span className="text-[11px] font-mono-num text-slate-400">
                ({currency})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Under
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Near / Bill
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-rose-500" /> Over
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-sky-500" /> Income / Remit
              </span>
            </div>
          </div>

          {!monthHasEntries && nearestPopulatedMonth && (
            <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-700 dark:text-slate-200">
                No money entries logged in <strong className="font-mono-num">{state.activeMonth}</strong> yet. Found{' '}
                <strong>{nearestPopulatedMonth.count}</strong>{' '}
                {nearestPopulatedMonth.count === 1 ? 'entry' : 'entries'} in{' '}
                <strong className="font-mono-num">{nearestPopulatedMonth.month}</strong>.
              </span>
              <button
                type="button"
                onClick={() => onSelectMonth(nearestPopulatedMonth.month)}
                className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-semibold cursor-pointer"
              >
                Jump to {nearestPopulatedMonth.month}
              </button>
            </div>
          )}

          <div className="grid grid-cols-7 gap-1 sm:gap-2 text-center">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="py-1 text-[10px] sm:text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider"
              >
                <span className="sm:hidden">{wd.slice(0, 2)}</span>
                <span className="hidden sm:inline">{wd}</span>
              </div>
            ))}

            {leadingEmptySlots.map((slot) => (
              <div
                key={`empty-${slot}`}
                className="min-h-[60px] sm:min-h-[96px] lg:min-h-[112px]"
                aria-hidden="true"
              />
            ))}

            {calendar.cells.map((cell) => {
              const isSelected = cell.date === effectiveSelectedDate;
              const hasBills = cell.billsDue.length > 0;
              const hasUnpaid = cell.unpaidBillsTotal > 0;
              const isTuitionDue =
                profileMode === 'student' &&
                cell.date === tuitionPlan.dueDate &&
                tuitionPlan.amount > 0;
              const tuitionRemaining = Math.max(0, tuitionPlan.amount - tuitionPlan.savedAmount);
              const billsDueSum = cell.billsDue.reduce((acc, b) => acc + (b.amount || 0), 0);
              const spendRatio =
                cell.dailyBudgetTarget > 0 && cell.expense > 0
                  ? Math.min(100, Math.round((cell.expense / cell.dailyBudgetTarget) * 100))
                  : 0;
              const hasActivity =
                cell.income > 0 ||
                cell.expense > 0 ||
                cell.remittanceOut > 0 ||
                cell.remittanceIn > 0 ||
                hasBills ||
                isTuitionDue;
              const barColor =
                cell.status === 'over'
                  ? 'bg-rose-500'
                  : cell.status === 'near'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500';

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.date);
                    setQuickOpen(false);
                  }}
                  aria-label={`${cell.date}${cell.expense > 0 ? `, spent ${formatCurrency(cell.expense, currency)}` : ''}${cell.income > 0 ? `, income ${formatCurrency(cell.income, currency)}` : ''}`}
                  className={`relative overflow-hidden min-h-[60px] sm:min-h-[96px] lg:min-h-[112px] p-1 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${getStatusClasses(
                    cell.status,
                    isSelected
                  )}`}
                >
                  <div className="flex items-center justify-between gap-0.5">
                    <span
                      className={`text-[11px] sm:text-xs font-bold font-mono-num leading-none ${
                        cell.isToday
                          ? 'w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-sky-600 text-white inline-flex items-center justify-center shadow-xs'
                          : hasActivity
                            ? 'text-slate-900 dark:text-slate-50'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {cell.day}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {isTuitionDue && (
                        <GraduationCap
                          className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-violet-600 dark:text-violet-400 shrink-0"
                          aria-label="Tuition due date"
                        />
                      )}
                      {hasBills && (
                        <span
                          title={`${cell.billsDue.length} bill${cell.billsDue.length === 1 ? '' : 's'} due`}
                          className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full shrink-0 ${
                            hasUnpaid ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                        />
                      )}
                    </div>
                  </div>

                  {hasActivity && (
                    <div className="space-y-0.5 min-w-0 pt-1 pb-0.5 w-full">
                      {cell.income > 0 && (
                        <p className="text-[10px] sm:text-[11px] font-mono-num font-bold tracking-tight text-emerald-700 dark:text-emerald-300 leading-tight whitespace-nowrap sm:bg-emerald-500/12 sm:rounded sm:px-1 sm:py-0.5">
                          <span className="sm:hidden">+{formatCellFigure(cell.income)}</span>
                          <span className="hidden sm:inline">
                            +{formatShortCurrency(cell.income, currency)}
                          </span>
                        </p>
                      )}
                      {cell.expense > 0 && (
                        <p className="text-[10px] sm:text-[11px] font-mono-num font-bold tracking-tight text-rose-700 dark:text-rose-300 leading-tight whitespace-nowrap sm:bg-rose-500/12 sm:rounded sm:px-1 sm:py-0.5">
                          <span className="sm:hidden">-{formatCellFigure(cell.expense)}</span>
                          <span className="hidden sm:inline">
                            -{formatShortCurrency(cell.expense, currency)}
                          </span>
                        </p>
                      )}
                      {cell.remittanceOut > 0 && (
                        <p className="text-[9.5px] sm:text-[10.5px] font-mono-num font-semibold tracking-tight text-sky-700 dark:text-sky-300 leading-tight whitespace-nowrap sm:bg-sky-500/12 sm:rounded sm:px-1 sm:py-0.5">
                          <span className="sm:hidden">⇄{formatCellFigure(cell.remittanceOut)}</span>
                          <span className="hidden sm:inline">
                            ⇄ {formatShortCurrency(cell.remittanceOut, 'NTD')}
                          </span>
                        </p>
                      )}
                      {cell.remittanceIn > 0 && cell.remittanceOut === 0 && (
                        <p className="text-[9.5px] sm:text-[10.5px] font-mono-num font-semibold tracking-tight text-emerald-700 dark:text-emerald-300 leading-tight whitespace-nowrap sm:bg-emerald-500/10 sm:rounded sm:px-1 sm:py-0.5">
                          <span className="sm:hidden">+{formatCellFigure(cell.remittanceIn)}</span>
                          <span className="hidden sm:inline">
                            +{formatShortCurrency(cell.remittanceIn, 'PHP')}
                          </span>
                        </p>
                      )}
                      {hasBills && billsDueSum > 0 && (
                        <p
                          className={`text-[9.5px] sm:text-[10px] font-mono-num font-semibold tracking-tight leading-tight whitespace-nowrap sm:rounded sm:px-1 sm:py-0.5 ${
                            hasUnpaid
                              ? 'text-amber-700 dark:text-amber-300 sm:bg-amber-500/15'
                              : 'text-emerald-700 dark:text-emerald-300 sm:bg-emerald-500/10'
                          }`}
                        >
                          <span className="sm:hidden">
                            B·{formatCellFigure(cell.unpaidBillsTotal || billsDueSum)}
                          </span>
                          <span className="hidden sm:inline">
                            Bill {formatShortCurrency(cell.unpaidBillsTotal || billsDueSum, currency)}
                          </span>
                        </p>
                      )}
                      {isTuitionDue && (
                        <p className="text-[9.5px] sm:text-[10px] font-mono-num font-semibold tracking-tight text-violet-700 dark:text-violet-300 leading-tight whitespace-nowrap sm:bg-violet-500/15 sm:rounded sm:px-1 sm:py-0.5">
                          <span className="sm:hidden">
                            T·{formatCellFigure(tuitionRemaining > 0 ? tuitionRemaining : tuitionPlan.amount)}
                          </span>
                          <span className="hidden sm:inline">
                            Due{' '}
                            {formatShortCurrency(
                              tuitionRemaining > 0 ? tuitionRemaining : tuitionPlan.amount,
                              tuitionPlan.currency
                            )}
                          </span>
                        </p>
                      )}
                    </div>
                  )}

                  {spendRatio > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[3px] bg-black/5 dark:bg-white/10"
                    >
                      <span
                        className={`block h-full ${barColor} transition-all duration-300`}
                        style={{ width: `${spendRatio}%` }}
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Inspector */}
        {selectedCell && (
          <div className="w-full bl-card rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {selectedCell.isToday ? 'Today · ' : ''}Selected day
                </p>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-50 font-mono-num">
                  {selectedCell.date}
                </h3>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleOpenQuickAdd('expense')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/12 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Expense
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenQuickAdd('income')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Income
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bl-card-inset p-2.5">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Income</p>
                <p className="mt-0.5 text-xs font-bold font-mono-num text-emerald-600 dark:text-emerald-400 truncate">
                  {formatCurrency(selectedCell.income + selectedCell.remittanceIn, currency)}
                </p>
              </div>
              <div className="rounded-xl bl-card-inset p-2.5">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Spent</p>
                <p className="mt-0.5 text-xs font-bold font-mono-num text-rose-600 dark:text-rose-400 truncate">
                  {formatCurrency(selectedCell.expense, currency)}
                </p>
              </div>
              <div className="rounded-xl bl-card-inset p-2.5">
                <p className="text-[10px] text-slate-500 dark:text-slate-400">Daily Cap</p>
                <p className="mt-0.5 text-xs font-bold font-mono-num text-slate-800 dark:text-slate-100 truncate">
                  {formatCurrency(selectedCell.dailyBudgetTarget, currency)}
                </p>
              </div>
            </div>

            {quickOpen && (
              <form
                onSubmit={handleSubmitQuickAdd}
                className="rounded-xl bl-card-inset p-3 space-y-2.5 border border-sky-500/30"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Add {quickType} on {selectedCell.date}
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuickOpen(false)}
                    className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder={quickType === 'income' ? 'e.g. Side job' : 'e.g. Lunch'}
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    step="any"
                    required
                    placeholder="Amount"
                    value={quickAmount}
                    onChange={(e) => setQuickAmount(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono-num text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <select
                    value={quickCurrency}
                    onChange={(e) => setQuickCurrency(e.target.value as Currency)}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="NTD">NTD (NT$)</option>
                    <option value="PHP">PHP (₱)</option>
                  </select>
                </div>
                <select
                  value={quickCategory}
                  onChange={(e) => setQuickCategory(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                >
                  {TRANSACTION_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-lg bl-accent-btn text-white text-xs font-semibold cursor-pointer"
                >
                  Save Entry
                </button>
              </form>
            )}

            {/* Bills Due */}
            {selectedCell.billsDue.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Bills due ({selectedCell.billsDue.length})
                </p>
                {selectedCell.billsDue.map((bill) => (
                  <div
                    key={bill.id}
                    className="rounded-xl bl-card-inset p-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {bill.title}
                      </p>
                      <p className="text-[10.5px] font-mono-num text-slate-500 dark:text-slate-400">
                        {bill.amount ? formatCurrency(bill.amount, bill.currency) : 'Reminder'} ·{' '}
                        {bill.completed ? 'Paid' : 'Unpaid'}
                      </p>
                    </div>
                    {bill.completed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : (
                      <button
                        type="button"
                        onClick={() => onPayAndLogTask(bill)}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Pay & Log
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Transactions on Selected Day */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Entries ({selectedCell.transactions.length})
              </p>
              {selectedCell.transactions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-white/10 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  <ReceiptText className="w-5 h-5 mx-auto mb-1 opacity-50" />
                  No entries on this day yet.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-0.5">
                  {selectedCell.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="rounded-xl bl-card-inset p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <CategoryIconBadge category={tx.category} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {tx.title}
                          </p>
                          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                            {tx.category}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-bold font-mono-num whitespace-nowrap shrink-0 ${
                          tx.type === 'income'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : tx.type === 'remittance'
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : tx.type === 'remittance' ? '⇄ ' : '-'}
                        {formatCurrency(tx.amount, tx.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Budget Split Planner + Cumulative Spending Pace Chart */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* How Much Should I Save & Spend */}
        <div className="xl:col-span-5 bl-card rounded-2xl p-4 sm:p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                  How Much to Save & Spend
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Based on {formatCurrency(analytics.basisAmount, currency)}{' '}
                  {analytics.basis === 'income' ? 'logged income' : 'monthly budget'}
                </p>
              </div>
              <div className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bl-card-inset">
                {profileMode === 'student'
                  ? STUDENT_RULE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setStudentRuleId(preset.id)}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap ${
                          studentRuleId === preset.id
                            ? 'bg-violet-600 text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))
                  : BUDGET_RULE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setRuleId(preset.id)}
                        className={`px-2 py-1 rounded-md text-[10.5px] font-mono-num font-semibold cursor-pointer ${
                          ruleId === preset.id
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
              </div>
            </div>

            <div className="space-y-3.5 pt-1">
              {splitRows.map((row) => {
                const pctOfTarget =
                  row.recommended > 0 ? Math.min(100, Math.round((row.actual / row.recommended) * 100)) : 0;
                const isOver = row.key !== 'savings' && row.actual > row.recommended;
                return (
                  <div key={row.key} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {row.label}
                      </span>
                      <span className="text-xs font-mono-num text-slate-600 dark:text-slate-300">
                        <strong className={isOver ? 'text-rose-500' : ''}>
                          {formatCurrency(row.actual, currency)}
                        </strong>{' '}
                        / {formatCurrency(row.recommended, currency)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200/75 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          isOver ? row.overClass : row.barClass
                        }`}
                        style={{ width: `${pctOfTarget}%` }}
                      />
                    </div>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {row.hint}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl bl-card-inset p-3 flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Projected end-of-month savings
              </p>
              <p
                className={`text-sm sm:text-base font-bold font-mono-num ${
                  analytics.projectedMonthSavings >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatCurrency(analytics.projectedMonthSavings, currency)}
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-semibold ${
                analytics.savingsGap >= 0
                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
              }`}
            >
              {analytics.savingsGap >= 0
                ? `+${formatCurrency(analytics.savingsGap, currency)} ahead`
                : `${formatCurrency(Math.abs(analytics.savingsGap), currency)} to target`}
            </span>
          </div>
        </div>

        {/* Cumulative Spend vs Ideal Budget Pace */}
        <div className="xl:col-span-7 bl-card rounded-2xl p-4 sm:p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                Expense Pace vs Monthly Budget
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Stay below the dashed line to hit your monthly budget comfortably
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Actual spend
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 border-t border-dashed border-sky-500" /> Target pace
              </span>
            </div>
          </div>

          <div className="h-[240px] sm:h-[270px] w-full" data-swipe-ignore="true">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={analytics.paceSeries} margin={{ top: 10, right: 12, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="budget-pace-actual" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#F43F5E" stopOpacity={0.32} />
                    <stop offset="100%" stopColor="#F43F5E" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: axisTick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tick={{ fill: axisTick, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => formatShortCurrency(v, currency)}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                    borderColor: isDark ? '#334155' : '#E2E8F0',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: isDark ? '#F8FAFC' : '#0F172A',
                  }}
                  labelFormatter={(label) => `Day ${label}`}
                  formatter={(value: unknown, name: unknown) => [
                    value === null || value === undefined
                      ? '—'
                      : formatCurrency(Number(value), currency),
                    name === 'actualCumulative' ? 'Actual cumulative' : 'Target pace',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="actualCumulative"
                  stroke="#F43F5E"
                  strokeWidth={2.5}
                  fill="url(#budget-pace-actual)"
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="paceCumulative"
                  stroke="#0EA5E9"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Recommendations + Top Expense Categories + Goal Savings Pace */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Actionable Tips */}
        <div className="bl-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Smart Savings Tips
            </h3>
          </div>
          {analytics.recommendations.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Log a few income and expense entries this month to unlock tailored saving recommendations.
            </p>
          ) : (
            <ul className="space-y-2">
              {analytics.recommendations.map((tip, idx) => (
                <li
                  key={idx}
                  className="rounded-xl bl-card-inset p-3 text-xs text-slate-700 dark:text-slate-200 leading-relaxed"
                >
                  {tip}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Top Expense Categories */}
        <div className="bl-card rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Where Expenses Go
          </h3>
          {analytics.topCategories.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No expenses logged in {formatMonthLabel(calendar.month)}.
            </p>
          ) : (
            <div className="space-y-2.5">
              {analytics.topCategories.map((cat) => (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <CategoryIconBadge category={cat.category} size="sm" />
                      <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                        {cat.category}
                      </span>
                    </div>
                    <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-50 shrink-0">
                      {formatCurrency(cat.amount, currency)} ({cat.sharePct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200/75 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        cat.bucket === 'wants' ? 'bg-amber-500' : 'bg-sky-500'
                      }`}
                      style={{ width: `${Math.min(100, cat.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Goal Monthly Savings Needed */}
        <div className="bl-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Save for Active Goals
            </h3>
            <span className="text-xs font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
              {formatCurrency(analytics.totalGoalsMonthlyNeeded, currency)}/mo
            </span>
          </div>
          {analytics.goalPaces.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All goals in this view are funded — or add a goal to calculate your monthly saving pace.
            </p>
          ) : (
            <div className="space-y-2">
              {analytics.goalPaces.map((gp) => (
                <div
                  key={gp.id}
                  className="rounded-xl bl-card-inset p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {gp.title}
                    </p>
                    <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                      {gp.monthsLeft} mo left · due {gp.targetDate}
                    </p>
                  </div>
                  <span className="text-xs font-bold font-mono-num text-emerald-600 dark:text-emerald-400 whitespace-nowrap shrink-0">
                    {formatCurrency(gp.monthlyNeededDisplay, currency)}/mo
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
