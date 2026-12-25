import type { Currency } from '../types';
import { formatCurrency } from './finance';

export interface CurrencyDenominationMeta {
  value: number;
  kind: 'bill' | 'coin';
  label: string;
  shortLabel: string;
  currency: Currency;
  currencyName: string;
  issuerLabel: string;
  /** CSS gradient stops inspired by real banknotes / coins */
  bgStart: string;
  bgMid: string;
  bgEnd: string;
  accentHex: string;
  inkHex: string;
  /** Texture seal motif text */
  motif: string;
}

export interface CurrencyBreakdownItem {
  meta: CurrencyDenominationMeta;
  count: number;
  subtotal: number;
}

/** Authentic Taiwan New Dollar (NTD) banknote & coin specifications */
export const NTD_DENOMINATIONS: CurrencyDenominationMeta[] = [
  {
    value: 2000,
    kind: 'bill',
    label: 'NT$2,000 Bill',
    shortLabel: 'NT$2000',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#3b0764',
    bgMid: '#6d28d9',
    bgEnd: '#4c1d95',
    accentHex: '#e9d5ff',
    inkHex: '#faf5ff',
    motif: '2000',
  },
  {
    value: 1000,
    kind: 'bill',
    label: 'NT$1,000 Bill',
    shortLabel: 'NT$1000',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#082f49',
    bgMid: '#0284c7',
    bgEnd: '#1e3a8a',
    accentHex: '#bae6fd',
    inkHex: '#f0f9ff',
    motif: '1000',
  },
  {
    value: 500,
    kind: 'bill',
    label: 'NT$500 Bill',
    shortLabel: 'NT$500',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#431407',
    bgMid: '#b45309',
    bgEnd: '#7c2d12',
    accentHex: '#fed7aa',
    inkHex: '#fff7ed',
    motif: '500',
  },
  {
    value: 200,
    kind: 'bill',
    label: 'NT$200 Bill',
    shortLabel: 'NT$200',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#052e16',
    bgMid: '#15803d',
    bgEnd: '#14532d',
    accentHex: '#bbf7d0',
    inkHex: '#f0fdf4',
    motif: '200',
  },
  {
    value: 100,
    kind: 'bill',
    label: 'NT$100 Bill',
    shortLabel: 'NT$100',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#450a0a',
    bgMid: '#dc2626',
    bgEnd: '#7f1d1d',
    accentHex: '#fecaca',
    inkHex: '#fef2f2',
    motif: '100',
  },
  {
    value: 50,
    kind: 'coin',
    label: 'NT$50 Coin',
    shortLabel: 'NT$50',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#78350f',
    bgMid: '#f59e0b',
    bgEnd: '#b45309',
    accentHex: '#fef08a',
    inkHex: '#fffbeb',
    motif: '50',
  },
  {
    value: 10,
    kind: 'coin',
    label: 'NT$10 Coin',
    shortLabel: 'NT$10',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#475569',
    bgMid: '#cbd5e1',
    bgEnd: '#64748b',
    accentHex: '#f8fafc',
    inkHex: '#0f172a',
    motif: '10',
  },
  {
    value: 5,
    kind: 'coin',
    label: 'NT$5 Coin',
    shortLabel: 'NT$5',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#64748b',
    bgMid: '#e2e8f0',
    bgEnd: '#94a3b8',
    accentHex: '#ffffff',
    inkHex: '#0f172a',
    motif: '5',
  },
  {
    value: 1,
    kind: 'coin',
    label: 'NT$1 Coin',
    shortLabel: 'NT$1',
    currency: 'NTD',
    currencyName: 'New Taiwan Dollar',
    issuerLabel: 'TAIWAN · NTD',
    bgStart: '#7c2d12',
    bgMid: '#d97706',
    bgEnd: '#9a3412',
    accentHex: '#fed7aa',
    inkHex: '#fff7ed',
    motif: '1',
  },
];

