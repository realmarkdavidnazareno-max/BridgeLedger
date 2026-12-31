import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Database,
  Download,
  FileText,
  Film,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  Music,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { LaptopStorageInfo } from '../lib/laptopClient';
import type { CommunityImportCounts } from '../lib/communityMigration';
import { formatRelativeSocialTime } from '../utils/social';
import {
  buildStorageObservabilityCsv,
  filterAndSortCollections,
  filterMediaObjects,
  formatStorageBytes,
  toMegabytes,
  type ClientCollectionStat,
  type ClientMediaFileStat,
  type CollectionGroupFilter,
  type CollectionSortField,
  type MediaKindFilter,
} from '../utils/storageObservability';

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
  collections: ClientCollectionStat[];
  mediaBreakdown: Array<{
    kind: 'video' | 'image' | 'audio' | 'document' | 'other';
    label: string;
    count: number;
    bytes: number;
    sharePercent: number;
  }>;
  largestMedia: ClientMediaFileStat[];
  history: Array<{
    date: string;
    label: string;
    collectionsBytes: number;
    mediaBytes: number;
    analyticsBytes: number;
    totalAppBytes: number;
    totalRecords: number;
    totalMediaFiles: number;
  }>;
  healthChecks: Array<{
    id: string;
    label: string;
    status: 'healthy' | 'warning' | 'attention';
    detail: string;
    metric: string;
  }>;
}

