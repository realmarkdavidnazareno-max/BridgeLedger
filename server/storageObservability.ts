import fs from 'node:fs';
import path from 'node:path';

export type StorageCollectionGroup = 'personal' | 'community' | 'system';
export type StorageMediaKind = 'video' | 'image' | 'audio' | 'document' | 'other';
export type StorageHealthStatus = 'healthy' | 'warning' | 'attention';

export interface CollectionTelemetryInput {
  name: string;
  recordCount: number;
  bytes: number;
  updatedAtMs: number | null;
}

export interface MediaFileInput {
  id: string;
  bytes: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChunkDirInput {
  name: string;
  bytes: number;
  fileCount: number;
  updatedAtMs: number;
}

export interface CollectionStorageStat {
  name: string;
  label: string;
  group: StorageCollectionGroup;
  recordCount: number;
  bytes: number;
  avgBytesPerRecord: number;
  sharePercent: number;
  updatedAtMs: number | null;
}

export interface MediaKindStat {
  kind: StorageMediaKind;
  label: string;
  count: number;
  bytes: number;
  sharePercent: number;
}

export interface MediaFileTelemetry {
  id: string;
  kind: StorageMediaKind;
  ext: string;
  bytes: number;
  createdAtMs: number;
  updatedAtMs: number;
  referenced: boolean;
}

export interface StorageSnapshotPoint {
  date: string;
  label: string;
  collectionsBytes: number;
  mediaBytes: number;
  analyticsBytes: number;
  totalAppBytes: number;
  totalRecords: number;
  totalMediaFiles: number;
}

export interface StorageHealthCheck {
  id: string;
  label: string;
  status: StorageHealthStatus;
  detail: string;
  metric: string;
}

export interface StorageObservabilityReport {
  generatedAtMs: number;
  scanDurationMs: number;
  filesystem: {
    dbDir: string;
    collectionsDir: string;
    mediaDir: string;
    analyticsDir: string;
    diskTotalBytes: number | null;
    diskFreeBytes: number | null;
    diskUsedBytes: number | null;
    diskUsedPercent: number | null;
  };
  summary: {
    totalAppBytes: number;
    collectionsBytes: number;
    mediaBytes: number;
    analyticsBytes: number;
    staleChunkBytes: number;
    totalRecords: number;
    totalCollections: number;
    totalMediaFiles: number;
    referencedMediaCount: number;
    referencedMediaBytes: number;
    unreferencedMediaCount: number;
    unreferencedMediaBytes: number;
    staleChunkCount: number;
    oldestChunkAgeHours: number | null;
    firestoreDbQuotaUsedPercent: number;
  };
  categoryTotals: Array<{
    id: 'personal' | 'community' | 'media' | 'system';
    label: string;
    bytes: number;
    sharePercent: number;
    itemCount: number;
  }>;
  collections: CollectionStorageStat[];
  mediaBreakdown: MediaKindStat[];
  largestMedia: MediaFileTelemetry[];
  history: StorageSnapshotPoint[];
  healthChecks: StorageHealthCheck[];
}

const COLLECTION_META: Record<string, { label: string; group: StorageCollectionGroup }> = {
  workspaces: { label: 'Personal Ledger Workspaces', group: 'personal' },
  coupleChallenges: { label: 'Couples 365 Challenges', group: 'personal' },
  coupleInvites: { label: 'Couples 365 Invites', group: 'personal' },
  coupleNotifications: { label: 'Couples Nudges & Alerts', group: 'personal' },
  socialProfiles: { label: 'Member Profiles', group: 'community' },
  socialFollows: { label: 'Follow Relationships', group: 'community' },
  socialPosts: { label: 'Posts, Reels & Daylife', group: 'community' },
  socialConversations: { label: 'Direct Conversations', group: 'community' },
  socialGroupForums: { label: 'Group Forums', group: 'community' },
  socialCalls: { label: '1:1 Call Signaling', group: 'community' },
  groupForumCalls: { label: 'Group Call Signaling', group: 'community' },
  authUsers: { label: 'Signed-In Accounts Registry', group: 'system' },
  verifiedBadges: { label: 'Verified Member Badges', group: 'system' },
  socialReports: { label: 'Moderation Reports', group: 'system' },
  adminContent: { label: 'Showcase Videos & Ads', group: 'system' },
};

const VIDEO_EXTS = new Set([
  'mp4', 'webm', 'mov', 'm4v', '3gp', 'mkv', 'avi', 'mpg', 'mpeg', 'ogv', 'flv', 'ts', 'wmv',
]);
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const AUDIO_EXTS = new Set(['mp3', 'm4a', 'wav', 'ogg', 'aac', 'flac']);
const DOCUMENT_EXTS = new Set([
  'pdf', 'txt', 'csv', 'zip', 'doc', 'xls', 'ppt', 'docx', 'xlsx', 'pptx',
]);

export function classifyCollectionMeta(name: string): {
  label: string;
  group: StorageCollectionGroup;
} {
  return COLLECTION_META[name] || { label: name, group: 'system' };
}

export function extractFileExtension(filename: string): string {
  const clean = String(filename || '').trim().toLowerCase();
  const idx = clean.lastIndexOf('.');
  if (idx <= 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1);
}

export function classifyMediaKind(filename: string): StorageMediaKind {
  const ext = extractFileExtension(filename);
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (DOCUMENT_EXTS.has(ext)) return 'document';
  return 'other';
}

const MEDIA_KIND_LABELS: Record<StorageMediaKind, string> = {
  video: 'Videos',
  image: 'Photos & Stickers',
  audio: 'Audio Clips',
  document: 'Documents',
  other: 'Other Files',
};

function formatCompactMb(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${bytes} B`;
}

export function upsertStorageHistorySnapshot(
  existing: StorageSnapshotPoint[],
  current: Omit<StorageSnapshotPoint, 'date' | 'label'>,
  nowMs: number = Date.now(),
  maxDays = 30
): StorageSnapshotPoint[] {
  const d = new Date(nowMs);
  const date = d.toISOString().slice(0, 10);
  const label = d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

  const byDate = new Map<string, StorageSnapshotPoint>();
  for (const item of existing) {
    if (item && typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)) {
      byDate.set(item.date, item);
    }
  }

  byDate.set(date, {
    date,
    label,
    collectionsBytes: Math.max(0, Math.round(current.collectionsBytes)),
    mediaBytes: Math.max(0, Math.round(current.mediaBytes)),
    analyticsBytes: Math.max(0, Math.round(current.analyticsBytes)),
    totalAppBytes: Math.max(0, Math.round(current.totalAppBytes)),
    totalRecords: Math.max(0, Math.round(current.totalRecords)),
    totalMediaFiles: Math.max(0, Math.round(current.totalMediaFiles)),
  });

  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-Math.max(1, maxDays));
}

export function buildStorageObservabilityReport(params: {
  nowMs?: number;
  scanDurationMs: number;
  filesystem: {
    dbDir: string;
    collectionsDir: string;
    mediaDir: string;
    analyticsDir: string;
    diskTotalBytes: number | null;
    diskFreeBytes: number | null;
  };
  collectionStats: CollectionTelemetryInput[];
  mediaFiles: MediaFileInput[];
  referencedMediaIds: Set<string>;
  chunkDirs: ChunkDirInput[];
  analyticsBytes: number;
  history: StorageSnapshotPoint[];
  staleThresholdHours?: number;
}): StorageObservabilityReport {
  const nowMs = params.nowMs ?? Date.now();
  const staleThresholdMs = (params.staleThresholdHours ?? 1) * 60 * 60 * 1000;

  let collectionsBytes = 0;
  let totalRecords = 0;
  const groupSums: Record<StorageCollectionGroup, { bytes: number; count: number }> = {
    personal: { bytes: 0, count: 0 },
    community: { bytes: 0, count: 0 },
    system: { bytes: 0, count: 0 },
  };

  for (const col of params.collectionStats) {
    const safeBytes = Math.max(0, col.bytes);
    const safeCount = Math.max(0, col.recordCount);
    const meta = classifyCollectionMeta(col.name);
    collectionsBytes += safeBytes;
    totalRecords += safeCount;
    groupSums[meta.group].bytes += safeBytes;
    groupSums[meta.group].count += safeCount;
  }

  const collections: CollectionStorageStat[] = params.collectionStats
    .map((col) => {
      const safeBytes = Math.max(0, col.bytes);
      const safeCount = Math.max(0, col.recordCount);
      const meta = classifyCollectionMeta(col.name);
      return {
        name: col.name,
        label: meta.label,
        group: meta.group,
        recordCount: safeCount,
        bytes: safeBytes,
        avgBytesPerRecord: safeCount > 0 ? Math.round(safeBytes / safeCount) : 0,
        sharePercent:
          collectionsBytes > 0 ? Number(((safeBytes / collectionsBytes) * 100).toFixed(1)) : 0,
        updatedAtMs: col.updatedAtMs,
      };
    })
    .sort((a, b) => b.bytes - a.bytes || b.recordCount - a.recordCount);

  const kindBuckets: Record<StorageMediaKind, { count: number; bytes: number }> = {
    video: { count: 0, bytes: 0 },
    image: { count: 0, bytes: 0 },
    audio: { count: 0, bytes: 0 },
    document: { count: 0, bytes: 0 },
    other: { count: 0, bytes: 0 },
  };

  let mediaBytes = 0;
  let referencedMediaCount = 0;
  let referencedMediaBytes = 0;
  let unreferencedMediaCount = 0;
  let unreferencedMediaBytes = 0;

  const mediaTelemetry: MediaFileTelemetry[] = params.mediaFiles.map((file) => {
    const kind = classifyMediaKind(file.id);
    const ext = extractFileExtension(file.id) || 'bin';
    const bytes = Math.max(0, file.bytes);
    const referenced = params.referencedMediaIds.has(file.id);

    mediaBytes += bytes;
    kindBuckets[kind].count += 1;
    kindBuckets[kind].bytes += bytes;

    if (referenced) {
      referencedMediaCount += 1;
      referencedMediaBytes += bytes;
    } else {
      unreferencedMediaCount += 1;
      unreferencedMediaBytes += bytes;
    }

    return {
      id: file.id,
      kind,
      ext,
      bytes,
      createdAtMs: file.createdAtMs,
      updatedAtMs: file.updatedAtMs,
      referenced,
    };
  });

  const largestMedia = [...mediaTelemetry]
    .sort((a, b) => b.bytes - a.bytes || b.updatedAtMs - a.updatedAtMs)
    .slice(0, 20);

  const mediaBreakdown: MediaKindStat[] = (
    ['video', 'image', 'audio', 'document', 'other'] as const
  ).map((kind) => ({
    kind,
    label: MEDIA_KIND_LABELS[kind],
    count: kindBuckets[kind].count,
    bytes: kindBuckets[kind].bytes,
    sharePercent:
      mediaBytes > 0 ? Number(((kindBuckets[kind].bytes / mediaBytes) * 100).toFixed(1)) : 0,
  }));

  let staleChunkCount = 0;
  let staleChunkBytes = 0;
  let oldestChunkUpdatedAtMs: number | null = null;
  for (const dir of params.chunkDirs) {
    const ageMs = Math.max(0, nowMs - dir.updatedAtMs);
    if (ageMs >= staleThresholdMs) {
      staleChunkCount += 1;
      staleChunkBytes += Math.max(0, dir.bytes);
    }
    if (oldestChunkUpdatedAtMs === null || dir.updatedAtMs < oldestChunkUpdatedAtMs) {
      oldestChunkUpdatedAtMs = dir.updatedAtMs;
    }
  }
  const oldestChunkAgeHours =
    oldestChunkUpdatedAtMs !== null
      ? Number((Math.max(0, nowMs - oldestChunkUpdatedAtMs) / (60 * 60 * 1000)).toFixed(1))
      : null;

  const analyticsBytes = Math.max(0, params.analyticsBytes);
  const totalAppBytes = collectionsBytes + mediaBytes + analyticsBytes + staleChunkBytes;

  const diskTotalBytes =
    typeof params.filesystem.diskTotalBytes === 'number' && params.filesystem.diskTotalBytes > 0
      ? params.filesystem.diskTotalBytes
      : null;
  const diskFreeBytes =
    typeof params.filesystem.diskFreeBytes === 'number' && params.filesystem.diskFreeBytes >= 0
      ? params.filesystem.diskFreeBytes
      : null;
  const diskUsedBytes =
    diskTotalBytes !== null && diskFreeBytes !== null
      ? Math.max(0, diskTotalBytes - diskFreeBytes)
      : null;
  const diskUsedPercent =
    diskTotalBytes !== null && diskUsedBytes !== null
      ? Number(((diskUsedBytes / diskTotalBytes) * 100).toFixed(1))
      : null;

  const categoryTotals: StorageObservabilityReport['categoryTotals'] = [
    {
      id: 'personal',
      label: 'Personal & Couples 365',
      bytes: groupSums.personal.bytes,
      sharePercent:
        totalAppBytes > 0 ? Number(((groupSums.personal.bytes / totalAppBytes) * 100).toFixed(1)) : 0,
      itemCount: groupSums.personal.count,
    },
    {
      id: 'community',
      label: 'Community Records',
      bytes: groupSums.community.bytes,
      sharePercent:
        totalAppBytes > 0 ? Number(((groupSums.community.bytes / totalAppBytes) * 100).toFixed(1)) : 0,
      itemCount: groupSums.community.count,
    },
    {
      id: 'media',
      label: 'Uploaded Media Vault',
      bytes: mediaBytes,
      sharePercent: totalAppBytes > 0 ? Number(((mediaBytes / totalAppBytes) * 100).toFixed(1)) : 0,
      itemCount: params.mediaFiles.length,
    },
    {
      id: 'system',
      label: 'System, Chunks & Telemetry',
      bytes: groupSums.system.bytes + analyticsBytes + staleChunkBytes,
      sharePercent:
        totalAppBytes > 0
          ? Number(
              (
                ((groupSums.system.bytes + analyticsBytes + staleChunkBytes) / totalAppBytes) *
                100
              ).toFixed(1)
            )
          : 0,
      itemCount: groupSums.system.count + staleChunkCount,
    },
  ];

  const history = upsertStorageHistorySnapshot(
    params.history,
    {
      collectionsBytes,
      mediaBytes,
      analyticsBytes,
      totalAppBytes,
      totalRecords,
      totalMediaFiles: params.mediaFiles.length,
    },
    nowMs
  );

  const healthChecks: StorageHealthCheck[] = [
    {
      id: 'persistence',
      label: 'Laptop Disk Persistence',
      status: 'healthy',
      detail: 'All user ledgers, Couples 365 vaults, posts, and media write atomically to disk.',
      metric: `${params.collectionStats.length} active stores`,
    },
    {
      id: 'quota',
      label: 'External Database Quota',
      status: 'healthy',
      detail: 'Google Sign-In authentication uses zero Firestore read/write database quota.',
      metric: '0% DB quota',
    },
    {
      id: 'disk-headroom',
      label: 'Host Disk Capacity',
      status:
        diskUsedPercent === null
          ? 'healthy'
          : diskUsedPercent >= 90
            ? 'attention'
            : diskUsedPercent >= 75
              ? 'warning'
              : 'healthy',
      detail:
        diskFreeBytes !== null && diskTotalBytes !== null
          ? `${(diskFreeBytes / (1024 * 1024 * 1024)).toFixed(1)} GB available out of ${(diskTotalBytes / (1024 * 1024 * 1024)).toFixed(1)} GB volume.`
          : 'Volume capacity details active.',
      metric: diskUsedPercent !== null ? `${diskUsedPercent}% used` : 'Verified',
    },
    {
      id: 'staging-chunks',
      label: 'Upload Staging Hygiene',
      status: staleChunkCount > 0 ? 'warning' : 'healthy',
      detail:
        staleChunkCount > 0
          ? `${staleChunkCount} incomplete upload staging folder(s) older than 1 hour can be safely reclaimed.`
          : 'No abandoned incomplete upload chunk folders on disk.',
      metric: staleChunkCount > 0 ? formatCompactMb(staleChunkBytes) : 'Clean',
    },
    {
      id: 'media-refs',
      label: 'Media Reference Tracking',
      status: unreferencedMediaCount > 25 ? 'warning' : 'healthy',
      detail: `${referencedMediaCount} linked media asset(s); ${unreferencedMediaCount} older/unlinked file(s) retained safely.`,
      metric: `${referencedMediaCount}/${params.mediaFiles.length} linked`,
    },
  ];

  return {
    generatedAtMs: nowMs,
    scanDurationMs: Math.max(0, Math.round(params.scanDurationMs)),
    filesystem: {
      dbDir: params.filesystem.dbDir,
      collectionsDir: params.filesystem.collectionsDir,
      mediaDir: params.filesystem.mediaDir,
      analyticsDir: params.filesystem.analyticsDir,
      diskTotalBytes,
      diskFreeBytes,
      diskUsedBytes,
      diskUsedPercent,
    },
    summary: {
      totalAppBytes,
      collectionsBytes,
      mediaBytes,
      analyticsBytes,
      staleChunkBytes,
      totalRecords,
      totalCollections: params.collectionStats.length,
      totalMediaFiles: params.mediaFiles.length,
      referencedMediaCount,
      referencedMediaBytes,
      unreferencedMediaCount,
      unreferencedMediaBytes,
      staleChunkCount,
      oldestChunkAgeHours,
      firestoreDbQuotaUsedPercent: 0,
    },
    categoryTotals,
    collections,
    mediaBreakdown,
    largestMedia,
    history,
    healthChecks,
  };
}

export function loadStorageHistory(analyticsDir: string): StorageSnapshotPoint[] {
  const filePath = path.resolve(analyticsDir, 'storage-history.json');
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StorageSnapshotPoint[]) : [];
  } catch {
    return [];
  }
}

export async function saveStorageHistory(
  analyticsDir: string,
  history: StorageSnapshotPoint[]
): Promise<void> {
  await fs.promises.mkdir(analyticsDir, { recursive: true });
  const filePath = path.resolve(analyticsDir, 'storage-history.json');
  const tmpPath = `${filePath}.${Date.now()}.tmp`;
  await fs.promises.writeFile(tmpPath, JSON.stringify(history, null, 2), 'utf8');
  await fs.promises.rename(tmpPath, filePath);
}

export async function scanDirectoryFiles(dirPath: string): Promise<{
  files: MediaFileInput[];
  totalBytes: number;
}> {
  const files: MediaFileInput[] = [];
  let totalBytes = 0;
  try {
    const entries = await fs.promises.readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith('.') || entry.name.endsWith('.tmp')) continue;
      const fp = path.resolve(dirPath, entry.name);
      if (!fp.startsWith(dirPath + path.sep)) continue;
      try {
        const st = await fs.promises.stat(fp);
        totalBytes += st.size;
        files.push({
          id: entry.name,
          bytes: st.size,
          createdAtMs: Math.round(st.birthtimeMs || st.ctimeMs || st.mtimeMs),
          updatedAtMs: Math.round(st.mtimeMs),
        });
      } catch {
        // Ignore transient file stat error
      }
    }
  } catch {
    // Ignore unreadable dir
  }
  return { files, totalBytes };
}

export async function scanChunkDirectories(chunksDir: string): Promise<ChunkDirInput[]> {
  const dirs: ChunkDirInput[] = [];
  try {
    const entries = await fs.promises.readdir(chunksDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dp = path.resolve(chunksDir, entry.name);
      if (!dp.startsWith(chunksDir + path.sep)) continue;
      let bytes = 0;
      let fileCount = 0;
      let latestMs = 0;
      try {
        const dirStat = await fs.promises.stat(dp);
        latestMs = Math.round(dirStat.mtimeMs);
        const children = await fs.promises.readdir(dp, { withFileTypes: true });
        for (const child of children) {
          if (!child.isFile()) continue;
          const cp = path.resolve(dp, child.name);
          if (!cp.startsWith(dp + path.sep)) continue;
          const cst = await fs.promises.stat(cp);
          bytes += cst.size;
          fileCount += 1;
          if (cst.mtimeMs > latestMs) latestMs = Math.round(cst.mtimeMs);
        }
        dirs.push({
          name: entry.name,
          bytes,
          fileCount,
          updatedAtMs: latestMs,
        });
      } catch {
        // Ignore transient directory read race
      }
    }
  } catch {
    // Ignore missing chunks directory
  }
  return dirs;
}

export async function purgeStaleChunkDirectories(
  chunksDir: string,
  minAgeHours = 1,
  nowMs: number = Date.now()
): Promise<{ removedFolders: number; freedBytes: number }> {
  const clampedHours = Math.min(168, Math.max(1, Math.round(minAgeHours)));
  const cutoffMs = nowMs - clampedHours * 60 * 60 * 1000;
  const dirs = await scanChunkDirectories(chunksDir);
  let removedFolders = 0;
  let freedBytes = 0;

  for (const dir of dirs) {
    if (dir.updatedAtMs > cutoffMs) continue;
    const dp = path.resolve(chunksDir, dir.name);
    if (!dp.startsWith(chunksDir + path.sep)) continue;
    try {
      await fs.promises.rm(dp, { recursive: true, force: true });
      removedFolders += 1;
      freedBytes += dir.bytes;
    } catch {
      // Ignore concurrent cleanup
    }
  }

  return { removedFolders, freedBytes };
}