/** Authentic Philippine Peso (PHP) banknote & coin specifications */
export const PHP_DENOMINATIONS: CurrencyDenominationMeta[] = [
  {
    value: 1000,
    kind: 'bill',
    label: '₱1,000 Bill',
    shortLabel: '₱1000',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#172554',
    bgMid: '#2563eb',
    bgEnd: '#1d4ed8',
    accentHex: '#bfdbfe',
    inkHex: '#eff6ff',
    motif: '1000',
  },
  {
    value: 500,
    kind: 'bill',
    label: '₱500 Bill',
    shortLabel: '₱500',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#713f12',
    bgMid: '#eab308',
    bgEnd: '#ca8a04',
    accentHex: '#fef08a',
    inkHex: '#fefce8',
    motif: '500',
  },
  {
    value: 200,
    kind: 'bill',
    label: '₱200 Bill',
    shortLabel: '₱200',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#052e16',
    bgMid: '#16a34a',
    bgEnd: '#15803d',
    accentHex: '#bbf7d0',
    inkHex: '#f0fdf4',
    motif: '200',
  },
  {
    value: 100,
    kind: 'bill',
    label: '₱100 Bill',
    shortLabel: '₱100',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#3b0764',
    bgMid: '#9333ea',
    bgEnd: '#6b21a8',
    accentHex: '#e9d5ff',
    inkHex: '#faf5ff',
    motif: '100',
  },
  {
    value: 50,
    kind: 'bill',
    label: '₱50 Bill',
    shortLabel: '₱50',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#4c0519',
    bgMid: '#e11d48',
    bgEnd: '#be123c',
    accentHex: '#fecdd3',
    inkHex: '#fff1f2',
    motif: '50',
  },
  {
    value: 20,
    kind: 'bill',
    label: '₱20 Bill',
    shortLabel: '₱20',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#7c2d12',
    bgMid: '#f97316',
    bgEnd: '#ea580c',
    accentHex: '#fed7aa',
    inkHex: '#fff7ed',
    motif: '20',
  },
  {
    value: 10,
    kind: 'coin',
    label: '₱10 Coin',
    shortLabel: '₱10',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#475569',
    bgMid: '#cbd5e1',
    bgEnd: '#64748b',
    accentHex: '#f8fafc',
    inkHex: '#0f172a',
    motif: '10',
  },
  {
    value: 5,
    kind: 'coin',
    label: '₱5 Coin',
    shortLabel: '₱5',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#52525b',
    bgMid: '#d4d4d8',
    bgEnd: '#71717a',
    accentHex: '#f4f4f5',
    inkHex: '#0f172a',
    motif: '5',
  },
  {
    value: 1,
    kind: 'coin',
    label: '₱1 Coin',
    shortLabel: '₱1',
    currency: 'PHP',
    currencyName: 'Philippine Peso',
    issuerLabel: 'PILIPINAS · PHP',
    bgStart: '#64748b',
    bgMid: '#e2e8f0',
    bgEnd: '#94a3b8',
    accentHex: '#ffffff',
    inkHex: '#0f172a',
    motif: '1',
  },
];

export function getDenominationsForCurrency(currency: Currency): CurrencyDenominationMeta[] {
  return currency === 'NTD' ? NTD_DENOMINATIONS : PHP_DENOMINATIONS;
}

export function getDenominationMeta(
  currency: Currency,
  value: number
): CurrencyDenominationMeta | null {
  return getDenominationsForCurrency(currency).find((d) => d.value === value) ?? null;
}

/**
 * Selectable preferred bill/coin options for users who want to choose
 * exactly which real banknote or coin flies into the jar when depositing.
 */
export function getPreferredDenomOptions(
  currency: Currency
): Array<{ value: number | 'auto'; label: string }> {
  if (currency === 'NTD') {
    return [
      { value: 'auto', label: 'Auto' },
      { value: 1000, label: 'NT$1,000' },
      { value: 500, label: 'NT$500' },
      { value: 100, label: 'NT$100' },
      { value: 50, label: 'NT$50' },
    ];
  }
  return [
    { value: 'auto', label: 'Auto' },
    { value: 1000, label: '₱1,000' },
    { value: 500, label: '₱500' },
    { value: 100, label: '₱100' },
    { value: 50, label: '₱50' },
  ];
}

