import type { BadgeDisplayStyle, BadgeType, VerifiedBadge } from '../types';

export interface BadgePreset {
  id: BadgeType;
  name: string;
  defaultLabel: string;
  category: 'cute' | 'anime' | 'vip' | 'classic' | 'custom';
  accentColor: string;
  pillBg: string;
  pillText: string;
  pillBorder: string;
  description: string;
}

export const BADGE_PRESETS: readonly BadgePreset[] = [
  {
    id: 'cinnamoroll',
    name: 'Cinnamoroll',
    defaultLabel: 'Cinnamoroll',
    category: 'cute',
    accentColor: '#38BDF8',
    pillBg: 'linear-gradient(135deg, #F0F9FF 0%, #E0F2FE 55%, #FCE7F3 100%)',
    pillText: '#0369A1',
    pillBorder: '#7DD3FC',
    description: 'Fluffy cloud puppy with pastel sky bow & blush cheeks',
  },
  {
    id: 'anime',
    name: 'Anime Star',
    defaultLabel: 'Anime',
    category: 'anime',
    accentColor: '#A855F7',
    pillBg: 'linear-gradient(135deg, #FDF2F8 0%, #F3E8FF 52%, #E0F2FE 100%)',
    pillText: '#7E22CE',
    pillBorder: '#D8B4FE',
    description: 'Cel-shaded starburst crest with magenta-violet aura',
  },
  {
    id: 'sakura',
    name: 'Sakura',
    defaultLabel: 'Sakura',
    category: 'anime',
    accentColor: '#F472B6',
    pillBg: 'linear-gradient(135deg, #FFF1F2 0%, #FCE7F3 100%)',
    pillText: '#BE185D',
    pillBorder: '#F9A8D4',
    description: 'Soft Japanese cherry blossom with golden pollen pearls',
  },
  {
    id: 'cat',
    name: 'Neko Cat',
    defaultLabel: 'Neko',
    category: 'cute',
    accentColor: '#C084FC',
    pillBg: 'linear-gradient(135deg, #FAF5FF 0%, #FCE7F3 100%)',
    pillText: '#7E22CE',
    pillBorder: '#E9D5FF',
    description: 'Kawaii pastel kitty with pointed ears & tiny whiskers',
  },
  {
    id: 'crown',
    name: 'Royal Crown',
    defaultLabel: 'VIP',
    category: 'vip',
    accentColor: '#F59E0B',
    pillBg: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)',
    pillText: '#B45309',
    pillBorder: '#FCD34D',
    description: 'Golden jeweled crown for VIP founders & leaders',
  },
  {
    id: 'star',
    name: 'Idol Star',
    defaultLabel: 'Star',
    category: 'anime',
    accentColor: '#EAB308',
    pillBg: 'linear-gradient(135deg, #FEFCE8 0%, #E0F2FE 100%)',
    pillText: '#A16207',
    pillBorder: '#FDE047',
    description: 'Shimmering shooting star with glossy pastel trail',
  },
  {
    id: 'cyber',
    name: 'Cyber Neon',
    defaultLabel: 'Cyber',
    category: 'anime',
    accentColor: '#06B6D4',
    pillBg: 'linear-gradient(135deg, #0F172A 0%, #164E63 100%)',
    pillText: '#67E8F9',
    pillBorder: '#22D3EE',
    description: 'Electric cyan-magenta hexagonal cyber crest',
  },
  {
    id: 'ocean',
    name: 'Ocean Pearl',
    defaultLabel: 'Ocean',
    category: 'cute',
    accentColor: '#0EA5E9',
    pillBg: 'linear-gradient(135deg, #ECFEFF 0%, #E0F2FE 100%)',
    pillText: '#0E7490',
    pillBorder: '#67E8F9',
    description: 'Dreamy sea wave & glowing pearl droplet emblem',
  },
  {
    id: 'fire',
    name: 'Legend Flame',
    defaultLabel: 'Legend',
    category: 'vip',
    accentColor: '#F97316',
    pillBg: 'linear-gradient(135deg, #FFF7ED 0%, #FEE2E2 100%)',
    pillText: '#C2410C',
    pillBorder: '#FDBA74',
    description: 'Layered amber-crimson flame for top contributors',
  },
  {
    id: 'sparkle',
    name: 'Magic Prism',
    defaultLabel: 'Magic',
    category: 'cute',
    accentColor: '#8B5CF6',
    pillBg: 'linear-gradient(135deg, #F5F3FF 0%, #ECFDF5 55%, #FCE7F3 100%)',
    pillText: '#6D28D9',
    pillBorder: '#C4B5FD',
    description: 'Iridescent fairy crystal surrounded by star dust',
  },
  {
    id: 'green',
    name: 'Green Verified',
    defaultLabel: 'Verified',
    category: 'classic',
    accentColor: '#10B981',
    pillBg: 'linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 100%)',
    pillText: '#047857',
    pillBorder: '#6EE7B7',
    description: 'Classic emerald verified checkmark shield',
  },
  {
    id: 'custom',
    name: 'Custom',
    defaultLabel: 'Custom',
    category: 'custom',
    accentColor: '#6366F1',
    pillBg: 'linear-gradient(135deg, #EEF2FF 0%, #E0E7FF 100%)',
    pillText: '#4338CA',
    pillBorder: '#A5B4FC',
    description: 'Pick any emoji, color, label & icon or pill style',
  },
];

