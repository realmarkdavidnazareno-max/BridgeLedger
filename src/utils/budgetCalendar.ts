import type {
  BudgetLimits,
  Currency,
  SavingsGoal,
  TaskItem,
  Transaction,
} from '../types';
import { ntdToPhp, phpToNtd } from './finance';

export type CalendarScope = 'ALL' | 'NTD' | 'PHP';

export type BudgetProfileMode = 'standard' | 'student';

export type BudgetRuleId = 'balanced' | 'high-saver' | 'essentials';

export type StudentBudgetRuleId = 'tuition-focus' | 'scholarship' | 'heavy-saver';

export interface BudgetRulePreset {
  id: BudgetRuleId;
  label: string;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  description: string;
}

export interface StudentBudgetRulePreset {
  id: StudentBudgetRuleId;
  label: string;
  tuitionPct: number;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  description: string;
}

export interface TuitionPlan {
  label: string;
  amount: number;
  currency: Currency;
  dueDate: string; // YYYY-MM-DD
  savedAmount: number;
  includeInSafeDaily: boolean;
}

export const DEFAULT_TUITION_PLAN: TuitionPlan = {
  label: 'Semester Tuition Fee',
  amount: 45000,
  currency: 'NTD',
  dueDate: '2027-02-15',
  savedAmount: 0,
  includeInSafeDaily: true,
};

export const BUDGET_RULE_PRESETS: BudgetRulePreset[] = [
  {
    id: 'balanced',
    label: '50/30/20',
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20,
    description: 'Balanced essentials, lifestyle, and steady savings',
  },
  {
    id: 'high-saver',
    label: '40/20/40',
    needsPct: 40,
    wantsPct: 20,
    savingsPct: 40,
    description: 'Aggressive saving for major goals or remittances',
  },
  {
    id: 'essentials',
    label: '60/20/20',
    needsPct: 60,
    wantsPct: 20,
    savingsPct: 20,
    description: 'Higher cushion for rent, bills, and family support',
  },
];

export const STUDENT_RULE_PRESETS: StudentBudgetRulePreset[] = [
  {
    id: 'tuition-focus',
    label: 'Tuition Focus',
    tuitionPct: 35,
    needsPct: 35,
    wantsPct: 15,
    savingsPct: 15,
    description: 'Prioritize semester tuition & school fees first',
  },
  {
    id: 'scholarship',
    label: 'Scholarship',
    tuitionPct: 20,
    needsPct: 45,
    wantsPct: 20,
    savingsPct: 15,
    description: 'Lower tuition load with extra living cushion',
  },
  {
    id: 'heavy-saver',
    label: 'Heavy Saver',
    tuitionPct: 30,
    needsPct: 35,
    wantsPct: 10,
    savingsPct: 25,
    description: 'Keep campus wants low to save for tuition & emergency fund',
  },
];

const TUITION_CATEGORIES = new Set([
  'school',
  'tuition',
  'tuition fee',
  'semester fee',
  'enrollment',
  'books',
  'textbooks',
  'supplies',
  'school supplies',
  'uniform',
  'exam',
  'lab',
  'stationery',
  'course',
]);

const NEEDS_CATEGORIES = new Set([
  'rent & utilities',
  'groceries',
  'transit & easycard',
  'health & insurance',
  'school',
  'family support',
  'bills',
  'utilities',
  'rent',
  'housing',
  'dorm',
  'transportation',
  'transport',
  'medical',
  'insurance',
  'tuition',
]);

export function classifyExpenseBucket(category: string): 'needs' | 'wants' {
  const norm = (category || '').trim().toLowerCase();
  if (NEEDS_CATEGORIES.has(norm)) return 'needs';
  for (const key of NEEDS_CATEGORIES) {
    if (norm.includes(key)) return 'needs';
  }
  return 'wants';
}

export function classifyStudentExpenseBucket(category: string): 'tuition' | 'needs' | 'wants' {
  const norm = (category || '').trim().toLowerCase();
  if (TUITION_CATEGORIES.has(norm)) return 'tuition';
  for (const key of TUITION_CATEGORIES) {
    if (norm.includes(key)) return 'tuition';
  }
  return classifyExpenseBucket(category);
}

