import type { Transaction } from '../types';
import { ntdToPhp } from './finance';
import {
  createDefaultFavoriteBranch,
  evaluateBranchRateStatus,
  FAVORITE_BRANCH_LOGO,
  type FavoriteBranchState,
} from './favoriteBranch';

export interface RemittanceEntry {
  id: string;
  date: string;
  title: string;
  note?: string;
  amountNtd: number;
  lockedRate: number;
  receivedPhp: number;
  liveValuePhp: number;
  /** Positive means you locked a higher rate than today's live rate; negative means today's live rate is higher. */
  deltaVsLivePhp: number;
}

export interface RemittanceStats {
  entries: RemittanceEntry[];
  count: number;
  totalSentNtd: number;
  totalReceivedPhp: number;
  weightedAvgRate: number;
  bestRate: number;
  lowestRate: number;
  bestEntry: RemittanceEntry | null;
  totalDeltaVsLivePhp: number;
}

export interface RemittanceChannel {
  id: string;
  name: string;
  subtitle: string;
  logoName: string;
  customImgSrc?: string;
  feeNtd: number;
  /** Percentage deducted from mid-market FX rate (e.g. 0.45 means 0.45% below live mid-market) */
  spreadPct: number;
  eta: string;
  /** If set, overrides spreadPct with the user's exact posted branch rate (1 NTD = X PHP) */
  overrideRate?: number;
  isFavoriteBranch?: boolean;
  isActualBranchRate?: boolean;
  branchMode?: 'actual' | 'stale' | 'estimated';
}

export interface ChannelComparisonRow extends RemittanceChannel {
  effectiveRate: number;
  sendAfterFeeNtd: number;
  netPhp: number;
  totalCostPhp: number;
  advantageVsWorstPhp: number;
}

export interface FxAlertEvaluation {
  status: 'send' | 'wait';
  targetRate: number;
  liveRate: number;
  gapToTarget: number;
  pctVsTarget: number;
  pctVsAvg: number | null;
}

export const DEFAULT_TARGET_REMITTANCE_RATE = 1.85;

export const REMITTANCE_CHANNELS: RemittanceChannel[] = [
  {
    id: 'qpay-seabank',
    name: 'QPay → SeaBank',
    subtitle: 'OFW promo zero-fee corridor',
    logoName: 'SeaBank',
    feeNtd: 0,
    spreadPct: 0.45,
    eta: '5–30m',
  },
  {
    id: 'feemobile-ph',
    name: 'FeeMobile (FEE Remit)',
    subtitle: 'GCash, Maya, PH banks & cash pickup',
    logoName: 'Favorite Branch',
    customImgSrc: FAVORITE_BRANCH_LOGO,
    feeNtd: 100,
    spreadPct: 0.3046,
    eta: '5–30m',
  },
  {
    id: 'philmoney-eui',
    name: 'PhilMoney (EUI)',
    subtitle: 'PH banks, e-wallets & remittance centers',
    logoName: 'PhilMoney',
    feeNtd: 100,
    spreadPct: 0.52,
    eta: '10–45m',
  },
  {
    id: 'wise-mid',
    name: 'Wise → PH Bank',
    subtitle: 'Mid-market FX + low fixed fee',
    logoName: 'GoTyme Bank',
    feeNtd: 85,
    spreadPct: 0.1,
    eta: '<2h',
  },
  {
    id: 'maya-express',
    name: 'RemitApp → Maya',
    subtitle: 'Wallet credit + high-yield ready',
    logoName: 'Maya Savings',
    feeNtd: 50,
    spreadPct: 0.65,
    eta: '15–60m',
  },
  {
    id: 'gcash-direct',
    name: 'Express → GCash',
    subtitle: 'Direct mobile wallet cash-in',
    logoName: 'GCash',
    feeNtd: 60,
    spreadPct: 0.85,
    eta: '<30m',
  },
  {
    id: 'firstbank-ph',
    name: 'First Bank → PH Wire',
    subtitle: '第一銀行 outbound bank wire',
    logoName: 'First Bank',
    feeNtd: 400,
    spreadPct: 0.85,
    eta: '1–2d',
  },
  {
    id: 'ctbc-bpi',
    name: 'CTBC → BPI Wire',
    subtitle: 'Traditional bank-to-bank wire',
    logoName: 'CTBC + BPI',
    feeNtd: 400,
    spreadPct: 0.9,
    eta: '1–2d',
  },
  {
    id: 'ctbc-bdo',
    name: 'CTBC → BDO Wire',
    subtitle: 'Traditional bank-to-bank wire',
    logoName: 'CTBC + BDO',
    feeNtd: 400,
    spreadPct: 1.05,
    eta: '1–2d',
  },
];

