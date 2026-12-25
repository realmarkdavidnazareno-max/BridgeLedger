import assert from 'node:assert/strict';
import test from 'node:test';
import {
  breakDownCurrency,
  countBillsAndCoins,
  getPreferredDenomOptions,
  pickJarBillPaletteValues,
  summarizeDepositBreakdown,
} from './currencyDetails';

test('breakDownCurrency decomposes NTD deposits cleanly with real banknotes & coins', () => {
  const auto500 = breakDownCurrency(500, 'NTD');
  assert.equal(auto500.length, 1);
  assert.equal(auto500[0].meta.value, 500);
  assert.equal(auto500[0].meta.kind, 'bill');
  assert.equal(auto500[0].count, 1);

  const as100s = breakDownCurrency(500, 'NTD', 100);
  assert.equal(as100s.length, 1);
  assert.equal(as100s[0].meta.value, 100);
  assert.equal(as100s[0].count, 5);

  const as50s = breakDownCurrency(500, 'NTD', 50);
  assert.equal(as50s.length, 1);
  assert.equal(as50s[0].meta.value, 50);
  assert.equal(as50s[0].meta.kind, 'coin');
  assert.equal(as50s[0].count, 10);

  const mixed = breakDownCurrency(1865, 'NTD');
  assert.deepEqual(
    mixed.map((m) => [m.meta.value, m.count]),
    [
      [1000, 1],
      [500, 1],
      [200, 1],
      [100, 1],
      [50, 1],
      [10, 1],
      [5, 1],
    ]
  );
  assert.deepEqual(countBillsAndCoins(mixed), {
    billCount: 4,
    coinCount: 3,
    totalPieces: 7,
  });
});

test('breakDownCurrency decomposes PHP deposits with authentic Philippine Peso denominations', () => {
  const items = breakDownCurrency(2770, 'PHP');
  assert.deepEqual(
    items.map((m) => [m.meta.value, m.count]),
    [
      [1000, 2],
      [500, 1],
      [200, 1],
      [50, 1],
      [20, 1],
    ]
  );
  assert.match(summarizeDepositBreakdown(items, 'PHP'), /2× ₱1,000 bills/);
  assert.ok(getPreferredDenomOptions('PHP').length >= 5);
  assert.ok(pickJarBillPaletteValues(5500, 'PHP').includes(1000));
});

test('breakDownCurrency safely handles zero and negative amounts', () => {
  assert.deepEqual(breakDownCurrency(0, 'NTD'), []);
  assert.deepEqual(breakDownCurrency(-200, 'PHP'), []);
});
