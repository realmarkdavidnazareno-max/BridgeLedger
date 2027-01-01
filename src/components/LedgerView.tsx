import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  History,
  Pencil,
  Plus,
  Search,
  Sheet,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  TRANSACTION_CATEGORIES,
  type Currency,
  type Transaction,
  type TransactionType,
} from '../types';
import {
  formatCurrency,
  formatMonthLabel,
  getLocalTodayIso,
  ntdToPhp,
} from '../utils/finance';
import {
  exportBankStatementPdf,
  exportExcelWorkbook,
  exportGoogleSheetsCsv,
} from '../utils/statementExport';
import { CategoryIconBadge, CurrencyFlagBadge } from './Logos';

function getDefaultDateForMonth(activeMonth: string): string {
  const today = getLocalTodayIso();
  return today.startsWith(activeMonth) ? today : `${activeMonth}-15`;
}

interface LedgerViewProps {
  transactions: Transaction[];
  activeMonth: string;
  exchangeRate: number;
  openingNtdBalance?: number;
  openingPhpVaultBalance?: number;
  accountHolderName?: string;
  onAddTransaction: (tx: Omit<Transaction, 'id'>) => void;
  onUpdateTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (id: string) => void;
  onOpenBudgetModal: () => void;
  onOpenHistory?: () => void;
  onToast?: (message: string) => void;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  transactions,
  activeMonth,
  exchangeRate,
  openingNtdBalance = 0,
  openingPhpVaultBalance = 0,
  accountHolderName,
  onAddTransaction,
  onUpdateTransaction,
  onDeleteTransaction,
  onOpenBudgetModal,
  onOpenHistory,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | Currency>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form fields
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>('NTD');
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [category, setCategory] = useState<string>('Food & Dining');
  const [date, setDate] = useState(() => getDefaultDateForMonth(activeMonth));
  const [lockedRate, setLockedRate] = useState(String(exchangeRate));
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!showForm && !editingId) {
      setDate(getDefaultDateForMonth(activeMonth));
    }
  }, [activeMonth, showForm, editingId]);

  const monthTransactions = useMemo(
    () =>
      transactions
        .filter((tx) => tx.date.startsWith(activeMonth))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, activeMonth]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthTransactions.filter((tx) => {
      if (currencyFilter !== 'ALL' && tx.currency !== currencyFilter) return false;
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
  }, [monthTransactions, search, currencyFilter, typeFilter]);

  const summary = useMemo(() => {
    let ntdOut = 0;
    let ntdIn = 0;
    let phpOut = 0;
    let phpIn = 0;
    for (const tx of filtered) {
      if (tx.type === 'expense') {
        if (tx.currency === 'NTD') ntdOut += tx.amount;
        else phpOut += tx.amount;
      } else if (tx.type === 'income') {
        if (tx.currency === 'NTD') ntdIn += tx.amount;
        else phpIn += tx.amount;
      } else if (tx.type === 'remittance' && tx.currency === 'NTD') {
        ntdOut += tx.amount;
        phpIn += tx.convertedPhpAmount ?? ntdToPhp(tx.amount, tx.lockedRate || exchangeRate);
      }
    }
    return { ntdOut, ntdIn, phpOut, phpIn };
  }, [filtered, exchangeRate]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setAmount('');
    setCurrency('NTD');
    setTxType('expense');
    setCategory('Food & Dining');
    setDate(getDefaultDateForMonth(activeMonth));
    setLockedRate(String(exchangeRate));
    setNote('');
    setFormError(null);
  };

  const openNewForm = () => {
    resetForm();
    setShowForm(true);
  };

  const openEditForm = (tx: Transaction) => {
    setEditingId(tx.id);
    setTitle(tx.title);
    setAmount(String(tx.amount));
    setCurrency(tx.currency);
    setTxType(tx.type);
    setCategory(tx.category);
    setDate(tx.date);
    setLockedRate(String(tx.lockedRate ?? exchangeRate));
    setNote(tx.note ?? '');
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const numericAmount = Number(amount);
    const numericRate = Number(lockedRate) || exchangeRate;

    if (!trimmedTitle) {
      setFormError('Please enter a description for this entry.');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError('Please enter a valid positive amount.');
      return;
    }
    if (!date) {
      setFormError('Please select a transaction date.');
      return;
    }

    const payload: Omit<Transaction, 'id'> = {
      title: trimmedTitle,
      amount: numericAmount,
      currency: txType === 'remittance' ? 'NTD' : currency,
      type: txType,
      category: txType === 'remittance' ? 'Remittance' : category,
      date,
      note: note.trim() || undefined,
      ...(txType === 'remittance'
        ? {
            lockedRate: numericRate,
            convertedPhpAmount: ntdToPhp(numericAmount, numericRate),
          }
        : {}),
    };

    if (editingId) {
      onUpdateTransaction({ ...payload, id: editingId });
    } else {
      onAddTransaction(payload);
    }

    setShowForm(false);
    resetForm();
  };

  const statementOptions = useMemo(
    () => ({
      transactions: filtered,
      periodLabel: formatMonthLabel(activeMonth),
      exchangeRate,
      openingNtdBalance,
      openingPhpVaultBalance,
      accountHolderName,
    }),
    [filtered, activeMonth, exchangeRate, openingNtdBalance, openingPhpVaultBalance, accountHolderName]
  );

  const handleExportPdf = () => {
    const file = exportBankStatementPdf(statementOptions, `budgetledger-statement-${activeMonth}`);
    onToast?.(`Downloaded bank statement: ${file}`);
  };

  const handleExportExcel = () => {
    const file = exportExcelWorkbook(statementOptions, `budgetledger-${activeMonth}`);
    onToast?.(`Downloaded Excel workbook: ${file}`);
  };

  const handleExportSheets = () => {
    const file = exportGoogleSheetsCsv(statementOptions, `budgetledger-sheets-${activeMonth}`);
    onToast?.(`Downloaded Google Sheets CSV: ${file}`);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bl-card rounded-2xl p-3.5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto xl:flex-1 min-w-0">
          <div className="relative w-full sm:flex-1 sm:min-w-[180px] sm:max-w-[260px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search transactions"
              placeholder="Search ledger..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 sm:py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div
            role="group"
            aria-label="Filter by currency"
            className="inline-flex shrink-0 items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
          >
            {(['ALL', 'NTD', 'PHP'] as const).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => setCurrencyFilter(cur)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  currencyFilter === cur
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {cur === 'ALL' ? 'All' : cur}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Filter by transaction type"
            className="inline-flex max-w-full shrink-0 items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 overflow-x-auto bl-no-scrollbar"
          >
            {(
              [
                ['ALL', 'All'],
                ['expense', 'Expenses'],
                ['income', 'Income'],
                ['remittance', 'Remit'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTypeFilter(val)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  typeFilter === val
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:justify-end xl:shrink-0">
          {onOpenHistory && (
            <button
              type="button"
              data-tour="ledger-history"
              onClick={onOpenHistory}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              History
            </button>
          )}
          <button
            type="button"
            onClick={onOpenBudgetModal}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Budgets
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            aria-label="Export PDF bank statement"
            title="Download bank-statement PDF"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-rose-500" />
            <span>PDF Statement</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            aria-label="Download Excel workbook (.xlsx)"
            title="Download Excel (.xlsx) workbook"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-emerald-500/10 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handleExportSheets}
            aria-label="Download for Google Sheets (.csv)"
            title="Download Google Sheets ready file (.csv)"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-sky-500/10 hover:text-sky-600 dark:hover:text-sky-400 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sheet className="w-3.5 h-3.5 text-sky-500" />
            <span>Google Sheets</span>
          </button>
          <button
            type="button"
            data-tour="ledger-add"
            onClick={openNewForm}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2 sm:py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Transaction
          </button>
        </div>
      </div>

      {/* Add / Edit Transaction Drawer Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="bl-card rounded-2xl border-sky-500/40 p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingId ? 'Edit Transaction' : 'New Ledger Entry'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Record a Taiwan NTD expense/salary, Philippines PHP item, or TW-to-PH remittance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              aria-label="Close transaction form"
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="lg:col-span-2">
              <label
                htmlFor="tx-title"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Description
              </label>
              <input
                id="tx-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Night Market Dinner, Remittance to SeaBank"
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="tx-type"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Entry Type
              </label>
              <select
                id="tx-type"
                value={txType}
                onChange={(e) => {
                  const next = e.target.value as TransactionType;
                  setTxType(next);
                  if (next === 'remittance') {
                    setCurrency('NTD');
                    setCategory('Remittance');
                  } else if (next === 'income' && category === 'Food & Dining') {
                    setCategory('Salary & Bonus');
                  }
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="remittance">Remittance (NTD to PHP)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="tx-currency"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Currency
              </label>
              <select
                id="tx-currency"
                value={txType === 'remittance' ? 'NTD' : currency}
                disabled={txType === 'remittance'}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="NTD">Taiwan Dollar (NTD)</option>
                <option value="PHP">Philippine Peso (PHP)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="tx-amount"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Amount ({txType === 'remittance' ? 'NTD' : currency})
              </label>
              <input
                id="tx-amount"
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full px-3.5 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="tx-category"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Category
              </label>
              <select
                id="tx-category"
                value={txType === 'remittance' ? 'Remittance' : category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {TRANSACTION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="tx-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
              >
                Date
              </label>
              <input
                id="tx-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {txType === 'remittance' ? (
              <div>
                <label
                  htmlFor="tx-rate"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Locked FX Rate (1 NTD = PHP)
                </label>
                <input
                  id="tx-rate"
                  type="number"
                  step="0.001"
                  value={lockedRate}
                  onChange={(e) => setLockedRate(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="tx-note"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                >
                  Note (optional)
                </label>
                <input
                  id="tx-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Receipt or transfer memo"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            )}
          </div>

          {txType === 'remittance' && Number(amount) > 0 && (
            <p className="text-xs font-mono-num text-emerald-600 dark:text-emerald-400">
              Will deduct {formatCurrency(Number(amount), 'NTD')} from Taiwan balance and credit +
              {formatCurrency(ntdToPhp(Number(amount), Number(lockedRate) || exchangeRate), 'PHP')}{' '}
              to Philippines Vault.
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition-colors"
            >
              {editingId ? 'Save Changes' : 'Save Transaction'}
            </button>
          </div>
        </form>
      )}

      {/* Filtered Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-1 text-xs text-slate-500 dark:text-slate-400">
        <span>
          Showing <strong className="text-slate-900 dark:text-slate-100">{filtered.length}</strong>{' '}
          entries for {formatMonthLabel(activeMonth)}
        </span>
        <div className="flex flex-wrap items-center gap-4 font-mono-num">
          <span>
            NTD Out:{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {formatCurrency(summary.ntdOut, 'NTD')}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            NTD In:{' '}
            <strong className="text-emerald-600 dark:text-emerald-400">
              {formatCurrency(summary.ntdIn, 'NTD')}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            PHP Out:{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {formatCurrency(summary.phpOut, 'PHP')}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            PHP In:{' '}
            <strong className="text-emerald-600 dark:text-emerald-400">
              {formatCurrency(summary.phpIn, 'PHP')}
            </strong>
          </span>
        </div>
      </div>

      {/* Ledger Data Table */}
      <div className="bl-card rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              No transactions match your current filter.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Clear your search filter or log a new NTD/PHP entry for {formatMonthLabel(activeMonth)}.
            </p>
            <div className="flex items-center justify-center gap-3 pt-1">
              {(search || currencyFilter !== 'ALL' || typeFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCurrencyFilter('ALL');
                    setTypeFilter('ALL');
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Reset Filters
                </button>
              )}
              <button
                type="button"
                onClick={openNewForm}
                className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
              >
                Log First Entry
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category & Type</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Equivalent</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {filtered.map((tx) => {
                  const isIncome = tx.type === 'income';
                  const isRemit = tx.type === 'remittance';
                  const equivalentText = isRemit
                    ? `+${formatCurrency(
                        tx.convertedPhpAmount ?? ntdToPhp(tx.amount, tx.lockedRate || exchangeRate),
                        'PHP'
                      )}`
                    : tx.currency === 'NTD'
                      ? formatCurrency(ntdToPhp(tx.amount, exchangeRate), 'PHP')
                      : formatCurrency(Math.round(tx.amount / exchangeRate), 'NTD');

                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 text-xs font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {tx.date}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <CategoryIconBadge category={tx.category} size="md" />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 dark:text-slate-100">{tx.title}</p>
                            {tx.note && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {tx.note}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <CurrencyFlagBadge currency={tx.currency} size="sm" />
                          <span className="text-slate-700 dark:text-slate-300">{tx.category}</span>
                          <span aria-hidden="true">·</span>
                          <span
                          className={
                            isIncome
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isRemit
                                ? 'text-sky-600 dark:text-sky-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {isRemit ? 'Remittance' : isIncome ? 'Income' : 'Expense'}
                        </span>
                        </div>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-medium whitespace-nowrap ${
                          isIncome
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : isRemit
                              ? 'text-sky-600 dark:text-sky-400'
                              : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {isIncome ? '+' : '-'}
                        {formatCurrency(tx.amount, tx.currency)}
                      </td>
                      <td className="py-3 px-4 text-right text-xs font-mono-num text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {equivalentText}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditForm(tx)}
                            aria-label={`Edit "${tx.title}"`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTransaction(tx.id)}
                            aria-label={`Delete "${tx.title}"`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
