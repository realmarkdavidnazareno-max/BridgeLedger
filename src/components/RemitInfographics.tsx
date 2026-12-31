import React, { useMemo } from 'react';
import {
  BarChart3,
  Clock,
  Lightbulb,
  Percent,
  Sparkles,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency } from '../utils/finance';
import type { ChannelComparisonRow, FxAlertEvaluation } from '../utils/remittance';

interface RemitInfographicsProps {
  channels: ChannelComparisonRow[];
  sendAmountNtd: number;
  liveRate: number;
  alert: FxAlertEvaluation;
  weightedAvgRate: number;
  selectedChannelId: string;
  theme: 'dark' | 'light';
}

interface PayoutDatum {
  id: string;
  shortName: string;
  fullName: string;
  netPhp: number;
  totalCostPhp: number;
  feeNtd: number;
  spreadPct: number;
  effectiveRate: number;
  advantageVsWorstPhp: number;
  isBest: boolean;
  isSelected: boolean;
}

interface CostDatum {
  shortName: string;
  fullName: string;
  feeCostPhp: number;
  spreadCostPhp: number;
  totalCostPhp: number;
  costPct: number;
}

function shortChannelName(name: string): string {
  const beforeArrow = name.split('→')[0]?.trim() || name;
  return beforeArrow
    .replace(/\s*\(FEE Remit\)/i, '')
    .replace(/\s*\(EUI\)/i, '')
    .slice(0, 11);
}

const PayoutTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PayoutDatum }>;
  isDark: boolean;
}> = ({ active, payload, isDark }) => {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div
      className={`rounded-xl border px-3 py-2 shadow-lg max-w-[210px] whitespace-normal text-xs ${
        isDark
          ? 'bg-slate-900/95 border-slate-700 text-slate-100'
          : 'bg-white/95 border-slate-200 text-slate-900'
      }`}
    >
      <p className="font-bold leading-snug break-words">{row.fullName}</p>
      <p className="mt-1 font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
        ₱{row.netPhp.toLocaleString()}
      </p>
      <p className="mt-0.5 text-[10.5px] font-mono-num text-slate-500 dark:text-slate-400">
        Rate {row.effectiveRate.toFixed(4)}
      </p>
      <p className="text-[10.5px] font-mono-num text-slate-500 dark:text-slate-400">
        Fee {row.feeNtd === 0 ? 'Free' : `NT$${row.feeNtd}`}
        {row.advantageVsWorstPhp > 0
          ? ` · +₱${row.advantageVsWorstPhp.toLocaleString()}`
          : ''}
      </p>
    </div>
  );
};

const CostTooltip: React.FC<{
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: CostDatum }>;
  isDark: boolean;
}> = ({ active, payload, isDark }) => {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div
      className={`rounded-xl border px-3 py-2 shadow-lg max-w-[210px] whitespace-normal text-xs ${
        isDark
          ? 'bg-slate-900/95 border-slate-700 text-slate-100'
          : 'bg-white/95 border-slate-200 text-slate-900'
      }`}
    >
      <p className="font-bold leading-snug break-words">{row.fullName}</p>
      <div className="mt-1 space-y-0.5 text-[10.5px] font-mono-num">
        <p className="text-amber-600 dark:text-amber-400">
          Flat fee: ₱{row.feeCostPhp.toLocaleString()}
        </p>
        <p className="text-indigo-600 dark:text-indigo-400">
          FX spread: ₱{row.spreadCostPhp.toLocaleString()}
        </p>
        <p className="pt-0.5 border-t border-slate-200/70 dark:border-slate-700 font-semibold text-slate-800 dark:text-slate-100">
          Total: ₱{row.totalCostPhp.toLocaleString()} ({row.costPct.toFixed(2)}%)
        </p>
      </div>
    </div>
  );
};

