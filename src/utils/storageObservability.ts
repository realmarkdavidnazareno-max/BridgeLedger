export type CollectionGroupFilter = 'all' | 'personal' | 'community' | 'system';
export type CollectionSortField = 'bytes' | 'records' | 'avg' | 'updated' | 'name';
export type MediaKindFilter = 'all' | 'video' | 'image' | 'audio' | 'document' | 'other';

export interface ClientCollectionStat {
  name: string;
  label: string;
  group: 'personal' | 'community' | 'system';
  recordCount: number;
  bytes: number;
  avgBytesPerRecord: number;
  sharePercent: number;
  updatedAtMs: number | null;
}

export interface ClientMediaFileStat {
  id: string;
  kind: 'video' | 'image' | 'audio' | 'document' | 'other';
  ext: string;
  bytes: number;
  createdAtMs: number;
  updatedAtMs: number;
  referenced: boolean;
}

export function formatStorageBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${Math.round(bytes)} B`;
}

export function toMegabytes(bytes: number): number {
  if (!Number.isFinite(bytes) || bytes <= 0) return 0;
  return Number((bytes / (1024 * 1024)).toFixed(2));
}

export function filterAndSortCollections(
  items: ClientCollectionStat[],
  options: {
    group: CollectionGroupFilter;
    query: string;
    sortBy: CollectionSortField;
    sortDir: 'asc' | 'desc';
  }
): ClientCollectionStat[] {
  const q = options.query.trim().toLowerCase();
  const dir = options.sortDir === 'asc' ? 1 : -1;

  return items
    .filter((item) => {
      if (options.group !== 'all' && item.group !== options.group) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      switch (options.sortBy) {
        case 'name':
          return dir * a.label.localeCompare(b.label);
        case 'records':
          return dir * (a.recordCount - b.recordCount);
        case 'avg':
          return dir * (a.avgBytesPerRecord - b.avgBytesPerRecord);
        case 'updated':
          return dir * ((a.updatedAtMs ?? 0) - (b.updatedAtMs ?? 0));
        case 'bytes':
        default:
          return dir * (a.bytes - b.bytes);
      }
    });
}

export function filterMediaObjects(
  items: ClientMediaFileStat[],
  kind: MediaKindFilter,
  refFilter: 'all' | 'linked' | 'unlinked' = 'all'
): ClientMediaFileStat[] {
  return items.filter((item) => {
    if (kind !== 'all' && item.kind !== kind) return false;
    if (refFilter === 'linked' && !item.referenced) return false;
    if (refFilter === 'unlinked' && item.referenced) return false;
    return true;
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/^[=+\-@]/.test(str)) return `'${str}`;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function buildStorageObservabilityCsv(collections: ClientCollectionStat[]): string {
  const header = [
    'collection_id',
    'label',
    'group',
    'records',
    'bytes',
    'avg_bytes_per_record',
    'share_percent',
    'updated_iso',
  ].join(',');

  const rows = collections.map((c) =>
    [
      escapeCsvCell(c.name),
      escapeCsvCell(c.label),
      escapeCsvCell(c.group),
      c.recordCount,
      c.bytes,
      c.avgBytesPerRecord,
      c.sharePercent,
      c.updatedAtMs ? new Date(c.updatedAtMs).toISOString() : '',
    ].join(',')
  );

  return [header, ...rows].join('\n');
}
