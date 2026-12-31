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
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Download,
  Globe2,
  Loader2,
  Monitor,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { SocialPost, SocialProfile, SocialReportRecord, VerifiedBadge } from '../types';

interface LiveEventItem {
  id: string;
  ts: number;
  eventType: 'app_open' | 'tab_view' | 'invite_share';
  screen?: string;
  device: 'mobile' | 'tablet' | 'desktop';
  isPwa: boolean;
  fromInvite?: boolean;
}

interface AdminAnalyticsResponse {
  days: number;
  generatedAtMs: number;
  totals: {
    visits: number;
    screenViews: number;
    pwaLaunches: number;
    prevVisits?: number;
    prevScreenViews?: number;
    invitesShared?: number;
    referralVisits?: number;
  };
  live?: {
    activeNow: number;
    activeScreens: Array<{ screen: string; count: number }>;
    eventsLast30m: number;
    liveSeries: Array<{ label: string; events: number; visits: number }>;
    recentEvents: LiveEventItem[];
  };
  devices: {
    mobile: number;
    tablet: number;
    desktop: number;
  };
  topScreens: Array<{ screen: string; views: number }>;
  series: Array<{
    date: string;
    label: string;
    visits: number;
    screenViews: number;
    pwaLaunches: number;
  }>;
}

interface AdminAnalyticsViewProps {
  user: User;
  secToken: string;
  profiles: SocialProfile[];
  posts: SocialPost[];
  reports: SocialReportRecord[];
  badges: Map<string, VerifiedBadge>;
  refreshTick: number;
}

const SCREEN_LABELS: Record<string, string> = {
  overview: 'Overview',
  ledger: 'Ledger & Transactions',
  history: 'Budget History',
  calendar: 'Budget Calendar',
  tasks: 'Tasks & Bills',
  goals: 'Savings Goals',
  journal: 'Journal',
  markets: 'Stock Markets',
  calculator: 'Calculator',
  remittances: 'Remittances',
  community: 'Community Circle',
  settings: 'Settings',
};

const DEVICE_COLORS = ['#10B981', '#E4E4E7', '#38BDF8'];
const CONTENT_COLORS = ['#71717A', '#38BDF8', '#10B981'];

function formatShortAgo(ts: number, nowMs: number): string {
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  return `${diffHr}h ago`;
}

