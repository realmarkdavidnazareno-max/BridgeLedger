import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBillSlots,
  buildCoinSlots,
  computeBillCount,
  computeCoinCount,
  computeDepositBillBurst,
  computeDepositCoinBurst,
  computeJarFillPercent,
  computeJarFillRatio,
  computeMilestoneState,
  computeNextEncouragement,
  JAR_MAX_BILLS,
  JAR_MAX_BURST_BILLS,
  JAR_MAX_BURST_COINS,
  JAR_MAX_COINS,
  JAR_MIN_BURST_BILLS,
  JAR_MIN_BURST_COINS,
} from './savingsJar';

test('computeJarFillRatio clamps safely between 0 and 1', () => {
  assert.equal(computeJarFillRatio(0, 10000), 0);
  assert.equal(computeJarFillRatio(-500, 10000), 0);
  assert.equal(computeJarFillRatio(2500, 10000), 0.25);
  assert.equal(computeJarFillRatio(15000, 10000), 1);
  assert.equal(computeJarFillRatio(500, 0), 0);
  assert.equal(computeJarFillRatio(Number.NaN, 1000), 0);
  assert.equal(computeJarFillPercent(3500, 10000), 35);
});

test('computeCoinCount and computeBillCount scale smoothly and stay bounded', () => {
  assert.equal(computeCoinCount(0), 0);
  assert.equal(computeCoinCount(0.01), 3);
  assert.equal(computeCoinCount(0.5), Math.round(JAR_MAX_COINS * 0.5));
  assert.equal(computeCoinCount(1.4), JAR_MAX_COINS);

  assert.equal(computeBillCount(0), 0);
  assert.equal(computeBillCount(0.01), 1);
  assert.equal(computeBillCount(0.5), Math.round(JAR_MAX_BILLS * 0.5));
  assert.equal(computeBillCount(1.2), JAR_MAX_BILLS);
});

test('computeDepositCoinBurst and computeDepositBillBurst reward larger deposits within bounds', () => {
  assert.equal(computeDepositCoinBurst(0, 10000), 0);
  assert.equal(computeDepositBillBurst(0, 10000), 0);

  const smallCoins = computeDepositCoinBurst(100, 100000);
  const mediumCoins = computeDepositCoinBurst(15000, 100000);
  const hugeCoins = computeDepositCoinBurst(100000, 100000);
  assert.equal(smallCoins, JAR_MIN_BURST_COINS);
  assert.ok(mediumCoins > smallCoins);
  assert.equal(hugeCoins, JAR_MAX_BURST_COINS);

  const smallBills = computeDepositBillBurst(100, 100000);
  const hugeBills = computeDepositBillBurst(100000, 100000);
  assert.equal(smallBills, JAR_MIN_BURST_BILLS);
  assert.equal(hugeBills, JAR_MAX_BURST_BILLS);
});

test('computeMilestoneState and computeNextEncouragement report clear stages', () => {
  assert.equal(computeMilestoneState(0).stage, 'empty');
  assert.equal(computeMilestoneState(10).stage, 'starting');
  assert.equal(computeMilestoneState(30).stage, 'quarter');
  assert.equal(computeMilestoneState(60).stage, 'half');
  assert.equal(computeMilestoneState(85).stage, 'almost');
  assert.equal(computeMilestoneState(100).stage, 'full');

  assert.match(computeNextEncouragement(2000, 10000, 'PHP'), /25%/);
  assert.match(computeNextEncouragement(8000, 10000, 'NTD'), /left to fill/i);
  assert.match(computeNextEncouragement(10000, 10000, 'PHP'), /100% full/i);
});

test('buildCoinSlots and buildBillSlots return deterministic in-bounds positions', () => {
  const coins = buildCoinSlots(40, 0.27, 1.56, 0.77);
  assert.equal(coins.length, 40);
  for (const s of coins) {
    assert.ok(Math.hypot(s.x, s.z) <= 0.771);
    assert.ok(s.y >= 0.27 && s.y <= 1.92);
  }

  const bills = buildBillSlots(24, 0.34, 1.48, 0.64);
  assert.equal(bills.length, 24);
  for (const b of bills) {
    assert.ok(Math.hypot(b.x, b.z) <= 0.70);
    assert.ok(b.y >= 0.34 && b.y <= 1.85);
  }
});
