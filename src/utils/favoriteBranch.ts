export const FAVORITE_BRANCH_LOGO = '/assets/aistudio/image_22357891.png';
export const DEFAULT_FAVORITE_BRANCH_NAME = 'FeeMobile (FEE Remit)';
export const DEFAULT_FAVORITE_BRANCH_FEE_NTD = 100;
/** Calibrated from real FeeMobile app quote (1.9309) vs live mid-market FX (1.9368). */
export const FAVORITE_BRANCH_DEFAULT_SPREAD_PCT = 0.3046;
export const STALE_RATE_MS = 24 * 60 * 60 * 1000;
export const MAX_BRANCH_HISTORY = 20;

export interface BranchRateRecord {
  id: string;
  rate: number; // 1 NTD = X PHP
  feeNtd: number;
  recordedAt: string; // ISO string
  note?: string;
}

export interface FavoriteBranchState {
  name: string;
  rate: number | null;
  feeNtd: number;
  updatedAt: string | null;
  sourceNote: string;
  history: BranchRateRecord[];
}

export interface BranchRateEvaluation {
  mode: 'actual' | 'stale' | 'estimated';
  hasActualRate: boolean;
  isStale: boolean;
  effectiveRate: number;
  diffPerNtd: number;
  spreadPct: number;
}

export interface ParsedBranchRate {
  rate: number | null;
  feeNtd: number | null;
  note?: string;
}

export function createDefaultFavoriteBranch(): FavoriteBranchState {
  return {
    name: DEFAULT_FAVORITE_BRANCH_NAME,
    rate: null,
    feeNtd: DEFAULT_FAVORITE_BRANCH_FEE_NTD,
    updatedAt: null,
    sourceNote: '',
    history: [],
  };
}

export function sanitizeBranchName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_FAVORITE_BRANCH_NAME;
  const cleaned = raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return cleaned || DEFAULT_FAVORITE_BRANCH_NAME;
}

export function sanitizeBranchRate(raw: unknown): number | null {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0.5 || num >= 10) return null;
  return Number(num.toFixed(4));
}

export function sanitizeBranchFee(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 5000) return DEFAULT_FAVORITE_BRANCH_FEE_NTD;
  return Math.round(num);
}

function sanitizeSourceNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function sanitizeFavoriteBranch(raw: unknown): FavoriteBranchState {
  if (!raw || typeof raw !== 'object') return createDefaultFavoriteBranch();
  const obj = raw as Record<string, unknown>;
  const rate = obj.rate == null ? null : sanitizeBranchRate(obj.rate);
  const updatedAt =
    typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
      ? obj.updatedAt
      : null;

  const historyRaw = Array.isArray(obj.history) ? obj.history : [];
  const history: BranchRateRecord[] = [];
  for (const item of historyRaw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const recRate = sanitizeBranchRate(rec.rate);
    const recAt =
      typeof rec.recordedAt === 'string' && !Number.isNaN(Date.parse(rec.recordedAt))
        ? rec.recordedAt
        : null;
    if (recRate === null || !recAt) continue;
    const id =
      typeof rec.id === 'string' && rec.id.trim()
        ? rec.id.trim().slice(0, 64)
        : `br_${Date.now()}_${history.length}`;
    history.push({
      id,
      rate: recRate,
      feeNtd: sanitizeBranchFee(rec.feeNtd),
      recordedAt: recAt,
      note: sanitizeSourceNote(rec.note) || undefined,
    });
    if (history.length >= MAX_BRANCH_HISTORY) break;
  }

  return {
    name: sanitizeBranchName(obj.name),
    rate,
    feeNtd: sanitizeBranchFee(obj.feeNtd),
    updatedAt: rate !== null ? updatedAt : null,
    sourceNote: sanitizeSourceNote(obj.sourceNote),
    history,
  };
}

export function evaluateBranchRateStatus(
  branch: FavoriteBranchState,
  liveRate: number,
  nowMs: number = Date.now()
): BranchRateEvaluation {
  const safeLive = liveRate > 0 && Number.isFinite(liveRate) ? liveRate : 1.82;
  const hasActualRate = typeof branch.rate === 'number' && branch.rate > 0.5 && branch.rate < 10;

  if (!hasActualRate || branch.rate === null) {
    const estRate = Number((safeLive * (1 - FAVORITE_BRANCH_DEFAULT_SPREAD_PCT / 100)).toFixed(4));
    const diff = Number((estRate - safeLive).toFixed(4));
    return {
      mode: 'estimated',
      hasActualRate: false,
      isStale: false,
      effectiveRate: estRate,
      diffPerNtd: diff,
      spreadPct: FAVORITE_BRANCH_DEFAULT_SPREAD_PCT,
    };
  }

  const updatedMs = branch.updatedAt ? Date.parse(branch.updatedAt) : NaN;
  const isStale = Number.isNaN(updatedMs) || nowMs - updatedMs > STALE_RATE_MS;
  const diff = Number((branch.rate - safeLive).toFixed(4));
  // Positive spreadPct means below mid-market (cost to sender); negative means promo above market.
  const spreadPct = Number((((safeLive - branch.rate) / safeLive) * 100).toFixed(2));

  return {
    mode: isStale ? 'stale' : 'actual',
    hasActualRate: true,
    isStale,
    effectiveRate: Number(branch.rate.toFixed(4)),
    diffPerNtd: diff,
    spreadPct,
  };
}

