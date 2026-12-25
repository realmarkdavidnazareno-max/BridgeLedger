import type { ThemeId } from '../types';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  description: string;
  polarity: 'dark' | 'light';
  swatches: {
    bg: string;
    surface: string;
    accent: string;
    border: string;
    text: string;
  };
}

export const THEME_OPTIONS: ThemeMeta[] = [
  {
    id: 'dark',
    name: 'Midnight',
    description: 'Deep navy & sky',
    polarity: 'dark',
    swatches: {
      bg: '#0B1120',
      surface: '#0F172A',
      accent: '#0EA5E9',
      border: '#1E293B',
      text: '#F1F5F9',
    },
  },
  {
    id: 'light',
    name: 'Daylight',
    description: 'Crisp white & sky',
    polarity: 'light',
    swatches: {
      bg: '#F8FAFC',
      surface: '#FFFFFF',
      accent: '#0284C7',
      border: '#E2E8F0',
      text: '#0F172A',
    },
  },
  {
    id: 'emerald',
    name: 'Forest',
    description: 'Pine dark & mint',
    polarity: 'dark',
    swatches: {
      bg: '#071512',
      surface: '#0B201B',
      accent: '#10B981',
      border: '#163830',
      text: '#ECFDF5',
    },
  },
  {
    id: 'ocean',
    name: 'Abyss',
    description: 'Indigo & cyan glow',
    polarity: 'dark',
    swatches: {
      bg: '#090D1F',
      surface: '#101733',
      accent: '#22D3EE',
      border: '#202D54',
      text: '#EEF2FF',
    },
  },
  {
    id: 'sunset',
    name: 'Ember',
    description: 'Warm plum & amber',
    polarity: 'dark',
    swatches: {
      bg: '#160E16',
      surface: '#221520',
      accent: '#F59E0B',
      border: '#3C2537',
      text: '#FFF7ED',
    },
  },
  {
    id: 'paper',
    name: 'Warm Paper',
    description: 'Soft ivory & teal',
    polarity: 'light',
    swatches: {
      bg: '#F7F3EA',
      surface: '#FFFDF8',
      accent: '#0D9488',
      border: '#E5DEC9',
      text: '#1C1917',
    },
  },
];

export const VALID_THEME_IDS: ReadonlySet<ThemeId> = new Set(THEME_OPTIONS.map((t) => t.id));

export function normalizeThemeId(raw: unknown): ThemeId {
  if (typeof raw === 'string' && VALID_THEME_IDS.has(raw as ThemeId)) {
    return raw as ThemeId;
  }
  return 'dark';
}

export function getThemeMeta(id: ThemeId): ThemeMeta {
  return THEME_OPTIONS.find((t) => t.id === id) ?? THEME_OPTIONS[0];
}

export function getThemePolarity(id: ThemeId): 'dark' | 'light' {
  return getThemeMeta(id).polarity;
}
