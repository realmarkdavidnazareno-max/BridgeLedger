import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { BudgetLimits } from '../types';

interface BudgetModalProps {
  open: boolean;
  budgets: BudgetLimits;
  onClose: () => void;
  onSave: (next: BudgetLimits) => void;
}

export const BudgetModal: React.FC<BudgetModalProps> = ({
  open,
  budgets,
  onClose,
  onSave,
}) => {
  const [ntdBudget, setNtdBudget] = useState(String(budgets.ntdMonthlyBudget));
  const [phpBudget, setPhpBudget] = useState(String(budgets.phpMonthlyBudget));
  const [remitTarget, setRemitTarget] = useState(String(budgets.monthlyRemittanceTargetNtd));
  const [openingNtd, setOpeningNtd] = useState(String(budgets.openingNtdBalance));
  const [openingPhp, setOpeningPhp] = useState(String(budgets.openingPhpVaultBalance));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setNtdBudget(String(budgets.ntdMonthlyBudget));
    setPhpBudget(String(budgets.phpMonthlyBudget));
    setRemitTarget(String(budgets.monthlyRemittanceTargetNtd));
    setOpeningNtd(String(budgets.openingNtdBalance));
    setOpeningPhp(String(budgets.openingPhpVaultBalance));
    setError(null);
  }, [open, budgets]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const values = {
      ntdMonthlyBudget: Number(ntdBudget),
      phpMonthlyBudget: Number(phpBudget),
      monthlyRemittanceTargetNtd: Number(remitTarget),
      openingNtdBalance: Number(openingNtd),
      openingPhpVaultBalance: Number(openingPhp),
    };

    if (
      Object.values(values).some((v) => !Number.isFinite(v) || v < 0)
    ) {
      setError('All budget and balance figures must be zero or positive numbers.');
      return;
    }

    onSave(values);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="budget-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg bl-card rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2
              id="budget-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Monthly Budget Caps & Opening Balances
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tune your Taiwan daily spending ceiling and Philippines vault baselines.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close budget settings"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cap-ntd" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Taiwan Monthly Budget (NTD)
              </label>
              <input
                id="cap-ntd"
                type="number"
                min="0"
                value={ntdBudget}
                onChange={(e) => setNtdBudget(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="cap-php" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Philippines Monthly Spend Cap (PHP)
              </label>
              <input
                id="cap-php"
                type="number"
                min="0"
                value={phpBudget}
                onChange={(e) => setPhpBudget(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="cap-remit" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Monthly Remittance Target (NTD sent to PH)
              </label>
              <input
                id="cap-remit"
                type="number"
                min="0"
                value={remitTarget}
                onChange={(e) => setRemitTarget(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="open-ntd" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Opening Taiwan Balance (NTD)
              </label>
              <input
                id="open-ntd"
                type="number"
                min="0"
                value={openingNtd}
                onChange={(e) => setOpeningNtd(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label htmlFor="open-php" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Opening PH Vault Balance (PHP)
              </label>
              <input
                id="open-php"
                type="number"
                min="0"
                value={openingPhp}
                onChange={(e) => setOpeningPhp(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
          >
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
};
