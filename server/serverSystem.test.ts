import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildServerSystemReport,
  buildWindowsLauncherScript,
  checkDirectoryWritable,
  extractTryCloudflareUrl,
  formatUptime,
  isSafeGitDirectory,
  normalizeGitHubRepoUrl,
  normalizeRouteGroup,
  parseGitPullSummary,
  parseGitSymrefDefaultBranch,
  ServerTelemetryTracker,
} from './serverSystem.ts';

test('normalizeRouteGroup strips IDs and query strings to prevent PII leaks', () => {
  assert.equal(
    normalizeRouteGroup('/api/social/media/abc123_video.mp4?token=secret'),
    '/api/social/media/:file'
  );
  assert.equal(
    normalizeRouteGroup('/api/laptop/couples/challenge-999/deposit'),
    '/api/laptop/couples/*'
  );
  assert.equal(normalizeRouteGroup('/api/admin/code/file?path=server.ts'), '/api/admin/code/*');
  assert.equal(normalizeRouteGroup('/api/rates?force=true'), '/api/rates');
  assert.equal(normalizeRouteGroup('/admin'), '/admin');
});

test('formatUptime formats seconds, minutes, hours, and days cleanly', () => {
  assert.equal(formatUptime(42), '42s');
  assert.equal(formatUptime(125), '2m 5s');
  assert.equal(formatUptime(3665), '1h 1m');
  assert.equal(formatUptime(90_000), '1d 1h 0m');
});

test('ServerTelemetryTracker records latency, status codes, route groups, and ignores self-polling', () => {
  const tracker = new ServerTelemetryTracker(1_000_000);
  tracker.recordRequest({ path: '/api/rates', statusCode: 200, durationMs: 12, nowMs: 1_001_000 });
  tracker.recordRequest({ path: '/api/rates', statusCode: 200, durationMs: 28, nowMs: 1_002_000 });
  tracker.recordRequest({
    path: '/api/social/media/file.jpg',
    statusCode: 404,
    durationMs: 5,
    nowMs: 1_003_000,
  });
  tracker.recordRequest({
    path: '/api/stocks/quote',
    statusCode: 500,
    durationMs: 100,
    nowMs: 1_004_000,
  });
  // Self-polling route must be ignored
  tracker.recordRequest({
    path: '/api/admin/server/status',
    statusCode: 200,
    durationMs: 2,
    nowMs: 1_004_500,
  });

  const snap = tracker.getSnapshot(1_005_000);
  assert.equal(snap.traffic.totalRequests, 4);
  assert.equal(snap.traffic.status2xx, 2);
  assert.equal(snap.traffic.status4xx, 1);
  assert.equal(snap.traffic.status5xx, 1);
  assert.equal(snap.traffic.errorRatePercent, 25);
  assert.equal(snap.traffic.requestsPerMinute, 4);
  assert.equal(snap.routes.length, 3);
  assert.equal(snap.routes[0]?.route, '/api/rates');
  assert.equal(snap.routes[0]?.requests, 2);

  tracker.reset(1_010_000);
  const afterReset = tracker.getSnapshot(1_010_500);
  assert.equal(afterReset.traffic.totalRequests, 0);
  assert.equal(afterReset.routes.length, 0);
});

test('buildWindowsLauncherScript and buildServerSystemReport return zero-billing self-hosted config', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-srv-sys-'));
  try {
    const writable = checkDirectoryWritable(tmpDir);
    assert.equal(writable.exists, true);
    assert.equal(writable.writable, true);

    const script = buildWindowsLauncherScript({ dbDriveDir: 'D:\\MyLedger', port: 3000 });
    assert.ok(script.includes('if not exist "%~dp0package.json"'));
    assert.ok(script.includes('where node >nul 2>&1'));
    assert.ok(script.includes('set "LAPTOP_DB_DIR=D:\\MyLedger"'));
    assert.ok(script.includes('node_modules\\.bin\\vite.cmd'));
    assert.ok(script.includes('call npm install --include=dev'));
    assert.ok(
      script.indexOf('call npm install --include=dev') < script.indexOf('set "NODE_ENV=production"')
    );
    assert.ok(script.indexOf('call npm run build') < script.indexOf('set "NODE_ENV=production"'));
    assert.ok(script.includes('Start Free Public Link'));
    assert.ok(script.includes('winget install --id Cloudflare.cloudflared'));
    assert.ok(!script.includes('(first run only)'));
    assert.ok(!script.includes('(no card/no account)'));

    assert.equal(
      extractTryCloudflareUrl('INF Your quick Tunnel is at https://happy-dog-42.trycloudflare.com/ now'),
      'https://happy-dog-42.trycloudflare.com'
    );
    assert.equal(extractTryCloudflareUrl('https://evil.example.com/trycloudflare.com'), null);

    const tracker = new ServerTelemetryTracker(Date.now());
    tracker.recordLog('action', 'boot', 'Server ready.');
    tracker.recordRequest({
      method: 'GET',
      path: '/api/rates?secret=ignored',
      statusCode: 200,
      durationMs: 14,
    });
    const report = buildServerSystemReport({
      port: 3000,
      isProduction: true,
      dbDir: tmpDir,
      mediaDir: tmpDir,
      diskTotalBytes: 1000,
      diskFreeBytes: 600,
      tracker,
      services: [
        { id: 'db', label: 'Laptop DB', status: 'online', detail: 'Ready', value: 'Writable' },
      ],
    });
    assert.equal(report.hosting.billingRequired, false);
    assert.equal(report.hosting.monthlyCostUsd, 0);
    assert.equal(report.resources.diskUsedPercent, 40);
    assert.equal(report.services.length, 1);
    assert.equal(report.logs.length, 2);
    assert.ok(!report.logs[1]?.message.includes('secret=ignored'));
    assert.equal(report.gitUpdate.dataDirSafe, true);
    assert.equal(report.gitUpdate.isRepo, false);

    assert.equal(isSafeGitDirectory(tmpDir), false);
    fs.mkdirSync(path.join(tmpDir, '.git'));
    assert.equal(isSafeGitDirectory(tmpDir), true);

    assert.deepEqual(parseGitPullSummary('Already up to date.\n', ''), {
      updated: false,
      summary: 'Already up to date.',
    });
    assert.deepEqual(
      parseGitPullSummary('Fast-forward\n src/App.tsx | 4 ++--\n 1 file changed, 2 insertions(+), 2 deletions(-)\n', ''),
      {
        updated: true,
        summary: 'Fast-forward',
      }
    );

    assert.equal(
      normalizeGitHubRepoUrl('https://github.com/mark-dev/bridge-ledger'),
      'https://github.com/mark-dev/bridge-ledger.git'
    );
    assert.equal(
      normalizeGitHubRepoUrl('https://github.com/mark-dev/bridge-ledger.git/'),
      'https://github.com/mark-dev/bridge-ledger.git'
    );
    assert.equal(normalizeGitHubRepoUrl('http://github.com/mark/repo'), null);
    assert.equal(normalizeGitHubRepoUrl('https://user:pass@github.com/mark/repo'), null);
    assert.equal(normalizeGitHubRepoUrl('https://evil.com/mark/repo'), null);
    assert.equal(normalizeGitHubRepoUrl('https://github.com/mark/repo?x=1'), null);
    assert.equal(normalizeGitHubRepoUrl('https://github.com/mark/..'), null);
    assert.equal(
      parseGitSymrefDefaultBranch('ref: refs/heads/main\tHEAD\nabc123\tHEAD\n'),
      'main'
    );
    assert.equal(parseGitSymrefDefaultBranch('ref: refs/heads/--evil\tHEAD\n'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
