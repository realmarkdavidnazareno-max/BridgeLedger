import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface RouteMetricEntry {
  route: string;
  requests: number;
  status2xx: number;
  status4xx: number;
  status5xx: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  lastHitAtMs: number;
}

export interface ServerSamplePoint {
  ts: number;
  label: string;
  requestsInWindow: number;
  avgLatencyMs: number;
  rssMB: number;
  heapUsedMB: number;
  systemMemUsedPercent: number;
}

export interface ServiceReadinessItem {
  id: string;
  label: string;
  status: 'online' | 'degraded' | 'offline';
  detail: string;
  value: string;
}

export interface ServerLogEntry {
  id: number;
  ts: number;
  time: string;
  level: 'info' | 'warn' | 'error' | 'action';
  source: string;
  message: string;
}

export interface TunnelStatus {
  installed: boolean;
  running: boolean;
  starting: boolean;
  publicUrl: string | null;
  startedAtMs: number | null;
  lastError: string | null;
}

export interface GitUpdateStatus {
  gitAvailable: boolean;
  isRepo: boolean;
  branch: string | null;
  shortCommit: string | null;
  hasRemoteOrigin: boolean;
  dataDirSafe: true;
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
  logs: ServerLogEntry[];
  tunnel: TunnelStatus;
  gitUpdate: GitUpdateStatus;
  hosting: {
    billingRequired: false;
    monthlyCostUsd: 0;
    recommendedTunnelCommand: string;
    launcherFilename: string;
  };
}

export function normalizeRouteGroup(rawPath: string): string {
  const clean = String(rawPath || '/').split('?')[0].split('#')[0] || '/';
  if (clean.startsWith('/api/admin/code/')) return '/api/admin/code/*';
  if (clean.startsWith('/api/admin/storage/')) return '/api/admin/storage/*';
  if (clean.startsWith('/api/admin/server/')) return '/api/admin/server/*';
  if (clean.startsWith('/api/admin/security/')) return '/api/admin/security/*';
  if (clean.startsWith('/api/admin/analytics')) return '/api/admin/analytics';
  if (clean.startsWith('/api/admin/')) return '/api/admin/*';
  if (clean.startsWith('/api/social/media/')) return '/api/social/media/:file';
  if (clean.startsWith('/api/social/upload')) return '/api/social/upload/*';
  if (clean.startsWith('/api/social/')) return '/api/social/*';
  if (clean.startsWith('/api/laptop/auth/')) return '/api/laptop/auth/*';
  if (clean.startsWith('/api/laptop/workspace')) return '/api/laptop/workspace';
  if (clean.startsWith('/api/laptop/couples/')) return '/api/laptop/couples/*';
  if (clean.startsWith('/api/laptop/')) return '/api/laptop/*';
  if (clean.startsWith('/api/rates')) return '/api/rates';
  if (clean.startsWith('/api/stocks/')) return '/api/stocks/*';
  if (clean.startsWith('/api/ai/')) return '/api/ai/*';
  if (clean.startsWith('/api/push/')) return '/api/push/*';
  if (clean.startsWith('/api/otp/')) return '/api/otp/*';
  if (clean.startsWith('/api/security/')) return '/api/security/*';
  if (clean.startsWith('/api/')) return '/api/*';
  if (clean === '/admin' || clean.startsWith('/admin/')) return '/admin';
  if (clean.startsWith('/assets/') || clean.startsWith('/src/') || clean.startsWith('/node_modules/')) {
    return 'static-assets';
  }
  return 'app-shell';
}

export function formatUptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const days = Math.floor(safe / 86_400);
  const hours = Math.floor((safe % 86_400) / 3_600);
  const mins = Math.floor((safe % 3_600) / 60);
  const secs = safe % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function computeP95(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  return Number((sorted[idx] ?? 0).toFixed(1));
}

