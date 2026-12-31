import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildStorageObservabilityReport,
  classifyCollectionMeta,
  classifyMediaKind,
  purgeStaleChunkDirectories,
  upsertStorageHistorySnapshot,
} from './storageObservability';

test('classifyCollectionMeta categorizes personal, community, and system collections cleanly', () => {
  assert.equal(classifyCollectionMeta('workspaces').group, 'personal');
  assert.equal(classifyCollectionMeta('coupleChallenges').group, 'personal');
  assert.equal(classifyCollectionMeta('socialPosts').group, 'community');
  assert.equal(classifyCollectionMeta('authUsers').group, 'system');
});

test('classifyMediaKind detects video, image, audio, document, and other formats accurately', () => {
  assert.equal(classifyMediaKind('clip_123.mp4'), 'video');
  assert.equal(classifyMediaKind('reel_999.MOV'), 'video');
  assert.equal(classifyMediaKind('photo_1.webp'), 'image');
  assert.equal(classifyMediaKind('voice.m4a'), 'audio');
  assert.equal(classifyMediaKind('statement.pdf'), 'document');
  assert.equal(classifyMediaKind('archive.tar.gz'), 'other');
});

test('buildStorageObservabilityReport computes footprint, media breakdown, linked refs, stale chunks, and disk health', () => {
  const nowMs = Date.UTC(2026, 11, 31, 10, 0, 0);
  const report = buildStorageObservabilityReport({
    nowMs,
    scanDurationMs: 6,
    filesystem: {
      dbDir: '/tmp/laptop-db',
      collectionsDir: '/tmp/laptop-db/collections',
      mediaDir: '/tmp/laptop-db/media',
      analyticsDir: '/tmp/analytics',
      diskTotalBytes: 100 * 1024 * 1024 * 1024,
      diskFreeBytes: 60 * 1024 * 1024 * 1024,
    },
    collectionStats: [
      { name: 'workspaces', recordCount: 10, bytes: 4000, updatedAtMs: nowMs - 1000 },
      { name: 'coupleChallenges', recordCount: 2, bytes: 1000, updatedAtMs: nowMs - 2000 },
      { name: 'socialPosts', recordCount: 5, bytes: 5000, updatedAtMs: nowMs - 3000 },
    ],
    mediaFiles: [
      { id: 'vid1.mp4', bytes: 10_000_000, createdAtMs: nowMs - 5000, updatedAtMs: nowMs - 5000 },
      { id: 'pic1.jpg', bytes: 2_000_000, createdAtMs: nowMs - 4000, updatedAtMs: nowMs - 4000 },
      { id: 'orphan.png', bytes: 500_000, createdAtMs: nowMs - 3000, updatedAtMs: nowMs - 3000 },
    ],
    referencedMediaIds: new Set(['vid1.mp4', 'pic1.jpg']),
    chunkDirs: [
      { name: 'stale_upload', bytes: 256_000, fileCount: 2, updatedAtMs: nowMs - 3 * 3600_000 },
      { name: 'active_upload', bytes: 128_000, fileCount: 1, updatedAtMs: nowMs - 60_000 },
    ],
    analyticsBytes: 2048,
    history: [],
  });

  assert.equal(report.summary.collectionsBytes, 10_000);
  assert.equal(report.summary.mediaBytes, 12_500_000);
  assert.equal(report.summary.staleChunkCount, 1);
  assert.equal(report.summary.staleChunkBytes, 256_000);
  assert.equal(report.summary.referencedMediaCount, 2);
  assert.equal(report.summary.unreferencedMediaCount, 1);
  assert.equal(report.summary.unreferencedMediaBytes, 500_000);
  assert.equal(report.summary.firestoreDbQuotaUsedPercent, 0);
  assert.equal(report.filesystem.diskUsedPercent, 40);
  assert.equal(report.largestMedia[0].id, 'vid1.mp4');
  assert.equal(report.largestMedia[0].referenced, true);
  assert.equal(report.largestMedia[2].id, 'orphan.png');
  assert.equal(report.largestMedia[2].referenced, false);
  assert.equal(report.history.length, 1);
  assert.equal(report.history[0].date, '2026-12-31');
});

test('upsertStorageHistorySnapshot deduplicates same UTC day and caps retention window', () => {
  const existing = Array.from({ length: 30 }, (_, idx) => {
    const day = String(idx + 1).padStart(2, '0');
    return {
      date: `2026-11-${day}`,
      label: `Nov ${idx + 1}`,
      collectionsBytes: 1000,
      mediaBytes: 2000,
      analyticsBytes: 100,
      totalAppBytes: 3100,
      totalRecords: 10,
      totalMediaFiles: 2,
    };
  });

  const next = upsertStorageHistorySnapshot(
    existing,
    {
      collectionsBytes: 5000,
      mediaBytes: 8000,
      analyticsBytes: 200,
      totalAppBytes: 13200,
      totalRecords: 20,
      totalMediaFiles: 4,
    },
    Date.UTC(2026, 11, 31, 12, 0, 0),
    30
  );

  assert.equal(next.length, 30);
  assert.equal(next[next.length - 1].date, '2026-12-31');
  assert.equal(next[next.length - 1].totalAppBytes, 13200);
  assert.equal(next[0].date, '2026-11-02');
});

test('purgeStaleChunkDirectories only deletes staging dirs older than threshold and keeps active ones', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-chunks-test-'));
  try {
    const staleDir = path.join(tmpDir, 'stale_job');
    const freshDir = path.join(tmpDir, 'fresh_job');
    fs.mkdirSync(staleDir, { recursive: true });
    fs.mkdirSync(freshDir, { recursive: true });
    fs.writeFileSync(path.join(staleDir, 'part0'), Buffer.alloc(1024, 1));
    fs.writeFileSync(path.join(freshDir, 'part0'), Buffer.alloc(512, 2));

    const nowMs = Date.now();
    const oldTime = new Date(nowMs - 3 * 3600_000);
    fs.utimesSync(path.join(staleDir, 'part0'), oldTime, oldTime);
    fs.utimesSync(staleDir, oldTime, oldTime);

    const res = await purgeStaleChunkDirectories(tmpDir, 1, nowMs);
    assert.equal(res.removedFolders, 1);
    assert.equal(res.freedBytes, 1024);
    assert.equal(fs.existsSync(staleDir), false);
    assert.equal(fs.existsSync(freshDir), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
