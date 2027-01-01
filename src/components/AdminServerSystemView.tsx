import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  GitBranch,
  Globe,
  HardDrive,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import { formatRelativeSocialTime } from '../utils/social';
import { formatStorageBytes } from '../utils/storageObservability';

interface RouteMetricEntry {
  route: string;
  requests: number;
  status2xx: number;
  status4xx: number;
  status5xx: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  lastHitAtMs: number;
}

interface ServerSamplePoint {
  ts: number;
  label: string;
  requestsInWindow: number;
  avgLatencyMs: number;
  rssMB: number;
  heapUsedMB: number;
  systemMemUsedPercent: number;
}

interface ServiceReadinessItem {
  id: string;
  label: string;
  status: 'online' | 'degraded' | 'offline';
  detail: string;
  value: string;
}

export interface ServerSystemReport {
  generatedAtMs: number;
  runtime: {
    nodeVersion: string;
    platform: string;
    arch: string;
    pid: number;
    envMode: 'production' | 'development';
    port: number;
    uptimeSeconds: number;
    uptimeLabel: string;
    startedAtMs: number;
    isLikelyCloudContainer: boolean;
    dbDir: string;
    mediaDir: string;
  };
  resources: {
    rssBytes: number;
    heapUsedBytes: number;
    heapTotalBytes: number;
    externalBytes: number;
    systemTotalBytes: number;
    systemFreeBytes: number;
    systemUsedBytes: number;
    systemUsedPercent: number;
    cpuModel: string;
    cpuCores: number;
    loadAvg1m: number;
    loadAvg5m: number;
    loadAvg15m: number;
    diskTotalBytes: number | null;
    diskFreeBytes: number | null;
    diskUsedPercent: number | null;
  };
  traffic: {
    totalRequests: number;
    apiRequests: number;
    requestsPerMinute: number;
    status2xx: number;
    status3xx: number;
    status4xx: number;
    status5xx: number;
    errorRatePercent: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    trackingSinceMs: number;
  };
  history: ServerSamplePoint[];
  routes: RouteMetricEntry[];
  services: ServiceReadinessItem[];
  logs: Array<{
    id: number;
    ts: number;
    time: string;
    level: 'info' | 'warn' | 'error' | 'action';
    source: string;
    message: string;
  }>;
  tunnel: {
    installed: boolean;
    running: boolean;
    starting: boolean;
    publicUrl: string | null;
    startedAtMs: number | null;
    lastError: string | null;
  };
  gitUpdate: {
    gitAvailable: boolean;
    isRepo: boolean;
    branch: string | null;
    shortCommit: string | null;
    hasRemoteOrigin: boolean;
    dataDirSafe: true;
  };
  hosting: {
    billingRequired: false;
    monthlyCostUsd: 0;
    recommendedTunnelCommand: string;
    launcherFilename: string;
  };
}

