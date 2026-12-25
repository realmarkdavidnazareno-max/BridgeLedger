import { isSafeAudioUrl, isSafeHttpsUrl, SOCIAL_LIMITS } from './social';

export interface SongCatalogItem {
  id: string;
  title: string;
  artist: string;
  category: string;
  audioUrl: string;
  artworkUrl?: string;
  durationSec?: number;
}

export interface SongCategoryOption {
  id: string;
  label: string;
}

export const SONG_CATEGORIES: ReadonlyArray<SongCategoryOption> = [
  { id: 'all', label: 'All' },
  { id: 'opm', label: 'OPM' },
  { id: 'mandopop', label: 'Mandopop' },
  { id: 'pop', label: 'Pop' },
  { id: 'kpop', label: 'K-Pop' },
  { id: 'lofi', label: 'Lo-Fi' },
  { id: 'rnb', label: 'R&B' },
  { id: 'hiphop', label: 'Hip-Hop' },
  { id: 'acoustic', label: 'Acoustic' },
  { id: 'indie', label: 'Indie' },
  { id: 'rock', label: 'Rock' },
  { id: 'edm', label: 'EDM' },
  { id: 'jazz', label: 'Jazz' },
  { id: 'love', label: 'Love' },
  { id: 'travel', label: 'Travel' },
];

const CATEGORY_LABELS = new Map<string, string>(
  SONG_CATEGORIES.map((cat) => [cat.id, cat.label])
);

export function getSongCategoryLabel(categoryId: string): string {
  return CATEGORY_LABELS.get(categoryId) || 'Music';
}

export function isSafeSongArtworkUrl(url: string | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 512) return false;
  return isSafeHttpsUrl(trimmed);
}

export function formatCatalogTrackTitle(track: Pick<SongCatalogItem, 'title' | 'artist'>): string {
  const title = (track.title || '').trim();
  const artist = (track.artist || '').trim();
  const combined = artist ? `${title} — ${artist}` : title || 'Attached song';
  return combined.slice(0, SOCIAL_LIMITS.audioTitleMax);
}

export function dedupeSongs(items: ReadonlyArray<SongCatalogItem>): SongCatalogItem[] {
  const seen = new Set<string>();
  const out: SongCatalogItem[] = [];
  for (const item of items) {
    if (!item.id || seen.has(item.id)) continue;
    if (!isSafeAudioUrl(item.audioUrl)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export function filterSongCatalog(
  songs: ReadonlyArray<SongCatalogItem>,
  category: string,
  queryText: string
): SongCatalogItem[] {
  const normalizedCat = (category || 'all').toLowerCase();
  const q = queryText.trim().toLowerCase();

  return songs.filter((song) => {
    if (normalizedCat !== 'all' && song.category !== normalizedCat) {
      return false;
    }
    if (!q) return true;
    const catLabel = getSongCategoryLabel(song.category).toLowerCase();
    return (
      song.title.toLowerCase().includes(q) ||
      song.artist.toLowerCase().includes(q) ||
      catLabel.includes(q)
    );
  });
}

export function mergeCatalogSongs(
  primary: ReadonlyArray<SongCatalogItem>,
  extras: ReadonlyArray<SongCatalogItem>
): SongCatalogItem[] {
  return dedupeSongs([...primary, ...extras]);
}
