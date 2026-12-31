import type {
  JournalBookSettings,
  JournalCoverTheme,
  JournalEntry,
  JournalViewMode,
} from '../types';

export const JOURNAL_BOOK_LIMITS = {
  titleMax: 60,
  authorMax: 60,
  pinHashMax: 128,
  pinSaltMax: 64,
} as const;

export interface JournalCoverPalette {
  id: JournalCoverTheme;
  label: string;
  coverBg: string;
  spineBg: string;
  accent: string;
  textColor: string;
  mutedText: string;
  borderColor: string;
  claspMetal: string;
  swatchHex: string;
  isLight: boolean;
}

export const JOURNAL_COVER_PALETTES: Record<JournalCoverTheme, JournalCoverPalette> = {
  espresso: {
    id: 'espresso',
    label: 'Espresso',
    coverBg: 'linear-gradient(145deg, #4A2F20 0%, #341F14 55%, #23140C 100%)',
    spineBg: 'linear-gradient(90deg, #1E110A 0%, #3A2316 48%, #21120A 100%)',
    accent: '#E8C57B',
    textColor: '#F7EBD2',
    mutedText: 'rgba(247, 235, 210, 0.72)',
    borderColor: 'rgba(232, 197, 123, 0.42)',
    claspMetal: 'linear-gradient(180deg, #F0D28E 0%, #B88B3A 52%, #8C6423 100%)',
    swatchHex: '#3A2316',
    isLight: false,
  },
  forest: {
    id: 'forest',
    label: 'Forest',
    coverBg: 'linear-gradient(145deg, #24473A 0%, #183228 55%, #0F201A 100%)',
    spineBg: 'linear-gradient(90deg, #0B1712 0%, #1F3E32 48%, #0E1D17 100%)',
    accent: '#E5D09D',
    textColor: '#F3EFE4',
    mutedText: 'rgba(243, 239, 228, 0.72)',
    borderColor: 'rgba(229, 208, 157, 0.40)',
    claspMetal: 'linear-gradient(180deg, #EFE0B4 0%, #B69553 52%, #836934 100%)',
    swatchHex: '#183228',
    isLight: false,
  },
  navy: {
    id: 'navy',
    label: 'Oxford',
    coverBg: 'linear-gradient(145deg, #243858 0%, #182740 55%, #0E1828 100%)',
    spineBg: 'linear-gradient(90deg, #0A111D 0%, #1E304C 48%, #0D1625 100%)',
    accent: '#E2C890',
    textColor: '#F4F1E8',
    mutedText: 'rgba(244, 241, 232, 0.72)',
    borderColor: 'rgba(226, 200, 144, 0.42)',
    claspMetal: 'linear-gradient(180deg, #EFD8A4 0%, #B9924A 52%, #86672C 100%)',
    swatchHex: '#182740',
    isLight: false,
  },
  burgundy: {
    id: 'burgundy',
    label: 'Oxblood',
    coverBg: 'linear-gradient(145deg, #5F2432 0%, #441722 55%, #2B0D14 100%)',
    spineBg: 'linear-gradient(90deg, #21090F 0%, #4D1C28 48%, #280C13 100%)',
    accent: '#EACFA0',
    textColor: '#F9EFE6',
    mutedText: 'rgba(249, 239, 230, 0.74)',
    borderColor: 'rgba(234, 207, 160, 0.44)',
    claspMetal: 'linear-gradient(180deg, #F4DEC0 0%, #C29659 52%, #8F6A34 100%)',
    swatchHex: '#441722',
    isLight: false,
  },
  linen: {
    id: 'linen',
    label: 'Linen',
    coverBg: 'linear-gradient(145deg, #EFE9DC 0%, #E1D8C5 55%, #D2C7B2 100%)',
    spineBg: 'linear-gradient(90deg, #B8AC96 0%, #D9CFC0 48%, #C0B49F 100%)',
    accent: '#8B5E2E',
    textColor: '#2B221A',
    mutedText: 'rgba(43, 34, 26, 0.68)',
    borderColor: 'rgba(139, 94, 46, 0.36)',
    claspMetal: 'linear-gradient(180deg, #E2C799 0%, #A87D44 52%, #7D5A2C 100%)',
    swatchHex: '#DDD3BE',
    isLight: true,
  },
};