function formatClockLabel(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

interface InternalRouteBucket {
  requests: number;
  status2xx: number;
  status4xx: number;
  status5xx: number;
  totalLatencyMs: number;
  recentLatencies: number[];
  lastHitAtMs: number;
}

const MAX_LATENCY_SAMPLES = 120;
const MAX_ROUTE_BUCKETS = 32;
const MAX_HISTORY_POINTS = 36;
const MAX_LOG_ENTRIES = 160;

export class ServerTelemetryTracker {
  private startedAtMs: number;
  private trackingSinceMs: number;
  private totalRequests = 0;
  private apiRequests = 0;
  private status2xx = 0;
  private status3xx = 0;
  private status4xx = 0;
  private status5xx = 0;
  private totalLatencyMs = 0;
  private recentLatencies: number[] = [];
  private recentTimestamps: number[] = [];
  private routeBuckets = new Map<string, InternalRouteBucket>();
  private history: ServerSamplePoint[] = [];
  private logs: ServerLogEntry[] = [];
  private nextLogId = 1;
  private lastSampleAtMs = 0;
  private windowRequests = 0;
  private windowLatencyTotal = 0;

  constructor(nowMs = Date.now()) {
    this.startedAtMs = nowMs;
    this.trackingSinceMs = nowMs;
  }

  public recordLog(
    level: ServerLogEntry['level'],
    source: string,
    message: string,
    nowMs = Date.now()
  ): ServerLogEntry {
    const entry: ServerLogEntry = {
      id: this.nextLogId++,
      ts: nowMs,
      time: formatClockLabel(nowMs),
      level,
      source: String(source || 'server').slice(0, 24),
      message: String(message || '').replace(/[\r\n]+/g, ' ').slice(0, 260),
    };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOG_ENTRIES) {
      this.logs.shift();
    }
    return entry;
  }

  public clearLogs(nowMs = Date.now()): void {
    this.logs = [];
    this.recordLog('action', 'console', 'Console log view cleared by administrator.', nowMs);
  }

  public recordRequest(input: {
    method?: string;
    path: string;
    statusCode: number;
    durationMs: number;
    nowMs?: number;
  }): void {
    const now = input.nowMs ?? Date.now();
    const duration = Math.max(0, Number.isFinite(input.durationMs) ? input.durationMs : 0);
    const route = normalizeRouteGroup(input.path);
    const isApi = route.startsWith('/api/');

    // Ignore polling self-checks from skewing route traffic counts
    if (route === '/api/admin/server/*') {
      return;
    }

    this.totalRequests += 1;
    if (isApi) this.apiRequests += 1;
    this.windowRequests += 1;
    this.windowLatencyTotal += duration;
    this.totalLatencyMs += duration;

    if (input.statusCode >= 500) this.status5xx += 1;
    else if (input.statusCode >= 400) this.status4xx += 1;
    else if (input.statusCode >= 300) this.status3xx += 1;
    else this.status2xx += 1;

    this.recentLatencies.push(duration);
    if (this.recentLatencies.length > MAX_LATENCY_SAMPLES) {
      this.recentLatencies.shift();
    }

    this.recentTimestamps.push(now);
    const cutoff = now - 60_000;
    while (this.recentTimestamps.length > 0 && this.recentTimestamps[0] < cutoff) {
      this.recentTimestamps.shift();
    }

    let bucket = this.routeBuckets.get(route);
    if (!bucket) {
      if (this.routeBuckets.size >= MAX_ROUTE_BUCKETS) {
        const oldestKey = this.routeBuckets.keys().next().value;
        if (oldestKey) this.routeBuckets.delete(oldestKey);
      }
      bucket = {
        requests: 0,
        status2xx: 0,
        status4xx: 0,
        status5xx: 0,
        totalLatencyMs: 0,
        recentLatencies: [],
        lastHitAtMs: now,
      };
      this.routeBuckets.set(route, bucket);
    }

    bucket.requests += 1;
    bucket.totalLatencyMs += duration;
    bucket.lastHitAtMs = now;
    if (input.statusCode >= 500) bucket.status5xx += 1;
    else if (input.statusCode >= 400) bucket.status4xx += 1;
    else if (input.statusCode >= 200 && input.statusCode < 300) bucket.status2xx += 1;

    bucket.recentLatencies.push(duration);
    if (bucket.recentLatencies.length > 60) {
      bucket.recentLatencies.shift();
    }

    if (isApi || input.statusCode >= 400) {
      const level: ServerLogEntry['level'] =
        input.statusCode >= 500 ? 'error' : input.statusCode >= 400 ? 'warn' : 'info';
      const method = (input.method || 'GET').toUpperCase().slice(0, 8);
      this.recordLog(
        level,
        'http',
        `${method} ${route} -> ${input.statusCode} (${duration.toFixed(1)}ms)`,
        now
      );
    }
  }

  public captureSample(nowMs = Date.now()): ServerSamplePoint {
    const mem = process.memoryUsage();
    const totalSysMem = Math.max(1, os.totalmem());
    const usedSysMem = Math.max(0, totalSysMem - os.freemem());
    const point: ServerSamplePoint = {
      ts: nowMs,
      label: formatClockLabel(nowMs),
      requestsInWindow: this.windowRequests,
      avgLatencyMs:
        this.windowRequests > 0
          ? Number((this.windowLatencyTotal / this.windowRequests).toFixed(1))
          : 0,
      rssMB: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      heapUsedMB: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      systemMemUsedPercent: Number(((usedSysMem / totalSysMem) * 100).toFixed(1)),
    };
    this.windowRequests = 0;
    this.windowLatencyTotal = 0;
    this.lastSampleAtMs = nowMs;

    this.history.push(point);
    if (this.history.length > MAX_HISTORY_POINTS) {
      this.history.shift();
    }
    return point;
  }

  public reset(nowMs = Date.now()): void {
    this.trackingSinceMs = nowMs;
    this.totalRequests = 0;
    this.apiRequests = 0;
    this.status2xx = 0;
    this.status3xx = 0;
    this.status4xx = 0;
    this.status5xx = 0;
    this.totalLatencyMs = 0;
    this.recentLatencies = [];
    this.recentTimestamps = [];
    this.routeBuckets.clear();
    this.history = [];
    this.windowRequests = 0;
    this.windowLatencyTotal = 0;
    this.captureSample(nowMs);
  }

  public getStartedAtMs(): number {
    return this.startedAtMs;
  }

  public getSnapshot(nowMs = Date.now()): {
    traffic: ServerSystemReport['traffic'];
    history: ServerSamplePoint[];
    routes: RouteMetricEntry[];
    logs: ServerLogEntry[];
  } {
    if (nowMs - this.lastSampleAtMs >= 5_000 || this.history.length === 0) {
      this.captureSample(nowMs);
    }

    const cutoff = nowMs - 60_000;
    while (this.recentTimestamps.length > 0 && this.recentTimestamps[0] < cutoff) {
      this.recentTimestamps.shift();
    }

    const errorCount = this.status5xx;
    const errorRatePercent =
      this.totalRequests > 0
        ? Number(((errorCount / this.totalRequests) * 100).toFixed(2))
        : 0;
    const avgLatencyMs =
      this.totalRequests > 0
        ? Number((this.totalLatencyMs / this.totalRequests).toFixed(1))
        : 0;

    const routes: RouteMetricEntry[] = [...this.routeBuckets.entries()]
      .map(([route, b]) => ({
        route,
        requests: b.requests,
        status2xx: b.status2xx,
        status4xx: b.status4xx,
        status5xx: b.status5xx,
        avgLatencyMs:
          b.requests > 0 ? Number((b.totalLatencyMs / b.requests).toFixed(1)) : 0,
        p95LatencyMs: computeP95(b.recentLatencies),
        lastHitAtMs: b.lastHitAtMs,
      }))
      .sort((a, b) => b.requests - a.requests || b.avgLatencyMs - a.avgLatencyMs);

    return {
      traffic: {
        totalRequests: this.totalRequests,
        apiRequests: this.apiRequests,
        requestsPerMinute: this.recentTimestamps.length,
        status2xx: this.status2xx,
        status3xx: this.status3xx,
        status4xx: this.status4xx,
        status5xx: this.status5xx,
        errorRatePercent,
        avgLatencyMs,
        p95LatencyMs: computeP95(this.recentLatencies),
        trackingSinceMs: this.trackingSinceMs,
      },
      history: [...this.history],
      routes,
      logs: [...this.logs],
    };
  }
}