interface AdminServerSystemViewProps {
  secToken: string;
  refreshTick: number;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const AdminServerSystemView: React.FC<AdminServerSystemViewProps> = ({
  secToken,
  refreshTick,
  onToast,
}) => {
  const [report, setReport] = useState<ServerSystemReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [livePolling, setLivePolling] = useState(true);
  const [chartMode, setChartMode] = useState<'traffic' | 'memory'>('traffic');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [downloadingLauncher, setDownloadingLauncher] = useState(false);
  const [logFilter, setLogFilter] = useState<'all' | 'http' | 'action' | 'error'>('all');
  const [copiedLog, setCopiedLog] = useState(false);
  const [showOptionalPcSetup, setShowOptionalPcSetup] = useState(false);
  const [gitRepoUrlInput, setGitRepoUrlInput] = useState('');
  const inFlightRef = useRef(false);

  const loadStatus = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!secToken || inFlightRef.current) return;
      inFlightRef.current = true;
      if (opts?.silent) setSyncing(true);
      else setLoading(true);
      try {
        const res = await fetch('/api/admin/server/status', {
          cache: 'no-store',
          credentials: 'include',
          headers: { Authorization: `Bearer ${secToken}` },
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'Could not load server system telemetry.');
        }
        const data = (await res.json()) as ServerSystemReport;
        setReport(data);
        setError(null);
      } catch (err) {
        if (!opts?.silent) {
          setError(
            err instanceof Error ? err.message : 'Could not load server system telemetry.'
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
    void loadStatus();
  }, [loadStatus, refreshTick]);

  useEffect(() => {
    if (!livePolling && !report?.tunnel?.starting) return;
    const intervalMs = report?.tunnel?.starting ? 2_000 : 5_000;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadStatus({ silent: true });
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [livePolling, report?.tunnel?.starting, loadStatus]);

  const runServerAction = async (
    action:
      | 'flush_caches'
      | 'reset_metrics'
      | 'verify_storage'
      | 'clear_logs'
      | 'self_check'
      | 'build_client'
      | 'pull_and_rebuild'
      | 'connect_github'
      | 'start_tunnel'
      | 'stop_tunnel',
    extraBody?: Record<string, unknown>
  ) => {
    if (!secToken || busyAction) return;
    setBusyAction(action);
    try {
      const res = await fetch('/api/admin/server/action', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secToken}`,
        },
        body: JSON.stringify({ action, ...(extraBody || {}) }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(payload.error || 'Server action failed.');
      }
      if (action === 'connect_github') {
        setGitRepoUrlInput('');
      }
      onToast(payload.message || 'Server action completed.', payload.ok ? 'success' : 'error');
      void loadStatus({ silent: true });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Server action failed.', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadLauncher = async () => {
    if (!secToken || downloadingLauncher) return;
    setDownloadingLauncher(true);
    try {
      const res = await fetch('/api/admin/server/launcher', {
        cache: 'no-store',
        credentials: 'include',
        headers: { Authorization: `Bearer ${secToken}` },
      });
      if (!res.ok) {
        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error || 'Could not download launcher script.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = report?.hosting.launcherFilename || 'start-budgetledger-server.bat';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('Downloaded free Windows laptop server launcher (.bat).', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not download launcher.', 'error');
    } finally {
      setDownloadingLauncher(false);
    }
  };

  const copyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(id);
      onToast('Copied command to clipboard.', 'info');
      window.setTimeout(() => setCopiedCmd((prev) => (prev === id ? null : prev)), 1800);
    } catch {
      onToast('Could not access clipboard.', 'error');
    }
  };

  const tooltipStyle = {
    backgroundColor: '#121215',
    border: '1px solid #3F3F46',
    borderRadius: '10px',
    fontSize: '12px',
    color: '#F4F4F5',
    boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
  };

  const chartData = useMemo(() => report?.history || [], [report?.history]);

  const filteredLogs = useMemo(() => {
    const all = report?.logs || [];
    return all.filter((entry) => {
      if (logFilter === 'all') return true;
      if (logFilter === 'http') return entry.source === 'http';
      if (logFilter === 'action') return entry.level === 'action';
      return entry.level === 'warn' || entry.level === 'error';
    });
  }, [report?.logs, logFilter]);

  const handleCopyLogs = async () => {
    const text = filteredLogs
      .map((l) => `[${l.time}] [${l.level.toUpperCase()}] [${l.source}] ${l.message}`)
      .join('\n');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLog(true);
      onToast('Copied server console log.', 'info');
      window.setTimeout(() => setCopiedLog(false), 1800);
    } catch {
      onToast('Could not access clipboard.', 'error');
    }
  };

  const selfHostSteps = useMemo(() => {
    const port = report?.runtime.port || 3000;
    return [
      {
        id: 'install',
        title: '1. Install dependencies & build once',
        desc: 'Run inside your downloaded or GitHub-synced project folder.',
        command: 'npm install && npm run build',
      },
      {
        id: 'start',
        title: '2. Start your free server (or double-click the .bat launcher)',
        desc: 'Stores Personal Ledger, Couples 365, Community, and media permanently on your disk.',
        command: 'npm start',
      },
      {
        id: 'tunnel',
        title: '3. Make it live online with free HTTPS ($0 billing)',
        desc: 'Gives phones and friends a live HTTPS URL directly to your laptop server.',
        command: `cloudflared tunnel --url http://localhost:${port}`,
      },
    ];
  }, [report?.runtime.port]);

  const onlineServicesCount = useMemo(
    () => (report?.services || []).filter((s) => s.status === 'online').length,
    [report?.services]
  );

