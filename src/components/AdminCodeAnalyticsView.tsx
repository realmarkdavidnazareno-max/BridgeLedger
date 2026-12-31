import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Bug,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCode2,
  Loader2,
  Package,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { formatRelativeSocialTime } from '../utils/social';
import { formatStorageBytes } from '../utils/storageObservability';
import {
  buildCodeFindingsCsv,
  filterCodeFindings,
  filterSourceFiles,
  type ClientCodeFinding,
  type ClientSourceFile,
  type CodeAreaFilter,
  type FindingCategoryFilter,
  type FindingReviewFilter,
} from '../utils/codeAnalytics';

interface DependencyEntry {
  name: string;
  version: string;
  scope: 'runtime' | 'dev';
}

interface AreaBreakdownItem {
  area: 'frontend' | 'logic' | 'backend' | 'tests' | 'config';
  label: string;
  files: number;
  lines: number;
  bytes: number;
  sharePercent: number;
}

interface CodeAnalyticsReport {
  generatedAtMs: number;
  scanDurationMs: number;
  summary: {
    totalFiles: number;
    totalLines: number;
    totalBytes: number;
    bugFindings: number;
    attackFindings: number;
    maliciousFindings: number;
    criticalCount: number;
    highCount: number;
    mediumCount: number;
    lowOrInfoCount: number;
    actionableCount: number;
    verifiedSafeContextCount: number;
    runtimeDependencies: number;
    devDependencies: number;
  };
  areaBreakdown: AreaBreakdownItem[];
  files: ClientSourceFile[];
  findings: ClientCodeFinding[];
  dependencies: DependencyEntry[];
}

interface InspectedSourceFile {
  path: string;
  area: 'frontend' | 'logic' | 'backend' | 'tests' | 'config';
  ext: string;
  lines: number;
  bytes: number;
  content: string;
  findings: ClientCodeFinding[];
}

interface TypecheckResult {
  ok: boolean;
  errorCount: number;
  durationMs: number;
  diagnostics: string[];
  checkedAtMs: number;
}

interface AdminCodeAnalyticsViewProps {
  secToken: string;
  refreshTick: number;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

const AREA_COLORS: Record<AreaBreakdownItem['area'], string> = {
  frontend: '#10B981',
  logic: '#38BDF8',
  backend: '#F59E0B',
  tests: '#A78BFA',
  config: '#A1A1AA',
};

const AREA_SHORT_LABELS: Record<CodeAreaFilter, string> = {
  all: 'All',
  frontend: 'UI',
  logic: 'Logic',
  backend: 'Server',
  tests: 'Tests',
  config: 'Config',
};

const SEVERITY_TEXT_STYLES: Record<ClientCodeFinding['severity'], string> = {
  critical: 'text-rose-400 font-semibold',
  high: 'text-amber-400 font-semibold',
  medium: 'text-amber-300 font-medium',
  low: 'text-sky-400',
  info: 'text-emerald-400',
};

export const AdminCodeAnalyticsView: React.FC<AdminCodeAnalyticsViewProps> = ({
  secToken,
  refreshTick,
  onToast,
}) => {
  const [report, setReport] = useState<CodeAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [areaChartMetric, setAreaChartMetric] = useState<'lines' | 'files'>('lines');
  const [showDependencies, setShowDependencies] = useState(false);
  const [depQuery, setDepQuery] = useState('');

  // Compiler check state
  const [tscBusy, setTscBusy] = useState(false);
  const [tscResult, setTscResult] = useState<TypecheckResult | null>(null);
  const [tscError, setTscError] = useState<string | null>(null);

  // Findings table filter state
  const [categoryFilter, setCategoryFilter] = useState<FindingCategoryFilter>('all');
  const [reviewFilter, setReviewFilter] = useState<FindingReviewFilter>('actionable');
  const [findingQuery, setFindingQuery] = useState('');

  // Source explorer state
  const [areaFilter, setAreaFilter] = useState<CodeAreaFilter>('all');
  const [fileQuery, setFileQuery] = useState('');
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [fileContent, setFileContent] = useState<InspectedSourceFile | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [copiedFile, setCopiedFile] = useState(false);

  const sourceViewerSectionRef = useRef<HTMLDivElement | null>(null);
  const highlightedLineRef = useRef<HTMLTableRowElement | null>(null);
  const inFlightScanRef = useRef(false);

  const loadCodeReport = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!secToken || inFlightScanRef.current) return;
      inFlightScanRef.current = true;
      if (opts?.silent) setScanning(true);
      else setLoading(true);
      try {
        const res = await fetch('/api/admin/code/analytics', {
          cache: 'no-store',
          credentials: 'include',
          headers: {
            Authorization: `Bearer ${secToken}`,
          },
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'Could not scan repository source files.');
        }
        const data = (await res.json()) as CodeAnalyticsReport;
        setReport(data);
        setError(null);
        setSelectedFilePath((prev) => {
          if (prev && data.files.some((f) => f.path === prev)) return prev;
          return (
            data.files.find((f) => f.path === 'server.ts')?.path ||
            data.files[0]?.path ||
            null
          );
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not scan repository source files.');
      } finally {
        inFlightScanRef.current = false;
        setLoading(false);
        setScanning(false);
      }
    },
    [secToken]
  );