export function computeBranchPayout(
  sendNtd: number,
  rate: number,
  feeNtd: number
): { sendAfterFeeNtd: number; netPhp: number; effectiveAllInRate: number } {
  const safeSend = Math.max(0, Number(sendNtd) || 0);
  const safeFee = Math.max(0, Math.min(safeSend, Number(feeNtd) || 0));
  const safeRate = rate > 0 && Number.isFinite(rate) ? rate : 1.82;
  const sendAfterFeeNtd = Math.max(0, safeSend - safeFee);
  const netPhp = Math.round(sendAfterFeeNtd * safeRate);
  const effectiveAllInRate = safeSend > 0 ? Number((netPhp / safeSend).toFixed(4)) : 0;
  return { sendAfterFeeNtd, netPhp, effectiveAllInRate };
}

/**
 * Offline smart parser for pasted branch rate messages, e.g.:
 * - "1.9250"
 * - "Today rate: 1.925, fee NT$100"
 * - "1000 = 1925" or "NT$10,000 -> ₱19,250"
 * - "1 PHP = 0.518 NTD"
 */
export function parseBranchRateText(raw: string): ParsedBranchRate {
  const text = raw.replace(/,/g, '').trim();
  if (!text) return { rate: null, feeNtd: null };

  let rate: number | null = null;
  let feeNtd: number | null = null;

  // 1) Look for explicit fee mentions (e.g. "fee 100", "charge NT$80", "service fee: 0", "free fee")
  if (/\bfree\s+fee\b|\bno\s+fee\b|\bzero\s+fee\b/i.test(text)) {
    feeNtd = 0;
  } else {
    const feeMatch = text.match(/(?:service\s*)?(?:fee|charge|tx\s*fee)\s*[:=\s]*(?:nt\$|twd|\$)?\s*(\d{1,4})/i);
    if (feeMatch) {
      const parsedFee = Number(feeMatch[1]);
      if (Number.isFinite(parsedFee) && parsedFee >= 0 && parsedFee <= 5000) {
        feeNtd = Math.round(parsedFee);
      }
    }
  }

  // 2) Inverse quote: "1 PHP = 0.518 NTD" or "0.518 twd"
  const inverseMatch = text.match(/1\s*(?:php|peso|p|₱)\s*(?:=|is|to|->|→)\s*(0\.\d{2,5})/i);
  if (inverseMatch) {
    const inv = Number(inverseMatch[1]);
    if (inv > 0.1 && inv < 2) {
      rate = sanitizeBranchRate(1 / inv);
    }
  }

  // 3) Pair ratio: "1000 = 1925", "10000 -> 19250", "NT$1000 = ₱1925"
  if (rate === null) {
    const pairMatch = text.match(
      /(?:nt\$|twd|\$)?\s*(\d{3,6}(?:\.\d+)?)\s*(?:ntd|twd)?\s*(?:=|->|→|is|to)\s*(?:php|₱|p)?\s*(\d{3,6}(?:\.\d+)?)/i
    );
    if (pairMatch) {
      const ntd = Number(pairMatch[1]);
      const php = Number(pairMatch[2]);
      if (ntd > 0 && php > 0) {
        const candidate = sanitizeBranchRate(php / ntd);
        if (candidate !== null) rate = candidate;
      }
    }
  }

  // 4) Direct decimal rate near "rate" or "1 NTD = 1.925"
  if (rate === null) {
    const directMatch = text.match(/(?:rate|1\s*(?:ntd|twd)\s*[=:→-])[^\d]{0,12}(\d\.\d{2,5})/i);
    if (directMatch) {
      rate = sanitizeBranchRate(Number(directMatch[1]));
    }
  }

  // 5) Fallback: any standalone decimal in TWD->PHP realistic range (1.0 - 3.5)
  if (rate === null) {
    const decimals = text.match(/\b([1-3]\.\d{2,5})\b/g);
    if (decimals) {
      for (const token of decimals) {
        const candidate = sanitizeBranchRate(Number(token));
        if (candidate !== null) {
          rate = candidate;
          break;
        }
      }
    }
  }

  return { rate, feeNtd, note: rate !== null ? 'Pasted rate text' : undefined };
}

export function applyNewBranchRate(
  current: FavoriteBranchState,
  input: {
    name?: string;
    rate: number;
    feeNtd: number;
    sourceNote?: string;
    nowIso?: string;
  }
): FavoriteBranchState {
  const safeRate = sanitizeBranchRate(input.rate);
  if (safeRate === null) return current;
  const safeFee = sanitizeBranchFee(input.feeNtd);
  const safeName = sanitizeBranchName(input.name ?? current.name);
  const safeNote = sanitizeSourceNote(input.sourceNote || 'Manual entry');
  const recordedAt = input.nowIso ?? new Date().toISOString();

  const record: BranchRateRecord = {
    id: `br_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    rate: safeRate,
    feeNtd: safeFee,
    recordedAt,
    note: safeNote || undefined,
  };

  return {
    name: safeName,
    rate: safeRate,
    feeNtd: safeFee,
    updatedAt: recordedAt,
    sourceNote: safeNote,
    history: [record, ...current.history].slice(0, MAX_BRANCH_HISTORY),
  };
}

export function getFavoriteBranchStorageKey(scopeKey: string): string {
  const safeScope = scopeKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'guest';
  return `bl_fav_branch_v1_${safeScope}`;
}

export function loadFavoriteBranch(scopeKey: string): FavoriteBranchState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultFavoriteBranch();
    }
    const raw = window.localStorage.getItem(getFavoriteBranchStorageKey(scopeKey));
    if (!raw) return createDefaultFavoriteBranch();
    return sanitizeFavoriteBranch(JSON.parse(raw));
  } catch {
    return createDefaultFavoriteBranch();
  }
}

export function saveFavoriteBranch(scopeKey: string, branch: FavoriteBranchState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      getFavoriteBranchStorageKey(scopeKey),
      JSON.stringify(sanitizeFavoriteBranch(branch))
    );
  } catch {
    // Ignore storage quota errors
  }
}