export const OVERVIEW_REMITTANCE_IDS = [
  'favorite-branch',
  'philmoney-eui',
  'qpay-seabank',
  'wise-mid',
  'maya-express',
  'firstbank-ph',
] as const;

export function buildFavoriteBranchChannel(
  favoriteBranch: FavoriteBranchState,
  liveRate: number
): RemittanceChannel {
  const status = evaluateBranchRateStatus(favoriteBranch, liveRate);
  return {
    id: 'favorite-branch',
    name: favoriteBranch.name,
    subtitle:
      status.mode === 'actual'
        ? `Actual branch rate${favoriteBranch.sourceNote ? ` · ${favoriteBranch.sourceNote}` : ''}`
        : status.mode === 'stale'
          ? 'Saved branch rate (>24h — update soon)'
          : 'Est. from live FX · update from branch app',
    logoName: 'Favorite Branch',
    customImgSrc: FAVORITE_BRANCH_LOGO,
    feeNtd: favoriteBranch.feeNtd,
    spreadPct: Math.max(0, status.spreadPct),
    eta: '5–30m',
    overrideRate: status.hasActualRate ? status.effectiveRate : undefined,
    isFavoriteBranch: true,
    isActualBranchRate: status.hasActualRate,
    branchMode: status.mode,
  };
}

export function getOverviewRemittanceQuotes(
  sendNtd: number,
  liveRate: number,
  favoriteBranch: FavoriteBranchState = createDefaultFavoriteBranch()
): ChannelComparisonRow[] {
  const all = compareRemittanceChannels(sendNtd, liveRate, REMITTANCE_CHANNELS, favoriteBranch);
  const picked = OVERVIEW_REMITTANCE_IDS
    .map((id) => all.find((row) => row.id === id))
    .filter((row): row is ChannelComparisonRow => Boolean(row));
  return picked.sort((a, b) => b.netPhp - a.netPhp);
}

export function computeRemittanceStats(
  transactions: Transaction[],
  liveRate: number
): RemittanceStats {
  const safeLive = liveRate > 0 ? liveRate : 1.82;

  const entries: RemittanceEntry[] = transactions
    .filter((tx) => tx.type === 'remittance' && tx.amount > 0)
    .map((tx) => {
      const amountNtd = tx.currency === 'NTD' ? tx.amount : tx.amount / safeLive;
      const receivedPhp =
        typeof tx.convertedPhpAmount === 'number' && tx.convertedPhpAmount > 0
          ? tx.convertedPhpAmount
          : ntdToPhp(amountNtd, tx.lockedRate && tx.lockedRate > 0 ? tx.lockedRate : safeLive);
      const lockedRate =
        typeof tx.lockedRate === 'number' && tx.lockedRate > 0
          ? tx.lockedRate
          : amountNtd > 0
            ? receivedPhp / amountNtd
            : safeLive;
      const liveValuePhp = ntdToPhp(amountNtd, safeLive);
      return {
        id: tx.id,
        date: tx.date,
        title: tx.title,
        note: tx.note,
        amountNtd: Math.round(amountNtd),
        lockedRate: Number(lockedRate.toFixed(4)),
        receivedPhp: Math.round(receivedPhp),
        liveValuePhp: Math.round(liveValuePhp),
        deltaVsLivePhp: Math.round(receivedPhp - liveValuePhp),
      };
    })
    .sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      if (cmp !== 0) return cmp;
      return b.id.localeCompare(a.id);
    });

  if (entries.length === 0) {
    return {
      entries: [],
      count: 0,
      totalSentNtd: 0,
      totalReceivedPhp: 0,
      weightedAvgRate: 0,
      bestRate: 0,
      lowestRate: 0,
      bestEntry: null,
      totalDeltaVsLivePhp: 0,
    };
  }

  let totalSentNtd = 0;
  let totalReceivedPhp = 0;
  let totalDeltaVsLivePhp = 0;
  let bestEntry = entries[0];
  let lowestRate = entries[0].lockedRate;

  for (const entry of entries) {
    totalSentNtd += entry.amountNtd;
    totalReceivedPhp += entry.receivedPhp;
    totalDeltaVsLivePhp += entry.deltaVsLivePhp;
    if (entry.lockedRate > bestEntry.lockedRate) {
      bestEntry = entry;
    }
    if (entry.lockedRate < lowestRate) {
      lowestRate = entry.lockedRate;
    }
  }

  const weightedAvgRate =
    totalSentNtd > 0 ? Number((totalReceivedPhp / totalSentNtd).toFixed(4)) : 0;

  return {
    entries,
    count: entries.length,
    totalSentNtd: Math.round(totalSentNtd),
    totalReceivedPhp: Math.round(totalReceivedPhp),
    weightedAvgRate,
    bestRate: bestEntry.lockedRate,
    lowestRate,
    bestEntry,
    totalDeltaVsLivePhp: Math.round(totalDeltaVsLivePhp),
  };
}