  useEffect(() => {
    void loadCodeReport();
  }, [loadCodeReport, refreshTick]);

  const loadSourceFile = useCallback(
    async (relPath: string) => {
      if (!secToken || !relPath) return;
      setFileLoading(true);
      setFileError(null);
      try {
        const res = await fetch(
          `/api/admin/code/file?path=${encodeURIComponent(relPath)}`,
          {
            cache: 'no-store',
            credentials: 'include',
            headers: {
              Authorization: `Bearer ${secToken}`,
            },
          }
        );
        const payload = (await res.json().catch(() => ({}))) as
          | InspectedSourceFile
          | { error?: string };
        if (!res.ok || !('content' in payload)) {
          throw new Error(
            'error' in payload && payload.error
              ? payload.error
              : 'Could not read requested source file.'
          );
        }
        setFileContent(payload);
      } catch (err) {
        setFileContent(null);
        setFileError(err instanceof Error ? err.message : 'Could not load source file.');
      } finally {
        setFileLoading(false);
      }
    },
    [secToken]
  );

  useEffect(() => {
    if (!selectedFilePath) return;
    void loadSourceFile(selectedFilePath);
  }, [selectedFilePath, loadSourceFile]);

  useEffect(() => {
    if (!highlightedLine || fileLoading) return;
    const timer = window.setTimeout(() => {
      highlightedLineRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    return () => window.clearTimeout(timer);
  }, [highlightedLine, fileLoading, fileContent?.path]);

  const handleRunTypecheck = async () => {
    if (!secToken || tscBusy) return;
    setTscBusy(true);
    setTscError(null);
    try {
      const res = await fetch('/api/admin/code/typecheck', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${secToken}`,
        },
      });
      const payload = (await res.json().catch(() => ({}))) as
        | TypecheckResult
        | { error?: string };
      if (!res.ok || !('checkedAtMs' in payload)) {
        throw new Error(
          'error' in payload && payload.error
            ? payload.error
            : 'TypeScript verification failed to start.'
        );
      }
      setTscResult(payload);
      onToast(
        payload.ok
          ? `TypeScript compiler passed with 0 errors (${payload.durationMs}ms).`
          : `TypeScript compiler found ${payload.errorCount} diagnostic line(s).`,
        payload.ok ? 'success' : 'error'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'TypeScript check failed.';
      setTscError(msg);
      onToast(msg, 'error');
    } finally {
      setTscBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!report) return;
    const csv = buildCodeFindingsCsv(report.findings);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `budgetledger-code-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onToast('Downloaded code analytics findings CSV.', 'success');
  };

  const handleCopySource = async () => {
    if (!fileContent) return;
    try {
      await navigator.clipboard.writeText(fileContent.content);
      setCopiedFile(true);
      onToast(`Copied ${fileContent.path} to clipboard.`, 'info');
      window.setTimeout(() => setCopiedFile(false), 1800);
    } catch {
      onToast('Could not access clipboard.', 'error');
    }
  };

  const openFileAtLine = (filePath: string, lineNo: number | null = null) => {
    setSelectedFilePath(filePath);
    setHighlightedLine(lineNo);
    sourceViewerSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const filteredFindings = useMemo(
    () =>
      filterCodeFindings(report?.findings || [], {
        category: categoryFilter,
        reviewMode: reviewFilter,
        query: findingQuery,
      }),
    [report?.findings, categoryFilter, reviewFilter, findingQuery]
  );

  const filteredFiles = useMemo(
    () => filterSourceFiles(report?.files || [], areaFilter, fileQuery),
    [report?.files, areaFilter, fileQuery]
  );

  const filteredDeps = useMemo(() => {
    const q = depQuery.trim().toLowerCase();
    return (report?.dependencies || []).filter(
      (d) => !q || d.name.toLowerCase().includes(q) || d.scope.includes(q)
    );
  }, [report?.dependencies, depQuery]);

  const findingsByLine = useMemo(() => {
    const map = new Map<number, ClientCodeFinding[]>();
    for (const item of fileContent?.findings || []) {
      const existing = map.get(item.line);
      if (existing) existing.push(item);
      else map.set(item.line, [item]);
    }
    return map;
  }, [fileContent?.findings]);

  const sourceLines = useMemo(
    () => (fileContent ? fileContent.content.split(/\r?\n/) : []),
    [fileContent]
  );

  const areaChartData = useMemo(
    () =>
      (report?.areaBreakdown || []).map((item) => ({
        area: item.area,
        label: item.label,
        value: areaChartMetric === 'lines' ? item.lines : item.files,
        lines: item.lines,
        files: item.files,
        sharePercent: item.sharePercent,
      })),
    [report?.areaBreakdown, areaChartMetric]
  );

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
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
            Code Explorer &amp; Threat Analytics
          </h2>
          <p className="text-xs text-zinc-400">
            Live allowlisted source code inspector, TypeScript compiler check, and static bug, attack-surface, and obfuscation scanner.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {report && (
            <span className="text-[11px] font-mono tabular-nums text-zinc-500 whitespace-nowrap">
              {scanning
                ? 'Scanning code…'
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
            <span>Export Findings (CSV)</span>
          </button>
          <button
            type="button"
            disabled={tscBusy}
            onClick={() => void handleRunTypecheck()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-medium text-zinc-100 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {tscBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Terminal className="w-3.5 h-3.5" />
            )}
            <span>{tscBusy ? 'Running tsc…' : 'Run TypeScript Check'}</span>
          </button>
          <button
            type="button"
            disabled={loading || scanning}
            onClick={() => void loadCodeReport({ silent: Boolean(report) })}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {loading || scanning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>Rescan code</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadCodeReport()}
            className="px-2.5 py-1 rounded-md border border-rose-400/40 hover:bg-rose-500/20 text-rose-100 font-medium cursor-pointer whitespace-nowrap"
          >
            Retry scan
          </button>
        </div>
      )}

      {/* 5-Column KPI Strip */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 divide-y xl:divide-y-0 divide-x divide-zinc-800/90">
        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Source files</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? report.summary.totalFiles.toLocaleString() : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `${formatStorageBytes(report.summary.totalBytes)} · Allowlisted tree`
              : 'Scanning workspace…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Lines of code</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? report.summary.totalLines.toLocaleString() : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            Client, server, tests &amp; rules
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Needs review</p>
          <p
            className={`text-2xl font-semibold font-mono tabular-nums ${
              !report
                ? 'text-zinc-50'
                : report.summary.actionableCount === 0
                  ? 'text-emerald-400'
                  : report.summary.criticalCount > 0
                    ? 'text-rose-400'
                    : 'text-amber-400'
            }`}
          >
            {report ? report.summary.actionableCount.toLocaleString() : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `${report.summary.criticalCount} critical · ${report.summary.highCount} high · ${report.summary.mediumCount} med`
              : 'Checking threats…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5">
          <p className="text-xs text-zinc-400">Bug &amp; reliability notices</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report ? report.summary.bugFindings.toLocaleString() : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `${report.summary.verifiedSafeContextCount} verified safe patterns`
              : 'Checking patterns…'}
          </p>
        </div>

        <div className="p-4 sm:p-5 space-y-1.5 col-span-2 md:col-span-1">
          <p className="text-xs text-zinc-400">Dependencies</p>
          <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
            {report
              ? (
                  report.summary.runtimeDependencies + report.summary.devDependencies
                ).toLocaleString()
              : '—'}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {report
              ? `${report.summary.runtimeDependencies} runtime · ${report.summary.devDependencies} dev`
              : 'Reading manifest…'}
          </p>
        </div>
      </div>

      {/* Module Breakdown Chart + Live TypeScript & Dependency Card */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-semibold text-zinc-100">
                Codebase architecture breakdown
              </h3>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
              <button
                type="button"
                onClick={() => setAreaChartMetric('lines')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  areaChartMetric === 'lines'
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Lines of code
              </button>
              <button
                type="button"
                onClick={() => setAreaChartMetric('files')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  areaChartMetric === 'files'
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                File count
              </button>
            </div>
          </div>

          <div className="p-5 h-[260px] flex-1">
            {loading && !report ? (
              <div className="h-full flex items-center justify-center gap-2 text-xs text-zinc-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Analyzing source modules…</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={areaChartData}
                  margin={{ top: 10, right: 12, left: -8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272A" vertical={false} />
                  <XAxis
                    dataKey="label"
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
                  <Bar
                    dataKey="value"
                    name={areaChartMetric === 'lines' ? 'Lines' : 'Files'}
                    radius={[4, 4, 0, 0]}
                  >
                    {areaChartData.map((entry) => (
                      <Cell key={entry.area} fill={AREA_COLORS[entry.area]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Live Compiler Verification & Package Inventory */}
        <div className="xl:col-span-4 rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">
              Live compiler &amp; packages
            </h3>
            {tscResult && (
              <span
                className={`text-[11px] font-mono tabular-nums ${
                  tscResult.ok ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {tscResult.ok ? 'tsc 0 errors' : `${tscResult.errorCount} issue(s)`}
              </span>
            )}
          </div>

          <div className="p-5 flex-1 flex flex-col justify-between gap-4 text-xs">
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                {tscBusy ? (
                  <Loader2 className="w-4 h-4 text-zinc-400 animate-spin shrink-0 mt-0.5" />
                ) : tscError ? (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                ) : tscResult ? (
                  tscResult.ok ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )
                ) : (
                  <Terminal className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 space-y-1">
                  <p className="font-medium text-zinc-100">
                    {tscBusy
                      ? 'Running live tsc --noEmit check…'
                      : tscError
                        ? 'Compiler verification error'
                        : tscResult
                          ? tscResult.ok
                            ? 'TypeScript strict check clean'
                            : `${tscResult.errorCount} compiler diagnostic(s)`
                          : 'On-demand TypeScript verification'}
                  </p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    {tscError
                      ? tscError
                      : tscResult
                        ? `Verified in ${tscResult.durationMs}ms (${formatRelativeSocialTime(tscResult.checkedAtMs)}).`
                        : 'Runs the real project compiler with fixed arguments to catch broken types or syntax bugs.'}
                  </p>
                </div>
              </div>

              {tscResult && !tscResult.ok && tscResult.diagnostics.length > 0 && (
                <div className="max-h-28 overflow-y-auto rounded-lg border border-rose-500/30 bg-zinc-950 p-2.5 font-mono text-[11px] text-rose-200 space-y-1">
                  {tscResult.diagnostics.map((line, i) => (
                    <p key={i} className="break-words">
                      {line}
                    </p>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={tscBusy}
                onClick={() => void handleRunTypecheck()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-xs font-medium text-zinc-100 cursor-pointer disabled:opacity-50"
              >
                {tscBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>{tscResult ? 'Re-run tsc --noEmit' : 'Verify types now'}</span>
              </button>
            </div>

            <div className="pt-3 border-t border-zinc-800/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-zinc-300">
                  <Package className="w-3.5 h-3.5 text-zinc-400" />
                  <span className="font-medium">Package manifest</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDependencies((v) => !v)}
                  className="text-[11px] font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer whitespace-nowrap"
                >
                  {showDependencies ? 'Hide packages' : 'View packages'}
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 tabular-nums">
                {report
                  ? `${report.summary.runtimeDependencies} runtime dependencies · ${report.summary.devDependencies} dev packages`
                  : 'Inspecting package.json…'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Dependency Inventory Drawer */}
      {showDependencies && report && (
        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                Installed package inventory ({report.dependencies.length})
              </h3>
              <p className="text-[11px] text-zinc-500">
                Direct dependencies declared in package.json
              </p>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={depQuery}
                onChange={(e) => setDepQuery(e.target.value)}
                placeholder="Filter packages…"
                aria-label="Filter packages"
                className="w-48 pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
              />
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 gap-px bg-zinc-800/50">
            {filteredDeps.map((dep) => (
              <div
                key={`${dep.scope}:${dep.name}`}
                className="bg-zinc-950/90 px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <span className="font-mono text-zinc-200 truncate">{dep.name}</span>
                <span className="font-mono tabular-nums text-[11px] text-zinc-400 shrink-0">
                  {dep.version} · {dep.scope}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Security, Attack, Malicious & Bug Findings Data Table */}
      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800/90 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">
              Bug, attack-surface &amp; malicious pattern findings
            </h3>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Click any row to inspect the exact source file and highlighted line below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-950">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'attack', label: 'Attacks & Vulns' },
                  { id: 'malicious', label: 'Malicious Checks' },
                  { id: 'bug', label: 'Bugs & Reliability' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategoryFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    categoryFilter === opt.id
                      ? 'bg-zinc-800 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter finding review status"
              value={reviewFilter}
              onChange={(e) => setReviewFilter(e.target.value as FindingReviewFilter)}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600"
            >
              <option value="actionable">Needs review</option>
              <option value="all">All findings</option>
              <option value="verified">Verified safe / notices</option>
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={findingQuery}
                onChange={(e) => setFindingQuery(e.target.value)}
                placeholder="Search findings…"
                aria-label="Search findings"
                className="w-44 pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead className="sticky top-0 bg-[#101114] z-10">
              <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
                <th className="py-2.5 px-5">Severity</th>
                <th className="py-2.5 px-4">Category</th>
                <th className="py-2.5 px-4">Finding</th>
                <th className="py-2.5 px-4">File &amp; Line</th>
                <th className="py-2.5 px-5">Code Snippet</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-xs">
              {loading && !report ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-zinc-500">
                    Running static code scan…
                  </td>
                </tr>
              ) : filteredFindings.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-zinc-400">
                    <div className="inline-flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>
                        {reviewFilter === 'actionable'
                          ? 'No actionable attack, malicious, or bug alerts match this filter.'
                          : 'No findings match the current filter.'}
                      </span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredFindings.slice(0, 120).map((finding) => {
                  const CatIcon = !finding.needsReview
                    ? ShieldCheck
                    : finding.category === 'bug'
                      ? Bug
                      : finding.category === 'malicious'
                        ? ShieldAlert
                        : AlertTriangle;
                  const categoryLabel = !finding.needsReview
                    ? 'Verified safe'
                    : finding.category === 'malicious'
                      ? 'Obfuscation'
                      : finding.category === 'attack'
                        ? 'Attack surface'
                        : 'Bug risk';
                  return (
                    <tr
                      key={finding.id}
                      onClick={() => openFileAtLine(finding.file, finding.line)}
                      className="hover:bg-zinc-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 px-5 whitespace-nowrap">
                        <span className={`uppercase text-[11px] ${SEVERITY_TEXT_STYLES[finding.severity]}`}>
                          {finding.severity}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap text-zinc-300">
                        <span className="inline-flex items-center gap-1.5">
                          <CatIcon
                            className={`w-3.5 h-3.5 ${
                              finding.needsReview ? 'text-zinc-400' : 'text-emerald-400'
                            }`}
                          />
                          <span>{categoryLabel}</span>
                        </span>
                      </td>
                      <td className="py-2.5 px-4 max-w-[260px]">
                        <p className="font-medium text-zinc-100 truncate">{finding.title}</p>
                        <p className="text-[11px] text-zinc-500 truncate">
                          {finding.contextNote || finding.description}
                        </p>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-emerald-400 whitespace-nowrap">
                        {finding.file}:{finding.line}
                      </td>
                      <td className="py-2.5 px-5 font-mono text-[11px] text-zinc-400 max-w-[260px] truncate">
                        {finding.snippet}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Split App Source File Browser + Live Source Code Viewer */}
      <div
        ref={sourceViewerSectionRef}
        className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden grid grid-cols-1 lg:grid-cols-12"
      >
        {/* Left: All App Source Files */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-zinc-800/90 flex flex-col">
          <div className="p-4 border-b border-zinc-800/90 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-zinc-100">All App Source Files</h3>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                {filteredFiles.length}/{report?.files.length ?? 0}
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                placeholder="Search file path…"
                aria-label="Search file path"
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(['all', 'frontend', 'logic', 'backend', 'tests', 'config'] as const).map(
                (area) => (
                  <button
                    key={area}
                    type="button"
                    onClick={() => setAreaFilter(area)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                      areaFilter === area
                        ? 'bg-zinc-800 text-zinc-50'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                    }`}
                  >
                    {AREA_SHORT_LABELS[area]}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="overflow-y-auto max-h-[540px] divide-y divide-zinc-800/60">
            {filteredFiles.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-zinc-500">
                No source files match this filter.
              </div>
            ) : (
              filteredFiles.map((file) => {
                const active = selectedFilePath === file.path;
                return (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => {
                      setSelectedFilePath(file.path);
                      setHighlightedLine(null);
                    }}
                    className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active ? 'bg-zinc-800/80' : 'hover:bg-zinc-800/35'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-xs font-mono truncate ${
                          active ? 'text-zinc-50 font-semibold' : 'text-zinc-200'
                        }`}
                      >
                        {file.path}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                        {file.lines.toLocaleString()} lines · {formatStorageBytes(file.bytes)}
                      </p>
                    </div>
                    {file.criticalOrHighCount > 0 ? (
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-amber-400 shrink-0">
                        {file.criticalOrHighCount} alert{file.criticalOrHighCount === 1 ? '' : 's'}
                      </span>
                    ) : (
                      file.findingCount > 0 && (
                        <span className="text-[11px] font-mono tabular-nums text-zinc-500 shrink-0">
                          {file.findingCount}
                        </span>
                      )
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Line-Numbered Source Code Viewer */}
        <div className="lg:col-span-8 flex flex-col min-w-0 bg-[#0B0C0F]">
          <div className="px-5 py-3.5 border-b border-zinc-800/90 flex flex-wrap items-center justify-between gap-3 bg-zinc-900/40">
            <div className="min-w-0">
              <p className="text-xs font-mono font-semibold text-zinc-100 truncate">
                {fileContent?.path || selectedFilePath || 'Select a file to inspect'}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-zinc-500">
                {fileContent
                  ? `${fileContent.lines.toLocaleString()} lines · ${formatStorageBytes(fileContent.bytes)} · ${fileContent.findings.length} finding(s)`
                  : 'Read-only live source preview'}
              </p>
            </div>

            <button
              type="button"
              disabled={!fileContent}
              onClick={() => void handleCopySource()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-200 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              {copiedFile ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedFile ? 'Copied' : 'Copy source'}</span>
            </button>
          </div>

          {/* Findings strip for the currently open file */}
          {fileContent && fileContent.findings.length > 0 && (
            <div className="px-5 py-2.5 border-b border-zinc-800/80 bg-zinc-950/80 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-zinc-400 font-medium">In this file:</span>
              {fileContent.findings.slice(0, 6).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setHighlightedLine(f.line)}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                    highlightedLine === f.line
                      ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-800 hover:border-zinc-700 text-zinc-300'
                  }`}
                >
                  <span className="font-mono">L{f.line}</span>
                  <span className="truncate max-w-[180px]">{f.title}</span>
                </button>
              ))}
            </div>
          )}

          <div className="overflow-auto max-h-[540px] flex-1">
            {fileLoading ? (
              <div className="h-64 flex items-center justify-center gap-2 text-xs text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Reading source file…</span>
              </div>
            ) : fileError ? (
              <div className="p-6 text-xs text-rose-300">{fileError}</div>
            ) : !fileContent ? (
              <div className="h-64 flex items-center justify-center text-xs text-zinc-500">
                Select any application file from the explorer to read its live source.
              </div>
            ) : (
              <table className="w-full border-collapse font-mono text-[11.5px] leading-5">
                <tbody>
                  {sourceLines.map((lineText, idx) => {
                    const lineNo = idx + 1;
                    const lineFindings = findingsByLine.get(lineNo);
                    const isHighlighted = highlightedLine === lineNo;
                    const hasFinding = Boolean(lineFindings && lineFindings.length > 0);
                    return (
                      <tr
                        key={lineNo}
                        ref={isHighlighted ? highlightedLineRef : undefined}
                        className={
                          isHighlighted
                            ? 'bg-amber-500/15'
                            : hasFinding
                              ? 'bg-zinc-800/35'
                              : 'hover:bg-zinc-900/60'
                        }
                      >
                        <td className="select-none w-12 px-3 py-0.5 text-right text-zinc-600 border-r border-zinc-800/70 tabular-nums align-top">
                          {lineNo}
                        </td>
                        <td className="px-4 py-0.5 text-zinc-200 whitespace-pre align-top">
                          {lineText || ' '}
                          {lineFindings && lineFindings.length > 0 && (
                            <span className="ml-3 inline-block font-sans text-[11px] text-amber-300">
                              — {lineFindings[0].title}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