export function checkDirectoryWritable(dirPath: string): {
  exists: boolean;
  writable: boolean;
} {
  try {
    if (!fs.existsSync(dirPath)) {
      return { exists: false, writable: false };
    }
    fs.accessSync(dirPath, fs.constants.R_OK | fs.constants.W_OK);
    return { exists: true, writable: true };
  } catch {
    return { exists: fs.existsSync(dirPath), writable: false };
  }
}

export function extractTryCloudflareUrl(text: string): string | null {
  const match = /https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i.exec(String(text || ''));
  return match ? match[0].toLowerCase() : null;
}

export function detectCloudflaredBinary(): string | null {
  const exeName = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
  const pathEnv = process.env.PATH || '';
  const pathDirs = pathEnv.split(path.delimiter).filter(Boolean);
  const winExtraDirs =
    process.platform === 'win32'
      ? [
          process.env.LOCALAPPDATA
            ? path.join(process.env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links')
            : '',
          process.env.ProgramFiles
            ? path.join(process.env.ProgramFiles, 'cloudflared')
            : '',
          process.env['ProgramFiles(x86)']
            ? path.join(process.env['ProgramFiles(x86)'], 'cloudflared')
            : '',
          process.env.ProgramW6432
            ? path.join(process.env.ProgramW6432, 'cloudflared')
            : '',
          'C:\\Program Files\\cloudflared',
          'C:\\Program Files (x86)\\cloudflared',
        ].filter(Boolean)
      : ['/usr/local/bin', '/usr/bin'];
  const candidates = [
    ...pathDirs.map((dir) => path.join(dir, exeName)),
    ...winExtraDirs.map((dir) => path.join(dir, exeName)),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore unreadable candidate path
    }
  }
  return null;
}