interface AdminStorageObservabilityViewProps {
  secToken: string;
  refreshTick: number;
  storageInfo: LaptopStorageInfo | null;
  storageStatus: 'checking' | 'persistent' | 'ephemeral';
  storageRulesLiveStatus: 'checking' | 'verified' | 'unpublished' | 'error';
  serverVideoCount: number;
  profileCount: number;
  migrateBusy: 'firestore' | 'export' | 'restore' | null;
  migrationSummary: CommunityImportCounts | null;
  onMigrateFromFirestore: () => void;
  onDownloadCommunityBackup: () => void;
  onRestoreCommunityBackup: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const CATEGORY_COLORS = ['#10B981', '#38BDF8', '#E4E4E7', '#A1A1AA'];
const MEDIA_COLORS: Record<string, string> = {
  video: '#10B981',
  image: '#38BDF8',
  audio: '#F59E0B',
  document: '#E4E4E7',
  other: '#71717A',
};

const GROUP_LABELS: Record<CollectionGroupFilter, string> = {
  all: 'All',
  personal: 'Personal & Couples',
  community: 'Community',
  system: 'System',
};

export const AdminStorageObservabilityView: React.FC<AdminStorageObservabilityViewProps> = ({
  secToken,
  refreshTick,
  storageInfo,
  storageStatus,
  storageRulesLiveStatus,
  migrateBusy,
  migrationSummary,
  onMigrateFromFirestore,
  onDownloadCommunityBackup,
  onRestoreCommunityBackup,
  onToast,
}) => {
  const [report, setReport] = useState<StorageObservabilityReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [livePolling, setLivePolling] = useState(true);
  const [chartMode, setChartMode] = useState<'trend' | 'categories'>('trend');

  const [groupFilter, setGroupFilter] = useState<CollectionGroupFilter>('all');
  const [colQuery, setColQuery] = useState('');
  const [sortBy, setSortBy] = useState<CollectionSortField>('bytes');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const [mediaKindFilter, setMediaKindFilter] = useState<MediaKindFilter>('all');
  const [mediaRefFilter, setMediaRefFilter] = useState<'all' | 'linked' | 'unlinked'>('all');
  const [cleaningChunks, setCleaningChunks] = useState(false);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const inFlightRef = useRef(false);

  const fetchObservability = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!secToken || inFlightRef.current) return;
      inFlightRef.current = true;
      if (opts?.silent) setSyncing(true);
      else setLoading(true);
      try {
        const res = await fetch('/api/admin/storage/observability', {
          cache: 'no-store',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${secToken}`,
          },
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'Could not load storage observability telemetry.');
        }
        const payload = (await res.json()) as StorageObservabilityReport;
        setReport(payload);
        setError(null);
      } catch (err) {
        if (!opts?.silent) {
          setError(
            err instanceof Error ? err.message : 'Could not load storage observability telemetry.'
          );
        }
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        setSyncing(false);
      }
    },
    [secToken]
  );

  useEffect(() => {
    void fetchObservability();
  }, [fetchObservability, refreshTick]);

  useEffect(() => {
    if (!livePolling) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchObservability({ silent: true });
      }
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [livePolling, fetchObservability]);

  const handleSort = (nextField: CollectionSortField) => {
    if (sortBy === nextField) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(nextField);
      setSortDir(nextField === 'name' ? 'asc' : 'desc');
    }
  };

  const handlePurgeChunks = async () => {
    if (!secToken || cleaningChunks) return;
    setCleaningChunks(true);
    try {
      const res = await fetch('/api/admin/storage/cleanup-chunks', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secToken}`,
        },
        body: JSON.stringify({ minAgeHours: 1 }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        removedFolders?: number;
        freedBytes?: number;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || 'Chunk cleanup failed.');
      }
      const removed = payload.removedFolders || 0;
      const freed = payload.freedBytes || 0;
      onToast(
        removed > 0
          ? `Removed ${removed} abandoned upload staging folder(s), freeing ${formatStorageBytes(freed)}.`
          : 'No abandoned staging folders older than 1 hour found.',
        'success'
      );
      void fetchObservability({ silent: true });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Chunk cleanup failed.', 'error');
    } finally {
      setCleaningChunks(false);
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const csv = buildStorageObservabilityCsv(report.collections);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `budgetledger-storage-observability-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onToast('Downloaded storage observability CSV report.', 'success');
  };

  const filteredCollections = useMemo(
    () =>
      filterAndSortCollections(report?.collections || [], {
        group: groupFilter,
        query: colQuery,
        sortBy,
        sortDir,
      }),
    [report?.collections, groupFilter, colQuery, sortBy, sortDir]
  );

  const filteredMedia = useMemo(
    () => filterMediaObjects(report?.largestMedia || [], mediaKindFilter, mediaRefFilter),
    [report?.largestMedia, mediaKindFilter, mediaRefFilter]
  );

  const historyChartData = useMemo(
    () =>
      (report?.history || []).map((pt) => ({
        label: pt.label,
        totalMB: toMegabytes(pt.totalAppBytes),
        mediaMB: toMegabytes(pt.mediaBytes),
        collectionsMB: toMegabytes(pt.collectionsBytes),
      })),
    [report?.history]
  );

  const categoryChartData = useMemo(
    () =>
      (report?.categoryTotals || []).map((cat) => ({
        name: cat.label,
        megabytes: toMegabytes(cat.bytes),
        bytes: cat.bytes,
        sharePercent: cat.sharePercent,
      })),
    [report?.categoryTotals]
  );

  const mediaPieData = useMemo(
    () => (report?.mediaBreakdown || []).filter((m) => m.bytes > 0 || m.count > 0),
    [report?.mediaBreakdown]
  );

  const maxCollectionBytes = useMemo(
    () => Math.max(1, ...(report?.collections.map((c) => c.bytes) || [1])),
    [report?.collections]
  );

  const tooltipStyle = {
    backgroundColor: '#121215',
    border: '1px solid #3F3F46',
    borderRadius: '10px',
    fontSize: '12px',
    color: '#F4F4F5',
    boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
  };

  const diskFreeGb =
    typeof report?.filesystem.diskFreeBytes === 'number'
      ? `${(report.filesystem.diskFreeBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
      : typeof storageInfo?.diskFreeBytes === 'number'
        ? `${(storageInfo.diskFreeBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
        : '—';

  const diskTotalGb =
    typeof report?.filesystem.diskTotalBytes === 'number'
      ? `${(report.filesystem.diskTotalBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
      : typeof storageInfo?.diskTotalBytes === 'number'
        ? `${(storageInfo.diskTotalBytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
        : null;

  return (
    <section className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
              Storage Observability &amp; Analytics
            </h2>
            <button
              type="button"
              onClick={() => setLivePolling((v) => !v)}
              title={livePolling ? 'Pause automatic disk scan' : 'Resume automatic disk scan'}
              className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                livePolling
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span className="relative flex h-2 w-2">
                {livePolling && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    livePolling ? 'bg-emerald-400' : 'bg-zinc-500'
                  }`}
                />
              </span>
              <span>{livePolling ? 'Live · 10s' : 'Paused'}</span>
              {livePolling ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
          </div>
          <p className="text-xs text-zinc-400">
            Real-time laptop disk capacity, collection footprint telemetry, media breakdown, and upload chunk hygiene.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {report && (
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 whitespace-nowrap">
              {syncing
                ? 'Scanning disk…'
                : `Scan ${report.scanDurationMs}ms · ${formatRelativeSocialTime(report.generatedAtMs)}`}
            </span>
          )}
          <button
            type="button"
            disabled={!report}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 text-xs font-medium text-zinc-300 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            disabled={loading || syncing}
            onClick={() => void fetchObservability({ silent: Boolean(report) })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading || syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Scan disk</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void fetchObservability()}
            className="px-2.5 py-1 rounded-md border border-amber-400/40 hover:bg-amber-500/20 text-amber-100 font-medium cursor-pointer whitespace-nowrap"
          >
            Retry scan
          </button>
        </div>
      )}

      {/* 5-Column Hairline Executive KPI Strip */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 divide-y xl:divide-y-0 divide-x divide-zinc-800/90">
        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Total app footprint</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? formatStorageBytes(report.summary.totalAppBytes) : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `${formatStorageBytes(report.summary.collectionsBytes)} DB · ${formatStorageBytes(report.summary.mediaBytes)} media`
              : 'Scanning storage…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Host disk free</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {diskFreeGb}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {diskTotalGb
              ? `${report?.filesystem.diskUsedPercent ?? 0}% used of ${diskTotalGb}`
              : 'Laptop disk mount'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Database records</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? report.summary.totalRecords.toLocaleString() : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report ? `Across ${report.summary.totalCollections} JSON stores` : 'Counting records…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Media objects</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? report.summary.totalMediaFiles.toLocaleString() : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `${report.summary.referencedMediaCount} linked · ${report.summary.unreferencedMediaCount} unlinked`
              : 'Inspecting media vault…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5 col-span-2 md:col-span-1">
          <p className="text-xs text-zinc-400">External DB quota</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            0%
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            Free Google Sign-In · Laptop disk
          </p>
        </div>
      </div>

      {/* Primary Charts Row: Growth & Category Allocation + Media Vault Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                {chartMode === 'trend'
                  ? 'Storage footprint trend (MB)'
                  : 'Footprint allocation by domain (MB)'}
              </h3>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
              <button
                type="button"
                onClick={() => setChartMode('trend')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  chartMode === 'trend'
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Growth trend
              </button>
              <button
                type="button"
                onClick={() => setChartMode('categories')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  chartMode === 'categories'
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                By domain
              </button>
            </div>
          </div>

          <div className="p-5 h-[280px] flex-1">
            {loading && !report ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-zinc-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Scanning storage metrics…</span>
              </div>
            ) : chartMode === 'trend' ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={historyChartData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="blStorageTotal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="blStorageMedia" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#71717A', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#71717A', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="totalMB"
                    name="Total App (MB)"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#blStorageTotal)"
                  />
                  <Area
                    type="monotone"
                    dataKey="mediaMB"
                    name="Media Vault (MB)"
                    stroke="#38BDF8"
                    strokeWidth={1.75}
                    fill="url(#blStorageMedia)"
                  />
                  <Area
                    type="monotone"
                    dataKey="collectionsMB"
                    name="JSON Stores (MB)"
                    stroke="#E4E4E7"
                    strokeWidth={1.5}
                    fillOpacity={0}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={categoryChartData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fill: '#A1A1AA', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#71717A', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    contentStyle={tooltipStyle}
                  />
                  <Bar dataKey="megabytes" name="Size (MB)" radius={[4, 4, 0, 0]}>
                    {categoryChartData.map((entry, idx) => (
                      <Cell key={entry.name} fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Media Type Mix + Staging Chunks */}
        <div className="xl:col-span-4 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">Media vault composition</h3>
            <span className="text-xs font-mono tabular-nums text-zinc-400">
              {report ? formatStorageBytes(report.summary.mediaBytes) : '—'}
            </span>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative w-[124px] h-[124px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={mediaPieData.length > 0 ? mediaPieData : [{ kind: 'empty', bytes: 1 }]}
                      dataKey="bytes"
                      nameKey="label"
                      innerRadius={38}
                      outerRadius={54}
                      strokeWidth={0}
                      paddingAngle={mediaPieData.length > 0 ? 3 : 0}
                    >
                      {mediaPieData.length > 0 ? (
                        mediaPieData.map((entry) => (
                          <Cell
                            key={entry.kind}
                            fill={MEDIA_COLORS[entry.kind] || '#71717A'}
                          />
                        ))
                      ) : (
                        <Cell fill="#27272A" />
                      )}
                    </Pie>
                    {mediaPieData.length > 0 && <Tooltip contentStyle={tooltipStyle} />}
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-base font-semibold font-mono tabular-nums text-zinc-100 leading-none">
                    {report?.summary.totalMediaFiles ?? 0}
                  </span>
                  <span className="text-[10px] text-zinc-500 mt-0.5">files</span>
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-2 text-xs">
                {(report?.mediaBreakdown || []).slice(0, 4).map((m) => (
                  <div key={m.kind} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-zinc-300 truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: MEDIA_COLORS[m.kind] || '#71717A' }}
                      />
                      {m.label}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400 shrink-0">
                      {m.count} · {formatStorageBytes(m.bytes)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="text-zinc-300 font-medium">Upload staging chunks</p>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  {report
                    ? `${report.summary.staleChunkCount} stale (${formatStorageBytes(report.summary.staleChunkBytes)})`
                    : 'Checking staging…'}
                </p>
              </div>
              <button
                type="button"
                disabled={cleaningChunks || !report || report.summary.staleChunkCount === 0}
                onClick={() => void handlePurgeChunks()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
              >
                {cleaningChunks ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Trash2 className="w-3.5 h-3.5" />
                )}
                <span>Clean chunks</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Collection Telemetry Data Grid */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800/90 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Collection Footprint &amp; Record Analytics
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Per-collection storage utilization inside your laptop database directory. Zero personal user contents are exposed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
              {(['all', 'personal', 'community', 'system'] as const).map((group) => (
                <button
                  key={group}
                  type="button"
                  onClick={() => setGroupFilter(group)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    groupFilter === group
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {GROUP_LABELS[group]}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={colQuery}
                onChange={(e) => setColQuery(e.target.value)}
                placeholder="Filter collections…"
                aria-label="Filter collections"
                className="w-44 pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
                <th className="py-2.5 px-5">
                  <button
                    type="button"
                    onClick={() => handleSort('name')}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>Collection</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4">Domain</th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('records')}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>Records</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('bytes')}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>Disk Size</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('avg')}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>Avg / Record</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-4">Share</th>
                <th className="py-2.5 px-5 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('updated')}
                    className="inline-flex items-center gap-1 hover:text-zinc-100 cursor-pointer"
                  >
                    <span>Updated</span>
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-xs">
              {loading && !report ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-500">
                    Loading collection metrics…
                  </td>
                </tr>
              ) : filteredCollections.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-zinc-500">
                    No collections match this filter.
                  </td>
                </tr>
              ) : (
                filteredCollections.map((col) => {
                  const barPct = Math.max(
                    col.bytes > 0 ? 4 : 0,
                    Math.round((col.bytes / maxCollectionBytes) * 100)
                  );
                  return (
                    <tr key={col.name} className="hover:bg-zinc-800/30 transition-colors">
                      <td className="py-2.5 px-5">
                        <div className="min-w-0">
                          <p className="font-medium text-zinc-100">{col.label}</p>
                          <p className="text-[11px] font-mono text-zinc-500">{col.name}.json</p>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-zinc-400 whitespace-nowrap">
                        {col.group === 'personal'
                          ? 'Personal & Couples'
                          : col.group === 'community'
                            ? 'Community'
                            : 'System'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                        {col.recordCount.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-100 font-medium whitespace-nowrap">
                        {formatStorageBytes(col.bytes)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                        {col.recordCount > 0 ? formatStorageBytes(col.avgBytesPerRecord) : '—'}
                      </td>
                      <td className="py-2.5 px-4 w-36">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-500"
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-zinc-400 w-10 text-right">
                            {col.sharePercent}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-zinc-500 whitespace-nowrap">
                        {col.updatedAtMs ? formatRelativeSocialTime(col.updatedAtMs) : 'Empty'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Largest Media Assets + Operational Diagnostics Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Media Assets Table */}
        <div className="lg:col-span-7 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">Largest stored media objects</h3>
              <p className="text-[11px] text-zinc-500">
                Top files by size inside your media directory
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Filter media type"
                value={mediaKindFilter}
                onChange={(e) => setMediaKindFilter(e.target.value as MediaKindFilter)}
                className="px-2.5 py-1 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600"
              >
                <option value="all">All types</option>
                <option value="video">Videos</option>
                <option value="image">Photos</option>
                <option value="audio">Audio</option>
                <option value="document">Documents</option>
              </select>
              <select
                aria-label="Filter reference status"
                value={mediaRefFilter}
                onChange={(e) =>
                  setMediaRefFilter(e.target.value as 'all' | 'linked' | 'unlinked')
                }
                className="px-2.5 py-1 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600"
              >
                <option value="all">All links</option>
                <option value="linked">Linked</option>
                <option value="unlinked">Unlinked</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse min-w-[460px]">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-500">
                  <th className="py-2.5 px-5">File ID</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Reference</th>
                  <th className="py-2.5 px-5 text-right">Size</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 text-xs">
                {filteredMedia.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-12 text-center text-zinc-500">
                      {report?.summary.totalMediaFiles === 0
                        ? 'No uploaded media files on laptop disk yet.'
                        : 'No media objects match the current filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredMedia.slice(0, 10).map((file) => {
                    const KindIcon =
                      file.kind === 'video'
                        ? Film
                        : file.kind === 'image'
                          ? ImageIcon
                          : file.kind === 'audio'
                            ? Music
                            : FileText;
                    return (
                      <tr key={file.id} className="hover:bg-zinc-800/30 transition-colors">
                        <td className="py-2.5 px-5 font-mono text-zinc-200 max-w-[200px] truncate">
                          <span className="inline-flex items-center gap-2">
                            <KindIcon className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                            <span className="truncate">{file.id}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-zinc-400 uppercase font-mono text-[11px]">
                          {file.ext}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={
                              file.referenced ? 'text-emerald-400 font-medium' : 'text-amber-400'
                            }
                          >
                            {file.referenced ? 'Linked' : 'Unlinked'}
                          </span>
                        </td>
                        <td className="py-2.5 px-5 text-right font-mono tabular-nums text-zinc-100 whitespace-nowrap">
                          {formatStorageBytes(file.bytes)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Storage Health Diagnostics & Paths */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-zinc-100">Storage health &amp; paths</h3>
            </div>
            <span className="text-[11px] font-medium text-emerald-400">
              {storageStatus === 'persistent' && storageRulesLiveStatus === 'verified'
                ? 'Verified disk'
                : 'Monitoring'}
            </span>
          </div>

          <div className="divide-y divide-zinc-800/70 flex-1">
            {(report?.healthChecks || []).map((check) => (
              <div key={check.id} className="px-5 py-3 flex items-start justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5 min-w-0">
                  {check.status === 'healthy' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium text-zinc-100">{check.label}</p>
                    <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                      {check.detail}
                    </p>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-zinc-300 whitespace-nowrap shrink-0">
                  {check.metric}
                </span>
              </div>
            ))}

            <dl className="px-5 py-3 space-y-2 text-[11px] bg-zinc-950/40">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-zinc-500">Database path</dt>
                <dd className="font-mono text-zinc-300 truncate max-w-[240px]">
                  {report?.filesystem.dbDir || storageInfo?.dbDir || './laptop-db'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-zinc-500">Media directory</dt>
                <dd className="font-mono text-zinc-300 truncate max-w-[240px]">
                  {report?.filesystem.mediaDir || 'laptop-db/media'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Existing User Data Migration & Backups */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Existing User Data &amp; Community Migration
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Personal finances &amp; Couples 365 import automatically on Google Sign-In. Migrate legacy Firebase Community records or download portable JSON backups here.
            </p>
          </div>
          <Database className="w-4 h-4 text-emerald-400 shrink-0" />
        </div>
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onMigrateFromFirestore}
              disabled={migrateBusy !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
            >
              {migrateBusy === 'firestore' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5" />
              )}
              <span>Import Existing Firebase Community Data -&gt; Laptop Disk</span>
            </button>
            <button
              type="button"
              onClick={onDownloadCommunityBackup}
              disabled={migrateBusy !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-zinc-700 hover:bg-zinc-800 disabled:opacity-60 text-zinc-200 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
            >
              {migrateBusy === 'export' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Download Community Backup (.json)</span>
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              disabled={migrateBusy !== null}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-zinc-700 hover:bg-zinc-800 disabled:opacity-60 text-zinc-200 text-xs font-medium cursor-pointer transition-colors whitespace-nowrap"
            >
              {migrateBusy === 'restore' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>Restore Community Backup (.json)</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              onChange={onRestoreCommunityBackup}
              className="hidden"
            />
          </div>

          {migrationSummary && (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums">
              <span>Profiles: {migrationSummary.profilesImported}</span>
              <span>Follows: {migrationSummary.followEdgesImported}</span>
              <span>Posts/Reels/Daylife: {migrationSummary.postsImported}</span>
              <span>Comments: {migrationSummary.commentsImported}</span>
              <span>DMs: {migrationSummary.conversationsImported}</span>
              <span>Forums: {migrationSummary.forumsImported}</span>
              <span>Badges: {migrationSummary.badgesImported}</span>
              <span>Promos: {migrationSummary.promosImported}</span>
            </div>
          )}
        </div>
      </div>

      {/* Data Visibility Boundaries */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-100">Data visibility boundaries</h3>
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-500">
              <th className="py-2.5 px-5">Collection / Area</th>
              <th className="py-2.5 px-5">Admin Console Access</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            <tr>
              <td className="py-2.5 px-5 text-zinc-200">Public profiles, posts &amp; badges</td>
              <td className="py-2.5 px-5 text-emerald-400 font-medium">Visible / manageable</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-zinc-200">Storage sizes, record counts &amp; media metadata</td>
              <td className="py-2.5 px-5 text-emerald-400 font-medium">
                Aggregate telemetry only (zero PII)
              </td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-zinc-200">Video Showcase &amp; Ads</td>
              <td className="py-2.5 px-5 text-zinc-300">Managed here (showcase is console-only)</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-zinc-200">Budgets, balances, journals &amp; DMs</td>
              <td className="py-2.5 px-5 text-zinc-500">Strictly private to each user</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
};
