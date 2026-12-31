import type { CoupleChallenge, CoupleChallengeEntry } from '../types';
import {
  computeChallengeTargetTotal,
  generateCoupleInviteCode,
  sanitizeInviteCode,
} from './couples365';

const MEDIA_PATH_RE = /^\/api\/social\/media\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i;
const DATA_IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
const DATA_JPG_RE = /^data:image\/jpg;base64,([A-Za-z0-9+/=]+)$/i;

/**
 * Normalizes and validates a photo URL so it works cleanly across both
 * Laptop Disk storage and legacy Firestore records.
 */
export function sanitizeCouplePhotoForFirestore(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  let trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (DATA_JPG_RE.test(trimmed)) {
    const m = DATA_JPG_RE.exec(trimmed);
    if (m) trimmed = `data:image/jpeg;base64,${m[1]}`;
  }

  if (trimmed.startsWith('/api/social/media/')) {
    const basePath = trimmed.split('?')[0].split('#')[0];
    if (MEDIA_PATH_RE.test(basePath) && basePath.length <= 120_000) {
      return basePath;
    }
    return undefined;
  }

  if (trimmed.startsWith('https://') && trimmed.length <= 120_000) {
    return trimmed;
  }

  if (DATA_IMAGE_RE.test(trimmed) && trimmed.length <= 120_000) {
    return trimmed;
  }

  return undefined;
}

/**
 * Formats sync/connection errors into clear, actionable messages
 * so offline mode or auth interruptions are never mistaken for empty data.
 */
export function formatCoupleFirestoreError(err: unknown): {
  code: string;
  userMessage: string;
  isQuotaOrOffline: boolean;
} {
  const rawCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  const msg = err instanceof Error ? err.message : String(err || '');
  const lower = `${rawCode} ${msg}`.toLowerCase();

  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return {
      code: 'quota-exceeded',
      userMessage:
        'Firebase legacy quota was reached during old-data check. Your Couples 365 data now runs on your Laptop Disk Server.',
      isQuotaOrOffline: true,
    };
  }
  if (status === 401 || lower.includes('sign in') || lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    return {
      code: 'permission-denied',
      userMessage:
        'Session authorization needed. Sign in with Google again to reconnect to the Laptop Disk Server.',
      isQuotaOrOffline: false,
    };
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('offline') ||
    lower.includes('network') ||
    lower.includes('failed to fetch')
  ) {
    return {
      code: 'offline',
      userMessage:
        'Laptop Disk Server is currently unreachable. Showing any cached Couples 365 data from this device.',
      isQuotaOrOffline: true,
    };
  }
  if (lower.includes('failed-precondition') || lower.includes('requires an index')) {
    return {
      code: 'index-required',
      userMessage: 'Sync query could not complete cleanly. Try refreshing in a moment.',
      isQuotaOrOffline: false,
    };
  }
  return {
    code: rawCode || 'unknown',
    userMessage: msg || 'Could not reach the Laptop Disk Server for Couples 365.',
    isQuotaOrOffline: false,
  };
}

/**
 * Merges primary challenges with fallback/recovered challenges,
 * preserving primary records when IDs or invite codes match.
 */