export function detectGitBinary(): string | null {
  const exeName = process.platform === 'win32' ? 'git.exe' : 'git';
  const pathEnv = process.env.PATH || '';
  const pathDirs = pathEnv.split(path.delimiter).filter(Boolean);
  const extraDirs =
    process.platform === 'win32'
      ? [
          process.env.ProgramFiles ? path.join(process.env.ProgramFiles, 'Git', 'cmd') : '',
          process.env['ProgramFiles(x86)']
            ? path.join(process.env['ProgramFiles(x86)'], 'Git', 'cmd')
            : '',
          process.env.LOCALAPPDATA
            ? path.join(process.env.LOCALAPPDATA, 'Programs', 'Git', 'cmd')
            : '',
          'C:\\Program Files\\Git\\cmd',
          'C:\\Program Files (x86)\\Git\\cmd',
        ].filter(Boolean)
      : ['/usr/bin', '/usr/local/bin'];
  const candidates = [
    ...pathDirs.map((dir) => path.join(dir, exeName)),
    ...extraDirs.map((dir) => path.join(dir, exeName)),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore unreadable candidate path
    }
  }
  return null;
}

export function isSafeGitDirectory(projectDir: string): boolean {
  try {
    return fs.existsSync(path.join(projectDir, '.git'));
  } catch {
    return false;
  }
}

export function parseGitPullSummary(
  stdout: string,
  stderr: string
): { updated: boolean; summary: string } {
  const combined = `${stdout || ''}\n${stderr || ''}`.trim();
  if (/already up to date/i.test(combined)) {
    return { updated: false, summary: 'Already up to date.' };
  }
  const summaryLine =
    combined
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /files?\s+changed|fast-forward|insertion|deletion/i.test(l)) ||
    combined
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(-1)[0] ||
    'Pulled latest code updates.';
  return { updated: true, summary: summaryLine.slice(0, 180) };
}

export function normalizeGitHubRepoUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  const match =
    /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9_.-]{1,100}?)(?:\.git)?\/?$/i.exec(
      trimmed
    );
  if (!match) return null;
  const owner = match[1];
  const repo = match[2];
  if (!owner || !repo || repo === '.' || repo === '..' || repo.includes('..')) {
    return null;
  }
  return `https://github.com/${owner}/${repo}.git`;
}

