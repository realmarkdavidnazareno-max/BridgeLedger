import type {
  CoupleChallenge,
  CoupleChallengeEntry,
  CoupleChallengePlanMode,
} from '../types';

export interface ChallengeDaySlot {
  dayNumber: number; // 1..365 (or 366 on leap year)
  monthIndex: number; // 0..11
  monthShort: string; // 'Jan'..'Dec'
  dayOfMonth: number; // 1..31
  dateIso: string; // 'YYYY-MM-DD'
  dateLabel: string; // 'Jan 1'
  suggestedAmount: number;
}

export const MONTH_LABELS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const MONTH_LABELS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export interface MonthUnlockInfo {
  monthIndex: number;
  monthShort: string;
  monthFull: string;
  unlocked: boolean;
  completed: boolean;
  doneCount: number;
  totalDays: number;
  remainingToUnlock: number;
  monthTarget: number;
  prevMonthIndex: number | null;
  prevMonthFull: string | null;
}

export function computeMonthUnlockStatuses(
  allDays: ChallengeDaySlot[],
  completedDayNumbers: Set<number>
): MonthUnlockInfo[] {
  const counts = Array.from({ length: 12 }, () => ({ done: 0, total: 0, target: 0 }));
  for (const day of allDays) {
    const bucket = counts[day.monthIndex];
    bucket.total += 1;
    bucket.target += day.suggestedAmount;
    if (completedDayNumbers.has(day.dayNumber)) {
      bucket.done += 1;
    }
  }

  const statuses: MonthUnlockInfo[] = [];
  for (let m = 0; m < 12; m++) {
    const c = counts[m];
    const completed = c.total > 0 && c.done === c.total;
    const prevCompleted = m === 0 ? true : statuses[m - 1].completed;
    const unlocked = m === 0 || prevCompleted;
    const prevRemaining = m === 0 ? 0 : Math.max(0, counts[m - 1].total - counts[m - 1].done);

    statuses.push({
      monthIndex: m,
      monthShort: MONTH_LABELS_SHORT[m],
      monthFull: MONTH_LABELS_FULL[m],
      unlocked,
      completed,
      doneCount: c.done,
      totalDays: c.total,
      remainingToUnlock: unlocked ? 0 : prevRemaining,
      monthTarget: c.target,
      prevMonthIndex: m === 0 ? null : m - 1,
      prevMonthFull: m === 0 ? null : MONTH_LABELS_FULL[m - 1],
    });
  }
  return statuses;
}

export function getLatestUnlockedMonthIndex(statuses: MonthUnlockInfo[]): number {
  let latest = 0;
  for (const s of statuses) {
    if (s.unlocked) latest = s.monthIndex;
    else break;
  }
  return latest;
}

export interface RealTodayInfo {
  year: number;
  monthIndex: number;
  dayOfMonth: number;
  dateIso: string;
  label: string;
}

export function getRealTodayInfo(now: Date = new Date()): RealTodayInfo {
  const year = now.getFullYear();
  const monthIndex = now.getMonth();
  const dayOfMonth = now.getDate();
  const dateIso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(dayOfMonth).padStart(2, '0')}`;
  const label = `${MONTH_LABELS_SHORT[monthIndex]} ${dayOfMonth}, ${year}`;
  return { year, monthIndex, dayOfMonth, dateIso, label };
}

export function getDaysUntilIsoDate(targetIso: string, now: Date = new Date()): number {
  const [ty, tm, td] = targetIso.split('-').map(Number);
  if (!ty || !tm || !td) return 0;
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const targetUtc = Date.UTC(ty, tm - 1, td);
  return Math.max(0, Math.round((targetUtc - todayUtc) / 86_400_000));
}

export function getDaysUntilChallengeStart(year: number, now: Date = new Date()): number {
  return getDaysUntilIsoDate(`${year}-01-01`, now);
}

export function getChallengeAvailabilityState(
  year: number,
  now: Date = new Date()
): 'upcoming' | 'active' | 'past' {
  const curYear = now.getFullYear();
  if (year > curYear) return 'upcoming';
  if (year < curYear) return 'past';
  return 'active';
}

export type CoupleStickerId = 'poke' | 'cheer' | 'hug';

const STICKER_TAG_RE = /^\[sticker:(poke|cheer|hug)\]\s*/i;

export function encodeCoupleStickerMessage(stickerId: CoupleStickerId, text: string): string {
  const clean = text.replace(STICKER_TAG_RE, '').trim();
  return `[sticker:${stickerId}] ${clean}`.slice(0, 240);
}

export function parseCoupleStickerMessage(raw: string): {
  stickerId: CoupleStickerId | null;
  cleanText: string;
} {
  const match = STICKER_TAG_RE.exec(raw || '');
  if (!match) {
    return { stickerId: null, cleanText: raw || '' };
  }
  const id = match[1].toLowerCase() as CoupleStickerId;
  return {
    stickerId: id,
    cleanText: raw.slice(match[0].length).trim() || 'Sent you a cute nudge!',
  };
}

export function findNextUnlockedDay(
  allDays: ChallengeDaySlot[],
  completedDayNumbers: Set<number>,
  statuses: MonthUnlockInfo[],
  todayIso?: string
): ChallengeDaySlot | undefined {
  for (const day of allDays) {
    if (todayIso && day.dateIso > todayIso) return undefined;
    if (statuses[day.monthIndex]?.unlocked && !completedDayNumbers.has(day.dayNumber)) {
      return day;
    }
  }
  return undefined;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInChallengeYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function computeSuggestedAmountForDay(
  dayNumber: number,
  planMode: CoupleChallengePlanMode,
  fixedDailyAmount?: number
): number {
  if (planMode === 'classic') return Math.max(1, dayNumber);
  if (planMode === 'fixed') return Math.max(1, Math.round(fixedDailyAmount || 50));
  return Math.max(1, Math.round(fixedDailyAmount || 50));
}

export function computeChallengeTargetTotal(
  year: number,
  planMode: CoupleChallengePlanMode,
  fixedDailyAmount?: number
): number {
  const days = getDaysInChallengeYear(year);
  if (planMode === 'classic') {
    return (days * (days + 1)) / 2;
  }
  if (planMode === 'fixed') {
    return days * Math.max(1, Math.round(fixedDailyAmount || 50));
  }
  return days * Math.max(1, Math.round(fixedDailyAmount || 100));
}

export function buildChallengeDays(
  year: number,
  planMode: CoupleChallengePlanMode,
  fixedDailyAmount?: number
): ChallengeDaySlot[] {
  const totalDays = getDaysInChallengeYear(year);
  const slots: ChallengeDaySlot[] = [];
  const start = new Date(Date.UTC(year, 0, 1));
  for (let i = 0; i < totalDays; i++) {
    const dt = new Date(start.getTime() + i * 86_400_000);
    const m = dt.getUTCMonth();
    const d = dt.getUTCDate();
    const dayNumber = i + 1;
    const dateIso = `${year}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const monthShort = MONTH_LABELS_SHORT[m];
    slots.push({
      dayNumber,
      monthIndex: m,
      monthShort,
      dayOfMonth: d,
      dateIso,
      dateLabel: `${monthShort} ${d}`,
      suggestedAmount: computeSuggestedAmountForDay(dayNumber, planMode, fixedDailyAmount),
    });
  }
  return slots;
}

