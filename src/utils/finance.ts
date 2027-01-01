import type {
  AppState,
  CompoundingFrequency,
  Currency,
  GoalDeposit,
  SavingsGoal,
  Transaction,
} from '../types';

export function ntdToPhp(ntd: number, rate: number): number {
  return Number((ntd * rate).toFixed(2));
}

export function phpToNtd(php: number, rate: number): number {
  if (rate <= 0) return 0;
  return Number((php / rate).toFixed(2));
}

export function formatCurrency(amount: number, currency: Currency, decimals = 0): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safe));
  const prefix = currency === 'NTD' ? 'NT$' : '₱';
  return safe < 0 ? `-${prefix}${formatted}` : `${prefix}${formatted}`;
}

export function formatMonthLabel(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return ym;
  const date = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' }).format(date);
}

export function getLocalTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentMonthKey(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function getAvailableMonths(
  transactions: Transaction[],
  activeMonth: string,
  now: Date = new Date()
): string[] {
  const set = new Set<string>([activeMonth, getCurrentMonthKey(now)]);
  for (const tx of transactions) {
    if (tx.date && tx.date.length >= 7) {
      set.add(tx.date.slice(0, 7));
    }
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export interface MonthlyMetrics {
  ntdIncome: number;
  ntdExpense: number;
  ntdRemitted: number;
  ntdNet: number;
  ntdBudgetUsedPct: number;
  phpIncome: number;
  phpExpense: number;
  phpRemittedIn: number;
  phpNet: number;
  phpBudgetUsedPct: number;
  totalNtdBalance: number;
  totalPhpVaultBalance: number;
  combinedNetWorthPhp: number;
  combinedNetWorthNtd: number;
  savingsRatePct: number;
}

export function computeMonthlyMetrics(state: AppState): MonthlyMetrics {
  const { activeMonth, transactions, budgets, fx } = state;
  const rate = fx.rate > 0 ? fx.rate : 1.82;

  let ntdIncome = 0;
  let ntdExpense = 0;
  let ntdRemitted = 0;
  let phpIncome = 0;
  let phpExpense = 0;
  let phpRemittedIn = 0;

  // Running cumulative balances across all history
  let totalNtdBalance = budgets.openingNtdBalance;
  let totalPhpVaultBalance = budgets.openingPhpVaultBalance;

  for (const tx of transactions) {
    const inMonth = tx.date.startsWith(activeMonth);
    const amt = Number(tx.amount) || 0;

    if (tx.type === 'income') {
      if (tx.currency === 'NTD') {
        totalNtdBalance += amt;
        if (inMonth) ntdIncome += amt;
      } else {
        totalPhpVaultBalance += amt;
        if (inMonth) phpIncome += amt;
      }
    } else if (tx.type === 'expense') {
      if (tx.currency === 'NTD') {
        totalNtdBalance -= amt;
        if (inMonth) ntdExpense += amt;
      } else {
        totalPhpVaultBalance -= amt;
        if (inMonth) phpExpense += amt;
      }
    } else if (tx.type === 'remittance') {
      // Outflow from Taiwan NTD, inflow into Philippines PHP vault
      if (tx.currency === 'NTD') {
        const creditedPhp =
          typeof tx.convertedPhpAmount === 'number' && tx.convertedPhpAmount > 0
            ? tx.convertedPhpAmount
            : ntdToPhp(amt, tx.lockedRate || rate);
        totalNtdBalance -= amt;
        totalPhpVaultBalance += creditedPhp;
        if (inMonth) {
          ntdRemitted += amt;
          phpRemittedIn += creditedPhp;
        }
      } else {
        // Rare reverse transfer PHP -> NTD
        totalPhpVaultBalance -= amt;
        totalNtdBalance += phpToNtd(amt, tx.lockedRate || rate);
        if (inMonth) {
          phpExpense += amt;
        }
      }
    }
  }

  const ntdNet = ntdIncome - ntdExpense - ntdRemitted;
  const phpNet = phpIncome + phpRemittedIn - phpExpense;

  const ntdBudgetUsedPct =
    budgets.ntdMonthlyBudget > 0 ? Math.round((ntdExpense / budgets.ntdMonthlyBudget) * 100) : 0;
  const phpBudgetUsedPct =
    budgets.phpMonthlyBudget > 0 ? Math.round((phpExpense / budgets.phpMonthlyBudget) * 100) : 0;

  const combinedNetWorthPhp = Math.round(totalPhpVaultBalance + ntdToPhp(totalNtdBalance, rate));
  const combinedNetWorthNtd = Math.round(totalNtdBalance + phpToNtd(totalPhpVaultBalance, rate));

  const totalMonthIncomePhp = ntdToPhp(ntdIncome, rate) + phpIncome;
  const totalMonthExpensePhp = ntdToPhp(ntdExpense, rate) + phpExpense;
  const savingsRatePct =
    totalMonthIncomePhp > 0
      ? Math.max(0, Math.round(((totalMonthIncomePhp - totalMonthExpensePhp) / totalMonthIncomePhp) * 100))
      : 0;

  return {
    ntdIncome,
    ntdExpense,
    ntdRemitted,
    ntdNet,
    ntdBudgetUsedPct,
    phpIncome,
    phpExpense,
    phpRemittedIn,
    phpNet,
    phpBudgetUsedPct,
    totalNtdBalance,
    totalPhpVaultBalance,
    combinedNetWorthPhp,
    combinedNetWorthNtd,
    savingsRatePct,
  };
}

export interface MonthlyTrendPoint {
  month: string;
  label: string;
  ntdIncome: number;
  ntdExpense: number;
  ntdRemitted: number;
  phpInflow: number;
  phpExpense: number;
}

export function computeCashFlowTrend(transactions: Transaction[], rate: number): MonthlyTrendPoint[] {
  const byMonth = new Map<string, MonthlyTrendPoint>();

  for (const tx of transactions) {
    const ym = tx.date.slice(0, 7);
    if (!byMonth.has(ym)) {
      byMonth.set(ym, {
        month: ym,
        label: formatMonthLabel(ym),
        ntdIncome: 0,
        ntdExpense: 0,
        ntdRemitted: 0,
        phpInflow: 0,
        phpExpense: 0,
      });
    }
    const bucket = byMonth.get(ym)!;
    if (tx.type === 'income') {
      if (tx.currency === 'NTD') bucket.ntdIncome += tx.amount;
      else bucket.phpInflow += tx.amount;
    } else if (tx.type === 'expense') {
      if (tx.currency === 'NTD') bucket.ntdExpense += tx.amount;
      else bucket.phpExpense += tx.amount;
    } else if (tx.type === 'remittance' && tx.currency === 'NTD') {
      bucket.ntdRemitted += tx.amount;
      bucket.phpInflow += tx.convertedPhpAmount ?? ntdToPhp(tx.amount, tx.lockedRate || rate);
    }
  }

  return Array.from(byMonth.values())
    .sort((a, b) => a.month.localeCompare(b.month))
    .slice(-6);
}

export interface CategoryBreakdownItem {
  category: string;
  ntdAmount: number;
  phpAmount: number;
  combinedPhp: number;
  sharePct: number;
}

export function computeCategoryBreakdown(
  transactions: Transaction[],
  activeMonth: string,
  rate: number,
  currencyFilter: 'ALL' | Currency = 'ALL'
): CategoryBreakdownItem[] {
  const map = new Map<string, { ntd: number; php: number }>();

  for (const tx of transactions) {
    if (!tx.date.startsWith(activeMonth)) continue;
    if (tx.type !== 'expense') continue;
    if (currencyFilter !== 'ALL' && tx.currency !== currencyFilter) continue;

    const current = map.get(tx.category) ?? { ntd: 0, php: 0 };
    if (tx.currency === 'NTD') current.ntd += tx.amount;
    else current.php += tx.amount;
    map.set(tx.category, current);
  }

  const items: CategoryBreakdownItem[] = [];
  let grandTotalPhp = 0;

  for (const [category, vals] of map.entries()) {
    const combinedPhp = vals.php + ntdToPhp(vals.ntd, rate);
    grandTotalPhp += combinedPhp;
    items.push({
      category,
      ntdAmount: vals.ntd,
      phpAmount: vals.php,
      combinedPhp,
      sharePct: 0,
    });
  }

  return items
    .map((item) => ({
      ...item,
      sharePct: grandTotalPhp > 0 ? Math.round((item.combinedPhp / grandTotalPhp) * 100) : 0,
    }))
    .sort((a, b) => b.combinedPhp - a.combinedPhp);
}

export interface BankYieldInput {
  principal: number;
  monthlyContribution: number;
  apyPct: number;
  years: number;
  compounding: CompoundingFrequency;
  withholdingTaxPct: number;
}

export interface BankYieldYearRow {
  year: number;
  totalDeposited: number;
  grossInterest: number;
  taxPaid: number;
  netInterest: number;
  endingBalance: number;
}

export interface BankYieldResult {
  finalBalance: number;
  totalDeposited: number;
  totalGrossInterest: number;
  totalTaxPaid: number;
  totalNetInterest: number;
  monthlyNetInterestAtEnd: number;
  effectiveNetApyPct: number;
  schedule: BankYieldYearRow[];
}

export function calculateBankYield(input: BankYieldInput): BankYieldResult {
  const principal = Math.max(0, Number(input.principal) || 0);
  const monthlyAdd = Math.max(0, Number(input.monthlyContribution) || 0);
  const annualRate = Math.max(0, Number(input.apyPct) || 0) / 100;
  const taxRate = Math.min(100, Math.max(0, Number(input.withholdingTaxPct) || 0)) / 100;
  const years = Math.min(30, Math.max(1, Math.round(Number(input.years) || 1)));

  let balance = principal;
  let totalDeposited = principal;
  let totalGrossInterest = 0;
  let totalTaxPaid = 0;
  const schedule: BankYieldYearRow[] = [];

  for (let yr = 1; yr <= years; yr++) {
    let yearGross = 0;
    let yearTax = 0;
    let quarterAccrual = 0;
    let annualAccrual = 0;

    for (let m = 1; m <= 12; m++) {
      if (monthlyAdd > 0) {
        balance += monthlyAdd;
        totalDeposited += monthlyAdd;
      }

      if (input.compounding === 'daily') {
        // Approximate 30.4167 days per month with daily compounding net of withholding tax
        const dailyGrossRate = annualRate / 365;
        const daysInMonth = 365 / 12;
        const grossFactor = Math.pow(1 + dailyGrossRate * (1 - taxRate), daysInMonth) - 1;
        const netInt = balance * grossFactor;
        const grossInt = taxRate < 1 ? netInt / (1 - taxRate) : 0;
        const tax = grossInt - netInt;
        balance += netInt;
        yearGross += grossInt;
        yearTax += tax;
      } else if (input.compounding === 'monthly') {
        const grossInt = balance * (annualRate / 12);
        const tax = grossInt * taxRate;
        const netInt = grossInt - tax;
        balance += netInt;
        yearGross += grossInt;
        yearTax += tax;
      } else if (input.compounding === 'quarterly') {
        quarterAccrual += balance * (annualRate / 12);
        if (m % 3 === 0) {
          const tax = quarterAccrual * taxRate;
          const netInt = quarterAccrual - tax;
          balance += netInt;
          yearGross += quarterAccrual;
          yearTax += tax;
          quarterAccrual = 0;
        }
      } else {
        // annually (e.g. Pag-IBIG MP2 annual dividend)
        annualAccrual += balance * (annualRate / 12);
        if (m === 12) {
          const tax = annualAccrual * taxRate;
          const netInt = annualAccrual - tax;
          balance += netInt;
          yearGross += annualAccrual;
          yearTax += tax;
          annualAccrual = 0;
        }
      }
    }

    totalGrossInterest += yearGross;
    totalTaxPaid += yearTax;

    schedule.push({
      year: yr,
      totalDeposited: Math.round(totalDeposited),
      grossInterest: Math.round(totalGrossInterest),
      taxPaid: Math.round(totalTaxPaid),
      netInterest: Math.round(totalGrossInterest - totalTaxPaid),
      endingBalance: Math.round(balance),
    });
  }

  const effectiveNetApyPct = Number((input.apyPct * (1 - taxRate)).toFixed(3));
  const monthlyNetInterestAtEnd = Math.round((balance * (annualRate * (1 - taxRate))) / 12);

  return {
    finalBalance: Math.round(balance),
    totalDeposited: Math.round(totalDeposited),
    totalGrossInterest: Math.round(totalGrossInterest),
    totalTaxPaid: Math.round(totalTaxPaid),
    totalNetInterest: Math.round(totalGrossInterest - totalTaxPaid),
    monthlyNetInterestAtEnd,
    effectiveNetApyPct,
    schedule,
  };
}

export function validateBackupPayload(raw: unknown): { ok: true; state: AppState } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Backup file must contain a valid JSON object.' };
  }
  const obj = raw as Partial<AppState>;
  if (!Array.isArray(obj.transactions)) {
    return { ok: false, error: 'Missing or invalid "transactions" array in backup.' };
  }
  if (!Array.isArray(obj.tasks) || !Array.isArray(obj.goals)) {
    return { ok: false, error: 'Missing "tasks" or "goals" collections in backup.' };
  }
  if (!obj.budgets || typeof obj.budgets.ntdMonthlyBudget !== 'number') {
    return { ok: false, error: 'Missing budget configuration in backup.' };
  }
  if (!obj.fx || typeof obj.fx.rate !== 'number' || obj.fx.rate <= 0) {
    return { ok: false, error: 'Missing valid exchange rate in backup.' };
  }
  return { ok: true, state: obj as AppState };
}

export function transactionsToCsv(transactions: Transaction[]): string {
  const header = ['Date', 'Type', 'Title', 'Category', 'Currency', 'Amount', 'Converted PHP', 'Note'];
  const escape = (val: string | number | undefined) => {
    const str = val === undefined ? '' : String(val);
    return `"${str.replace(/"/g, '""')}"`;
  };
  const rows = transactions.map((tx) =>
    [
      tx.date,
      tx.type,
      tx.title,
      tx.category,
      tx.currency,
      tx.amount,
      tx.convertedPhpAmount ?? '',
      tx.note ?? '',
    ]
      .map(escape)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

export const GOAL_WITHDRAW_PREFIX = '[Withdraw]';

export function isGoalWithdrawalNote(note?: string): boolean {
  if (!note) return false;
  return note.trimStart().startsWith(GOAL_WITHDRAW_PREFIX);
}

export function buildGoalWithdrawalNote(note?: string): string {
  const trimmed = (note ?? '').trim();
  if (!trimmed) return `${GOAL_WITHDRAW_PREFIX} Spent from goal`;
  return isGoalWithdrawalNote(trimmed) ? trimmed : `${GOAL_WITHDRAW_PREFIX} ${trimmed}`;
}

export function formatGoalEntryNote(note?: string): string {
  const trimmed = (note ?? '').trim();
  if (!trimmed) return 'Deposit added';
  if (isGoalWithdrawalNote(trimmed)) {
    const stripped = trimmed.slice(GOAL_WITHDRAW_PREFIX.length).trim();
    return stripped || 'Withdrawn';
  }
  return trimmed;
}

export function getGoalEntrySignedAmount(deposit: Pick<GoalDeposit, 'amount' | 'note'>): number {
  const abs = Math.abs(Number(deposit.amount) || 0);
  return isGoalWithdrawalNote(deposit.note) ? -abs : abs;
}

export function getSortedGoalDeposits(goal: SavingsGoal): GoalDeposit[] {
  const list = Array.isArray(goal.depositHistory) ? [...goal.depositHistory] : [];
  return list.sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return b.id.localeCompare(a.id);
  });
}

export function getLastGoalDeposit(goal: SavingsGoal): GoalDeposit | null {
  const sorted = getSortedGoalDeposits(goal);
  return sorted.length > 0 ? sorted[0] : null;
}

/**
 * Returns a completely clean starting workspace for a newly created user account:
 * zero balances, zero budget plans, zero transactions, zero tasks, and zero goals.
 */
export function createEmptyAppState(now: Date = new Date()): AppState {
  return {
    version: 2,
    activeMonth: getCurrentMonthKey(now),
    theme: 'dark',
    fx: {
      rate: 1.82,
      updatedAt: now.toISOString(),
      source: 'fallback',
    },
    budgets: {
      ntdMonthlyBudget: 0,
      phpMonthlyBudget: 0,
      monthlyRemittanceTargetNtd: 0,
      openingPhpVaultBalance: 0,
      openingNtdBalance: 0,
    },
    transactions: [],
    tasks: [],
    goals: [],
    targetRemittanceRate: 1.85,
    assistantName: 'Devey',
    assistantAutoSpeak: true,
    journalEntries: [],
    personalTodos: [],
    plannerItems: [],
  };
}