export function parseGitSymrefDefaultBranch(stdout: string): string | null {
  const match = /ref:\s+refs\/heads\/([A-Za-z0-9._/-]+)\s+HEAD/i.exec(String(stdout || ''));
  const branch = match?.[1]?.trim();
  if (!branch || branch.includes('..') || branch.startsWith('-')) return null;
  return branch;
}

export function buildWindowsLauncherScript(options?: {
  dbDriveDir?: string;
  port?: number;
}): string {
  const dbDir = (options?.dbDriveDir || 'D:\\BudgetLedger-Data').replace(/[\r\n]/g, '');
  const port = Math.min(65535, Math.max(1024, Math.floor(options?.port || 3000)));
  return [
    '@echo off',
    'setlocal',
    'title BridgeLedger Free Laptop Server ($0 Billing)',
    '',
    'cd /d "%~dp0"',
    'if not exist "%~dp0package.json" (',
    '  echo.',
    '  echo [ERROR] Put this .bat file INSIDE your downloaded BridgeLedger project folder',
    '  echo         ^(next to package.json and server.ts^), then double-click it.',
    '  echo.',
    '  pause',
    '  exit /b 1',
    ')',
    '',
    'where node >nul 2>&1',
    'if errorlevel 1 (',
    '  echo.',
    '  echo [ERROR] Node.js is not installed yet.',
    '  echo         Install Node.js LTS from https://nodejs.org then run this file again.',
    '  echo.',
    '  pause',
    '  exit /b 1',
    ')',
    '',
    'REM Store ALL Personal Ledger, Couples 365, Community ^& Media Vault permanently on D: ^(fallback to project folder if no D: drive^)',
    `if exist "D:\\" (set "LAPTOP_DB_DIR=${dbDir}") else (set "LAPTOP_DB_DIR=%~dp0laptop-db")`,
    `set "PORT=${port}"`,
    'set "NODE_ENV="',
    '',
    'if not exist "%LAPTOP_DB_DIR%" (',
    '  echo Creating data folder at %LAPTOP_DB_DIR%...',
    '  mkdir "%LAPTOP_DB_DIR%" >nul 2>&1',
    ')',
    '',
    'set "_BL_TEST_DIR=%LAPTOP_DB_DIR%\\.bl_write_test"',
    'mkdir "%_BL_TEST_DIR%" >nul 2>&1',
    'if errorlevel 1 (',
    '  echo.',
    '  echo [WARN] Windows denied writing to %LAPTOP_DB_DIR% - EPERM permission error.',
    '  echo        Switching to writable folder "%~dp0laptop-db" so your server starts now.',
    '  echo        To use %LAPTOP_DB_DIR% instead, right-click this .bat and click Run as administrator.',
    '  echo.',
    '  set "LAPTOP_DB_DIR=%~dp0laptop-db"',
    '  if not exist "%~dp0laptop-db" mkdir "%~dp0laptop-db" >nul 2>&1',
    ') else (',
    '  rmdir "%_BL_TEST_DIR%" >nul 2>&1',
    ')',
    '',
    'echo ============================================================================',
    'echo  BridgeLedger Free Laptop Server ($0 Billing, No Card Needed)',
    'echo  - Permanent Data Folder: %LAPTOP_DB_DIR%',
    `echo  - Local URL: http://localhost:${port}`,
    `echo  - Admin Console: http://localhost:${port}/admin`,
    'echo ============================================================================',
    '',
    'if not exist "%~dp0node_modules\\.bin\\vite.cmd" (',
    '  echo [1/2] Installing dependencies including Vite build tools - first run only...',
    '  call npm install --include=dev',
    '  if errorlevel 1 (',
    '    echo.',
    '    echo [ERROR] npm install failed. Check your internet connection and try again.',
    '    pause',
    '    exit /b 1',
    '  )',
    ')',
    '',
    'if not exist "%~dp0dist\\index.html" (',
    '  echo [2/2] Building production app bundle...',
    '  call npm run build',
    '  if errorlevel 1 (',
    '    echo.',
    '    echo [ERROR] Production build failed. Scroll up to see the build error.',
    '    pause',
    '    exit /b 1',
    '  )',
    ')',
    '',
    'set "NODE_ENV=production"',
    'where cloudflared >nul 2>&1',
    'if errorlevel 1 (',
    '  echo.',
    '  echo [TIP] For a free public HTTPS link with no card or account, install Cloudflare Tunnel once:',
    '  echo       winget install --id Cloudflare.cloudflared',
    `  echo       Then click "Start Free Public Link" inside http://localhost:${port}/admin`,
    '  echo.',
    ') else (',
    `  echo [TIP] Cloudflare Tunnel detected. Start/stop your free public link directly inside http://localhost:${port}/admin`,
    ')',
    '',
    `echo Starting production server on http://localhost:${port} ...`,
    'call npm start',
    'pause',
    '',
  ].join('\r\n');
}