  return (
    <section className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
              Server System &amp; Free Self-Hosting
            </h2>
            <button
              type="button"
              onClick={() => setLivePolling((v) => !v)}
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
              <span>{livePolling ? 'Live · 5s' : 'Paused'}</span>
              {livePolling ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
          </div>
          <p className="text-xs text-zinc-400">
            Real-time Node.js server process monitor, live API latency &amp; traffic metrics, service readiness, and zero-billing laptop launcher.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {report && (
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 whitespace-nowrap">
              {syncing ? 'Refreshing…' : `Updated ${formatRelativeSocialTime(report.generatedAtMs)}`}
            </span>
          )}
          <button
            type="button"
            disabled={downloadingLauncher}
            onClick={() => void handleDownloadLauncher()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-medium text-zinc-100 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {downloadingLauncher ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Download Launcher (.bat)</span>
          </button>
          <button
            type="button"
            disabled={loading || syncing}
            onClick={() => void loadStatus({ silent: Boolean(report) })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading || syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="px-2.5 py-1 rounded-md border border-rose-400/40 hover:bg-rose-500/20 text-rose-100 font-medium cursor-pointer whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* 5-Column Hairline Executive KPI Strip */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 divide-y xl:divide-y-0 divide-x divide-zinc-800/90">
        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Server status</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {report ? 'Online' : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report ? `Uptime ${report.runtime.uptimeLabel}` : 'Connecting…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Memory (RSS)</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? formatStorageBytes(report.resources.rssBytes) : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `Heap ${formatStorageBytes(report.resources.heapUsedBytes)} · Sys ${report.resources.systemUsedPercent}%`
              : 'Reading memory…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Requests served</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? report.traffic.totalRequests.toLocaleString() : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `${report.traffic.requestsPerMinute}/min · ${report.traffic.apiRequests} API`
              : 'Tracking traffic…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Avg / p95 latency</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? `${report.traffic.avgLatencyMs}ms` : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `p95 ${report.traffic.p95LatencyMs}ms · ${report.traffic.errorRatePercent}% 5xx`
              : 'Measuring latency…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5 col-span-2 md:col-span-1">
          <p className="text-xs text-zinc-400">Cloud billing cost</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-400">$0</p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            No card required on laptop disk
          </p>
        </div>
      </div>

      {/* Live Telemetry Chart + Process Control Card */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                {chartMode === 'traffic'
                  ? 'Live traffic & response latency'
                  : 'Node.js process memory (MB)'}
              </h3>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
              <button
                type="button"
                onClick={() => setChartMode('traffic')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  chartMode === 'traffic'
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Traffic &amp; latency
              </button>
              <button
                type="button"
                onClick={() => setChartMode('memory')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  chartMode === 'memory'
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Memory (MB)
              </button>
            </div>
          </div>

          <div className="p-5 h-[265px] flex-1">
            {loading && !report ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-zinc-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Collecting live server metrics…</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="blSrvPrimary" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="blSrvSecondary" x1="0" y1="0" x2="0" y2="1">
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
                  {chartMode === 'traffic' ? (
                    <>
                      <Area
                        type="monotone"
                        dataKey="requestsInWindow"
                        name="Requests / window"
                        stroke="#10B981"
                        strokeWidth={2}
                        fill="url(#blSrvPrimary)"
                      />
                      <Area
                        type="monotone"
                        dataKey="avgLatencyMs"
                        name="Avg latency (ms)"
                        stroke="#38BDF8"
                        strokeWidth={1.75}
                        fill="url(#blSrvSecondary)"
                      />
                    </>
                  ) : (
                    <>
                      <Area
                        type="monotone"
                        dataKey="rssMB"
                        name="RSS Memory (MB)"
                        stroke="#10B981"
                        strokeWidth={2}
                        fill="url(#blSrvPrimary)"
                      />
                      <Area
                        type="monotone"
                        dataKey="heapUsedMB"
                        name="Heap Used (MB)"
                        stroke="#38BDF8"
                        strokeWidth={1.75}
                        fill="url(#blSrvSecondary)"
                      />
                    </>
                  )}
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Process Details & Safe Maintenance Actions */}
        <div className="xl:col-span-4 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-zinc-100">Runtime &amp; controls</h3>
            </div>
            <span className="text-[11px] font-mono text-zinc-400 uppercase">
              {report?.runtime.envMode || '—'}
            </span>
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4 text-xs">
            <dl className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-zinc-500">Node.js</dt>
                <dd className="font-mono text-zinc-200">{report?.runtime.nodeVersion || '—'}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-zinc-500">CPU cores / load</dt>
                <dd className="font-mono tabular-nums text-zinc-200">
                  {report
                    ? `${report.resources.cpuCores} cores · ${report.resources.loadAvg1m}`
                    : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-zinc-500">Listen port / PID</dt>
                <dd className="font-mono tabular-nums text-zinc-200">
                  {report ? `:${report.runtime.port} · PID ${report.runtime.pid}` : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-zinc-500">Host disk free</dt>
                <dd className="font-mono tabular-nums text-emerald-400">
                  {report && typeof report.resources.diskFreeBytes === 'number'
                    ? formatStorageBytes(report.resources.diskFreeBytes)
                    : '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-zinc-500">Platform</dt>
                <dd className="font-mono text-zinc-300 truncate max-w-[180px]">
                  {report?.runtime.arch || '—'} ·{' '}
                  {report?.runtime.platform.split(' ')[0] || '—'}
                </dd>
              </div>
            </dl>

            <div className="pt-3 border-t border-zinc-800/80 space-y-2">
              <p className="text-[11px] font-medium text-zinc-400">Server maintenance</p>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void runServerAction('flush_caches')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'flush_caches' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>Flush FX &amp; market caches</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runServerAction('build_client')}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {busyAction === 'build_client' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Terminal className="w-3.5 h-3.5" />
                    )}
                    <span>Rebuild app</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runServerAction('self_check')}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-medium text-zinc-100 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {busyAction === 'self_check' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    <span>Self-check</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runServerAction('verify_storage')}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {busyAction === 'verify_storage' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <HardDrive className="w-3.5 h-3.5" />
                    )}
                    <span>Check disk</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void runServerAction('reset_metrics')}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-300 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {busyAction === 'reset_metrics' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>Reset stats</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Free Public HTTPS Link (Cloudflare Quick Tunnel — no separate black window) */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <Globe
                className={`w-4 h-4 shrink-0 ${
                  report?.tunnel?.running
                    ? 'text-emerald-400'
                    : report?.tunnel?.starting
                      ? 'text-amber-400'
                      : 'text-zinc-400'
                }`}
              />
              <h3 className="text-sm font-semibold text-zinc-100">
                Free Public HTTPS Link
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums ${
                  report?.tunnel?.running
                    ? 'text-emerald-400'
                    : report?.tunnel?.starting
                      ? 'text-amber-400'
                      : 'text-zinc-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    report?.tunnel?.running
                      ? 'bg-emerald-400'
                      : report?.tunnel?.starting
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-zinc-500'
                  }`}
                />
                {!report
                  ? 'Checking…'
                  : report.tunnel.running
                    ? 'Live'
                    : report.tunnel.starting
                      ? 'Starting…'
                      : report.tunnel.installed
                        ? 'Stopped'
                        : 'Not installed on this host'}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Launch a free Cloudflare Quick Tunnel directly inside this console—no second Command Prompt window, no credit card, and no Cloudflare account needed.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {report?.tunnel?.running || report?.tunnel?.starting ? (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void runServerAction('stop_tunnel')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {busyAction === 'stop_tunnel' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Square className="w-3.5 h-3.5" />
                )}
                <span>Stop Public Link</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={busyAction !== null || !report?.tunnel?.installed}
                onClick={() => void runServerAction('start_tunnel')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {busyAction === 'start_tunnel' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5" />
                )}
                <span>Start Free Public Link</span>
              </button>
            )}
          </div>
        </div>

        {report?.tunnel?.running &&
          report.tunnel.publicUrl &&
          /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i.test(report.tunnel.publicUrl) && (
          <div className="px-5 py-3.5 border-t border-zinc-800/80 bg-zinc-950/60 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <a
                  href={report.tunnel.publicUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-xs text-emerald-300 hover:text-emerald-200 underline underline-offset-4 break-all"
                >
                  {report.tunnel.publicUrl}
                </a>
                {report.tunnel.startedAtMs && (
                  <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap">
                    · Started {formatRelativeSocialTime(report.tunnel.startedAtMs)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-500">
                For Google Sign-In on this link, add this <code className="font-mono text-zinc-400">trycloudflare.com</code> hostname in Firebase Console → Authentication → Settings → Authorized domains.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void copyCommand('tunnel-url', report.tunnel.publicUrl || '')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer whitespace-nowrap"
              >
                {copiedCmd === 'tunnel-url' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedCmd === 'tunnel-url' ? 'Copied' : 'Copy URL'}</span>
              </button>
              <a
                href={report.tunnel.publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-medium text-zinc-100 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open</span>
              </a>
            </div>
          </div>
        )}

        {report?.tunnel?.starting && !report.tunnel.publicUrl && (
          <div className="px-5 py-3 border-t border-zinc-800/80 bg-zinc-950/60 flex items-center gap-2.5 text-xs text-amber-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>Connecting to Cloudflare edge and assigning your free HTTPS link…</span>
          </div>
        )}

        {report && !report.tunnel.installed && (
          <div className="px-5 py-3.5 border-t border-zinc-800/80 bg-zinc-950/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
            {report.runtime.isLikelyCloudContainer ||
            report.runtime.platform.toLowerCase().startsWith('linux') ? (
              <div className="space-y-1 text-xs leading-relaxed">
                <p className="text-amber-200 font-medium">
                  You are viewing the AI Studio cloud preview — it cannot access <code className="font-mono">cloudflared</code> installed on your Windows laptop.
                </p>
                <p className="text-zinc-400">
                  Already installed it on your PC? Start your downloaded project folder on your laptop (double-click <code className="font-mono text-zinc-200">start-budgetledger-server.bat</code> or run <code className="font-mono text-zinc-200">npm start</code>), then open{' '}
                  <code className="font-mono text-emerald-300">
                    http://localhost:{report.runtime.port}/admin
                  </code>{' '}
                  to unlock the button.
                </p>
              </div>
            ) : (
              <p className="text-xs text-zinc-400 leading-relaxed">
                This computer does not have <code className="font-mono text-zinc-200">cloudflared</code> installed yet. Run this free one-time install command, then click Refresh to enable Start/Stop:
              </p>
            )}
            <div className="flex items-center gap-2 shrink-0">
              <code className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 font-mono text-[11px] text-zinc-200 whitespace-nowrap">
                <Terminal className="w-3 h-3 text-zinc-500 shrink-0" />
                <span>winget install --id Cloudflare.cloudflared</span>
              </code>
              <button
                type="button"
                onClick={() =>
                  void copyCommand('install-cf', 'winget install --id Cloudflare.cloudflared')
                }
                aria-label="Copy cloudflared install command"
                className="p-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-zinc-300 cursor-pointer shrink-0"
              >
                {copiedCmd === 'install-cf' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>
        )}

        {report?.tunnel?.lastError && (
          <div className="px-5 py-2.5 border-t border-rose-500/25 bg-rose-500/10 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>{report.tunnel.lastError}</span>
          </div>
        )}
      </div>

      {/* GitHub Code Sync (Pull Latest Update & Rebuild — data folder untouched) */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <GitBranch
                className={`w-4 h-4 shrink-0 ${
                  report?.gitUpdate?.gitAvailable &&
                  report.gitUpdate.isRepo &&
                  report.gitUpdate.hasRemoteOrigin
                    ? 'text-emerald-400'
                    : 'text-zinc-400'
                }`}
              />
              <h3 className="text-sm font-semibold text-zinc-100">
                GitHub Code Sync
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums ${
                  report?.gitUpdate?.gitAvailable &&
                  report.gitUpdate.isRepo &&
                  report.gitUpdate.hasRemoteOrigin
                    ? 'text-emerald-400'
                    : 'text-zinc-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    report?.gitUpdate?.gitAvailable &&
                    report.gitUpdate.isRepo &&
                    report.gitUpdate.hasRemoteOrigin
                      ? 'bg-emerald-400'
                      : 'bg-zinc-500'
                  }`}
                />
                {!report
                  ? 'Checking…'
                  : !report.gitUpdate.gitAvailable
                    ? 'Git not installed'
                    : !report.gitUpdate.isRepo
                      ? 'Not linked to GitHub'
                      : !report.gitUpdate.hasRemoteOrigin
                        ? 'No GitHub remote'
                        : `Ready · ${report.gitUpdate.branch || 'main'}${
                            report.gitUpdate.shortCommit
                              ? ` @ ${report.gitUpdate.shortCommit}`
                              : ''
                          }`}
              </span>
            </div>
            <p className="text-xs text-zinc-400">
              Pull the latest app code from GitHub and rebuild automatically. Your{' '}
              <code className="font-mono text-zinc-200">D:\BudgetLedger-Data</code> folder is completely separate and never deleted or overwritten.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={
                busyAction !== null ||
                !report?.gitUpdate?.gitAvailable ||
                !report?.gitUpdate?.isRepo ||
                !report?.gitUpdate?.hasRemoteOrigin
              }
              onClick={() => void runServerAction('pull_and_rebuild')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {busyAction === 'pull_and_rebuild' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Pull Latest Update &amp; Rebuild</span>
            </button>
          </div>
        </div>

        {report &&
          (!report.gitUpdate.gitAvailable ||
            !report.gitUpdate.isRepo ||
            !report.gitUpdate.hasRemoteOrigin) && (
            <div className="px-5 py-3 border-t border-zinc-800/80 bg-zinc-950/50 text-xs text-zinc-400 leading-relaxed">
              {report.runtime.isLikelyCloudContainer ||
              report.runtime.platform.toLowerCase().startsWith('linux') ? (
                <span>
                  On your laptop, push this project to GitHub from AI Studio and clone it into your app folder once—then open{' '}
                  <code className="font-mono text-emerald-300">
                    http://localhost:{report.runtime.port}/admin
                  </code>{' '}
                  to pull updates in one click without ever touching{' '}
                  <code className="font-mono text-zinc-200">D:\BudgetLedger-Data</code>.
                </span>
              ) : !report.gitUpdate.gitAvailable ? (
                <span>
                  Install Git for Windows once (<code className="font-mono text-zinc-200">winget install --id Git.Git</code>), then click Refresh to enable one-click updates.
                </span>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-zinc-300">
                    Link your GitHub repo <strong className="text-zinc-100">once</strong> (no <code className="font-mono text-zinc-200">git clone</code>, no downloads). After connecting, click <strong className="text-zinc-100">Pull Latest Update &amp; Rebuild</strong> anytime just like Republish. Your <code className="font-mono text-zinc-200">laptop-db</code> and <code className="font-mono text-zinc-200">D:\BudgetLedger-Data</code> folders stay completely untouched.
                  </p>
                  <form
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!gitRepoUrlInput.trim()) return;
                      void runServerAction('connect_github', { repoUrl: gitRepoUrlInput.trim() });
                    }}
                  >
                    <input
                      type="url"
                      value={gitRepoUrlInput}
                      onChange={(e) => setGitRepoUrlInput(e.target.value)}
                      placeholder="https://github.com/YOUR-USERNAME/YOUR-REPO"
                      aria-label="GitHub repository HTTPS URL"
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-500"
                    />
                    <button
                      type="submit"
                      disabled={busyAction !== null || !gitRepoUrlInput.trim()}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      {busyAction === 'connect_github' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <GitBranch className="w-3.5 h-3.5" />
                      )}
                      <span>Connect GitHub</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
      </div>

      {/* Integrated Live Server Console (No separate terminal window needed) */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Terminal className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-zinc-100">
                Live Server Console
              </h3>
              <p className="text-[11px] text-zinc-500">
                Runs directly inside your Admin Console—no separate black Command Prompt window required.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'http', label: 'Requests' },
                  { id: 'action', label: 'Actions' },
                  { id: 'error', label: 'Warn/Err' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLogFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    logFilter === tab.id
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={filteredLogs.length === 0}
              onClick={() => void handleCopyLogs()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-300 cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              {copiedLog ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedLog ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void runServerAction('clear_logs')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-400 hover:text-zinc-200 cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        <div className="bg-[#07080A] px-5 py-3.5 max-h-[260px] overflow-y-auto font-mono text-[11.5px] leading-relaxed space-y-1">
          {filteredLogs.length === 0 ? (
            <p className="text-zinc-500 py-6 text-center">
              No console events match this filter yet. Try clicking Self-check or Rebuild app above.
            </p>
          ) : (
            filteredLogs.map((entry) => {
              const levelColor =
                entry.level === 'error'
                  ? 'text-rose-400'
                  : entry.level === 'warn'
                    ? 'text-amber-400'
                    : entry.level === 'action'
                      ? 'text-emerald-400'
                      : 'text-sky-400';
              return (
                <div key={entry.id} className="flex items-start gap-2.5 break-words">
                  <span className="text-zinc-600 tabular-nums shrink-0">{entry.time}</span>
                  <span className={`uppercase font-semibold w-14 shrink-0 ${levelColor}`}>
                    {entry.level}
                  </span>
                  <span className="text-zinc-500 w-16 shrink-0">[{entry.source}]</span>
                  <span className="text-zinc-200 min-w-0 flex-1">{entry.message}</span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Route Traffic Table + Service Readiness Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">Active route groups</h3>
              <p className="text-[11px] text-zinc-500">
                Normalized endpoints with query strings and IDs stripped for privacy
              </p>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-zinc-400">
              {report ? `${report.traffic.status2xx} OK · ${report.traffic.status4xx} 4xx · ${report.traffic.status5xx} 5xx` : '—'}
            </span>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse min-w-[500px]">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
                  <th className="py-2.5 px-5">Route group</th>
                  <th className="py-2.5 px-3 text-right">Hits</th>
                  <th className="py-2.5 px-3 text-right">Errors</th>
                  <th className="py-2.5 px-3 text-right">Avg</th>
                  <th className="py-2.5 px-5 text-right">p95</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 text-xs">
                {!report || report.routes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-zinc-500">
                      No requests recorded yet since the last reset.
                    </td>
                  </tr>
                ) : (
                  report.routes.slice(0, 12).map((row) => (
                    <tr key={row.route} className="hover:bg-zinc-800/35 transition-colors">
                      <td className="py-2.5 px-5 font-mono text-zinc-200 truncate max-w-[220px]">
                        {row.route}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-100">
                        {row.requests.toLocaleString()}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          row.status5xx > 0 ? 'text-rose-400 font-semibold' : 'text-zinc-500'
                        }`}
                      >
                        {row.status5xx}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-zinc-300">
                        {row.avgLatencyMs}ms
                      </td>
                      <td className="py-2.5 px-5 text-right font-mono tabular-nums text-zinc-400">
                        {row.p95LatencyMs}ms
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-zinc-100">Service readiness</h3>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-emerald-400">
              {report ? `${onlineServicesCount}/${report.services.length} online` : '—'}
            </span>
          </div>

          <div className="divide-y divide-zinc-800/70 flex-1">
            {(report?.services || []).map((svc) => {
              const Icon =
                svc.status === 'online'
                  ? CheckCircle2
                  : svc.status === 'offline'
                    ? XCircle
                    : AlertTriangle;
              const tone =
                svc.status === 'online'
                  ? 'text-emerald-400'
                  : svc.status === 'offline'
                    ? 'text-rose-400'
                    : 'text-amber-400';
              return (
                <div
                  key={svc.id}
                  className="px-5 py-3 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${tone}`} />
                    <div className="min-w-0">
                      <p className="font-medium text-zinc-100">{svc.label}</p>
                      <p className="text-[11px] text-zinc-400 leading-relaxed">{svc.detail}</p>
                    </div>
                  </div>
                  <span className={`font-mono text-[11px] whitespace-nowrap shrink-0 ${tone}`}>
                    {svc.value}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Optional: Only if moving off AI Studio to a separate Windows PC */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-zinc-400 shrink-0" />
              <h3 className="text-sm font-semibold text-zinc-100">
                Optional: Move Server to Your Windows PC
              </h3>
            </div>
            <p className="text-xs text-zinc-400">
              Not needed while using the live Admin Console above. Only use this if you download the full project folder to host on your own PC instead of AI Studio.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowOptionalPcSetup((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer whitespace-nowrap"
            >
              {showOptionalPcSetup ? 'Hide PC steps' : 'Show PC steps'}
            </button>
            <button
              type="button"
              disabled={downloadingLauncher}
              onClick={() => void handleDownloadLauncher()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-zinc-300 text-xs font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download .bat</span>
            </button>
          </div>
        </div>

        {showOptionalPcSetup && (
          <div className="border-t border-zinc-800/90 divide-y divide-zinc-800/70">
            <div className="px-5 py-3 text-xs text-amber-200 bg-amber-500/10">
              Place <code className="font-mono">start-budgetledger-server.bat</code> inside the extracted project folder (next to <code className="font-mono">package.json</code>)—do not run it directly from your Downloads folder.
            </div>
            {selfHostSteps.map((step) => (
              <div
                key={step.id}
                className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-medium text-zinc-100">{step.title}</p>
                  <p className="text-[11px] text-zinc-500">{step.desc}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <code className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 font-mono text-[11px] text-zinc-200 max-w-full overflow-x-auto">
                    <Terminal className="w-3 h-3 text-zinc-500 shrink-0" />
                    <span>{step.command}</span>
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyCommand(step.id, step.command)}
                    aria-label={`Copy ${step.title}`}
                    className="p-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-zinc-300 cursor-pointer shrink-0"
                  >
                    {copiedCmd === step.id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
