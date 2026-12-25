import type { SocialCollageLayout, SocialPost } from '../types';
import { isSafeMediaUrl } from './social';

export const MAX_COLLAGE_PHOTOS = 9;
export const MAX_COLLAGE_TOTAL_CHARS = 720_000;
export const MIN_COLLAGE_PHOTO_CHARS = 42_000;

export const COLLAGE_LAYOUT_IDS: ReadonlyArray<SocialCollageLayout> = [
  'auto',
  'grid',
  'split',
  'spotlight',
  'mosaic',
  'strip',
];

export interface CollageLayoutOption {
  id: SocialCollageLayout;
  label: string;
  shortHint: string;
}

export const COLLAGE_LAYOUT_OPTIONS: ReadonlyArray<CollageLayoutOption> = [
  { id: 'auto', label: 'Auto', shortHint: 'Smart fit' },
  { id: 'grid', label: 'Grid', shortHint: 'Balanced squares' },
  { id: 'split', label: 'Split', shortHint: 'Side by side' },
  { id: 'spotlight', label: 'Spotlight', shortHint: 'Hero + thumbs' },
  { id: 'mosaic', label: 'Mosaic', shortHint: 'Editorial bento' },
  { id: 'strip', label: 'Filmstrip', shortHint: 'Swipe gallery' },
];

export type ResolvedCollageLayout = Exclude<SocialCollageLayout, 'auto'>;

export function sanitizeCollageLayout(raw: unknown): SocialCollageLayout {
  if (
    raw === 'auto' ||
    raw === 'grid' ||
    raw === 'split' ||
    raw === 'spotlight' ||
    raw === 'mosaic' ||
    raw === 'strip'
  ) {
    return raw;
  }
  return 'auto';
}

export function resolveEffectiveCollageLayout(
  layout: SocialCollageLayout | undefined,
  photoCount: number
): ResolvedCollageLayout {
  const safe = sanitizeCollageLayout(layout);
  if (safe !== 'auto') return safe;
  if (photoCount <= 2) return 'split';
  if (photoCount === 3) return 'spotlight';
  if (photoCount === 4) return 'grid';
  return 'mosaic';
}

/**
 * Returns the maximum number of tiles visible inline on a post card before
 * showing a "+N" overflow overlay on the last visible tile.
 */
export function getVisibleTileLimit(
  resolvedLayout: ResolvedCollageLayout,
  photoCount: number
): number {
  if (photoCount <= 0) return 0;
  switch (resolvedLayout) {
    case 'strip':
      return photoCount;
    case 'split':
      return Math.min(photoCount, photoCount === 3 ? 3 : 4);
    case 'spotlight':
      return Math.min(photoCount, 4);
    case 'mosaic':
      return Math.min(photoCount, 5);
    case 'grid':
      return Math.min(photoCount, 9);
    default:
      return Math.min(photoCount, 4);
  }
}

/**
 * Extracts validated image URLs from a SocialPost. Falls back to [post.mediaUrl]
 * for standard single-photo posts so legacy posts and collages share one reader.
 */
export function getPostPhotoUrls(
  post: Pick<SocialPost, 'mediaType' | 'mediaUrl' | 'mediaUrls'>
): string[] {
  if (post.mediaType !== 'image') return [];
  const urls: string[] = [];
  if (Array.isArray(post.mediaUrls)) {
    for (const raw of post.mediaUrls) {
      if (typeof raw !== 'string') continue;
      const trimmed = raw.trim();
      if (!trimmed || !isSafeMediaUrl(trimmed, 'image')) continue;
      urls.push(trimmed);
      if (urls.length >= MAX_COLLAGE_PHOTOS) break;
    }
  }
  if (urls.length === 0 && typeof post.mediaUrl === 'string') {
    const fallback = post.mediaUrl.trim();
    if (fallback && isSafeMediaUrl(fallback, 'image')) {
      urls.push(fallback);
    }
  }
  return urls;
}

/**
 * Calculates a safe per-photo base64 character budget so that the full
 * Firestore SocialPost document (including mediaUrl copy + author avatar + metadata)
 * stays comfortably under Firestore's 1 MiB document size ceiling.
 */
export function computePerPhotoCharBudget(totalPhotoCount: number): number {
  const count = Math.max(1, Math.min(MAX_COLLAGE_PHOTOS, Math.round(totalPhotoCount)));
  if (count === 1) return 320_000;
  // Firestore stores mediaUrl (= mediaUrls[0]) plus all mediaUrls items -> count + 1 copies
  const effectiveSlots = count + 1;
  const budget = Math.floor(MAX_COLLAGE_TOTAL_CHARS / effectiveSlots);
  return Math.max(MIN_COLLAGE_PHOTO_CHARS, Math.min(200_000, budget));
}

export function estimateCollageFirestoreChars(urls: ReadonlyArray<string>): number {
  if (urls.length === 0) return 0;
  const sum = urls.reduce((acc, u) => acc + u.length, 0);
  return urls.length > 1 ? sum + urls[0].length : sum;
}

export function reorderCollageItems<T>(
  items: ReadonlyArray<T>,
  fromIndex: number,
  toIndex: number
): T[] {
  const copy = items.slice();
  if (
    fromIndex < 0 ||
    fromIndex >= copy.length ||
    toIndex < 0 ||
    toIndex >= copy.length ||
    fromIndex === toIndex
  ) {
    return copy;
  }
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export function removeCollageItem<T>(items: ReadonlyArray<T>, index: number): T[] {
  if (index < 0 || index >= items.length) return items.slice();
  return [...items.slice(0, index), ...items.slice(index + 1)];
}

export function getCollageLayoutLabel(layout: SocialCollageLayout | undefined): string {
  const safe = sanitizeCollageLayout(layout);
  return COLLAGE_LAYOUT_OPTIONS.find((opt) => opt.id === safe)?.label ?? 'Auto';
}
