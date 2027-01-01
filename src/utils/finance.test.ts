import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBankYield,
  computeCategoryBreakdown,
  computeMonthlyMetrics,
  createEmptyAppState,
  getAvailableMonths,
  getCurrentMonthKey,
  getLastGoalDeposit,
  getLocalTodayIso,
  ntdToPhp,
  phpToNtd,
  validateBackupPayload,
} from './finance';
import { parseLocalFinanceInput } from './nlpParser';
import { createInitialSeedState } from '../data/seedData';
import { TRANSACTION_CATEGORIES } from '../types';
import { resolveBankIds } from './bankBrand';
import {
  compareRemittanceChannels,
  computeRemittanceStats,
  evaluateFxAlert,
} from './remittance';
import { getThemePolarity, normalizeThemeId, THEME_OPTIONS } from './themes';
import {
  formatBiometricError,
  formatCountdown,
  hashPin,
  isSafeAvatarUrl,
  normalizePhoneE164,
  OTP_TTL_SECONDS,
  validatePinFormat,
  validateUsername,
  verifyPinHash,
} from './security';

test('dual currency conversions handle NTD <-> PHP accurately', () => {
  assert.equal(ntdToPhp(1000, 1.82), 1820);
  assert.equal(phpToNtd(1820, 1.82), 1000);
  assert.equal(phpToNtd(500, 0), 0);
});

test('monthly metrics aggregate Taiwan NTD, PH Vault, and remittances cleanly', () => {
  const seed = createInitialSeedState(new Date('2026-12-19T00:00:00Z'));
  const metrics = computeMonthlyMetrics(seed);

  assert.equal(metrics.ntdIncome, 48500);
  assert.equal(metrics.ntdRemitted, 16000);
  assert.equal(metrics.phpRemittedIn, 29120);
  assert.ok(metrics.ntdExpense > 10000);
  assert.ok(metrics.totalPhpVaultBalance > seed.budgets.openingPhpVaultBalance);
  assert.ok(metrics.combinedNetWorthPhp > metrics.totalPhpVaultBalance);
  assert.ok(metrics.savingsRatePct > 0 && metrics.savingsRatePct <= 100);
});

test('category breakdown sums active month expenses and percentages', () => {
  const seed = createInitialSeedState(new Date('2026-12-19T00:00:00Z'));
  const items = computeCategoryBreakdown(seed.transactions, seed.activeMonth, seed.fx.rate, 'NTD');
  assert.ok(items.length >= 3);
  assert.equal(items[0].category, 'Rent & Utilities');
  const pctSum = items.reduce((acc, i) => acc + i.sharePct, 0);
  assert.ok(pctSum >= 98 && pctSum <= 102);
});

test('bank yield calculator accurately applies 20% PH withholding tax vs 0% tax-free MP2', () => {
  const taxed = calculateBankYield({
    principal: 100000,
    monthlyContribution: 0,
    apyPct: 6.0,
    years: 1,
    compounding: 'monthly',
    withholdingTaxPct: 20,
  });

  const taxFree = calculateBankYield({
    principal: 100000,
    monthlyContribution: 0,
    apyPct: 6.0,
    years: 1,
    compounding: 'annually',
    withholdingTaxPct: 0,
  });

  assert.equal(taxed.effectiveNetApyPct, 4.8);
  assert.ok(taxed.totalTaxPaid > 1000);
  assert.ok(taxed.totalNetInterest > 4700 && taxed.totalNetInterest < 5100);
  assert.equal(taxFree.totalTaxPaid, 0);
  assert.equal(taxFree.totalNetInterest, 6000);
  assert.equal(taxFree.finalBalance, 106000);
});

test('local NLP parser extracts expenses, remittances, goal deposits, and bill reminders', () => {
  const seed = createInitialSeedState(new Date('2026-12-19T00:00:00Z'));

  const lunch = parseLocalFinanceInput('Spent 185 NTD on bento lunch', seed.goals, '2026-12-19');
  assert.equal(lunch.action?.actionType, 'add_transaction');
  assert.equal(lunch.action?.txType, 'expense');
  assert.equal(lunch.action?.amount, 185);
  assert.equal(lunch.action?.currency, 'NTD');
  assert.equal(lunch.action?.category, 'Food & Dining');

  const remit = parseLocalFinanceInput('Sent 15k NTD to Philippines SeaBank', seed.goals, '2026-12-19');
  assert.equal(remit.action?.actionType, 'add_transaction');
  assert.equal(remit.action?.txType, 'remittance');
  assert.equal(remit.action?.amount, 15000);
  assert.equal(remit.action?.currency, 'NTD');

  const deposit = parseLocalFinanceInput('Saved 10000 PHP to Emergency Vault', seed.goals, '2026-12-19');
  assert.equal(deposit.action?.actionType, 'add_goal_deposit');
  assert.equal(deposit.action?.goalId, 'goal-1');
  assert.equal(deposit.action?.amount, 10000);

  const reminder = parseLocalFinanceInput('Remind me to pay wifi bill 599 NTD on the 25th', seed.goals, '2026-12-19');
  assert.equal(reminder.action?.actionType, 'add_task');
  assert.equal(reminder.action?.amount, 599);
  assert.equal(reminder.action?.dueDate, '2026-12-25');

  const invalid = parseLocalFinanceInput('hello world', seed.goals, '2026-12-19');
  assert.equal(invalid.action, null);
});