export function mergeUniqueCoupleChallenges(
  primary: CoupleChallenge[],
  secondary: CoupleChallenge[]
): CoupleChallenge[] {
  const byId = new Map<string, CoupleChallenge>();
  const seenInvites = new Set<string>();

  for (const ch of primary) {
    if (!ch || !ch.id) continue;
    byId.set(ch.id, ch);
    const code = sanitizeInviteCode(ch.inviteCode || '');
    if (code) seenInvites.add(code);
  }

  for (const ch of secondary) {
    if (!ch || !ch.id) continue;
    if (byId.has(ch.id)) continue;
    const code = sanitizeInviteCode(ch.inviteCode || '');
    if (code && seenInvites.has(code)) continue;
    byId.set(ch.id, ch);
    if (code) seenInvites.add(code);
  }

  return Array.from(byId.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

/**
 * Selects legacy local or laptop-stored challenges that belong to `myUid` (as owner)
 * and do not already exist in `existingCloud`.
 */
export function pickRecoverableCoupleChallenges(params: {
  myUid: string;
  myName: string;
  myPhoto?: string;
  existingCloud: CoupleChallenge[];
  candidates: Array<{
    challenge: CoupleChallenge;
    entries: CoupleChallengeEntry[];
  }>;
}): Array<{
  challenge: CoupleChallenge;
  entries: CoupleChallengeEntry[];
}> {
  const { myUid, myName, myPhoto, existingCloud, candidates } = params;
  if (!myUid) return [];

  const existingCodes = new Set(
    existingCloud.map((c) => sanitizeInviteCode(c.inviteCode || '')).filter(Boolean)
  );
  const existingKeys = new Set(
    existingCloud.map((c) => `${c.ownerId}::${c.year}::${c.title.trim().toLowerCase()}`)
  );
  const seenBatchCodes = new Set<string>();
  const seenBatchKeys = new Set<string>();

  const out: Array<{ challenge: CoupleChallenge; entries: CoupleChallengeEntry[] }> = [];

  for (const item of candidates) {
    const ch = item?.challenge;
    if (!ch) continue;
    if (ch.ownerId !== myUid) continue;

    const year =
      typeof ch.year === 'number' && ch.year >= 2024 && ch.year <= 2035
        ? Math.round(ch.year)
        : new Date().getFullYear();
    const safeYear = Math.min(2035, Math.max(2024, year));
    const safeTitle = (ch.title || 'Our 365 Challenge').trim().slice(0, 80) || 'Our 365 Challenge';
    const dedupeKey = `${myUid}::${safeYear}::${safeTitle.toLowerCase()}`;
    let inviteCode = sanitizeInviteCode(ch.inviteCode || '');
    if (inviteCode.length < 6 || inviteCode.length > 12) {
      inviteCode = generateCoupleInviteCode(6);
    }

    if (
      existingCodes.has(inviteCode) ||
      existingKeys.has(dedupeKey) ||
      seenBatchCodes.has(inviteCode) ||
      seenBatchKeys.has(dedupeKey)
    ) {
      continue;
    }

    seenBatchCodes.add(inviteCode);
    seenBatchKeys.add(dedupeKey);

    const planMode =
      ch.planMode === 'fixed' || ch.planMode === 'flexible' ? ch.planMode : 'classic';
    const fixedAmt =
      planMode !== 'classic' && typeof ch.fixedDailyAmount === 'number' && ch.fixedDailyAmount > 0
        ? Math.min(1_000_000, Math.round(ch.fixedDailyAmount))
        : undefined;
    const computedTarget = computeChallengeTargetTotal(safeYear, planMode, fixedAmt);
    const targetTotal =
      typeof ch.targetTotal === 'number' && ch.targetTotal > 0 && ch.targetTotal <= 100_000_000
        ? ch.targetTotal
        : computedTarget;

    const safeEntries = (Array.isArray(item.entries) ? item.entries : []).filter(
      (e) =>
        e &&
        e.ownerId === myUid &&
        Number.isFinite(e.dayNumber) &&
        e.dayNumber >= 1 &&
        e.dayNumber <= 366 &&
        /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(e.dateIso || '') &&
        typeof e.amount === 'number' &&
        e.amount > 0 &&
        e.amount <= 100_000_000
    );

    const normalizedChallenge: CoupleChallenge = {
      ...ch,
      ownerId: myUid,
      partnerIds: [myUid],
      partnerAName: (ch.partnerAName || myName || 'Partner 1').trim().slice(0, 80) || 'Partner 1',
      partnerAPhoto: sanitizeCouplePhotoForFirestore(ch.partnerAPhoto || myPhoto),
      title: safeTitle,
      motto: ch.motto?.trim().slice(0, 160) || undefined,
      year: safeYear,
      currency: ch.currency === 'PHP' ? 'PHP' : 'NTD',
      planMode,
      fixedDailyAmount: fixedAmt,
      targetTotal,
      inviteCode,
      status: 'waiting',
    };

    out.push({
      challenge: normalizedChallenge,
      entries: safeEntries,
    });
  }

  return out;
}

/**
 * Selects legacy Firestore or browser-cached challenges (owned OR joined as Partner B)
 * to import losslessly into the Laptop Disk Server without stripping partner links or partner entries.
 */
export function pickLaptopImportableCoupleChallenges(params: {
  myUid: string;
  myName: string;
  myPhoto?: string;
  existingLaptop: CoupleChallenge[];
  candidates: Array<{
    challenge: CoupleChallenge;
    entries: CoupleChallengeEntry[];
  }>;
}): Array<{
  challenge: CoupleChallenge;
  entries: CoupleChallengeEntry[];
}> {
  const { myUid, myName, myPhoto, existingLaptop, candidates } = params;
  if (!myUid) return [];

  const existingIds = new Set(existingLaptop.map((c) => c.id).filter(Boolean));
  const existingCodes = new Set(
    existingLaptop.map((c) => sanitizeInviteCode(c.inviteCode || '')).filter(Boolean)
  );
  const existingKeys = new Set(
    existingLaptop.map((c) => `${c.ownerId}::${c.year}::${c.title.trim().toLowerCase()}`)
  );
  const seenIds = new Set<string>();

  const out: Array<{ challenge: CoupleChallenge; entries: CoupleChallengeEntry[] }> = [];

  for (const item of candidates) {
    const ch = item?.challenge;
    if (!ch || !ch.id) continue;
    const partnerIds = Array.isArray(ch.partnerIds)
      ? Array.from(new Set(ch.partnerIds.map(String).filter(Boolean))).slice(0, 2)
      : ch.ownerId
        ? [ch.ownerId]
        : [];
    if (!partnerIds.includes(myUid)) continue;

    const cleanCode = sanitizeInviteCode(ch.inviteCode || '');
    const safeTitle = (ch.title || 'Our 365 Challenge').trim().slice(0, 80) || 'Our 365 Challenge';
    const year =
      typeof ch.year === 'number' && ch.year >= 2020 && ch.year <= 2100
        ? Math.round(ch.year)
        : new Date().getFullYear();
    const dedupeKey = `${ch.ownerId}::${year}::${safeTitle.toLowerCase()}`;

    // Skip if already present by ID/invite/key unless incoming also carries entries
    const alreadyExists =
      existingIds.has(ch.id) ||
      (cleanCode && existingCodes.has(cleanCode)) ||
      existingKeys.has(dedupeKey);
    if (seenIds.has(ch.id)) continue;
    seenIds.add(ch.id);

    const safeEntries = (Array.isArray(item.entries) ? item.entries : []).filter(
      (e) =>
        e &&
        partnerIds.includes(e.ownerId) &&
        Number.isFinite(e.dayNumber) &&
        e.dayNumber >= 1 &&
        e.dayNumber <= 366 &&
        /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(e.dateIso || '') &&
        typeof e.amount === 'number' &&
        e.amount > 0 &&
        e.amount <= 100_000_000
    );

    if (alreadyExists && safeEntries.length === 0) continue;

    const planMode =
      ch.planMode === 'fixed' || ch.planMode === 'flexible' ? ch.planMode : 'classic';
    const fixedAmt =
      planMode !== 'classic' && typeof ch.fixedDailyAmount === 'number' && ch.fixedDailyAmount > 0
        ? Math.min(1_000_000, Math.round(ch.fixedDailyAmount))
        : undefined;
    const computedTarget = computeChallengeTargetTotal(year, planMode, fixedAmt);
    const targetTotal =
      typeof ch.targetTotal === 'number' && ch.targetTotal > 0 && ch.targetTotal <= 100_000_000
        ? ch.targetTotal
        : computedTarget;

    const normalized: CoupleChallenge = {
      ...ch,
      ownerId: ch.ownerId || myUid,
      partnerIds,
      partnerAName:
        (ch.partnerAName || (ch.ownerId === myUid ? myName : 'Partner 1')).trim().slice(0, 80) ||
        'Partner 1',
      partnerAPhoto: sanitizeCouplePhotoForFirestore(
        ch.partnerAPhoto || (ch.ownerId === myUid ? myPhoto : undefined)
      ),
      partnerBName: ch.partnerBName
        ? ch.partnerBName.trim().slice(0, 80)
        : ch.partnerBId === myUid
          ? myName
          : undefined,
      partnerBPhoto: sanitizeCouplePhotoForFirestore(
        ch.partnerBPhoto || (ch.partnerBId === myUid ? myPhoto : undefined)
      ),
      title: safeTitle,
      motto: ch.motto?.trim().slice(0, 160) || undefined,
      year,
      currency: ch.currency === 'PHP' ? 'PHP' : 'NTD',
      planMode,
      fixedDailyAmount: fixedAmt,
      targetTotal,
      inviteCode: cleanCode.length >= 6 ? cleanCode : generateCoupleInviteCode(6),
      status:
        ch.status === 'completed'
          ? 'completed'
          : partnerIds.length >= 2 || ch.status === 'active'
            ? 'active'
            : 'waiting',
    };

    out.push({ challenge: normalized, entries: safeEntries });
  }

  return out;
}