export function getDisplayCurrencyForScope(scope: CalendarScope): Currency {
  return scope === 'PHP' ? 'PHP' : 'NTD';
}

export function convertAmount(
  amount: number,
  from: Currency,
  to: Currency,
  exchangeRate: number
): number {
  const safeAmt = Number.isFinite(amount) ? amount : 0;
  if (from === to) return safeAmt;
  const safeRate = exchangeRate > 0 && Number.isFinite(exchangeRate) ? exchangeRate : 1.82;
  return from === 'NTD' ? ntdToPhp(safeAmt, safeRate) : phpToNtd(safeAmt, safeRate);
}

export function shiftMonthKey(ym: string, deltaMonths: number): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return ym;
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function getDaysInMonth(ym: string): number {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return 30;
  return new Date(y, m, 0).getDate();
}

export function formatShortCurrency(amount: number, currency: Currency): string {
  const prefix = currency === 'NTD' ? 'NT$' : '₱';
  const abs = Math.abs(Math.round(amount));
  if (abs >= 1_000_000) return `${amount < 0 ? '-' : ''}${prefix}${(abs / 1_000_000).toFixed(1)}m`;
  if (abs >= 10_000) return `${amount < 0 ? '-' : ''}${prefix}${(abs / 1_000).toFixed(abs % 1000 === 0 ? 0 : 1)}k`;
  if (abs >= 1_000) return `${amount < 0 ? '-' : ''}${prefix}${(abs / 1_000).toFixed(1)}k`;
  return `${amount < 0 ? '-' : ''}${prefix}${abs}`;
}

export type DaySpendStatus = 'empty' | 'income' | 'under' | 'near' | 'over';

export interface CalendarDayCell {
  date: string;
  day: number;
  isToday: boolean;
  isPast: boolean;
  isFuture: boolean;
  income: number;
  expense: number;
  remittanceOut: number;
  remittanceIn: number;
  net: number;
  dailyBudgetTarget: number;
  status: DaySpendStatus;
  billsDue: TaskItem[];
  unpaidBillsTotal: number;
  transactions: Transaction[];
}

export interface MonthlyBudgetCalendarData {
  month: string;
  year: number;
  monthIndex: number; // 0-based
  daysInMonth: number;
  firstDayWeekday: number; // 0 = Sun ... 6 = Sat
  todayStr: string;
  displayCurrency: Currency;
  cells: CalendarDayCell[];
  totalIncome: number;
  totalExpense: number;
  totalRemittedOut: number;
  totalRemittedIn: number;
  totalNet: number;
  monthlyBudget: number;
  dailyBudgetTarget: number;
  upcomingBillsTotal: number;
  paidBillsTotal: number;
  unpaidBillCount: number;
  daysElapsed: number;
  daysRemaining: number;
  avgDailySpend: number;
  projectedMonthExpense: number;
  noSpendDays: number;
  overBudgetDays: number;
}

