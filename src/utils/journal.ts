import type { JournalEntry, JournalMood, PersonalTodo, PlannerItem, TaskItem } from '../types';
import { isSafeMediaUrl } from './social';

export const MAX_JOURNAL_PHOTOS = 6;
export const MAX_CUSTOM_MOOD_LENGTH = 40;

export const JOURNAL_MOOD_META: Record<
  JournalMood,
  { label: string; colorClass: string; dotClass: string }
> = {
  great: {
    label: 'Great',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
    dotClass: 'bg-emerald-500',
  },
  good: {
    label: 'Good',
    colorClass: 'text-sky-600 dark:text-sky-400',
    dotClass: 'bg-sky-500',
  },
  calm: {
    label: 'Calm',
    colorClass: 'text-indigo-600 dark:text-indigo-400',
    dotClass: 'bg-indigo-500',
  },
  grateful: {
    label: 'Grateful',
    colorClass: 'text-amber-600 dark:text-amber-400',
    dotClass: 'bg-amber-500',
  },
  stressed: {
    label: 'Stressed',
    colorClass: 'text-rose-600 dark:text-rose-400',
    dotClass: 'bg-rose-500',
  },
  other: {
    label: 'Other',
    colorClass: 'text-purple-600 dark:text-purple-400',
    dotClass: 'bg-purple-500',
  },
};

export function sanitizeCustomMood(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, MAX_CUSTOM_MOOD_LENGTH);
  return trimmed.length > 0 ? trimmed : undefined;
}

export function getJournalMoodDisplay(
  entry: Pick<JournalEntry, 'mood' | 'customMood'>
): string {
  if (entry.mood === 'other') {
    const custom = sanitizeCustomMood(entry.customMood);
    if (custom) return custom;
  }
  return JOURNAL_MOOD_META[entry.mood]?.label ?? 'Good';
}

export const REFLECTION_PROMPTS: string[] = [
  'What went well for me today?',
  'One money decision I feel proud of',
  'What drained or gave me energy today?',
  'One small win to carry into tomorrow',
  'Who or what am I grateful for this week?',
];

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseIsoDate(iso: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return new Date();
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function addDaysIso(iso: string, delta: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + delta);
  return toIsoDate(d);
}

/** Returns 7 YYYY-MM-DD strings from Monday to Sunday containing `anchorIso`. */
export function getWeekDates(anchorIso: string): string[] {
  const d = parseIsoDate(anchorIso);
  const day = d.getDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + offsetToMonday);
  return Array.from({ length: 7 }, (_, i) => {
    const next = new Date(d);
    next.setDate(d.getDate() + i);
    return toIsoDate(next);
  });
}

export interface MonthCalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
}

/** Returns a 6-week (42-cell) Monday-first calendar grid for `yearMonth` (`YYYY-MM`). */
export function getMonthGrid(yearMonth: string): MonthCalendarCell[] {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  const year = match ? Number(match[1]) : new Date().getFullYear();
  const monthIdx = match ? Number(match[2]) - 1 : new Date().getMonth();

  const firstOfMonth = new Date(year, monthIdx, 1);
  const day = firstOfMonth.getDay();
  const leadingOffset = day === 0 ? -6 : 1 - day;
  const start = new Date(year, monthIdx, 1 + leadingOffset);

  return Array.from({ length: 42 }, (_, i) => {
    const cellDate = new Date(start);
    cellDate.setDate(start.getDate() + i);
    return {
      iso: toIsoDate(cellDate),
      day: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIdx,
    };
  });
}