export const RemitInfographics: React.FC<RemitInfographicsProps> = ({
  channels,
  sendAmountNtd,
  liveRate,
  alert,
  weightedAvgRate,
  selectedChannelId,
  theme,
}) => {
  const isDark = theme === 'dark';
  const safeSendNtd = sendAmountNtd > 0 ? sendAmountNtd : 10000;

  const payoutChartData = useMemo<PayoutDatum[]>(() => {
    return channels.slice(0, 8).map((ch, idx) => ({
      id: ch.id,
      shortName: shortChannelName(ch.name),
      fullName: ch.name,
      netPhp: Math.round(ch.netPhp),
      totalCostPhp: Math.round(Math.max(0, ch.totalCostPhp)),
      feeNtd: ch.feeNtd,
      spreadPct: ch.spreadPct,
      effectiveRate: ch.effectiveRate,
      advantageVsWorstPhp: Math.round(Math.max(0, ch.advantageVsWorstPhp)),
      isBest: idx === 0,
      isSelected: ch.id === selectedChannelId,
    }));
  }, [channels, selectedChannelId]);

  const payoutDomain = useMemo<[number, number]>(() => {
    if (payoutChartData.length === 0) return [0, 20000];
    const values = payoutChartData.map((d) => d.netPhp);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = Math.max(250, max - min);
    return [
      Math.max(0, Math.floor((min - span * 0.45) / 50) * 50),
      Math.ceil((max + span * 0.16) / 50) * 50,
    ];
  }, [payoutChartData]);

  const costBreakdownData = useMemo<CostDatum[]>(() => {
    return channels.slice(0, 7).map((ch) => {
      const feeCostPhp = Math.max(0, Math.round(ch.feeNtd * liveRate));
      const totalCost = Math.max(0, Math.round(ch.totalCostPhp));
      const spreadCostPhp = Math.max(0, totalCost - feeCostPhp);
      return {
        shortName: shortChannelName(ch.name),
        fullName: ch.name,
        feeCostPhp,
        spreadCostPhp,
        totalCostPhp: feeCostPhp + spreadCostPhp,
        costPct:
          safeSendNtd * liveRate > 0
            ? ((feeCostPhp + spreadCostPhp) / (safeSendNtd * liveRate)) * 100
            : 0,
      };
    });
  }, [channels, liveRate, safeSendNtd]);

  const tips = useMemo(() => {
    if (channels.length === 0) return [];
    const best = channels[0];
    const worst = channels[channels.length - 1];
    const midMarketPhp = safeSendNtd * liveRate;
    const bestCostPct = midMarketPhp > 0 ? Math.max(0, (best.totalCostPhp / midMarketPhp) * 100) : 0;
    const worstCostPct =
      midMarketPhp > 0 ? Math.max(0, (worst.totalCostPhp / midMarketPhp) * 100) : 0;

    const zeroFee = channels.find((c) => c.feeNtd === 0);
    const lowSpread = [...channels]
      .filter((c) => c.feeNtd > 0 && !c.isActualBranchRate)
      .sort((a, b) => a.spreadPct - b.spreadPct)[0];

    let batchTip =
      'Batch smaller transfers into one monthly send whenever possible so flat NT$ transfer fees take a smaller share.';
    if (zeroFee && lowSpread && zeroFee.spreadPct > lowSpread.spreadPct) {
      const spreadDiff = (zeroFee.spreadPct - lowSpread.spreadPct) / 100;
      const breakEvenNtd = Math.round(lowSpread.feeNtd / spreadDiff);
      if (Number.isFinite(breakEvenNtd) && breakEvenNtd > 1000 && breakEvenNtd < 250000) {
        batchTip =
          safeSendNtd < breakEvenNtd
            ? `Below NT$${breakEvenNtd.toLocaleString()}, ${shortChannelName(zeroFee.name)} beats ${shortChannelName(lowSpread.name)}. Above that, lower FX spread saves more.`
            : `At NT$${safeSendNtd.toLocaleString()}, you're above the NT$${breakEvenNtd.toLocaleString()} crossover where low-spread ${shortChannelName(lowSpread.name)} outperforms zero-fee promo.`;
      }
    }

    const timingTip =
      alert.status === 'send'
        ? `Live rate (${liveRate.toFixed(4)}) is +${alert.gapToTarget.toFixed(4)} above your ${alert.targetRate.toFixed(2)} target — good window to send now.`
        : `Live rate (${liveRate.toFixed(4)}) is ${Math.abs(alert.gapToTarget).toFixed(4)} below your ${alert.targetRate.toFixed(2)} target. Wait or split your send.`;

    const avgNote =
      weightedAvgRate > 0
        ? liveRate >= weightedAvgRate
          ? ` Today also beats your ${weightedAvgRate.toFixed(4)} avg.`
          : ` Your logged avg is ${weightedAvgRate.toFixed(4)}.`
        : '';

    return [
      {
        id: 'best',
        icon: Trophy,
        accent: 'emerald',
        title: `Best Payout: ${shortChannelName(best.name)}`,
        stat: formatCurrency(best.netPhp, 'PHP'),
        body: `Saves +₱${Math.round(Math.max(0, best.advantageVsWorstPhp)).toLocaleString()} vs ${shortChannelName(worst.name)} on NT$${safeSendNtd.toLocaleString()}.`,
      },
      {
        id: 'efficiency',
        icon: Percent,
        accent: 'sky',
        title: 'Total Transfer Cost',
        stat: `${bestCostPct.toFixed(2)}%`,
        body: `Best corridor loses only ₱${Math.round(Math.max(0, best.totalCostPhp)).toLocaleString()} vs ${worstCostPct.toFixed(2)}% on bank wire.`,
      },
      {
        id: 'batch',
        icon: Wallet,
        accent: 'indigo',
        title: 'Smart Amount Strategy',
        stat: `NT$${(safeSendNtd / 1000).toFixed(safeSendNtd % 1000 === 0 ? 0 : 1)}k`,
        body: batchTip,
      },
      {
        id: 'timing',
        icon: Clock,
        accent: alert.status === 'send' ? 'emerald' : 'amber',
        title: alert.status === 'send' ? 'Good Time to Send' : 'Watch Rate Target',
        stat: liveRate.toFixed(4),
        body: `${timingTip}${avgNote}`,
      },
    ] as const;
  }, [channels, safeSendNtd, liveRate, alert, weightedAvgRate]);

  if (channels.length === 0) return null;

  const gridStroke = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
  const tickColor = isDark ? '#94A3B8' : '#64748B';
  const bestColor = '#10B981';
  const selectedColor = '#0284C7';
  const otherColor = isDark ? '#475569' : '#94A3B8';

  return (
    <section
      aria-label="Remittance infographic graphs and smart tips"
      className="bl-card rounded-2xl p-3.5 sm:p-6 space-y-4 sm:space-y-5 overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-500/20 to-emerald-500/20 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-tight">
              Remit Infographics &amp; Smart Tips
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Payout ranking, fee vs. FX spread &amp; tips for NT${safeSendNtd.toLocaleString()}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-semibold font-mono-num shrink-0">
          <TrendingUp className="w-3 h-3" />1 NTD = {liveRate.toFixed(4)} PHP
        </span>
      </div>

      {/* Infographic Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
        {/* Chart 1: Net PHP Payout Ranking */}
        <div className="rounded-xl bl-card-inset p-3 sm:p-4 space-y-2.5 overflow-hidden min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 min-w-0 truncate">
              <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">Net PHP Payout Ranking</span>
            </h3>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
              Higher is better
            </span>
          </div>
          <div className="h-[228px] w-full min-w-0 [&_svg]:outline-none [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none select-none">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={payoutChartData}
                layout="vertical"
                margin={{ top: 4, right: 14, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                <XAxis
                  type="number"
                  domain={payoutDomain}
                  tickCount={4}
                  tick={{ fill: tickColor, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `₱${(v / 1000).toFixed(1)}k`}
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={68}
                  tick={{ fill: tickColor, fontSize: 10, fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  wrapperStyle={{ zIndex: 30, pointerEvents: 'none', maxWidth: '210px' }}
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                  content={<PayoutTooltip isDark={isDark} />}
                />
                <Bar dataKey="netPhp" radius={[0, 6, 6, 0]} maxBarSize={18} isAnimationActive={false}>
                  {payoutChartData.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={
                        entry.isBest
                          ? bestColor
                          : entry.isSelected
                            ? selectedColor
                            : otherColor
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: bestColor }}
              />
              #1 Best Payout
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: selectedColor }}
              />
              Selected App
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: otherColor }}
              />
              Other Channels
            </span>
          </div>
        </div>

        {/* Chart 2: Fee vs FX Spread Hidden Cost Breakdown */}
        <div className="rounded-xl bl-card-inset p-3 sm:p-4 space-y-2.5 overflow-hidden min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 min-w-0 truncate">
              <Percent className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">Fee vs. FX Spread (₱)</span>
            </h3>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
              Lower is better
            </span>
          </div>
          <div className="h-[228px] w-full min-w-0 [&_svg]:outline-none [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none select-none">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={costBreakdownData}
                layout="vertical"
                margin={{ top: 4, right: 14, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
                <XAxis
                  type="number"
                  tickCount={4}
                  tick={{ fill: tickColor, fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) => `₱${v}`}
                />
                <YAxis
                  type="category"
                  dataKey="shortName"
                  width={68}
                  tick={{ fill: tickColor, fontSize: 10, fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  allowEscapeViewBox={{ x: false, y: false }}
                  wrapperStyle={{ zIndex: 30, pointerEvents: 'none', maxWidth: '210px' }}
                  cursor={{ fill: isDark ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                  content={<CostTooltip isDark={isDark} />}
                />
                <Legend
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: '10.5px', paddingTop: '4px' }}
                  formatter={(v) => (v === 'feeCostPhp' ? 'Flat Fee' : 'FX Spread')}
                />
                <Bar
                  dataKey="feeCostPhp"
                  stackId="cost"
                  fill="#F59E0B"
                  maxBarSize={18}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="spreadCostPhp"
                  stackId="cost"
                  fill="#6366F1"
                  radius={[0, 6, 6, 0]}
                  maxBarSize={18}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
            Total cost = fixed fee in PHP plus rate gap below mid-market.
          </p>
        </div>
      </div>

      {/* Actionable Remittance Tips Grid */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
          <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
          <span>Smart Remittance Tips</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {tips.map((tip) => {
            const Icon = tip.icon;
            const accentStyles =
              tip.accent === 'emerald'
                ? 'border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/25 text-emerald-700 dark:text-emerald-300'
                : tip.accent === 'sky'
                  ? 'border-sky-500/30 bg-sky-50/70 dark:bg-sky-950/25 text-sky-700 dark:text-sky-300'
                  : tip.accent === 'indigo'
                    ? 'border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/25 text-indigo-700 dark:text-indigo-300'
                    : 'border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/25 text-amber-700 dark:text-amber-300';

            return (
              <div
                key={tip.id}
                className={`rounded-xl border p-3.5 space-y-1.5 min-w-0 ${accentStyles}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Icon className="w-4 h-4 shrink-0 opacity-90" />
                  <span className="text-sm font-bold font-mono-num">{tip.stat}</span>
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-slate-50 leading-snug">
                  {tip.title}
                </p>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {tip.body}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
