import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStorageObservabilityCsv,
  filterAndSortCollections,
  filterMediaObjects,
  formatStorageBytes,
  type ClientCollectionStat,
  type ClientMediaFileStat,
} from './storageObservability';

test('formatStorageBytes renders human-readable B, KB, MB, GB cleanly', () => {
  assert.equal(formatStorageBytes(0), '0 B');
  assert.equal(formatStorageBytes(null), '0 B');
  assert.equal(formatStorageBytes(512), '512 B');
  assert.equal(formatStorageBytes(2048), '2.0 KB');
  assert.equal(formatStorageBytes(5 * 1024 * 1024), '5.00 MB');
  assert.equal(formatStorageBytes(2.5 * 1024 * 1024 * 1024), '2.50 GB');
});

test('filterAndSortCollections filters by group, search query, and sorts cleanly', () => {
  const sample: ClientCollectionStat[] = [
    {
      name: 'workspaces',
      label: 'Personal Ledger Workspaces',
      group: 'personal',
      recordCount: 14,
      bytes: 12000,
      avgBytesPerRecord: 857,
      sharePercent: 60,
      updatedAtMs: 2000,
    },
    {
      name: 'socialPosts',
      label: 'Posts, Reels & Daylife',
      group: 'community',
      recordCount: 40,
      bytes: 6000,
      avgBytesPerRecord: 150,
      sharePercent: 30,
      updatedAtMs: 3000,
    },
    {
      name: 'authUsers',
      label: 'Signed-In Accounts Registry',
      group: 'system',
      recordCount: 5,
      bytes: 2000,
      avgBytesPerRecord: 400,
      sharePercent: 10,
      updatedAtMs: 1000,
    },
  ];

  const byRecordsDesc = filterAndSortCollections(sample, {
    group: 'all',
    query: '',
    sortBy: 'records',
    sortDir: 'desc',
  });
  assert.deepEqual(
    byRecordsDesc.map((s) => s.name),
    ['socialPosts', 'workspaces', 'authUsers']
  );

  const personalOnly = filterAndSortCollections(sample, {
    group: 'personal',
    query: 'ledger',
    sortBy: 'bytes',
    sortDir: 'desc',
  });
  assert.equal(personalOnly.length, 1);
  assert.equal(personalOnly[0].name, 'workspaces');
});

test('filterMediaObjects filters by media kind and link status', () => {
  const files: ClientMediaFileStat[] = [
    { id: 'v.mp4', kind: 'video', ext: 'mp4', bytes: 900, createdAtMs: 1, updatedAtMs: 1, referenced: true },
    { id: 'i.jpg', kind: 'image', ext: 'jpg', bytes: 300, createdAtMs: 2, updatedAtMs: 2, referenced: false },
  ];
  assert.equal(filterMediaObjects(files, 'video', 'all').length, 1);
  assert.equal(filterMediaObjects(files, 'all', 'unlinked')[0].id, 'i.jpg');
});

test('buildStorageObservabilityCsv exports formula-safe CSV rows', () => {
  const csv = buildStorageObservabilityCsv([
    {
      name: '=cmd',
      label: 'Personal Ledger',
      group: 'personal',
      recordCount: 3,
      bytes: 1024,
      avgBytesPerRecord: 341,
      sharePercent: 100,
      updatedAtMs: 1700000000000,
    },
  ]);
  assert.ok(csv.includes("'=cmd,Personal Ledger,personal,3,1024,341,100,"));
});