export const JOURNAL_COVER_THEME_LIST: ReadonlyArray<JournalCoverPalette> = [
  JOURNAL_COVER_PALETTES.espresso,
  JOURNAL_COVER_PALETTES.forest,
  JOURNAL_COVER_PALETTES.navy,
  JOURNAL_COVER_PALETTES.burgundy,
  JOURNAL_COVER_PALETTES.linen,
];

export function sanitizeJournalCoverTheme(raw: unknown): JournalCoverTheme {
  if (
    raw === 'espresso' ||
    raw === 'forest' ||
    raw === 'navy' ||
    raw === 'burgundy' ||
    raw === 'linen'
  ) {
    return raw;
  }
  return 'espresso';
}

export function sanitizeJournalViewMode(raw: unknown): JournalViewMode {
  return raw === '3d' ? '3d' : '2d';
}

export function getDefaultJournalBookSettings(fallbackAuthor?: string): JournalBookSettings {
  const author = (fallbackAuthor ?? '').trim().slice(0, JOURNAL_BOOK_LIMITS.authorMax) || 'Personal Author';
  return {
    title: 'My Personal Journal',
    author,
    coverTheme: 'espresso',
    viewMode: '2d',
    lockEnabled: false,
  };
}

export function sanitizeJournalBookSettings(
  raw: Partial<JournalBookSettings> | undefined,
  fallbackAuthor?: string
): JournalBookSettings {
  const defaults = getDefaultJournalBookSettings(fallbackAuthor);
  const title =
    typeof raw?.title === 'string' && raw.title.trim()
      ? raw.title.trim().slice(0, JOURNAL_BOOK_LIMITS.titleMax)
      : defaults.title;
  const author =
    typeof raw?.author === 'string' && raw.author.trim()
      ? raw.author.trim().slice(0, JOURNAL_BOOK_LIMITS.authorMax)
      : defaults.author;
  const coverTheme = sanitizeJournalCoverTheme(raw?.coverTheme);
  const viewMode = sanitizeJournalViewMode(raw?.viewMode);
  const pinHash =
    typeof raw?.pinHash === 'string' && raw.pinHash.trim()
      ? raw.pinHash.trim().slice(0, JOURNAL_BOOK_LIMITS.pinHashMax)
      : undefined;
  const pinSalt =
    typeof raw?.pinSalt === 'string' && raw.pinSalt.trim()
      ? raw.pinSalt.trim().slice(0, JOURNAL_BOOK_LIMITS.pinSaltMax)
      : undefined;
  const lockEnabled = Boolean(raw?.lockEnabled && pinHash && pinSalt);

  return {
    title,
    author,
    coverTheme,
    viewMode,
    lockEnabled,
    ...(lockEnabled && pinHash && pinSalt ? { pinHash, pinSalt } : {}),
  };
}

export type BookPage =
  | {
      kind: 'title';
      index: number;
      totalEntries: number;
    }
  | {
      kind: 'contents';
      index: number;
      entries: JournalEntry[];
    }
  | {
      kind: 'entry';
      index: number;
      entry: JournalEntry;
      pageNum: number;
    };

/**
 * Organizes sorted journal entries into individual single book pages (one by one).
 * Page 0 is the Title (Ex Libris) page, Page 1 is the Contents index,
 * and each subsequent page holds exactly one journal entry newest-first.
 */
export function buildBookPages(entries: ReadonlyArray<JournalEntry>): BookPage[] {
  const sorted = [...entries].sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    if (cmp !== 0) return cmp;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  const pages: BookPage[] = [
    {
      kind: 'title',
      index: 0,
      totalEntries: sorted.length,
    },
    {
      kind: 'contents',
      index: 1,
      entries: sorted,
    },
  ];

  for (let i = 0; i < sorted.length; i += 1) {
    pages.push({
      kind: 'entry',
      index: pages.length,
      entry: sorted[i],
      pageNum: i + 1,
    });
  }

  return pages;
}

export function getJournalDateSpanLabel(entries: ReadonlyArray<JournalEntry>): string {
  if (entries.length === 0) return 'First Edition';
  const years = entries
    .map((e) => e.date.slice(0, 4))
    .filter((y) => /^\d{4}$/.test(y))
    .sort();
  if (years.length === 0) return 'First Edition';
  const first = years[0];
  const last = years[years.length - 1];
  return first === last ? first : `${first}–${last}`;
}

export function findPageIndexForEntry(
  pages: ReadonlyArray<BookPage>,
  entryId: string
): number {
  const idx = pages.findIndex((p) => p.kind === 'entry' && p.entry.id === entryId);
  return idx >= 0 ? idx : 1;
}