export function buildMonthlyBudgetCalendar(params: {
  month: string;
  transactions: Transaction[];
  tasks: TaskItem[];
  budgets: BudgetLimits;
  exchangeRate: number;
  scope: CalendarScope;
  todayStr?: string;
}): MonthlyBudgetCalendarData {
  const { month, transactions, tasks, budgets, exchangeRate, scope } = params;
  const safeRate = exchangeRate > 0 && Number.isFinite(exchangeRate) ? exchangeRate : 1.82;
  const displayCurrency = getDisplayCurrencyForScope(scope);

  const [yStr, mStr] = month.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const monthNum = Number(mStr) || new Date().getMonth() + 1;
  const monthIndex = monthNum - 1;
  const normalizedMonth = `${year}-${String(monthNum).padStart(2, '0')}`;
  const daysInMonth = getDaysInMonth(normalizedMonth);
  const firstDayWeekday = new Date(year, monthIndex, 1).getDay();

  const now = new Date();
  const todayStr =
    params.todayStr ||
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const todayMonth = todayStr.slice(0, 7);
  const todayDay = Number(todayStr.slice(8, 10)) || 1;

  const monthlyBudget =
    scope === 'NTD'
      ? Math.max(0, budgets.ntdMonthlyBudget)
      : scope === 'PHP'
        ? Math.max(0, budgets.phpMonthlyBudget)
        : Math.max(
            0,
            Math.round(
              budgets.ntdMonthlyBudget + phpToNtd(budgets.phpMonthlyBudget, safeRate)
            )
          );

  const dailyBudgetTarget = daysInMonth > 0 ? monthlyBudget / daysInMonth : 0;

  const txByDate = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    if (!tx.date || !tx.date.startsWith(normalizedMonth)) continue;
    if (scope !== 'ALL' && tx.currency !== scope) {
      // Allow NTD->PHP remittances to appear in PHP view as inflows
      if (!(scope === 'PHP' && tx.type === 'remittance' && tx.currency === 'NTD')) {
        continue;
      }
    }
    const list = txByDate.get(tx.date) ?? [];
    list.push(tx);
    txByDate.set(tx.date, list);
  }

  const tasksByDate = new Map<string, TaskItem[]>();
  for (const task of tasks) {
    if (!task.dueDate || !task.dueDate.startsWith(normalizedMonth)) continue;
    if (scope !== 'ALL' && task.currency !== scope) continue;
    const list = tasksByDate.get(task.dueDate) ?? [];
    list.push(task);
    tasksByDate.set(task.dueDate, list);
  }

  let totalIncome = 0;
  let totalExpense = 0;
  let totalRemittedOut = 0;
  let totalRemittedIn = 0;
  let upcomingBillsTotal = 0;
  let paidBillsTotal = 0;
  let unpaidBillCount = 0;
  let noSpendDays = 0;
  let overBudgetDays = 0;

  const cells: CalendarDayCell[] = [];

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${normalizedMonth}-${String(day).padStart(2, '0')}`;
    const isToday = date === todayStr;
    const isPast = date < todayStr;
    const isFuture = date > todayStr;

    const dayTxs = txByDate.get(date) ?? [];
    const dayBills = tasksByDate.get(date) ?? [];

    let income = 0;
    let expense = 0;
    let remittanceOut = 0;
    let remittanceIn = 0;

    for (const tx of dayTxs) {
      const amt = Math.max(0, Number(tx.amount) || 0);
      if (tx.type === 'income') {
        income += convertAmount(amt, tx.currency, displayCurrency, safeRate);
      } else if (tx.type === 'expense') {
        expense += convertAmount(amt, tx.currency, displayCurrency, safeRate);
      } else if (tx.type === 'remittance') {
        if (scope === 'PHP' && tx.currency === 'NTD') {
          const creditedPhp =
            typeof tx.convertedPhpAmount === 'number' && tx.convertedPhpAmount > 0
              ? tx.convertedPhpAmount
              : ntdToPhp(amt, tx.lockedRate || safeRate);
          remittanceIn += creditedPhp;
        } else if (scope === 'NTD' && tx.currency === 'NTD') {
          remittanceOut += amt;
        } else if (scope === 'ALL' && tx.currency === 'NTD') {
          remittanceOut += amt;
        } else if (tx.currency === 'PHP') {
          expense += convertAmount(amt, 'PHP', displayCurrency, safeRate);
        }
      }
    }

    let unpaidBillsTotal = 0;
    for (const bill of dayBills) {
      const amt = convertAmount(
        Math.max(0, Number(bill.amount) || 0),
        bill.currency,
        displayCurrency,
        safeRate
      );
      if (bill.completed) {
        paidBillsTotal += amt;
      } else {
        unpaidBillsTotal += amt;
        upcomingBillsTotal += amt;
        unpaidBillCount += 1;
      }
    }

    const roundedIncome = Math.round(income);
    const roundedExpense = Math.round(expense);
    const roundedRemitOut = Math.round(remittanceOut);
    const roundedRemitIn = Math.round(remittanceIn);

    totalIncome += roundedIncome;
    totalExpense += roundedExpense;
    totalRemittedOut += roundedRemitOut;
    totalRemittedIn += roundedRemitIn;

    let status: DaySpendStatus = 'empty';
    if (roundedExpense > 0) {
      if (dailyBudgetTarget > 0 && roundedExpense > dailyBudgetTarget * 1.15) {
        status = 'over';
        overBudgetDays += 1;
      } else if (dailyBudgetTarget > 0 && roundedExpense > dailyBudgetTarget * 0.75) {
        status = 'near';
      } else {
        status = 'under';
      }
    } else if (roundedIncome > 0 || roundedRemitIn > 0) {
      status = 'income';
    }

    if ((isPast || isToday) && roundedExpense === 0) {
      noSpendDays += 1;
    }

    cells.push({
      date,
      day,
      isToday,
      isPast,
      isFuture,
      income: roundedIncome,
      expense: roundedExpense,
      remittanceOut: roundedRemitOut,
      remittanceIn: roundedRemitIn,
      net: roundedIncome + roundedRemitIn - roundedExpense,
      dailyBudgetTarget: Math.round(dailyBudgetTarget),
      status,
      billsDue: dayBills,
      unpaidBillsTotal: Math.round(unpaidBillsTotal),
      transactions: dayTxs,
    });
  }

  let daysElapsed = daysInMonth;
  let daysRemaining = 0;
  if (normalizedMonth === todayMonth) {
    daysElapsed = Math.max(1, Math.min(daysInMonth, todayDay));
    daysRemaining = Math.max(0, daysInMonth - daysElapsed);
  } else if (normalizedMonth > todayMonth) {
    daysElapsed = 0;
    daysRemaining = daysInMonth;
  }

  const avgDailySpend = daysElapsed > 0 ? Math.round(totalExpense / daysElapsed) : 0;
  const projectedMonthExpense =
    normalizedMonth === todayMonth
      ? Math.round(totalExpense + avgDailySpend * daysRemaining + upcomingBillsTotal)
      : normalizedMonth > todayMonth
        ? Math.round(upcomingBillsTotal)
        : Math.round(totalExpense);

  return {
    month: normalizedMonth,
    year,
    monthIndex,
    daysInMonth,
    firstDayWeekday,
    todayStr,
    displayCurrency,
    cells,
    totalIncome: Math.round(totalIncome),
    totalExpense: Math.round(totalExpense),
    totalRemittedOut: Math.round(totalRemittedOut),
    totalRemittedIn: Math.round(totalRemittedIn),
    totalNet: Math.round(totalIncome + totalRemittedIn - totalExpense),
    monthlyBudget: Math.round(monthlyBudget),
    dailyBudgetTarget: Math.round(dailyBudgetTarget),
    upcomingBillsTotal: Math.round(upcomingBillsTotal),
    paidBillsTotal: Math.round(paidBillsTotal),
    unpaidBillCount,
    daysElapsed,
    daysRemaining,
    avgDailySpend,
    projectedMonthExpense,
    noSpendDays,
    overBudgetDays,
  };
}

export interface GoalPaceItem {
  id: string;
  title: string;
  currency: Currency;
  remainingDisplay: number;
  monthsLeft: number;
  monthlyNeededDisplay: number;
  targetDate: string;
}

export interface CategorySpendInsight {
  category: string;
  bucket: 'needs' | 'wants';
  amount: number;
  sharePct: number;
  potentialSaveMonthly: number;
}

export interface CumulativePacePoint {
  day: number;
  label: string;
  actualCumulative: number | null;
  paceCumulative: number;
  dailySpend: number;
}

export interface TuitionReserveSummary {
  plan: TuitionPlan;
  totalDisplay: number;
  savedDisplay: number;
  remainingDisplay: number;
  monthsLeft: number;
  weeksLeft: number;
  monthlyReserveDisplay: number;
  weeklyReserveDisplay: number;
  progressPct: number;
  isDueThisMonth: boolean;
  isOverdue: boolean;
}

export function loadTuitionPlan(): TuitionPlan {
  try {
    const raw = window.localStorage.getItem('bl_student_tuition_plan_v1');
    if (!raw) return DEFAULT_TUITION_PLAN;
    const parsed = JSON.parse(raw) as Partial<TuitionPlan>;
    return {
      label: typeof parsed.label === 'string' && parsed.label.trim() ? parsed.label.trim().slice(0, 60) : DEFAULT_TUITION_PLAN.label,
      amount: Number.isFinite(parsed.amount) && Number(parsed.amount) >= 0 ? Number(parsed.amount) : DEFAULT_TUITION_PLAN.amount,
      currency: parsed.currency === 'PHP' ? 'PHP' : 'NTD',
      dueDate: typeof parsed.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.dueDate) ? parsed.dueDate : DEFAULT_TUITION_PLAN.dueDate,
      savedAmount: Number.isFinite(parsed.savedAmount) && Number(parsed.savedAmount) >= 0 ? Number(parsed.savedAmount) : 0,
      includeInSafeDaily: typeof parsed.includeInSafeDaily === 'boolean' ? parsed.includeInSafeDaily : true,
    };
  } catch {
    return DEFAULT_TUITION_PLAN;
  }
}

export function saveTuitionPlan(plan: TuitionPlan): void {
  try {
    window.localStorage.setItem('bl_student_tuition_plan_v1', JSON.stringify(plan));
  } catch {
    // Ignore storage quota errors
  }
}

export function computeStudentTuitionReserve(params: {
  plan: TuitionPlan;
  month: string;
  targetCurrency: Currency;
  exchangeRate: number;
  todayStr?: string;
}): TuitionReserveSummary {
  const { plan, month, targetCurrency, exchangeRate } = params;
  const totalDisplay = Math.round(
    convertAmount(Math.max(0, plan.amount), plan.currency, targetCurrency, exchangeRate)
  );
  const savedDisplay = Math.round(
    convertAmount(Math.max(0, plan.savedAmount), plan.currency, targetCurrency, exchangeRate)
  );
  const remainingDisplay = Math.max(0, totalDisplay - savedDisplay);
  const progressPct =
    totalDisplay > 0 ? Math.min(100, Math.round((savedDisplay / totalDisplay) * 100)) : 0;

  const monthsLeft = monthsBetweenMonthAndDate(month, plan.dueDate);
  const nowRef = params.todayStr ? new Date(`${params.todayStr}T00:00:00`) : new Date();
  const dueRef = new Date(`${plan.dueDate}T00:00:00`);
  const diffDays = Number.isNaN(dueRef.getTime())
    ? monthsLeft * 30
    : Math.ceil((dueRef.getTime() - nowRef.getTime()) / (1000 * 60 * 60 * 24));
  const weeksLeft = Math.max(1, Math.ceil(Math.max(1, diffDays) / 7));

  const monthlyReserveDisplay =
    remainingDisplay > 0 ? Math.ceil(remainingDisplay / Math.max(1, monthsLeft)) : 0;
  const weeklyReserveDisplay =
    remainingDisplay > 0 ? Math.ceil(remainingDisplay / weeksLeft) : 0;

  const isDueThisMonth = Boolean(plan.dueDate && plan.dueDate.startsWith(month));
  const isOverdue = Boolean(plan.dueDate && diffDays < 0 && remainingDisplay > 0);

  return {
    plan,
    totalDisplay,
    savedDisplay,
    remainingDisplay,
    monthsLeft,
    weeksLeft,
    monthlyReserveDisplay,
    weeklyReserveDisplay,
    progressPct,
    isDueThisMonth,
    isOverdue,
  };
}

export interface BudgetAnalyticsResult {
  mode: BudgetProfileMode;
  basis: 'income' | 'budget';
  basisAmount: number;
  currency: Currency;
  rule: BudgetRulePreset;
  studentRule: StudentBudgetRulePreset;
  recommendedTuition: number;
  actualTuition: number;
  recommendedNeeds: number;
  actualNeeds: number;
  recommendedWants: number;
  actualWants: number;
  recommendedSavings: number;
  actualSavings: number;
  savingsGap: number; // positive means saved more than target, negative means behind target
  actualSavingsRatePct: number;
  tuitionReserve: TuitionReserveSummary | null;
  safeDailySpend: number;
  remainingBudgetAfterBills: number;
  budgetUsedPct: number;
  projectedMonthSavings: number;
  totalGoalsMonthlyNeeded: number;
  goalPaces: GoalPaceItem[];
  topCategories: CategorySpendInsight[];
  paceSeries: CumulativePacePoint[];
  recommendations: string[];
}

function monthsBetweenMonthAndDate(monthYm: string, targetDate: string): number {
  const [y1, m1] = monthYm.split('-').map(Number);
  const [y2, m2] = targetDate.split('-').map(Number);
  if (!y1 || !m1 || !y2 || !m2) return 1;
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1));
}

export function computeBudgetAnalytics(params: {
  calendar: MonthlyBudgetCalendarData;
  goals: SavingsGoal[];
  exchangeRate: number;
  scope: CalendarScope;
  ruleId: BudgetRuleId;
  mode?: BudgetProfileMode;
  studentRuleId?: StudentBudgetRuleId;
  tuitionPlan?: TuitionPlan | null;
}): BudgetAnalyticsResult {
  const {
    calendar,
    goals,
    exchangeRate,
    scope,
    ruleId,
    mode = 'standard',
    studentRuleId = 'tuition-focus',
    tuitionPlan = null,
  } = params;
  const currency = calendar.displayCurrency;
  const rule =
    BUDGET_RULE_PRESETS.find((r) => r.id === ruleId) ?? BUDGET_RULE_PRESETS[0];
  const studentRule =
    STUDENT_RULE_PRESETS.find((r) => r.id === studentRuleId) ?? STUDENT_RULE_PRESETS[0];

  const effectiveInflow =
    scope === 'PHP'
      ? calendar.totalIncome + calendar.totalRemittedIn
      : calendar.totalIncome;

  const basis: 'income' | 'budget' = effectiveInflow > 0 ? 'income' : 'budget';
  const basisAmount =
    basis === 'income'
      ? effectiveInflow
      : Math.max(calendar.monthlyBudget, calendar.totalExpense);

  const categoryTotals = new Map<string, number>();
  let actualTuition = 0;
  let actualNeeds = 0;
  let actualWants = 0;

  for (const cell of calendar.cells) {
    for (const tx of cell.transactions) {
      if (tx.type !== 'expense') continue;
      const amt = convertAmount(tx.amount, tx.currency, currency, exchangeRate);
      if (mode === 'student') {
        const sBucket = classifyStudentExpenseBucket(tx.category);
        if (sBucket === 'tuition') actualTuition += amt;
        else if (sBucket === 'needs') actualNeeds += amt;
        else actualWants += amt;
      } else {
        const bucket = classifyExpenseBucket(tx.category);
        if (bucket === 'needs') actualNeeds += amt;
        else actualWants += amt;
      }
      const cat = tx.category || 'Other';
      categoryTotals.set(cat, (categoryTotals.get(cat) ?? 0) + amt);
    }
  }

  actualTuition = Math.round(actualTuition);
  actualNeeds = Math.round(actualNeeds);
  actualWants = Math.round(actualWants);

  const tuitionReserve =
    mode === 'student' && tuitionPlan
      ? computeStudentTuitionReserve({
          plan: tuitionPlan,
          month: calendar.month,
          targetCurrency: currency,
          exchangeRate,
          todayStr: calendar.todayStr,
        })
      : null;

  const recommendedTuition =
    mode === 'student'
      ? tuitionReserve && tuitionReserve.monthlyReserveDisplay > 0
        ? tuitionReserve.monthlyReserveDisplay
        : Math.round((basisAmount * studentRule.tuitionPct) / 100)
      : 0;
  const recommendedNeeds = Math.round(
    (basisAmount * (mode === 'student' ? studentRule.needsPct : rule.needsPct)) / 100
  );
  const recommendedWants = Math.round(
    (basisAmount * (mode === 'student' ? studentRule.wantsPct : rule.wantsPct)) / 100
  );
  const recommendedSavings = Math.round(
    (basisAmount * (mode === 'student' ? studentRule.savingsPct : rule.savingsPct)) / 100
  );

  const actualSavings = Math.max(0, Math.round(basisAmount - calendar.totalExpense));
  const savingsGap = actualSavings - recommendedSavings;
  const actualSavingsRatePct =
    basisAmount > 0
      ? Math.max(0, Math.round(((basisAmount - calendar.totalExpense) / basisAmount) * 100))
      : 0;

  const tuitionDeduction =
    mode === 'student' && tuitionReserve && tuitionPlan?.includeInSafeDaily
      ? tuitionReserve.monthlyReserveDisplay
      : 0;

  const remainingBudgetRaw = calendar.monthlyBudget - calendar.totalExpense;
  const remainingBudgetAfterBills = Math.round(
    remainingBudgetRaw - calendar.upcomingBillsTotal - tuitionDeduction
  );
  const safeDaysDivisor = Math.max(1, calendar.daysRemaining || calendar.daysInMonth);
  const safeDailySpend =
    calendar.monthlyBudget > 0
      ? Math.max(0, Math.round(remainingBudgetAfterBills / safeDaysDivisor))
      : Math.max(
          0,
          Math.round(
            (basisAmount -
              calendar.totalExpense -
              calendar.upcomingBillsTotal -
              tuitionDeduction) /
              safeDaysDivisor
          )
        );

  const budgetUsedPct =
    calendar.monthlyBudget > 0
      ? Math.round((calendar.totalExpense / calendar.monthlyBudget) * 100)
      : 0;

  const projectedMonthSavings = Math.round(
    basisAmount - calendar.projectedMonthExpense
  );

  // Goal-driven monthly savings target
  const goalPaces: GoalPaceItem[] = [];
  let totalGoalsMonthlyNeeded = 0;
  for (const goal of goals) {
    if (scope !== 'ALL' && goal.currency !== scope) continue;
    const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);
    if (remaining <= 0) continue;
    const remainingDisplay = Math.round(
      convertAmount(remaining, goal.currency, currency, exchangeRate)
    );
    const monthsLeft = monthsBetweenMonthAndDate(calendar.month, goal.targetDate);
    const monthlyNeededDisplay = Math.ceil(remainingDisplay / monthsLeft);
    totalGoalsMonthlyNeeded += monthlyNeededDisplay;
    goalPaces.push({
      id: goal.id,
      title: goal.title,
      currency: goal.currency,
      remainingDisplay,
      monthsLeft,
      monthlyNeededDisplay,
      targetDate: goal.targetDate,
    });
  }
  goalPaces.sort((a, b) => b.monthlyNeededDisplay - a.monthlyNeededDisplay);

  // Category insights
  const topCategories: CategorySpendInsight[] = Array.from(categoryTotals.entries())
    .map(([category, amount]) => {
      const rounded = Math.round(amount);
      const bucket = classifyExpenseBucket(category);
      const sharePct =
        calendar.totalExpense > 0
          ? Math.round((rounded / calendar.totalExpense) * 100)
          : 0;
      const potentialSaveMonthly =
        bucket === 'wants' ? Math.round(rounded * 0.15) : Math.round(rounded * 0.05);
      return {
        category,
        bucket,
        amount: rounded,
        sharePct,
        potentialSaveMonthly,
      };
    })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  // Cumulative pace series for Recharts
  const paceSeries: CumulativePacePoint[] = [];
  let running = 0;
  const paceTarget =
    calendar.monthlyBudget > 0 ? calendar.monthlyBudget : recommendedNeeds + recommendedWants + recommendedTuition;
  for (const cell of calendar.cells) {
    running += cell.expense;
    const showActual = cell.day <= calendar.daysElapsed || calendar.daysElapsed === calendar.daysInMonth;
    paceSeries.push({
      day: cell.day,
      label: String(cell.day),
      actualCumulative: showActual ? Math.round(running) : null,
      paceCumulative: Math.round((paceTarget / Math.max(1, calendar.daysInMonth)) * cell.day),
      dailySpend: cell.expense,
    });
  }

  // Plain-English actionable suggestions
  const recommendations: string[] = [];
  const fmt = (n: number) => `${currency === 'NTD' ? 'NT$' : '₱'}${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

  if (mode === 'student' && tuitionReserve && tuitionReserve.remainingDisplay > 0) {
    recommendations.push(
      `Set aside ${fmt(tuitionReserve.monthlyReserveDisplay)}/mo (~${fmt(tuitionReserve.weeklyReserveDisplay)}/week) so your ${tuitionReserve.plan.label} (${fmt(tuitionReserve.remainingDisplay)} left) is ready by ${tuitionReserve.plan.dueDate}.`
    );
  }

  if (calendar.monthlyBudget > 0) {
    if (remainingBudgetAfterBills < 0) {
      recommendations.push(
        `Your spending plus ${fmt(calendar.upcomingBillsTotal)} in upcoming bills${tuitionDeduction > 0 ? ` and ${fmt(tuitionDeduction)} tuition reserve` : ''} exceeds your budget by ${fmt(remainingBudgetAfterBills)}. Pause non-essential buys.`
      );
    } else if (calendar.daysRemaining > 0) {
      recommendations.push(
        `Keep daily spending under ${fmt(safeDailySpend)} for the next ${calendar.daysRemaining} day${calendar.daysRemaining === 1 ? '' : 's'} to stay on budget${tuitionDeduction > 0 ? ' with tuition covered' : ' after upcoming bills'}.`
      );
    }
  }

  const activeRuleLabel = mode === 'student' ? studentRule.label : rule.label;
  const activeSavePct = mode === 'student' ? studentRule.savingsPct : rule.savingsPct;

  if (savingsGap >= 0 && basisAmount > 0) {
    recommendations.push(
      `You are ahead of your ${activeRuleLabel} savings target (${fmt(recommendedSavings)}) by ${fmt(savingsGap)}.${mode === 'student' ? ' Put the extra toward tuition or an emergency fund.' : ' Consider routing extra funds into a goal.'}`
    );
  } else if (basisAmount > 0) {
    recommendations.push(
      `To reach your ${activeSavePct}% savings target of ${fmt(recommendedSavings)}, try trimming ${fmt(Math.abs(savingsGap))} from flexible expenses.`
    );
  }

  const topWant = topCategories.find((c) => c.bucket === 'wants' && c.potentialSaveMonthly > 0);
  if (topWant) {
    recommendations.push(
      `${topWant.category} is ${topWant.sharePct}% of spending — cutting it by 15% frees up ~${fmt(topWant.potentialSaveMonthly)}/month.`
    );
  }

  if (totalGoalsMonthlyNeeded > recommendedSavings && totalGoalsMonthlyNeeded > 0) {
    recommendations.push(
      `Your active savings goals need ${fmt(totalGoalsMonthlyNeeded)}/mo — above your ${fmt(recommendedSavings)} ${activeRuleLabel} target.`
    );
  }

  return {
    mode,
    basis,
    basisAmount: Math.round(basisAmount),
    currency,
    rule,
    studentRule,
    recommendedTuition,
    actualTuition,
    recommendedNeeds,
    actualNeeds,
    recommendedWants,
    actualWants,
    recommendedSavings,
    actualSavings,
    savingsGap,
    actualSavingsRatePct,
    tuitionReserve,
    safeDailySpend,
    remainingBudgetAfterBills,
    budgetUsedPct,
    projectedMonthSavings,
    totalGoalsMonthlyNeeded: Math.round(totalGoalsMonthlyNeeded),
    goalPaces,
    topCategories,
    paceSeries,
    recommendations,
  };
}