export const BADGE_PRESET_MAP: ReadonlyMap<BadgeType, BadgePreset> = new Map(
  BADGE_PRESETS.map((p) => [p.id, p])
);

export const VALID_BADGE_TYPES: ReadonlySet<BadgeType> = new Set(BADGE_PRESETS.map((p) => p.id));

export const BADGE_COLOR_SWATCHES = [
  '#38BDF8', // Sky (Cinnamoroll)
  '#F472B6', // Sakura Pink
  '#A855F7', // Anime Violet
  '#10B981', // Verified Emerald
  '#F59E0B', // Royal Gold
  '#F97316', // Flame Orange
  '#06B6D4', // Cyber Cyan
  '#F43F5E', // Rose Pop
  '#6366F1', // Indigo
  '#14B8A6', // Mint Teal
] as const;

export const CUSTOM_EMOJI_SUGGESTIONS = [
  '☁️',
  '🎀',
  '🌸',
  '⚡',
  '🦋',
  '🐾',
  '👑',
  '💎',
  '🌙',
  '🍓',
  '🐰',
  '🧸',
  '🔥',
  '✨',
  '🎮',
  '🎧',
  '🏆',
  '💖',
] as const;

export function isValidBadgeType(val: unknown): val is BadgeType {
  return typeof val === 'string' && VALID_BADGE_TYPES.has(val as BadgeType);
}

export function normalizeBadgeType(val: unknown): BadgeType {
  return isValidBadgeType(val) ? val : 'green';
}

export function normalizeBadgeStyle(val: unknown): BadgeDisplayStyle {
  return val === 'pill' ? 'pill' : 'icon';
}

export function normalizeBadgeColor(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed.toUpperCase() : undefined;
}

export function normalizeBadgeLabel(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.replace(/\s+/g, ' ').trim().slice(0, 28);
  return trimmed || undefined;
}

export function normalizeBadgeIcon(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim().slice(0, 16);
  return trimmed || undefined;
}

export function getBadgePreset(type: BadgeType | undefined): BadgePreset {
  return (type && BADGE_PRESET_MAP.get(type)) || BADGE_PRESET_MAP.get('green')!;
}

export function resolveBadgeLabel(badge: Pick<VerifiedBadge, 'badgeType' | 'customLabel'>): string {
  if (badge.customLabel && badge.customLabel.trim()) return badge.customLabel.trim();
  return getBadgePreset(badge.badgeType).defaultLabel;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getCustomPillColors(hex: string): {
  bg: string;
  text: string;
  border: string;
  glow: string;
} {
  return {
    bg: `linear-gradient(135deg, ${hexToRgba(hex, 0.14)} 0%, ${hexToRgba(hex, 0.24)} 100%)`,
    text: hex,
    border: hexToRgba(hex, 0.55),
    glow: hexToRgba(hex, 0.35),
  };
}
