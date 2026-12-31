import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleSheetsCsv,
  buildSpreadsheetSheets,
  buildStatementDataset,
  sanitizeExportSlug,
  sanitizeSpreadsheetCell,
} from './statementExport';
import type { Transaction } from '../types';

const SAMPLE_TXS: Transaction[] = [
  {
    id: 'tx-2',
    title: 'Night Market Dinner',
    amount: 240,
    currency: 'NTD',
    type: 'expense',
    category: 'Food & Dining',
    date: '2026-12-03',
    note: 'Raohe St',
  },
  {
    id: 'tx-1',
    title: 'Monthly Salary',
    amount: 35000,
    currency: 'NTD',
    type: 'income',
    category: 'Salary & Bonus',
    date: '2026-12-01',
  },
  {
    id: 'tx-3',
    title: 'Remit to PH Vault',
    amount: 10000,
    currency: 'NTD',
    type: 'remittance',
    category: 'Remittance',
    date: '2026-12-05',
    lockedRate: 1.95,
    convertedPhpAmount: 19500,
    note: 'SeaBank',
  },
  {
    id: 'tx-4',
    title: 'Meralco Electric Bill',
    amount: 2500,
    currency: 'PHP',
    type: 'expense',
    category: 'Rent & Utilities',
    date: '2026-12-06',
  },
];

test('buildStatementDataset sorts chronologically and tracks running dual-currency balances', () => {
  const dataset = buildStatementDataset({
    transactions: SAMPLE_TXS,
    periodLabel: 'Dec 2026',
    exchangeRate: 1.94,
    openingNtdBalance: 1000,
    openingPhpVaultBalance: 5000,
    accountHolderName: 'Mark David',
    statementId: 'BL-TEST-001',
    generatedAt: new Date('2026-12-30T10:00:00Z'),
  });

  assert.equal(dataset.rows.length, 4);
  assert.deepEqual(
    dataset.rows.map((r) => r.id),
    ['tx-1', 'tx-2', 'tx-3', 'tx-4']
  );

  // Opening 1000 NTD + 35000 salary = 36000
  assert.equal(dataset.rows[0].runningNtdBalance, 36000);
  assert.equal(dataset.rows[0].runningPhpBalance, 5000);

  // -240 NTD = 35760
  assert.equal(dataset.rows[1].runningNtdBalance, 35760);

  // Remittance: -10000 NTD -> 25760 NTD; +19500 PHP -> 24500 PHP
  assert.equal(dataset.rows[2].runningNtdBalance, 25760);
  assert.equal(dataset.rows[2].runningPhpBalance, 24500);

  // PH expense: -2500 PHP -> 22000 PHP
  assert.equal(dataset.closingNtd, 25760);
  assert.equal(dataset.closingPhp, 22000);
  assert.equal(dataset.remittanceRows.length, 1);
  assert.equal(dataset.totalNtdRemitted, 10000);
  assert.equal(dataset.totalPhpRemittedIn, 19500);
});

test('sanitizeSpreadsheetCell prevents CSV/Excel formula injection', () => {
  assert.equal(sanitizeSpreadsheetCell('=CMD|calc'), "'=CMD|calc");
  assert.equal(sanitizeSpreadsheetCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
  assert.equal(sanitizeSpreadsheetCell('@evil'), "'@evil");
  assert.equal(sanitizeSpreadsheetCell('Night Market'), 'Night Market');
});

test('buildSpreadsheetSheets and buildGoogleSheetsCsv produce well-formed multi-sheet output and UTF-8 BOM CSV', () => {
  const dataset = buildStatementDataset({
    transactions: SAMPLE_TXS,
    periodLabel: 'Dec 2026',
    exchangeRate: 1.94,
  });
  const sheets = buildSpreadsheetSheets(dataset);
  assert.equal(sheets.transactionsAoA.length, 5); // 1 header + 4 rows
  assert.equal(sheets.remittancesAoA.length, 2); // 1 header + 1 remittance

  const csv = buildGoogleSheetsCsv({
    transactions: SAMPLE_TXS,
    periodLabel: 'Dec 2026',
    exchangeRate: 1.94,
  });
  assert.ok(csv.startsWith('\uFEFF"Date","Type","Description"'));
  assert.ok(csv.includes('Meralco Electric Bill'));
  assert.equal(sanitizeExportSlug('BudgetLedger Dec 2026!!'), 'budgetledger-dec-2026');
});
