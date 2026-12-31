import type { JournalMood } from '../types';

export type JournalTemplateMediaHint = 'any' | 'video' | 'photo';

export interface JournalTemplate {
  id: string;
  name: string;
  description: string;
  mood: JournalMood;
  customMood?: string;
  titleStarter: string;
  bodyStarter: string;
  gratitudePrompt?: string;
  mediaHint: JournalTemplateMediaHint;
  isBuiltIn?: boolean;
  updatedAt: string;
}

export const JOURNAL_TEMPLATES_STORAGE_KEY = 'budgetledger_journal_templates_v1';
export const MAX_CUSTOM_TEMPLATES = 40;

const VALID_MOODS: ReadonlyArray<JournalMood> = [
  'great',
  'good',
  'calm',
  'grateful',
  'stressed',
  'other',
];

export const BUILT_IN_JOURNAL_TEMPLATES: ReadonlyArray<JournalTemplate> = [
  {
    id: 'builtin-last-2026-videos',
    name: 'Last 2026 Videos',
    description: 'Wrap up 2026 with your favorite final video clips, memories, and lessons.',
    mood: 'grateful',
    titleStarter: 'Last 2026 Video Memories',
    bodyStarter: [
      'Favorite moment captured in this video:',
      'Where I was & who I was with:',
      'Biggest lesson I am taking from 2026:',
      'My wish entering 2027:',
    ].join('\n\n'),
    gratitudePrompt: 'Thankful for everything I survived, learned, and celebrated in 2026.',
    mediaHint: 'video',
    isBuiltIn: true,
    updatedAt: '2026-12-30T00:00:00.000Z',
  },
  {
    id: 'builtin-2026-photo-dump',
    name: '2026 Photo Dump',
    description: 'Curate up to 6 snapshots from your best moments this year.',
    mood: 'great',
    titleStarter: '2026 Highlight Reel',
    bodyStarter: [
      'Top 3 unforgettable moments:',
      '1. ',
      '2. ',
      '3. ',
      '',
      'People who made this year brighter:',
    ].join('\n'),
    gratitudePrompt: 'Every photo tells a story worth keeping.',
    mediaHint: 'photo',
    isBuiltIn: true,
    updatedAt: '2026-12-30T00:00:00.000Z',
  },
  {
    id: 'builtin-daily-reflection',
    name: 'Daily Reflection',
    description: 'A quick check-in for thoughts, wins, and energy levels.',
    mood: 'good',
    titleStarter: 'Today in Review',
    bodyStarter: [
      'Best part of today:',
      'One thing that challenged me:',
      'What I want to focus on tomorrow:',
    ].join('\n\n'),
    gratitudePrompt: 'One small thing that made me smile today...',
    mediaHint: 'any',
    isBuiltIn: true,
    updatedAt: '2026-12-30T00:00:00.000Z',
  },
  {
    id: 'builtin-money-checkin',
    name: 'Money & Savings Check-In',
    description: 'Track smart spending wins, remittances, and next month goals.',
    mood: 'calm',
    titleStarter: 'Monthly Money Reflection',
    bodyStarter: [
      'A money decision I feel proud of:',
      'Where I overspent (and why):',
      'Savings / remittance progress:',
      'My goal for next month:',
    ].join('\n\n'),
    gratitudePrompt: 'Steady progress beats perfection.',
    mediaHint: 'any',
    isBuiltIn: true,
    updatedAt: '2026-12-30T00:00:00.000Z',
  },
  {
    id: 'builtin-travel-vlog',
    name: 'Weekend / Travel Vlog',
    description: 'Pair a short video clip or camera photos with place notes.',
    mood: 'great',
    titleStarter: 'Day Out Memory',
    bodyStarter: [
      'Place / destination:',
      'Best food or coffee stop:',
      'Favorite clip or photo from the trip:',
      'Rating & would I go back:',
    ].join('\n\n'),
    gratitudePrompt: 'Collecting moments, not just things.',
    mediaHint: 'video',
    isBuiltIn: true,
    updatedAt: '2026-12-30T00:00:00.000Z',
  },
  {
    id: 'builtin-gratitude-letter',
    name: 'Gratitude Letter',
    description: 'Write a calm note appreciating yourself, family, or friends.',
    mood: 'grateful',
    titleStarter: 'Note of Gratitude',
    bodyStarter: [
      'Three people I am thankful for right now:',
      'A blessing I almost overlooked this week:',
      'One kind reminder to my future self:',
    ].join('\n\n'),
    gratitudePrompt: 'Heart full and grounded today.',
    mediaHint: 'any',
    isBuiltIn: true,
    updatedAt: '2026-12-30T00:00:00.000Z',
  },
];

export function sanitizeJournalTemplate(raw: unknown): JournalTemplate | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
  if (!name) return null;

  const mood: JournalMood = VALID_MOODS.includes(obj.mood as JournalMood)
    ? (obj.mood as JournalMood)
    : 'good';
  const mediaHint: JournalTemplateMediaHint =
    obj.mediaHint === 'video' || obj.mediaHint === 'photo' || obj.mediaHint === 'any'
      ? obj.mediaHint
      : 'any';
  const id =
    typeof obj.id === 'string' && obj.id.trim().length > 0
      ? obj.id.trim().slice(0, 80)
      : `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const customMood =
    mood === 'other' && typeof obj.customMood === 'string' && obj.customMood.trim()
      ? obj.customMood.trim().slice(0, 40)
      : undefined;
  const gratitudePrompt =
    typeof obj.gratitudePrompt === 'string' && obj.gratitudePrompt.trim()
      ? obj.gratitudePrompt.trim().slice(0, 260)
      : undefined;

  return {
    id,
    name,
    description:
      typeof obj.description === 'string' ? obj.description.trim().slice(0, 140) : '',
    mood,
    ...(customMood ? { customMood } : {}),
    titleStarter:
      typeof obj.titleStarter === 'string' ? obj.titleStarter.trim().slice(0, 120) : name,
    bodyStarter:
      typeof obj.bodyStarter === 'string' ? obj.bodyStarter.slice(0, 2000) : '',
    ...(gratitudePrompt ? { gratitudePrompt } : {}),
    mediaHint,
    isBuiltIn: false,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim()
        : new Date().toISOString(),
  };
}

export function loadCustomJournalTemplates(): JournalTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(JOURNAL_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => sanitizeJournalTemplate(item))
      .filter((t): t is JournalTemplate => t !== null)
      .slice(0, MAX_CUSTOM_TEMPLATES);
  } catch {
    return [];
  }
}

export function saveCustomJournalTemplates(templates: ReadonlyArray<JournalTemplate>): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = templates
      .filter((t) => !t.isBuiltIn)
      .slice(0, MAX_CUSTOM_TEMPLATES)
      .map((t) => ({ ...t, isBuiltIn: false }));
    window.localStorage.setItem(JOURNAL_TEMPLATES_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
}
