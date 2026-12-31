import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateWorkspaceAlerts, DEFAULT_NOTIFICATION_PREFS } from './alerts.ts';
import { createEmptyAppState } from './finance.ts';

test('evaluateWorkspaceAlerts flags FX target hit, overdue/soon bills, and budget warnings', () => {
  const state = createEmptyAppState();
  state.activeMonth = '2026-12';
  state.fx.rate = 1.86;
  state.targetRemittanceRate = 1.85;
  state.budgets.ntdMonthlyBudget = 10000;
  state.budgets.phpMonthlyBudget = 5000;

  state.transactions = [
    {
      id: 'tx1',
      title: 'Rent',
      amount: 9500,
      currency: 'NTD',
      type: 'expense',
      category: 'Rent & Utilities',
      date: '2026-12-05',
    },
    {
      id: 'tx2',
      title: 'Groceries',
      amount: 5500,
      currency: 'PHP',
      type: 'expense',
      category: 'Groceries',
      date: '2026-12-10',
    },
  ];

  state.tasks = [
    {
      id: 't1',
      title: 'Water Bill',
      dueDate: '2026-12-19',
      amount: 600,
      currency: 'PHP',
      category: 'Rent & Utilities',
      priority: 'high',
      completed: false,
    },
    {
      id: 't2',
      title: 'Phone Plan',
      dueDate: '2026-12-20',
      amount: 599,
      currency: 'NTD',
      category: 'Rent & Utilities',
      priority: 'medium',
      completed: false,
    },
    {
      id: 't3',
      title: 'Paid Internet',
      dueDate: '2026-12-18',
      amount: 999,
      currency: 'NTD',
      category: 'Rent & Utilities',
      priority: 'low',
      completed: true,
    },
    {
      id: 't4',
      title: 'Far Future Bill',
      dueDate: '2026-12-30',
      amount: 1000,
      currency: 'NTD',
      category: 'Rent & Utilities',
      priority: 'low',
      completed: false,
    },
  ];

  const alerts = evaluateWorkspaceAlerts(state, DEFAULT_NOTIFICATION_PREFS, '2026-12-20');
  const titles = alerts.map((a) => a.title);

  assert.ok(titles.includes('FX Target Reached'));
  assert.ok(titles.includes('Overdue: Water Bill'));
  assert.ok(titles.includes('Due Today: Phone Plan'));
  assert.ok(!titles.includes('Overdue: Paid Internet'));
  assert.ok(!titles.includes('Due Soon: Far Future Bill'));
  assert.ok(titles.includes('Taiwan Budget Near Limit'));
  assert.ok(titles.includes('Philippines Budget Exceeded'));

  // Respects disabled preferences
  const none = evaluateWorkspaceAlerts(
    state,
    {
      fxEnabled: false,
      billsEnabled: false,
      budgetEnabled: false,
      corridorEnabled: false,
      soundAndHapticsEnabled: false,
      nativeForegroundOnly: true,
    },
    '2026-12-20'
  );
  assert.equal(none.length, 0);
  assert.equal(DEFAULT_NOTIFICATION_PREFS.nativeForegroundOnly, true);
  assert.equal(DEFAULT_NOTIFICATION_PREFS.soundAndHapticsEnabled, true);
});
