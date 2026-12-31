import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  History,
  Search,
  Sheet,
} from 'lucide-react';
import type { AppState, Currency, Transaction, TransactionType } from '../types';
import {
  formatCurrency,
  formatMonthLabel,
  ntdToPhp,
  phpToNtd,
} from '../utils/finance';
import {
  exportBankStatementPdf,
  exportExcelWorkbook,
  exportGoogleSheetsCsv,
} from '../utils/statementExport';
import { CategoryIconBadge, CurrencyFlagBadge } from './Logos';

interface BudgetHistoryViewProps {
  state: AppState;
  accountHolderName?: string;
  onOpenMonthInLedger: (ym: string) => void;
  onToast?: (message: string) => void;
}

interface MonthArchiveSummary {
  ym: string;
  label: string;
  isCurrent: boolean;
  txCount: number;
  transactions: Transaction[];
  ntdIncome: number;
  ntdExpense: number;
  ntdRemitted: number;
  phpIncome: number;
  phpExpense: number;
  phpRemittedIn: number;
  combinedIncomePhp: number;
  combinedExpensePhp: number;
  combinedNetPhp: number;
  savingsRatePct: number;
  ntdBudgetUsedPct: number;
  phpBudgetUsedPct: number;
  topCategories: Array<{ name: string; amountPhp: number }>;
}

function getCurrentCalendarMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export const BudgetHistoryView: React.FC<BudgetHistoryViewProps> = ({
  state,
  accountHolderName,
  onOpenMonthInLedger,
  onToast,
}) => {
  const [displayCurrency, setDisplayCurrency] = useState<Currency>('PHP');
  const [includeCurrent, setIncludeCurrent] = useState(false);
  const [expandedMonth, setExpandedMonth] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');

  const rate = state.fx.rate > 0 ? state.fx.rate : 1.82;
  const currentCalendarYm = useMemo(() => getCurrentCalendarMonth(), []);

  const allMonthlyArchives = useMemo<MonthArchiveSummary[]>(() => {
    const byMonth = new Map<string, Transaction[]>();
    for (const tx of state.transactions) {
      if (!tx.date || tx.date.length < 7) continue;
      const ym = tx.date.slice(0, 7);
      const list = byMonth.get(ym);
      if (list) list.push(tx);
      else byMonth.set(ym, [tx]);
    }

    const months = Array.from(byMonth.keys()).sort((a, b) => b.localeCompare(a));
    return months.map((ym) => {
      const txs = (byMonth.get(ym) || []).slice().sort((a, b) => b.date.localeCompare(a.date));
      let ntdIncome = 0;
      let ntdExpense = 0;
      let ntdRemitted = 0;
      let phpIncome = 0;
      let phpExpense = 0;
      let phpRemittedIn = 0;
      const catPhp = new Map<string, number>();

      for (const tx of txs) {
        const amt = Number(tx.amount) || 0;
        const txRate = tx.lockedRate && tx.lockedRate > 0 ? tx.lockedRate : rate;
        if (tx.type === 'income') {
          if (tx.currency === 'NTD') ntdIncome += amt;
          else phpIncome += amt;
        } else if (tx.type === 'expense') {
          if (tx.currency === 'NTD') {
            ntdExpense += amt;
            catPhp.set(tx.category, (catPhp.get(tx.category) || 0) + ntdToPhp(amt, txRate));
          } else {
            phpExpense += amt;
            catPhp.set(tx.category, (catPhp.get(tx.category) || 0) + amt);
          }
        } else if (tx.type === 'remittance') {
          if (tx.currency === 'NTD') {
            ntdRemitted += amt;
            phpRemittedIn += tx.convertedPhpAmount ?? ntdToPhp(amt, txRate);
          } else {
            phpExpense += amt;
          }
        }
      }

      const combinedIncomePhp = ntdToPhp(ntdIncome, rate) + phpIncome;
      const combinedExpensePhp = ntdToPhp(ntdExpense, rate) + phpExpense;
      const combinedNetPhp = combinedIncomePhp - combinedExpensePhp;
      const savingsRatePct =
        combinedIncomePhp > 0
          ? Math.round(((combinedIncomePhp - combinedExpensePhp) / combinedIncomePhp) * 100)
          : 0;

      const topCategories = Array.from(catPhp.entries())
        .map(([name, amountPhp]) => ({ name, amountPhp }))
        .sort((a, b) => b.amountPhp - a.amountPhp)
        .slice(0, 3);

      return {
        ym,
        label: formatMonthLabel(ym),
        isCurrent: ym === currentCalendarYm,
        txCount: txs.length,
        transactions: txs,
        ntdIncome,
        ntdExpense,
        ntdRemitted,
        phpIncome,
        phpExpense,
        phpRemittedIn,
        combinedIncomePhp,
        combinedExpensePhp,
        combinedNetPhp,
        savingsRatePct,
        ntdBudgetUsedPct:
          state.budgets.ntdMonthlyBudget > 0
            ? Math.round((ntdExpense / state.budgets.ntdMonthlyBudget) * 100)
            : 0,
        phpBudgetUsedPct:
          state.budgets.phpMonthlyBudget > 0
            ? Math.round((phpExpense / state.budgets.phpMonthlyBudget) * 100)
            : 0,
        topCategories,
      };
    });
  }, [state.transactions, state.budgets, rate, currentCalendarYm]);

  const visibleArchives = useMemo(() => {
    const base = includeCurrent
      ? allMonthlyArchives
      : allMonthlyArchives.filter((m) => m.ym < currentCalendarYm);
    return base;
  }, [allMonthlyArchives, includeCurrent, currentCalendarYm]);

  const priorCount = useMemo(
    () => allMonthlyArchives.filter((m) => m.ym < currentCalendarYm).length,
    [allMonthlyArchives, currentCalendarYm]
  );

  const toDisplay = (phpVal: number) =>
    displayCurrency === 'PHP' ? phpVal : phpToNtd(phpVal, rate);

  const summaryKpis = useMemo(() => {
    if (visibleArchives.length === 0) {
      return { avgSpend: 0, totalRemittedNtd: 0, totalSaved: 0, bestMonth: null as MonthArchiveSummary | null };
    }
    const totalSpendPhp = visibleArchives.reduce((s, m) => s + m.combinedExpensePhp, 0);
    const totalRemittedNtd = visibleArchives.reduce((s, m) => s + m.ntdRemitted, 0);
    const totalSavedPhp = visibleArchives.reduce((s, m) => s + m.combinedNetPhp, 0);
    const bestMonth = visibleArchives
      .slice()
      .sort((a, b) => b.combinedNetPhp - a.combinedNetPhp)[0];
    return {
      avgSpend: toDisplay(totalSpendPhp / visibleArchives.length),
      totalRemittedNtd,
      totalSaved: toDisplay(totalSavedPhp),
      bestMonth,
    };
  }, [visibleArchives, displayCurrency, rate]);

  const chartData = useMemo(() => {
    return visibleArchives
      .slice()
      .reverse()
      .map((m) => ({
        label: m.label,
        income: Math.round(toDisplay(m.combinedIncomePhp)),
        expense: Math.round(toDisplay(m.combinedExpensePhp)),
        remitted: Math.round(
          displayCurrency === 'NTD' ? m.ntdRemitted : ntdToPhp(m.ntdRemitted, rate)
        ),
        savingsRate: m.savingsRatePct,
      }));
  }, [visibleArchives, displayCurrency, rate]);

  const buildExportOptions = (periodLabel: string, txs: Transaction[]) => ({
    transactions: txs,
    periodLabel,
    exchangeRate: rate,
    openingNtdBalance: state.budgets.openingNtdBalance,
    openingPhpVaultBalance: state.budgets.openingPhpVaultBalance,
    accountHolderName,
  });

  const handleExportAllPdf = () => {
    const txs = visibleArchives.flatMap((m) => m.transactions);
    const file = exportBankStatementPdf(
      buildExportOptions(`Archived History (${visibleArchives.length} months)`, txs),
      `budgetledger-statement-history-${new Date().toISOString().slice(0, 10)}`
    );
    onToast?.(`Downloaded bank statement: ${file}`);
  };

  const handleExportAllExcel = () => {
    const txs = visibleArchives.flatMap((m) => m.transactions);
    const file = exportExcelWorkbook(
      buildExportOptions(`Archived History (${visibleArchives.length} months)`, txs),
      `budgetledger-history-${new Date().toISOString().slice(0, 10)}`
    );
    onToast?.(`Downloaded Excel workbook: ${file}`);
  };

  const handleExportAllSheets = () => {
    const txs = visibleArchives.flatMap((m) => m.transactions);
    const file = exportGoogleSheetsCsv(
      buildExportOptions(`Archived History (${visibleArchives.length} months)`, txs),
      `budgetledger-sheets-history-${new Date().toISOString().slice(0, 10)}`
    );
    onToast?.(`Downloaded Google Sheets CSV: ${file}`);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header & Controls */}
      <div className="bl-card rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <History className="w-4 h-4" />
            </span>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-slate-50">
              Previous Month Budget History
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Every previous month&rsquo;s income, expenses, remittances, and budget performance is archived here automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIncludeCurrent((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              includeCurrent
                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-1 ring-sky-500/30'
                : 'bl-card-inset text-slate-600 dark:text-slate-300'
            }`}
          >
            {includeCurrent ? 'Showing current month' : 'Include current month'}
          </button>

          <div className="inline-flex p-0.5 rounded-xl bl-card-inset">
            {(['PHP', 'NTD'] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => setDisplayCurrency(cur)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  displayCurrency === cur
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {cur}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={visibleArchives.length === 0}
            onClick={handleExportAllPdf}
            aria-label="Export all visible history as PDF statement"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer disabled:opacity-40"
          >
            <FileText className="w-3.5 h-3.5 text-rose-500" />
            <span>PDF Statement</span>
          </button>
          <button
            type="button"
            disabled={visibleArchives.length === 0}
            onClick={handleExportAllExcel}
            aria-label="Download all visible history as Excel workbook"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer disabled:opacity-40"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            disabled={visibleArchives.length === 0}
            onClick={handleExportAllSheets}
            aria-label="Download all visible history for Google Sheets"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer disabled:opacity-40"
          >
            <Sheet className="w-3.5 h-3.5 text-sky-500" />
            <span>Google Sheets</span>
          </button>
        </div>
      </div>

      {visibleArchives.length === 0 ? (
        <div className="bl-card rounded-2xl p-8 sm:p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 mx-auto flex items-center justify-center">
            <History className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              No archived months yet
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {priorCount === 0 && allMonthlyArchives.length > 0
                ? 'Your transactions are currently in this month. As soon as next month begins (or when you log an earlier-dated transaction), previous months will automatically appear here.'
                : 'Log expenses, income, or remittances in the Expense Ledger and past months will appear here automatically.'}
            </p>
          </div>
          {allMonthlyArchives.length > 0 && !includeCurrent && (
            <button
              type="button"
              onClick={() => setIncludeCurrent(true)}
              className="bl-accent-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
            >
              <span>Preview current month</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bl-card rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Months archived</p>
              <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-slate-50">
                {visibleArchives.length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {visibleArchives.reduce((s, m) => s + m.txCount, 0)} total entries
              </p>
            </div>
            <div className="bl-card rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Avg monthly spend</p>
              <p className="text-xl sm:text-2xl font-extrabold font-mono-num text-rose-600 dark:text-rose-400">
                {formatCurrency(summaryKpis.avgSpend, displayCurrency)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Est. in {displayCurrency}
              </p>
            </div>
            <div className="bl-card rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total net saved</p>
              <p
                className={`text-xl sm:text-2xl font-extrabold font-mono-num ${
                  summaryKpis.totalSaved >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatCurrency(summaryKpis.totalSaved, displayCurrency)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {summaryKpis.bestMonth
                  ? `Best: ${summaryKpis.bestMonth.label}`
                  : 'Across visible months'}
              </p>
            </div>
            <div className="bl-card rounded-2xl p-4 space-y-1">
              <p className="text-xs text-slate-500 dark:text-slate-400">Total remitted</p>
              <p className="text-xl sm:text-2xl font-extrabold font-mono-num text-sky-600 dark:text-sky-400">
                {formatCurrency(summaryKpis.totalRemittedNtd, 'NTD')}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                ≈ {formatCurrency(ntdToPhp(summaryKpis.totalRemittedNtd, rate), 'PHP')}
              </p>
            </div>
          </div>

          {/* Comparison Charts */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-8 bl-card rounded-2xl p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Monthly Income vs Expense vs Remitted ({displayCurrency})
                </h3>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Income
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                    Expense
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-sky-500" />
                    Remitted
                  </span>
                </div>
              </div>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: '1px solid rgba(148,163,184,0.25)',
                        borderRadius: '10px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="income" name="Income" fill="#10B981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expense" name="Expense" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="remitted" name="Remitted" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="xl:col-span-4 bl-card rounded-2xl p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Savings Rate Trend (%)
              </h3>
              <div className="h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} unit="%" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F172A',
                        border: '1px solid rgba(148,163,184,0.25)',
                        borderRadius: '10px',
                        color: '#F8FAFC',
                        fontSize: '12px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="savingsRate"
                      name="Savings rate %"
                      stroke="#10B981"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#10B981' }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Search & Type Filter for Expanded Month Ledgers */}
          <div className="space-y-3">
            {visibleArchives.map((month) => {
              const isOpen = expandedMonth === month.ym;
              const q = search.trim().toLowerCase();
              const filteredTxs = month.transactions.filter((tx) => {
                if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
                if (
                  q &&
                  !tx.title.toLowerCase().includes(q) &&
                  !tx.category.toLowerCase().includes(q) &&
                  !(tx.note && tx.note.toLowerCase().includes(q))
                ) {
                  return false;
                }
                return true;
              });

              return (
                <article key={month.ym} className="bl-card rounded-2xl overflow-hidden">
                  <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
                          {month.label}
                        </h3>
                        {month.isCurrent && (
                          <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-600 dark:text-sky-300">
                            Current Month
                          </span>
                        )}
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {month.txCount} {month.txCount === 1 ? 'entry' : 'entries'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold font-mono-num">
                          +{formatCurrency(toDisplay(month.combinedIncomePhp), displayCurrency)} in
                        </span>
                        <span className="text-rose-600 dark:text-rose-400 font-semibold font-mono-num">
                          -{formatCurrency(toDisplay(month.combinedExpensePhp), displayCurrency)} spent
                        </span>
                        <span className="text-sky-600 dark:text-sky-400 font-semibold font-mono-num">
                          {formatCurrency(month.ntdRemitted, 'NTD')} remitted
                        </span>
                        <span
                          className={`font-bold font-mono-num ${
                            month.combinedNetPhp >= 0
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          Net {formatCurrency(toDisplay(month.combinedNetPhp), displayCurrency)} ({month.savingsRatePct}%)
                        </span>
                      </div>

                      {/* Mini Budget Cap Bars */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 max-w-lg">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span>TW Cap ({formatCurrency(month.ntdExpense, 'NTD')})</span>
                            <span className="font-mono-num">{month.ntdBudgetUsedPct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                month.ntdBudgetUsedPct > 100
                                  ? 'bg-rose-500'
                                  : month.ntdBudgetUsedPct > 80
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(100, month.ntdBudgetUsedPct)}%` }}
                            />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span>PH Cap ({formatCurrency(month.phpExpense, 'PHP')})</span>
                            <span className="font-mono-num">{month.phpBudgetUsedPct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                month.phpBudgetUsedPct > 100
                                  ? 'bg-rose-500'
                                  : month.phpBudgetUsedPct > 80
                                    ? 'bg-amber-500'
                                    : 'bg-sky-500'
                              }`}
                              style={{ width: `${Math.min(100, month.phpBudgetUsedPct)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const file = exportBankStatementPdf(
                            buildExportOptions(month.label, month.transactions),
                            `budgetledger-statement-${month.ym}`
                          );
                          onToast?.(`Downloaded bank statement: ${file}`);
                        }}
                        aria-label={`Download ${month.label} PDF bank statement`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5 text-rose-500" />
                        <span>PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const file = exportExcelWorkbook(
                            buildExportOptions(month.label, month.transactions),
                            `budgetledger-${month.ym}`
                          );
                          onToast?.(`Downloaded Excel workbook: ${file}`);
                        }}
                        aria-label={`Download ${month.label} Excel workbook`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
                        <span>Excel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const file = exportGoogleSheetsCsv(
                            buildExportOptions(month.label, month.transactions),
                            `budgetledger-sheets-${month.ym}`
                          );
                          onToast?.(`Downloaded Google Sheets CSV: ${file}`);
                        }}
                        aria-label={`Download ${month.label} for Google Sheets`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
                      >
                        <Sheet className="w-3.5 h-3.5 text-sky-500" />
                        <span>Sheets</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenMonthInLedger(month.ym)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-sky-600 dark:text-sky-400 hover:bg-sky-500/10 cursor-pointer"
                      >
                        <span>Open in Ledger</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedMonth(isOpen ? null : month.ym)}
                        className="bl-accent-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
                      >
                        <span>{isOpen ? 'Hide ledger' : 'View ledger'}</span>
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 space-y-3 bg-slate-50/50 dark:bg-slate-950/30">
                      {/* Filters inside expanded archive */}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={`Search ${month.label} entries…`}
                            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                        </div>
                        <div className="inline-flex p-0.5 rounded-xl bl-card-inset">
                          {(['ALL', 'expense', 'income', 'remittance'] as const).map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setTypeFilter(t)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                                typeFilter === t
                                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {t}
                            </button>
                          ))}
                        </div>
                      </div>

                      {month.topCategories.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-slate-500 dark:text-slate-400">Top spend:</span>
                          {month.topCategories.map((c) => (
                            <span key={c.name} className="px-2 py-0.5 rounded-lg bl-card-inset font-medium">
                              {c.name} · <span className="font-mono-num">{formatCurrency(toDisplay(c.amountPhp), displayCurrency)}</span>
                            </span>
                          ))}
                        </div>
                      )}

                      {filteredTxs.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                          No entries match your filter.
                        </p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                <th className="py-2 pr-3 font-semibold">Date</th>
                                <th className="py-2 pr-3 font-semibold">Item</th>
                                <th className="py-2 pr-3 font-semibold">Category</th>
                                <th className="py-2 pr-3 font-semibold">Type</th>
                                <th className="py-2 text-right font-semibold">Amount</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                              {filteredTxs.map((tx) => (
                                <tr key={tx.id}>
                                  <td className="py-2.5 pr-3 font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                    {tx.date}
                                  </td>
                                  <td className="py-2.5 pr-3">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <CategoryIconBadge category={tx.category} size="sm" />
                                      <div className="min-w-0">
                                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                          {tx.title}
                                        </p>
                                        {tx.note && (
                                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                            {tx.note}
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                                    {tx.category}
                                  </td>
                                  <td className="py-2.5 pr-3 capitalize text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                    {tx.type}
                                  </td>
                                  <td className="py-2.5 text-right whitespace-nowrap">
                                    <span
                                      className={`inline-flex items-center gap-1.5 font-mono-num font-bold ${
                                        tx.type === 'income'
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : tx.type === 'remittance'
                                            ? 'text-sky-600 dark:text-sky-400'
                                            : 'text-rose-600 dark:text-rose-400'
                                      }`}
                                    >
                                      <CurrencyFlagBadge currency={tx.currency} size="sm" />
                                      {tx.type === 'income' ? '+' : '-'}
                                      {formatCurrency(tx.amount, tx.currency)}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