function formatDeltaPct(current: number, previous?: number): { text: string; up: boolean } | null {
  if (!previous || previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return { text: '0%', up: true };
  return { text: `${pct > 0 ? '+' : ''}${pct}%`, up: pct > 0 };
}

export const AdminAnalyticsView: React.FC<AdminAnalyticsViewProps> = ({
  user,
  secToken,
  profiles,
  posts,
  reports,
  badges,
  refreshTick,
}) => {
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [chartMode, setChartMode] = useState<'live' | 'trend'>('trend');
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [data, setData] = useState<AdminAnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clockTick, setClockTick] = useState(Date.now());
  const inFlightRef = useRef(false);

  const fetchAnalytics = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      if (opts?.silent) setSyncing(true);
      else setLoading(true);
      try {
        const res = await fetch(`/api/admin/analytics?days=${days}`, {
          cache: 'no-store',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${secToken}`,
          },
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'Could not load live analytics.');
        }
        const payload = (await res.json()) as AdminAnalyticsResponse;
        setData(payload);
        setError(null);
        setClockTick(Date.now());
      } catch (err) {
        if (!opts?.silent) {
          setError(err instanceof Error ? err.message : 'Could not load live analytics.');
        }
      } finally {
        inFlightRef.current = false;
        setLoading(false);
        setSyncing(false);
      }
    },
    [user, secToken, days]
  );

  // Initial + range/refresh fetch
  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics, refreshTick]);

  // Secure 5-second live polling (paused when tab is hidden or toggled off)
  useEffect(() => {
    if (!liveEnabled) return;
    const poll = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchAnalytics({ silent: true });
      }
    }, 5000);
    const clock = window.setInterval(() => {
      setClockTick(Date.now());
    }, 5000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, [liveEnabled, fetchAnalytics]);

  const handleExportCsv = () => {
    if (!data) return;
    const header = ['date', 'visits', 'screen_views', 'pwa_launches'].join(',');
    const rows = data.series.map(
      (r) => `${r.date},${r.visits},${r.screenViews},${r.pwaLaunches}`
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `budgetledger-analytics-${days}d.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Community daily posts series derived from live Firestore posts
  const communitySeries = useMemo(() => {
    const now = new Date();
    const map = new Map<string, number>();
    const out: Array<{ date: string; label: string; posts: number }> = [];
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - i));
      const iso = d.toISOString().slice(0, 10);
      map.set(iso, 0);
      out.push({
        date: iso,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
        posts: 0,
      });
    }
    for (const post of posts) {
      const iso = new Date(post.createdAtMs).toISOString().slice(0, 10);
      if (map.has(iso)) map.set(iso, (map.get(iso) || 0) + 1);
    }
    return out.map((item) => ({ ...item, posts: map.get(item.date) || 0 }));
  }, [posts, days]);

  const postsInRange = useMemo(
    () => communitySeries.reduce((sum, item) => sum + item.posts, 0),
    [communitySeries]
  );

  const mediaBreakdown = useMemo(() => {
    const counts = { text: 0, image: 0, video: 0 };
    for (const post of posts) {
      if (post.mediaType === 'video') counts.video += 1;
      else if (post.mediaType === 'image') counts.image += 1;
      else counts.text += 1;
    }
    const total = Math.max(1, posts.length);
    return [
      { name: 'Text', value: counts.text, pct: Math.round((counts.text / total) * 100) },
      { name: 'Photos', value: counts.image, pct: Math.round((counts.image / total) * 100) },
      { name: 'Videos', value: counts.video, pct: Math.round((counts.video / total) * 100) },
    ];
  }, [posts]);

  const deviceChartData = useMemo(() => {
    const mobile = data?.devices.mobile || 0;
    const desktop = data?.devices.desktop || 0;
    const tablet = data?.devices.tablet || 0;
    return [
      { name: 'Mobile', value: mobile, icon: Smartphone },
      { name: 'Desktop', value: desktop, icon: Monitor },
      { name: 'Tablet', value: tablet, icon: Tablet },
    ];
  }, [data]);

  const deviceTotal = deviceChartData.reduce((sum, item) => sum + item.value, 0);
  const contentTotal = mediaBreakdown.reduce((sum, item) => sum + item.value, 0);

  const topLocations = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of profiles) {
      const tag = (p.locationTag || '').trim() || 'Unspecified';
      counts.set(tag, (counts.get(tag) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([location, count]) => ({ location, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [profiles]);

  const resolvedReports = useMemo(
    () => reports.filter((r) => r.status === 'resolved' || r.status === 'dismissed').length,
    [reports]
  );
  const moderationRate =
    reports.length > 0 ? Math.round((resolvedReports / reports.length) * 100) : 100;
  const badgedPct =
    profiles.length > 0 ? Math.round((badges.size / profiles.length) * 100) : 0;

  const totalScreenViews = data?.totals.screenViews || 0;
  const maxScreenViews = Math.max(1, ...(data?.topScreens.map((s) => s.views) || [1]));
  const visitsDelta = formatDeltaPct(data?.totals.visits || 0, data?.totals.prevVisits);
  const viewsDelta = formatDeltaPct(data?.totals.screenViews || 0, data?.totals.prevScreenViews);

  const activeNow = data?.live?.activeNow ?? 0;
  const eventsLast30m = data?.live?.eventsLast30m ?? 0;
  const recentEvents = data?.live?.recentEvents ?? [];
  const activeScreens = data?.live?.activeScreens ?? [];

  const tooltipStyle = {
    backgroundColor: '#121215',
    border: '1px solid #3F3F46',
    borderRadius: '10px',
    fontSize: '12px',
    color: '#F4F4F5',
    boxShadow: '0 10px 30px rgba(0,0,0,0.45)',
  };

  return (
    <section className="space-y-6">
      {/* Executive Header with Live Toggle & Export */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
              Live Analytics
            </h2>
            <button
              type="button"
              onClick={() => setLiveEnabled((v) => !v)}
              title={liveEnabled ? 'Pause live updates' : 'Resume live updates'}
              className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                liveEnabled
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span className="relative flex h-2 w-2">
                {liveEnabled && (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    liveEnabled ? 'bg-emerald-400' : 'bg-zinc-500'
                  }`}
                />
              </span>
              <span>{liveEnabled ? 'Live · 5s' : 'Paused'}</span>
              {liveEnabled ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
            </button>
          </div>
          <p className="text-xs text-zinc-400">
            Real-time anonymous visitor stream, usage trends, device mix, and live community activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {data && (
            <span className="hidden sm:inline text-[11px] font-mono text-zinc-500 mr-1">
              {syncing ? 'Syncing…' : `Updated ${formatShortAgo(data.generatedAtMs, clockTick)}`}
            </span>
          )}
          <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
            <button
              type="button"
              onClick={() => setChartMode('live')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                chartMode === 'live'
                  ? 'bg-zinc-800 text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Radio className="w-3 h-3" />
              <span>30m</span>
            </button>
            {([7, 14, 30] as const).map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => {
                  setDays(range);
                  setChartMode('trend');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-mono font-medium cursor-pointer transition-colors ${
                  chartMode === 'trend' && days === range
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {range}D
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!data}
            onClick={handleExportCsv}
            title="Export CSV report"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 text-xs font-medium text-zinc-300 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </button>
          <button
            type="button"
            disabled={loading || syncing}
            onClick={() => void fetchAnalytics({ silent: Boolean(data) })}
            aria-label="Refresh analytics"
            className="p-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 text-zinc-300 cursor-pointer disabled:opacity-50"
          >
            {loading || syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          {error}
        </div>
      )}

      {/* 5-Column Hairline Executive KPI Strip */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 divide-y xl:divide-y-0 divide-x divide-zinc-800/90">
        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400 flex items-center gap-1.5">
            <span className="relative flex h-2 w-2 shrink-0">
              {activeNow > 0 && (
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              )}
              <span
                className={`relative inline-flex rounded-full h-2 w-2 ${
                  activeNow > 0 ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              />
            </span>
            <span>Active now</span>
          </p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-emerald-400">
            {data ? activeNow : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {eventsLast30m} events in last 30m
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Visits ({days}d)</p>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
              {data ? data.totals.visits : '—'}
            </p>
            {visitsDelta && (
              <span
                className={`inline-flex items-center text-[11px] font-mono font-medium ${
                  visitsDelta.up ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {visitsDelta.up ? (
                  <ArrowUpRight className="w-3 h-3" />
                ) : (
                  <ArrowDownRight className="w-3 h-3" />
                )}
                {visitsDelta.text}
              </span>
            )}
          </div>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {data
              ? `${data.totals.pwaLaunches} PWA · ${data.totals.referralVisits || 0} via invite`
              : 'Loading…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Screen views ({days}d)</p>
          <div className="flex items-baseline gap-2">
            <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
              {data ? data.totals.screenViews : '—'}
            </p>
            {viewsDelta && (
              <span
                className={`inline-flex items-center text-[11px] font-mono font-medium ${
                  viewsDelta.up ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {viewsDelta.up ? (
                  <ArrowUpRight className="w-3 h-3" />
                ) : (
                  <ArrowDownRight className="w-3 h-3" />
                )}
                {viewsDelta.text}
              </span>
            )}
          </div>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {data && data.totals.visits > 0
              ? `${(data.totals.screenViews / data.totals.visits).toFixed(1)} screens / visit`
              : 'Engagement ratio'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Members</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {profiles.length}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {badges.size} badged ({badgedPct}%)
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5 col-span-2 md:col-span-1">
          <p className="text-xs text-zinc-400">Posts ({days}d / total)</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {postsInRange}
            <span className="text-sm text-zinc-500 font-normal"> / {posts.length}</span>
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {moderationRate}% reports resolved
          </p>
        </div>
      </div>

      {/* Hero Row: Realtime / Trend Chart + Live Activity Stream */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                {chartMode === 'live'
                  ? 'Realtime activity (last 30 minutes)'
                  : `Daily visits & screen views (${days}D)`}
              </h3>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-zinc-400">
              {chartMode === 'live' ? (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Events / min
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-zinc-300" />
                    New visits
                  </span>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    Screen views
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-zinc-300" />
                    Visits
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="p-5 h-[290px] flex-1">
            {loading && !data ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-zinc-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Connecting to live analytics…</span>
              </div>
            ) : chartMode === 'live' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.live?.liveSeries || []}
                  margin={{ top: 10, right: 6, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#71717A', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    interval={4}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: '#71717A', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    contentStyle={tooltipStyle}
                  />
                  <Bar
                    dataKey="events"
                    name="Events"
                    fill="#10B981"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  />
                  <Bar
                    dataKey="visits"
                    name="Visits"
                    fill="#E4E4E7"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={data?.series || []}
                  margin={{ top: 10, right: 8, left: -20, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="blLiveViews" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="blLiveVisits" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#E4E4E7" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#E4E4E7" stopOpacity={0} />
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
                    allowDecimals={false}
                    tick={{ fill: '#71717A', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area
                    type="monotone"
                    dataKey="screenViews"
                    name="Screen views"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#blLiveViews)"
                    activeDot={{ r: 4, fill: '#10B981', stroke: '#09090B', strokeWidth: 2 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="visits"
                    name="Visits"
                    stroke="#E4E4E7"
                    strokeWidth={1.75}
                    fill="url(#blLiveVisits)"
                    activeDot={{ r: 4, fill: '#E4E4E7', stroke: '#09090B', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Live Activity Event Stream */}
        <div className="xl:col-span-4 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">Live activity stream</h3>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
              {activeNow} online
            </span>
          </div>

          {activeScreens.length > 0 && (
            <div className="px-4 py-2.5 border-b border-zinc-800/70 bg-zinc-950/40 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <span className="text-zinc-500">On now:</span>
              {activeScreens.slice(0, 3).map((item) => (
                <span key={item.screen} className="text-emerald-300 font-medium tabular-nums">
                  {SCREEN_LABELS[item.screen] || item.screen} ({item.count})
                </span>
              ))}
            </div>
          )}

          <div className="flex-1 max-h-[260px] overflow-y-auto divide-y divide-zinc-800/60">
            {recentEvents.length === 0 ? (
              <div className="h-full min-h-[200px] px-5 flex flex-col items-center justify-center text-center space-y-1.5">
                <Radio className="w-5 h-5 text-zinc-700" />
                <p className="text-xs font-medium text-zinc-300">Waiting for live events</p>
                <p className="text-[11px] text-zinc-500">
                  Anonymous visits and screen changes appear here in real time.
                </p>
              </div>
            ) : (
              recentEvents.map((ev) => {
                const DevIcon =
                  ev.device === 'mobile'
                    ? Smartphone
                    : ev.device === 'tablet'
                      ? Tablet
                      : Monitor;
                const actionText =
                  ev.eventType === 'invite_share'
                    ? 'Shared an invite link'
                    : ev.eventType === 'app_open'
                      ? ev.isPwa
                        ? 'Launched installed app'
                        : 'Opened BudgetLedger'
                      : `Viewed ${SCREEN_LABELS[ev.screen || ''] || ev.screen || 'screen'}`;
                return (
                  <div
                    key={ev.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-zinc-800/30 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <DevIcon className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-zinc-200 font-medium truncate">{actionText}</p>
                        <p className="text-[11px] text-zinc-500 capitalize">
                          {ev.device}
                          {ev.isPwa ? ' · PWA' : ''}
                          {ev.eventType === 'app_open' && ev.fromInvite ? ' · via invite' : ''}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-zinc-500 whitespace-nowrap shrink-0">
                      {formatShortAgo(ev.ts, clockTick)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
          <div className="px-4 py-2.5 border-t border-zinc-800/70 bg-zinc-950/40 flex items-center justify-between text-[11px] text-zinc-400">
            <span>
              Invites shared ({days}d):{' '}
              <span className="font-mono tabular-nums text-emerald-400 font-medium">
                {data?.totals.invitesShared || 0}
              </span>
            </span>
            <span>
              Invite visits:{' '}
              <span className="font-mono tabular-nums text-zinc-200 font-medium">
                {data?.totals.referralVisits || 0}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Modern 3-Column Breakdown: Top Screens + Device Donut + Content Mix Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Top Screens */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-zinc-400" />
              <h3 className="text-sm font-semibold text-zinc-100">Most used screens</h3>
            </div>
            <span className="text-[11px] font-mono text-zinc-500">
              {totalScreenViews} views
            </span>
          </div>
          <div className="p-5 flex-1 flex flex-col justify-center">
            {!data || data.topScreens.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <p className="text-xs font-medium text-zinc-300">No screen views yet</p>
                <p className="text-[11px] text-zinc-500">
                  Data populates automatically from real visitor traffic.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {data.topScreens.slice(0, 6).map((item) => {
                  const barPct = Math.round((item.views / maxScreenViews) * 100);
                  const sharePct =
                    totalScreenViews > 0
                      ? Math.round((item.views / totalScreenViews) * 100)
                      : 0;
                  return (
                    <div key={item.screen} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-zinc-200 font-medium truncate">
                          {SCREEN_LABELS[item.screen] || item.screen}
                        </span>
                        <span className="font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                          {item.views} <span className="text-zinc-600">({sharePct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Device Breakdown Donut */}
        <div className="lg:col-span-4 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90">
            <h3 className="text-sm font-semibold text-zinc-100">Devices</h3>
          </div>
          <div className="p-5 flex-1 flex items-center gap-4">
            <div className="relative w-[132px] h-[132px] shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deviceTotal > 0 ? deviceChartData : [{ name: 'Empty', value: 1 }]}
                    dataKey="value"
                    innerRadius={42}
                    outerRadius={58}
                    strokeWidth={0}
                    paddingAngle={deviceTotal > 0 ? 3 : 0}
                  >
                    {deviceTotal > 0 ? (
                      deviceChartData.map((entry, index) => (
                        <Cell
                          key={entry.name}
                          fill={DEVICE_COLORS[index % DEVICE_COLORS.length]}
                        />
                      ))
                    ) : (
                      <Cell fill="#27272A" />
                    )}
                  </Pie>
                  {deviceTotal > 0 && <Tooltip contentStyle={tooltipStyle} />}
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-lg font-semibold font-mono tabular-nums text-zinc-100 leading-none">
                  {deviceTotal}
                </span>
                <span className="text-[10px] text-zinc-500 mt-0.5">visits</span>
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-2.5 text-xs">
              {deviceChartData.map((item, idx) => {
                const pct = deviceTotal > 0 ? Math.round((item.value / deviceTotal) * 100) : 0;
                return (
                  <div key={item.name} className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-zinc-300 truncate">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: DEVICE_COLORS[idx] }}
                      />
                      {item.name}
                    </span>
                    <span className="font-mono tabular-nums text-zinc-400">
                      {pct}%
                    </span>
                  </div>
                );
              })}
              <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between text-[11px]">
                <span className="text-zinc-500">PWA installs</span>
                <span className="font-mono tabular-nums text-emerald-400 font-semibold">
                  {data?.totals.pwaLaunches || 0}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Content Mix Donut */}
        <div className="lg:col-span-3 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90">
            <h3 className="text-sm font-semibold text-zinc-100">Content mix</h3>
          </div>
          <div className="p-5 flex-1 flex flex-col justify-between gap-3">
            <div className="relative h-[120px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={contentTotal > 0 ? mediaBreakdown : [{ name: 'Empty', value: 1 }]}
                    dataKey="value"
                    innerRadius={36}
                    outerRadius={52}
                    strokeWidth={0}
                    paddingAngle={contentTotal > 0 ? 3 : 0}
                  >
                    {contentTotal > 0 ? (
                      mediaBreakdown.map((entry, idx) => (
                        <Cell
                          key={entry.name}
                          fill={CONTENT_COLORS[idx % CONTENT_COLORS.length]}
                        />
                      ))
                    ) : (
                      <Cell fill="#27272A" />
                    )}
                  </Pie>
                  {contentTotal > 0 && <Tooltip contentStyle={tooltipStyle} />}
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-base font-semibold font-mono tabular-nums text-zinc-100 leading-none">
                  {contentTotal}
                </span>
                <span className="text-[10px] text-zinc-500 mt-0.5">posts</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 text-center text-[11px]">
              {mediaBreakdown.map((item, idx) => (
                <div key={item.name} className="space-y-0.5">
                  <span className="inline-flex items-center gap-1 text-zinc-400">
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: CONTENT_COLORS[idx] }}
                    />
                    {item.name}
                  </span>
                  <p className="font-mono tabular-nums text-zinc-200 font-medium">
                    {item.pct}%
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Community Activity + Member Corridors */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">Community posts per day</h3>
            <span className="text-xs font-mono tabular-nums text-zinc-500">
              {postsInRange} in {days}d
            </span>
          </div>
          <div className="p-5 h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={communitySeries}
                margin={{ top: 8, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: '#71717A', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  contentStyle={tooltipStyle}
                />
                <Bar dataKey="posts" name="Posts" fill="#10B981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-zinc-400" />
            <h3 className="text-sm font-semibold text-zinc-100">Member corridors</h3>
          </div>
          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
            {topLocations.length === 0 ? (
              <p className="text-xs text-zinc-500 my-auto text-center">No member profiles yet.</p>
            ) : (
              <div className="space-y-3">
                {topLocations.map((loc) => {
                  const pct =
                    profiles.length > 0 ? Math.round((loc.count / profiles.length) * 100) : 0;
                  return (
                    <div key={loc.location} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-zinc-200 truncate">{loc.location}</span>
                        <span className="font-mono tabular-nums text-zinc-400 flex items-center gap-1 shrink-0">
                          <Users className="w-3 h-3 text-zinc-600" />
                          {loc.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-zinc-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-zinc-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs">
              <span className="text-zinc-400">Moderation resolution rate</span>
              <span className="font-mono tabular-nums font-semibold text-emerald-400">
                {moderationRate}%
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Privacy Guarantee Footer */}
      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-4 py-3 flex items-center gap-2.5 text-xs text-zinc-400">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>
          Privacy-first live analytics: tracks only anonymous active sessions, screen counts, and public community totals. Personal budgets, balances, journals, and direct messages are never collected.
        </span>
      </div>
    </section>
  );
};