test('backup validation accepts valid state and rejects malformed payloads', () => {
  const seed = createInitialSeedState(new Date('2026-12-19T00:00:00Z'));
  const valid = validateBackupPayload(seed);
  assert.equal(valid.ok, true);

  const bad = validateBackupPayload({ transactions: 'nope' });
  assert.equal(bad.ok, false);
});

test('School category is available and inferred by NLP parser', () => {
  assert.ok(TRANSACTION_CATEGORIES.includes('School'));
  const seed = createInitialSeedState(new Date('2026-12-19T00:00:00Z'));
  const tuition = parseLocalFinanceInput('Paid 4500 PHP tuition for school semester', seed.goals, '2026-12-19');
  assert.equal(tuition.action?.category, 'School');
  assert.equal(tuition.action?.amount, 4500);
  assert.equal(tuition.action?.currency, 'PHP');
});

test('getLastGoalDeposit returns most recent deposit chronologically', () => {
  const seed = createInitialSeedState(new Date('2026-12-19T00:00:00Z'));
  const goal = seed.goals[0];
  const last = getLastGoalDeposit(goal);
  assert.ok(last !== null);
  assert.equal(last?.date, `${seed.activeMonth}-07`);
  assert.equal(last?.amount, 18500);

  const emptyLast = getLastGoalDeposit({ ...goal, depositHistory: [] });
  assert.equal(emptyLast, null);
});

test('resolveBankIds accurately maps PH and TW banks and combined vaults', () => {
  assert.deepEqual(resolveBankIds('BDO Unibank Regular Savings'), ['bdo']);
  assert.deepEqual(resolveBankIds('BPI Regular Savings'), ['bpi']);
  assert.deepEqual(resolveBankIds('GoTyme Go Save'), ['gotyme']);
  assert.deepEqual(resolveBankIds('SeaBank / MariBank PH'), ['seabank']);
  assert.deepEqual(resolveBankIds('Maya Savings (Boosted 6%)'), ['maya']);
  assert.deepEqual(resolveBankIds('Pag-IBIG MP2 Savings'), ['mp2']);
  assert.deepEqual(resolveBankIds('GCash GSave'), ['gcash']);
  assert.deepEqual(resolveBankIds('UnionBank PH'), ['unionbank']);
  assert.deepEqual(resolveBankIds('SeaBank + Maya Savings'), ['seabank', 'maya']);
  assert.deepEqual(resolveBankIds('Taishin Richart Pocket'), ['richart']);
  assert.deepEqual(resolveBankIds('LINE Bank Pocket'), ['linebank']);
  assert.deepEqual(resolveBankIds('CTBC NTD Fixed'), ['ctbc']);
  assert.deepEqual(resolveBankIds('Cathay United'), ['cathay']);
  assert.deepEqual(resolveBankIds('Unknown Cash Jar'), ['generic']);
});

test('remittance stats compute totals, weighted average, best rate, and live FX delta', () => {
  const seed = createInitialSeedState(new Date('2026-12-19T00:00:00Z'));
  const stats = computeRemittanceStats(seed.transactions, 1.9);

  assert.equal(stats.count, 4);
  assert.equal(stats.totalSentNtd, 69500);
  assert.equal(stats.totalReceivedPhp, 125455);
  assert.equal(stats.bestRate, 1.82);
  assert.equal(stats.lowestRate, 1.79);
  assert.ok(stats.weightedAvgRate > 1.8 && stats.weightedAvgRate < 1.815);
  assert.ok(stats.totalDeltaVsLivePhp < 0); // 1.90 live rate is higher than ~1.805 historical avg
});

test('channel comparator ranks highest net PHP first and FX alert flags send vs wait', () => {
  const ranked = compareRemittanceChannels(15000, 1.92);
  assert.ok(ranked.length >= 4);
  assert.ok(ranked[0].netPhp >= ranked[1].netPhp);
  assert.ok(ranked[0].netPhp > ranked[ranked.length - 1].netPhp);
  assert.equal(ranked[ranked.length - 1].advantageVsWorstPhp, 0);
  assert.ok(ranked[0].advantageVsWorstPhp > 500);

  const sendAlert = evaluateFxAlert(1.93, 1.85, 1.805);
  assert.equal(sendAlert.status, 'send');
  assert.equal(sendAlert.gapToTarget, 0.08);
  assert.ok((sendAlert.pctVsAvg ?? 0) > 6);

  const waitAlert = evaluateFxAlert(1.81, 1.9, 1.8);
  assert.equal(waitAlert.status, 'wait');
  assert.equal(waitAlert.gapToTarget, -0.09);
});