export function buildServerSystemReport(input: {
  nowMs?: number;
  port: number;
  isProduction: boolean;
  dbDir: string;
  mediaDir: string;
  diskTotalBytes: number | null;
  diskFreeBytes: number | null;
  tracker: ServerTelemetryTracker;
  services: ServiceReadinessItem[];
  tunnel?: TunnelStatus;
  gitUpdate?: GitUpdateStatus;
}): ServerSystemReport {
  const now = input.nowMs ?? Date.now();
  const mem = process.memoryUsage();
  const sysTotal = os.totalmem();
  const sysFree = os.freemem();
  const sysUsed = Math.max(0, sysTotal - sysFree);
  const cpus = os.cpus();
  const load = os.loadavg();
  const uptimeSeconds = Math.floor(process.uptime());
  const snapshot = input.tracker.getSnapshot(now);
  const isLikelyCloudContainer = Boolean(
    process.env.K_SERVICE || process.env.CLOUD_RUN_JOB || process.env.AISTUDIO_ENV
  );
  const diskUsedPercent =
    typeof input.diskTotalBytes === 'number' &&
    input.diskTotalBytes > 0 &&
    typeof input.diskFreeBytes === 'number'
      ? Number(
          (
            ((input.diskTotalBytes - input.diskFreeBytes) / input.diskTotalBytes) *
            100
          ).toFixed(1)
        )
      : null;

  return {
    generatedAtMs: now,
    runtime: {
      nodeVersion: process.version,
      platform: `${os.platform()} ${os.release()}`,
      arch: os.arch(),
      pid: process.pid,
      envMode: input.isProduction ? 'production' : 'development',
      port: input.port,
      uptimeSeconds,
      uptimeLabel: formatUptime(uptimeSeconds),
      startedAtMs: input.tracker.getStartedAtMs(),
      isLikelyCloudContainer,
      dbDir: path.resolve(input.dbDir),
      mediaDir: path.resolve(input.mediaDir),
    },
    resources: {
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      externalBytes: mem.external,
      systemTotalBytes: sysTotal,
      systemFreeBytes: sysFree,
      systemUsedBytes: sysUsed,
      systemUsedPercent: sysTotal > 0 ? Number(((sysUsed / sysTotal) * 100).toFixed(1)) : 0,
      cpuModel: cpus[0]?.model || 'Unknown CPU',
      cpuCores: cpus.length || 1,
      loadAvg1m: Number((load[0] ?? 0).toFixed(2)),
      loadAvg5m: Number((load[1] ?? 0).toFixed(2)),
      loadAvg15m: Number((load[2] ?? 0).toFixed(2)),
      diskTotalBytes: input.diskTotalBytes,
      diskFreeBytes: input.diskFreeBytes,
      diskUsedPercent,
    },
    traffic: snapshot.traffic,
    history: snapshot.history,
    routes: snapshot.routes,
    services: input.services,
    logs: snapshot.logs,
    tunnel: input.tunnel ?? {
      installed: false,
      running: false,
      starting: false,
      publicUrl: null,
      startedAtMs: null,
      lastError: null,
    },
    gitUpdate: input.gitUpdate ?? {
      gitAvailable: false,
      isRepo: false,
      branch: null,
      shortCommit: null,
      hasRemoteOrigin: false,
      dataDirSafe: true,
    },
    hosting: {
      billingRequired: false,
      monthlyCostUsd: 0,
      recommendedTunnelCommand: `cloudflared tunnel --url http://localhost:${input.port}`,
      launcherFilename: 'start-budgetledger-server.bat',
    },
  };
}