/**
 * Decomposes any monetary amount into real NTD or PHP banknotes and coins.
 * If `preferredDenom` is specified and divides smoothly (or fits within amount),
 * uses that denomination as the primary piece first so e.g. NT$500 with NT$50
 * produces 10 × NT$50 pieces, or NT$500 with NT$100 produces 5 × NT$100 bills.
 */
export function breakDownCurrency(
  amount: number,
  currency: Currency,
  preferredDenom: number | 'auto' = 'auto'
): CurrencyBreakdownItem[] {
  const safe = Number.isFinite(amount) ? Math.floor(Math.max(0, amount)) : 0;
  if (safe <= 0) return [];

  const catalog = getDenominationsForCurrency(currency);
  let remaining = safe;
  const result: CurrencyBreakdownItem[] = [];

  if (preferredDenom !== 'auto' && Number.isFinite(preferredDenom) && preferredDenom > 0) {
    const preferredMeta = catalog.find((d) => d.value === preferredDenom);
    if (preferredMeta && remaining >= preferredMeta.value) {
      const count = Math.floor(remaining / preferredMeta.value);
      result.push({
        meta: preferredMeta,
        count,
        subtotal: count * preferredMeta.value,
      });
      remaining -= count * preferredMeta.value;
    }
  }

  for (const denom of catalog) {
    if (remaining <= 0) break;
    // Skip duplicate if preferredDenom already consumed it
    if (result.some((item) => item.meta.value === denom.value)) continue;
    // Skip NT$2,000 during automatic breakdown so common NT$1,000 / NT$500 / NT$100 bills dominate nicely
    if (currency === 'NTD' && preferredDenom === 'auto' && denom.value === 2000) continue;

    if (remaining >= denom.value) {
      const count = Math.floor(remaining / denom.value);
      result.push({
        meta: denom,
        count,
        subtotal: count * denom.value,
      });
      remaining -= count * denom.value;
    }
  }

  return result;
}

/** Returns total physical bill count and coin count across a breakdown */
export function countBillsAndCoins(items: CurrencyBreakdownItem[]): {
  billCount: number;
  coinCount: number;
  totalPieces: number;
} {
  let billCount = 0;
  let coinCount = 0;
  for (const item of items) {
    if (item.meta.kind === 'bill') billCount += item.count;
    else coinCount += item.count;
  }
  return {
    billCount,
    coinCount,
    totalPieces: billCount + coinCount,
  };
}

/** Formats a short human-readable summary like "5 × NT$100 bills" or "1 × NT$500 bill" */
export function summarizeDepositBreakdown(
  items: CurrencyBreakdownItem[],
  currency: Currency
): string {
  if (items.length === 0) return '';
  return items
    .slice(0, 3)
    .map((item) => {
      const unit = item.meta.kind === 'bill'
        ? item.count === 1 ? 'bill' : 'bills'
        : item.count === 1 ? 'coin' : 'coins';
      return `${item.count}× ${formatCurrency(item.meta.value, currency)} ${unit}`;
    })
    .join(' + ');
}

/**
 * Picks a diverse visual palette of banknote denomination values (up to 4)
 * to display inside the 3D jar so saved money looks authentic and colorful.
 */
export function pickJarBillPaletteValues(
  amount: number,
  currency: Currency
): number[] {
  const breakdown = breakDownCurrency(amount, currency);
  const bills = breakdown.filter((i) => i.meta.kind === 'bill').map((i) => i.meta.value);
  if (bills.length >= 2) return bills.slice(0, 4);
  if (currency === 'NTD') return [1000, 500, 100];
  return [1000, 500, 200, 100];
}
