import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BANK_PRESETS } from '../data/bankPresets';
import type { BankPreset, CompoundingFrequency, Currency } from '../types';
import {
  calculateBankYield,
  formatCurrency,
  ntdToPhp,
  phpToNtd,
} from '../utils/finance';
import { BankLogoBadge, CurrencyFlagBadge } from './Logos';

interface CalculatorViewProps {
  exchangeRate: number;
  theme: 'dark' | 'light';
}

export const CalculatorView: React.FC<CalculatorViewProps> = ({
  exchangeRate,
  theme,
}) => {
  const [region, setRegion] = useState<'PH' | 'TW'>('PH');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('ph-seabank');
  const [currency, setCurrency] = useState<Currency>('PHP');
  const [principal, setPrincipal] = useState<string>('150000');
  const [monthlyContribution, setMonthlyContribution] = useState<string>('15000');
  const [apyPct, setApyPct] = useState<string>('4.0');
  const [years, setYears] = useState<number>(5);
  const [compounding, setCompounding] = useState<CompoundingFrequency>('daily');
  const [withholdingTaxPct, setWithholdingTaxPct] = useState<string>('20');

  const regionPresets = useMemo(
    () => BANK_PRESETS.filter((p) => p.region === region),
    [region]
  );

  const activePreset = useMemo(
    () => BANK_PRESETS.find((p) => p.id === selectedPresetId) ?? null,
    [selectedPresetId]
  );

  const applyPreset = (preset: BankPreset) => {
    setSelectedPresetId(preset.id);
    setRegion(preset.region);
    setCurrency(preset.currency);
    setApyPct(String(preset.apy));
    setWithholdingTaxPct(String(preset.withholdingTaxPct));
    setCompounding(preset.compounding);
    if (preset.currency === 'NTD' && currency !== 'NTD') {
      setPrincipal('100000');
      setMonthlyContribution('10000');
    } else if (preset.currency === 'PHP' && currency !== 'PHP') {
      setPrincipal('150000');
      setMonthlyContribution('15000');
    }
  };

  const handleRegionSwitch = (nextRegion: 'PH' | 'TW') => {
    setRegion(nextRegion);
    const first = BANK_PRESETS.find((p) => p.region === nextRegion);
    if (first) applyPreset(first);
  };

  const result = useMemo(
    () =>
      calculateBankYield({
        principal: Number(principal) || 0,
        monthlyContribution: Number(monthlyContribution) || 0,
        apyPct: Number(apyPct) || 0,
        years,
        compounding,
        withholdingTaxPct: Number(withholdingTaxPct) || 0,
      }),
    [principal, monthlyContribution, apyPct, years, compounding, withholdingTaxPct]
  );

  const equivalentFinal =
    currency === 'PHP'
      ? formatCurrency(phpToNtd(result.finalBalance, exchangeRate), 'NTD')
      : formatCurrency(ntdToPhp(result.finalBalance, exchangeRate), 'PHP');

  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#1E293B' : '#E2E8F0';
  const axisTick = isDark ? '#94A3B8' : '#64748B';

  return (
    <div className="space-y-6">
      {/* Region Selector + Bank Presets */}
      <section className="bl-card rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Bank Presets & Withholding Tax Profiles
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Select a Philippines high-yield vault or Taiwan digital account to auto-fill APY and tax rules.
            </p>
          </div>

          <div
            role="group"
            aria-label="Select banking region"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
          >
            <button
              type="button"
              onClick={() => handleRegionSwitch('PH')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                region === 'PH'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CurrencyFlagBadge currency="PHP" size="sm" />
              Philippines Banks (PHP)
            </button>
            <button
              type="button"
              onClick={() => handleRegionSwitch('TW')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                region === 'TW'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CurrencyFlagBadge currency="NTD" size="sm" />
              Taiwan Banks (NTD)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {regionPresets.map((preset) => {
            const active = preset.id === selectedPresetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`text-left p-3.5 rounded-lg border transition-colors flex items-start gap-3 ${
                  active
                    ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/40 dark:bg-slate-900/40'
                }`}
              >
                <BankLogoBadge name={preset.name} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {preset.name}
                    </span>
                    <span className="text-xs font-mono-num font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {preset.apy}%
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                    {preset.productType} ·{' '}
                    {preset.withholdingTaxPct === 0 ? 'Tax-free' : `${preset.withholdingTaxPct}% tax`}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split: Parameters + Projection Chart & Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Parameters Panel */}
        <section className="xl:col-span-4 bl-card rounded-2xl p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Simulation Parameters
          </h3>

          <div>
            <label
              htmlFor="calc-principal"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Starting Principal ({currency})
            </label>
            <input
              id="calc-principal"
              type="number"
              min="0"
              step="1000"
              value={principal}
              onChange={(e) => setPrincipal(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label
              htmlFor="calc-monthly"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Monthly Deposit ({currency})
            </label>
            <input
              id="calc-monthly"
              type="number"
              min="0"
              step="500"
              value={monthlyContribution}
              onChange={(e) => setMonthlyContribution(e.target.value)}
              className="w-full px-3.5 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="calc-apy"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Gross Rate (% p.a.)
              </label>
              <input
                id="calc-apy"
                type="number"
                min="0"
                max="30"
                step="0.05"
                value={apyPct}
                onChange={(e) => setApyPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label
                htmlFor="calc-tax"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Withholding Tax (%)
              </label>
              <input
                id="calc-tax"
                type="number"
                min="0"
                max="50"
                step="1"
                value={withholdingTaxPct}
                onChange={(e) => setWithholdingTaxPct(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="calc-compounding"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Compounding Schedule
            </label>
            <select
              id="calc-compounding"
              value={compounding}
              onChange={(e) => setCompounding(e.target.value as CompoundingFrequency)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="daily">Daily (SeaBank / Maya / OwnBank)</option>
              <option value="monthly">Monthly (GoTyme / Richart / LINE Bank)</option>
              <option value="quarterly">Quarterly (Traditional Banks)</option>
              <option value="annually">Annual Dividend (Pag-IBIG MP2)</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="calc-years" className="font-medium text-slate-600 dark:text-slate-400">
                Horizon
              </label>
              <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                {years} {years === 1 ? 'Year' : 'Years'}
              </span>
            </div>
            <input
              id="calc-years"
              type="range"
              min="1"
              max="15"
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
          </div>

          {activePreset && (
            <p className="text-xs text-slate-500 dark:text-slate-400 pt-3 border-t border-slate-100 dark:border-slate-800 leading-relaxed">
              {activePreset.notes}
            </p>
          )}
        </section>

        {/* Results Panel */}
        <section className="xl:col-span-8 space-y-6">
          {/* 3 Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bl-card rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Projected Value ({years} yr)
              </p>
              <p className="mt-1.5 text-2xl font-semibold font-mono-num text-slate-900 dark:text-slate-50">
                {formatCurrency(result.finalBalance, currency)}
              </p>
              <p className="mt-1 text-xs font-mono-num text-slate-500 dark:text-slate-400">
                Equiv. {equivalentFinal}
              </p>
            </div>

            <div className="bl-card rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Net Interest Earned
              </p>
              <p className="mt-1.5 text-2xl font-semibold font-mono-num text-emerald-600 dark:text-emerald-400">
                +{formatCurrency(result.totalNetInterest, currency)}
              </p>
              <p className="mt-1 text-xs font-mono-num text-slate-500 dark:text-slate-400">
                Tax withheld: {formatCurrency(result.totalTaxPaid, currency)}
              </p>
            </div>

            <div className="bl-card rounded-2xl p-5">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Effective Net Yield
              </p>
              <p className="mt-1.5 text-2xl font-semibold font-mono-num text-sky-600 dark:text-sky-400">
                {result.effectiveNetApyPct}%
              </p>
              <p className="mt-1 text-xs font-mono-num text-slate-500 dark:text-slate-400">
                Est. {formatCurrency(result.monthlyNetInterestAtEnd, currency)}/mo by yr {years}
              </p>
            </div>
          </div>

          {/* Growth Area Chart */}
          <div className="bl-card rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Compounding Trajectory
              </h3>
              <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-sky-500/70" aria-hidden="true" />
                  Total Deposited
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/80" aria-hidden="true" />
                  Net Interest
                </span>
              </div>
            </div>
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={result.schedule} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="year"
                    tickFormatter={(y: number) => `Yr ${y}`}
                    tick={{ fill: axisTick, fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: axisTick, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v: number) =>
                      v >= 1_000_000
                        ? `${(v / 1_000_000).toFixed(1)}M`
                        : v >= 1000
                          ? `${Math.round(v / 1000)}k`
                          : String(v)
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                      borderColor: isDark ? '#334155' : '#E2E8F0',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: isDark ? '#F8FAFC' : '#0F172A',
                    }}
                    labelFormatter={(y: unknown) => `Year ${y}`}
                    formatter={(val: unknown, name: unknown) => [
                      formatCurrency(Number(val) || 0, currency),
                      String(name),
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="totalDeposited"
                    name="Total Deposited"
                    stackId="1"
                    stroke="#0EA5E9"
                    fill="#0EA5E9"
                    fillOpacity={0.22}
                  />
                  <Area
                    type="monotone"
                    dataKey="netInterest"
                    name="Net Interest"
                    stackId="1"
                    stroke="#10B981"
                    fill="#10B981"
                    fillOpacity={0.35}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Yearly Schedule Table */}
          <div className="bl-card rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Year</th>
                    <th className="py-2.5 px-4 text-right">Total Deposited</th>
                    <th className="py-2.5 px-4 text-right">Net Interest</th>
                    <th className="py-2.5 px-4 text-right">Tax Withheld</th>
                    <th className="py-2.5 px-4 text-right">Ending Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs font-mono-num">
                  {result.schedule.map((row) => (
                    <tr key={row.year} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30">
                      <td className="py-2.5 px-4 font-medium text-slate-700 dark:text-slate-200">
                        Year {row.year}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-600 dark:text-slate-300">
                        {formatCurrency(row.totalDeposited, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-emerald-600 dark:text-emerald-400">
                        +{formatCurrency(row.netInterest, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right text-slate-500 dark:text-slate-400">
                        {formatCurrency(row.taxPaid, currency)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(row.endingBalance, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
