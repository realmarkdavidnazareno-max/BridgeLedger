import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyNewBranchRate,
  computeBranchPayout,
  createDefaultFavoriteBranch,
  evaluateBranchRateStatus,
  parseBranchRateText,
  sanitizeFavoriteBranch,
} from './favoriteBranch';
import { compareRemittanceChannels, getOverviewRemittanceQuotes } from './remittance';

test('parseBranchRateText parses direct rate, fee, ratios, and inverse PHP quotes', () => {
  assert.deepEqual(parseBranchRateText('Today rate: 1.925, fee NT$100'), {
    rate: 1.925,
    feeNtd: 100,
    note: 'Pasted rate text',
  });

  assert.deepEqual(parseBranchRateText('10,000 -> ₱19,200 free fee'), {
    rate: 1.92,
    feeNtd: 0,
    note: 'Pasted rate text',
  });

  const inv = parseBranchRateText('1 PHP = 0.518 NTD');
  assert.ok(inv.rate !== null && Math.abs(inv.rate - 1.9305) < 0.001);

  assert.deepEqual(parseBranchRateText('1.9312'), {
    rate: 1.9312,
    feeNtd: null,
    note: 'Pasted rate text',
  });
});

test('evaluateBranchRateStatus distinguishes estimated, actual, and stale rates', () => {
  const fresh = createDefaultFavoriteBranch();
  const est = evaluateBranchRateStatus(fresh, 1.94);
  assert.equal(est.mode, 'estimated');
  assert.equal(est.hasActualRate, false);
  assert.ok(est.effectiveRate < 1.94);

  const nowIso = '2026-12-21T10:00:00.000Z';
  const actual = applyNewBranchRate(fresh, {
    rate: 1.925,
    feeNtd: 100,
    sourceNote: 'Branch receipt',
    nowIso,
  });

  const liveEval = evaluateBranchRateStatus(actual, 1.94, Date.parse('2026-12-21T12:00:00.000Z'));
  assert.equal(liveEval.mode, 'actual');
  assert.equal(liveEval.isStale, false);
  assert.equal(liveEval.effectiveRate, 1.925);
  assert.ok(liveEval.spreadPct > 0);

  const staleEval = evaluateBranchRateStatus(actual, 1.94, Date.parse('2026-12-23T12:00:00.000Z'));
  assert.equal(staleEval.mode, 'stale');
  assert.equal(staleEval.isStale, true);
});

test('computeBranchPayout and comparator accurately rank actual favorite branch rate', () => {
  const payout = computeBranchPayout(10000, 1.93, 100);
  assert.equal(payout.sendAfterFeeNtd, 9900);
  assert.equal(payout.netPhp, 19107);

  const branch = applyNewBranchRate(createDefaultFavoriteBranch(), {
    name: 'My FEE Branch',
    rate: 1.95,
    feeNtd: 0,
    sourceNote: 'Promo day',
  });

  const rows = compareRemittanceChannels(10000, 1.94, undefined, branch);
  assert.equal(rows[0].id, 'favorite-branch');
  assert.equal(rows[0].name, 'My FEE Branch');
  assert.equal(rows[0].effectiveRate, 1.95);
  assert.equal(rows[0].netPhp, 19500);

  const overview = getOverviewRemittanceQuotes(10000, 1.94, branch);
  assert.ok(overview.some((r) => r.id === 'favorite-branch'));
});

test('sanitizeFavoriteBranch rejects out-of-range rates and strips HTML chars', () => {
  const cleaned = sanitizeFavoriteBranch({
    name: '<script>Bad</script> FEE',
    rate: 999,
    feeNtd: -50,
    sourceNote: '<b>note</b>',
    history: [
      { id: '1', rate: 1.92, feeNtd: 80, recordedAt: '2026-12-21T00:00:00.000Z' },
      { id: '2', rate: 0.01, feeNtd: 80, recordedAt: '2026-12-21T00:00:00.000Z' },
    ],
  });
  assert.equal(cleaned.rate, null);
  assert.equal(cleaned.feeNtd, 100);
  assert.ok(!cleaned.name.includes('<'));
  assert.equal(cleaned.history.length, 1);
});

test('default FeeMobile calibration matches 1.9309 at 1.9368 live FX without duplicating rows', () => {
  const def = createDefaultFavoriteBranch();
  const status = evaluateBranchRateStatus(def, 1.9368);
  assert.equal(status.effectiveRate, 1.9309);

  const rows = compareRemittanceChannels(10000, 1.9368, undefined, def);
  const feeRows = rows.filter((r) => /fee\s*mobile|feemobile/i.test(r.name));
  assert.equal(feeRows.length, 1);
  assert.equal(feeRows[0].effectiveRate, 1.9309);

  const overview = getOverviewRemittanceQuotes(10000, 1.9368, def);
  assert.equal(overview.length, 6);
  assert.equal(overview.filter((r) => /fee\s*mobile|feemobile/i.test(r.name)).length, 1);
});