test('createEmptyAppState starts fresh accounts with zero balance, plans, or goals', () => {
  const fresh = createEmptyAppState(new Date('2026-12-19T00:00:00Z'));
  assert.equal(fresh.budgets.openingNtdBalance, 0);
  assert.equal(fresh.budgets.openingPhpVaultBalance, 0);
  assert.equal(fresh.budgets.ntdMonthlyBudget, 0);
  assert.equal(fresh.budgets.phpMonthlyBudget, 0);
  assert.equal(fresh.budgets.monthlyRemittanceTargetNtd, 0);
  assert.equal(fresh.transactions.length, 0);
  assert.equal(fresh.tasks.length, 0);
  assert.equal(fresh.goals.length, 0);

  const metrics = computeMonthlyMetrics(fresh);
  assert.equal(metrics.totalPhpVaultBalance, 0);
  assert.equal(metrics.totalNtdBalance, 0);
  assert.equal(metrics.combinedNetWorthPhp, 0);
});

test('theme options expose 6 distinct themes with safe normalization and polarity', () => {
  assert.equal(THEME_OPTIONS.length, 6);
  assert.equal(normalizeThemeId('emerald'), 'emerald');
  assert.equal(normalizeThemeId('paper'), 'paper');
  assert.equal(normalizeThemeId('nonexistent'), 'dark');
  assert.equal(getThemePolarity('dark'), 'dark');
  assert.equal(getThemePolarity('emerald'), 'dark');
  assert.equal(getThemePolarity('ocean'), 'dark');
  assert.equal(getThemePolarity('sunset'), 'dark');
  assert.equal(getThemePolarity('light'), 'light');
  assert.equal(getThemePolarity('paper'), 'light');
});

test('username, PIN, phone E.164, OTP countdown, and avatar URL validators work cleanly', () => {
  assert.deepEqual(validateUsername('@Mark_TW99'), { ok: true, normalized: 'mark_tw99' });
  assert.equal(validateUsername('ab').ok, false);
  assert.equal(validateUsername('bad name!').ok, false);

  assert.equal(validatePinFormat('1234').ok, true);
  assert.equal(validatePinFormat('908172').ok, true);
  assert.equal(validatePinFormat('123').ok, false);
  assert.equal(validatePinFormat('1234567').ok, false);
  assert.equal(validatePinFormat('12ab').ok, false);

  assert.equal(normalizePhoneE164('+63', '0917 123 4567'), '+639171234567');
  assert.equal(normalizePhoneE164('+886', '0912-345-678'), '+886912345678');
  assert.equal(normalizePhoneE164('+1', '4155550199'), '+14155550199');
  assert.equal(normalizePhoneE164('+63', '123'), null);

  assert.equal(OTP_TTL_SECONDS, 300);
  assert.equal(formatCountdown(300), '05:00');
  assert.equal(formatCountdown(59), '00:59');
  assert.equal(formatCountdown(-5), '00:00');

  assert.equal(isSafeAvatarUrl('https://example.com/avatar.jpg'), true);
  assert.equal(isSafeAvatarUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(isSafeAvatarUrl('javascript:alert(1)'), false);
  assert.equal(isSafeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeAvatarUrl('http://insecure.example.com/a.jpg'), false);
});

test('PBKDF2 PIN hashing verifies correct PIN and rejects wrong PIN with unique salts', async () => {
  const first = await hashPin('4829');
  const second = await hashPin('4829');
  assert.notEqual(first.salt, second.salt);
  assert.equal(await verifyPinHash('4829', first.hash, first.salt), true);
  assert.equal(await verifyPinHash('4828', first.hash, first.salt), false);
  assert.equal(await verifyPinHash('4829', second.hash, second.salt), true);
});

test('formatBiometricError translates iframe/policy blocks, SecurityError, and cancellations clearly', () => {
  const iframeErr = formatBiometricError(
    Object.assign(new Error('The operation is not allowed'), { name: 'NotAllowedError' }),
    { supported: true, available: false, inIframe: true, policyBlocked: true }
  );
  assert.ok(iframeErr.toLowerCase().includes('new tab'));

  const policyMsg = formatBiometricError(
    new Error("The 'publickey-credentials-create' feature is not enabled in this document.")
  );
  assert.ok(policyMsg.toLowerCase().includes('new tab'));

  const secErr = formatBiometricError(
    Object.assign(new Error('Bad rpId'), { name: 'SecurityError' })
  );
  assert.ok(secErr.toLowerCase().includes('https'));

  const cancelErr = formatBiometricError(
    Object.assign(new Error('Cancelled'), { name: 'NotAllowedError' }),
    { supported: true, available: true, inIframe: false, policyBlocked: false }
  );
  assert.ok(cancelErr.toLowerCase().includes('pin'));
});

test('local calendar helpers format dates in local time and always include current month', () => {
  const localJan1 = new Date(2027, 0, 1, 0, 30, 0);
  assert.equal(getLocalTodayIso(localJan1), '2027-01-01');
  assert.equal(getCurrentMonthKey(localJan1), '2027-01');

  const seed = createInitialSeedState(new Date(2026, 11, 19, 12, 0, 0));
  const monthsAfterRollover = getAvailableMonths(seed.transactions, '2026-12', localJan1);
  assert.equal(monthsAfterRollover[0], '2027-01');
  assert.ok(monthsAfterRollover.includes('2026-12'));
});