export function formatShortDateLabel(iso: string): string {
  const d = parseIsoDate(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatWeekdayShort(iso: string): string {
  const d = parseIsoDate(iso);
  return d.toLocaleDateString('en-US', { weekday: 'short' });
}

export function formatMonthYearTitle(yearMonth: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  const d = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, 1)
    : new Date();
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function shiftYearMonth(yearMonth: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  const d = match
    ? new Date(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1)
    : new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function filterAndSortJournal(
  entries: JournalEntry[],
  search: string,
  moodFilter: 'all' | JournalMood = 'all'
): JournalEntry[] {
  const q = search.trim().toLowerCase();
  return entries
    .filter((e) => {
      if (moodFilter !== 'all' && e.mood !== moodFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        (e.gratitude ?? '').toLowerCase().includes(q) ||
        (e.customMood ?? '').toLowerCase().includes(q) ||
        e.date.includes(q)
      );
    })
    .sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      if (cmp !== 0) return cmp;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

export function filterAndSortTodos(
  todos: PersonalTodo[],
  filter: 'all' | 'active' | 'done'
): PersonalTodo[] {
  const priorityRank = { high: 0, medium: 1, low: 2 } as const;
  return todos
    .filter((t) => {
      if (filter === 'active') return !t.done;
      if (filter === 'done') return t.done;
      return true;
    })
    .sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      const pCmp = priorityRank[a.priority] - priorityRank[b.priority];
      if (pCmp !== 0) return pCmp;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

export interface DaySummary {
  plans: PlannerItem[];
  bills: TaskItem[];
  journals: JournalEntry[];
}

export function getDaySummary(
  iso: string,
  plans: PlannerItem[],
  bills: TaskItem[],
  journals: JournalEntry[]
): DaySummary {
  return {
    plans: plans
      .filter((p) => p.date === iso)
      .sort((a, b) => (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99')),
    bills: bills.filter((b) => b.dueDate === iso),
    journals: journals.filter((j) => j.date === iso),
  };
}

export function formatRelativeUpdateTime(iso?: string, nowMs = Date.now()): string {
  if (!iso) return 'Just now';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return 'Recently';
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(parsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export interface SanitizedJournalMedia {
  mediaType: 'none' | 'image' | 'video';
  mediaUrl: string;
  mediaUrls?: string[];
}

export function getJournalEntryPhotos(
  entry: Pick<JournalEntry, 'mediaType' | 'mediaUrl' | 'mediaUrls'>
): string[] {
  if (entry.mediaType === 'video') return [];
  if (Array.isArray(entry.mediaUrls) && entry.mediaUrls.length > 0) {
    const clean = entry.mediaUrls
      .filter((u): u is string => typeof u === 'string' && isSafeMediaUrl(u.trim(), 'image'))
      .map((u) => u.trim())
      .slice(0, MAX_JOURNAL_PHOTOS);
    if (clean.length > 0) return clean;
  }
  if (
    entry.mediaType === 'image' &&
    typeof entry.mediaUrl === 'string' &&
    isSafeMediaUrl(entry.mediaUrl.trim(), 'image')
  ) {
    return [entry.mediaUrl.trim()];
  }
  return [];
}

export function sanitizeJournalMedia(
  entry: Pick<JournalEntry, 'mediaType' | 'mediaUrl' | 'mediaUrls'>
): SanitizedJournalMedia {
  if (entry.mediaType === 'video') {
    const cleanVideo = typeof entry.mediaUrl === 'string' ? entry.mediaUrl.trim() : '';
    if (cleanVideo && isSafeMediaUrl(cleanVideo, 'video')) {
      return { mediaType: 'video', mediaUrl: cleanVideo };
    }
    return { mediaType: 'none', mediaUrl: '' };
  }
  const photos = getJournalEntryPhotos(entry);
  if (photos.length > 0) {
    return {
      mediaType: 'image',
      mediaUrl: photos[0],
      ...(photos.length > 1 ? { mediaUrls: photos } : {}),
    };
  }
  return { mediaType: 'none', mediaUrl: '' };
}

export function canSaveJournalEntry(params: {
  title: string;
  content: string;
  mediaType?: 'none' | 'image' | 'video';
  mediaUrl?: string;
  mediaUrls?: string[];
}): boolean {
  if (params.title.trim().length > 0) return true;
  if (params.content.trim().length > 0) return true;
  return sanitizeJournalMedia(params).mediaType !== 'none';
}

export function getJournalEntryMediaLabel(
  entry: Pick<JournalEntry, 'mediaType' | 'mediaUrl' | 'mediaUrls'>
): string | null {
  const sanitized = sanitizeJournalMedia(entry);
  if (sanitized.mediaType === 'video') return 'Video';
  const count = sanitized.mediaUrls?.length ?? (sanitized.mediaType === 'image' ? 1 : 0);
  if (count <= 0) return null;
  return count === 1 ? '1 photo' : `${count} photos`;
}