export function compareRemittanceChannels(
  sendNtd: number,
  liveRate: number,
  channels: RemittanceChannel[] = REMITTANCE_CHANNELS,
  favoriteBranch?: FavoriteBranchState
): ChannelComparisonRow[] {
  const safeSend = Math.max(0, Number(sendNtd) || 0);
  const safeLive = liveRate > 0 ? liveRate : 1.82;
  const idealPhp = safeSend * safeLive;

  const favIsFeeMobile = Boolean(
    favoriteBranch && /\bfee\b|feemobile|far\s*east/i.test(favoriteBranch.name)
  );
  const filteredChannels = favIsFeeMobile
    ? channels.filter((ch) => ch.id !== 'feemobile-ph')
    : channels;

  const list = favoriteBranch
    ? [buildFavoriteBranchChannel(favoriteBranch, safeLive), ...filteredChannels]
    : channels;

  const computed = list.map((ch) => {
    const sendAfterFeeNtd = Math.max(0, safeSend - ch.feeNtd);
    const hasOverride = typeof ch.overrideRate === 'number' && ch.overrideRate > 0.5 && ch.overrideRate < 10;
    const effectiveRate = hasOverride
      ? Number(ch.overrideRate!.toFixed(4))
      : Number((safeLive * (1 - ch.spreadPct / 100)).toFixed(4));
    const spreadPct = hasOverride
      ? Number((((safeLive - effectiveRate) / safeLive) * 100).toFixed(2))
      : ch.spreadPct;
    const netPhp = Math.round(sendAfterFeeNtd * effectiveRate);
    const totalCostPhp = Math.max(0, Math.round(idealPhp - netPhp));
    return {
      ...ch,
      spreadPct,
      effectiveRate,
      sendAfterFeeNtd,
      netPhp,
      totalCostPhp,
      advantageVsWorstPhp: 0,
    };
  });

  computed.sort((a, b) => b.netPhp - a.netPhp);
  const worstPhp = computed.length > 0 ? computed[computed.length - 1].netPhp : 0;

  return computed.map((row) => ({
    ...row,
    advantageVsWorstPhp: Math.max(0, row.netPhp - worstPhp),
  }));
}

export function evaluateFxAlert(
  liveRate: number,
  targetRate: number,
  avgLockedRate: number
): FxAlertEvaluation {
  const safeLive = liveRate > 0 ? liveRate : 1.82;
  const safeTarget = targetRate > 0 ? targetRate : DEFAULT_TARGET_REMITTANCE_RATE;
  const gapToTarget = Number((safeLive - safeTarget).toFixed(4));
  const pctVsTarget = Number((((safeLive - safeTarget) / safeTarget) * 100).toFixed(2));
  const pctVsAvg =
    avgLockedRate > 0
      ? Number((((safeLive - avgLockedRate) / avgLockedRate) * 100).toFixed(2))
      : null;

  return {
    status: safeLive >= safeTarget ? 'send' : 'wait',
    targetRate: safeTarget,
    liveRate: safeLive,
    gapToTarget,
    pctVsTarget,
    pctVsAvg,
  };
}