export function getTodayDayNumberForYear(year: number): number {
  const now = new Date();
  if (now.getFullYear() !== year) return 1;
  const start = Date.UTC(year, 0, 1);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const totalDays = getDaysInChallengeYear(year);
  const diff = Math.floor((today - start) / 86_400_000) + 1;
  return Math.max(1, Math.min(totalDays, diff));
}

export function generateCoupleInviteCode(length = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    for (let i = 0; i < length; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  }
  for (let i = 0; i < length; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function sanitizeInviteCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export interface CoupleChallengeStats {
  totalDays: number;
  combinedSaved: number;
  mySaved: number;
  partnerSaved: number;
  completedDayNumbers: Set<number>;
  bothSavedDays: number;
  myDaysCount: number;
  partnerDaysCount: number;
  progressPct: number;
  streakDays: number;
  partnerSharePct: number;
  mySharePct: number;
}

export function computeCoupleChallengeStats(
  challenge: CoupleChallenge,
  entries: CoupleChallengeEntry[],
  myUid: string
): CoupleChallengeStats {
  const totalDays = getDaysInChallengeYear(challenge.year);
  let mySaved = 0;
  let partnerSaved = 0;
  const myDays = new Set<number>();
  const partnerDays = new Set<number>();
  const completedDayNumbers = new Set<number>();

  for (const entry of entries) {
    completedDayNumbers.add(entry.dayNumber);
    if (entry.ownerId === myUid) {
      mySaved += entry.amount;
      myDays.add(entry.dayNumber);
    } else {
      partnerSaved += entry.amount;
      partnerDays.add(entry.dayNumber);
    }
  }

  let bothSavedDays = 0;
  for (const d of myDays) {
    if (partnerDays.has(d)) bothSavedDays++;
  }

  const combinedSaved = mySaved + partnerSaved;
  const progressPct =
    challenge.targetTotal > 0
      ? Math.min(100, Math.round((combinedSaved / challenge.targetTotal) * 1000) / 10)
      : 0;

  // Calculate consecutive day streak ending at the highest completed day near today
  const sortedDays = Array.from(completedDayNumbers).sort((a, b) => a - b);
  let streakDays = 0;
  if (sortedDays.length > 0) {
    const todayDay = getTodayDayNumberForYear(challenge.year);
    const anchor = completedDayNumbers.has(todayDay)
      ? todayDay
      : completedDayNumbers.has(todayDay - 1)
        ? todayDay - 1
        : sortedDays[sortedDays.length - 1];
    let cursor = anchor;
    while (cursor >= 1 && completedDayNumbers.has(cursor)) {
      streakDays++;
      cursor--;
    }
  }

  const mySharePct = combinedSaved > 0 ? Math.round((mySaved / combinedSaved) * 100) : 50;
  const partnerSharePct = combinedSaved > 0 ? 100 - mySharePct : 50;

  return {
    totalDays,
    combinedSaved,
    mySaved,
    partnerSaved,
    completedDayNumbers,
    bothSavedDays,
    myDaysCount: myDays.size,
    partnerDaysCount: partnerDays.size,
    progressPct,
    streakDays,
    mySharePct,
    partnerSharePct,
  };
}

export function formatShortRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
