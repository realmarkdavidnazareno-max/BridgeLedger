import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMonthlyBudgetCalendar,
  classifyExpenseBucket,
  classifyStudentExpenseBucket,
  computeBudgetAnalytics,
  computeStudentTuitionReserve,
  shiftMonthKey,
} from './budgetCalendar';
import type { BudgetLimits, SavingsGoal, TaskItem, Transaction } from '../types';

const SAMPLE_BUDGETS: BudgetLimits = {
  ntdMonthlyBudget: 15000,
  phpMonthlyBudget: 20000,
  monthlyRemittanceTargetNtd: 10000,
  openingPhpVaultBalance: 0,
  openingNtdBalance: 0,
};

const SAMPLE_TXS: Transaction[] = [
  {
    id: 't1',
    title: 'Salary',
    amount: 40000,
    currency: 'NTD',
    type: 'income',
    category: 'Salary & Bonus',
    date: '2026-12-01',
  },
  {
    id: 't2',
    title: 'Rent',
    amount: 8000,
    currency: 'NTD',
    type: 'expense',
    category: 'Rent & Utilities',
    date: '2026-12-02',
  },
  {
    id: 't3',
    title: 'Dinner',
    amount: 600,
    currency: 'NTD',
    type: 'expense',
    category: 'Food & Dining',
    date: '2026-12-05',
  },
  {
    id: 't4',
    title: 'PH Groceries',
    amount: 2000,
    currency: 'PHP',
    type: 'expense',
    category: 'Groceries',
    date: '2026-12-05',
  },
  {
    id: 't5',
    title: 'Remit to PH',
    amount: 10000,
    currency: 'NTD',
    type: 'remittance',
    category: 'Remittance',
    date: '2026-12-06',
    lockedRate: 1.9,
    convertedPhpAmount: 19000,
  },
];

const SAMPLE_TASKS: TaskItem[] = [
  {
    id: 'b1',
    title: 'Phone Bill',
    dueDate: '2026-12-15',
    amount: 500,
    currency: 'NTD',
    category: 'Rent & Utilities',
    priority: 'medium',
    completed: false,
  },
  {
    id: 'b2',
    title: 'Water Bill',
    dueDate: '2026-12-03',
    amount: 300,
    currency: 'NTD',
    category: 'Rent & Utilities',
    priority: 'low',
    completed: true,
  },
];

const SAMPLE_GOALS: SavingsGoal[] = [
  {
    id: 'g1',
    title: 'Dream house',
    region: 'PH',
    currency: 'PHP',
    targetAmount: 100000,
    currentAmount: 40000,
    targetDate: '2027-06-01',
  },
];

test('shiftMonthKey shifts month keys cleanly across year boundaries', () => {
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
});

test('classifyExpenseBucket separates essential vs lifestyle categories', () => {
  assert.equal(classifyExpenseBucket('Rent & Utilities'), 'needs');
  assert.equal(classifyExpenseBucket('Transit & EasyCard'), 'needs');
  assert.equal(classifyExpenseBucket('Food & Dining'), 'wants');
  assert.equal(classifyExpenseBucket('Shopping'), 'wants');
});

test('classifyStudentExpenseBucket classifies tuition and school expenses separately', () => {
  assert.equal(classifyStudentExpenseBucket('School'), 'tuition');
  assert.equal(classifyStudentExpenseBucket('Tuition Fee'), 'tuition');
  assert.equal(classifyStudentExpenseBucket('Textbooks'), 'tuition');
  assert.equal(classifyStudentExpenseBucket('Rent & Utilities'), 'needs');
  assert.equal(classifyStudentExpenseBucket('Food & Dining'), 'wants');
});

test('buildMonthlyBudgetCalendar aggregates transactions, bills, and safe pace metrics', () => {
  const cal = buildMonthlyBudgetCalendar({
    month: '2026-12',
    transactions: SAMPLE_TXS,
    tasks: SAMPLE_TASKS,
    budgets: SAMPLE_BUDGETS,
    exchangeRate: 2.0,
    scope: 'NTD',
    todayStr: '2026-12-10',
  });

  assert.equal(cal.daysInMonth, 31);
  assert.equal(cal.cells.length, 31);
  assert.equal(cal.totalIncome, 40000);
  assert.equal(cal.totalExpense, 8600);
  assert.equal(cal.totalRemittedOut, 10000);
  assert.equal(cal.upcomingBillsTotal, 500);
  assert.equal(cal.paidBillsTotal, 300);
  assert.equal(cal.daysElapsed, 10);
  assert.equal(cal.daysRemaining, 21);

  const day2 = cal.cells.find((c) => c.day === 2)!;
  assert.equal(day2.status, 'over');
  assert.equal(day2.expense, 8000);

  const day15 = cal.cells.find((c) => c.day === 15)!;
  assert.equal(day15.billsDue.length, 1);
  assert.equal(day15.unpaidBillsTotal, 500);
});

test('computeBudgetAnalytics calculates 50/30/20 recommendations, safe daily spend, and goal paces', () => {
  const cal = buildMonthlyBudgetCalendar({
    month: '2026-12',
    transactions: SAMPLE_TXS,
    tasks: SAMPLE_TASKS,
    budgets: SAMPLE_BUDGETS,
    exchangeRate: 2.0,
    scope: 'ALL',
    todayStr: '2026-12-10',
  });

  const analytics = computeBudgetAnalytics({
    calendar: cal,
    goals: SAMPLE_GOALS,
    exchangeRate: 2.0,
    scope: 'ALL',
    ruleId: 'balanced',
  });

  assert.equal(analytics.basis, 'income');
  assert.equal(analytics.basisAmount, 40000);
  assert.equal(analytics.recommendedNeeds, 20000);
  assert.equal(analytics.recommendedWants, 12000);
  assert.equal(analytics.recommendedSavings, 8000);
  // Needs: Rent (8000) + PH Groceries (2000 PHP = 1000 NTD) = 9000
  assert.equal(analytics.actualNeeds, 9000);
  // Wants: Dinner (600 NTD)
  assert.equal(analytics.actualWants, 600);
  // Goal: 60,000 PHP remaining = 30,000 NTD / 6 months = 5,000 NTD/mo
  assert.equal(analytics.totalGoalsMonthlyNeeded, 5000);
  assert.equal(analytics.paceSeries.length, 31);
  assert.ok(analytics.safeDailySpend > 0);
  assert.ok(analytics.recommendations.length > 0);
});

test('Student Mode calculates monthly tuition reserve and includes it in safe daily spend', () => {
  const reserve = computeStudentTuitionReserve({
    plan: {
      label: 'Spring Tuition',
      amount: 40000,
      currency: 'NTD',
      dueDate: '2027-02-15',
      savedAmount: 10000,
      includeInSafeDaily: true,
    },
    month: '2026-12',
    targetCurrency: 'NTD',
    exchangeRate: 2.0,
    todayStr: '2026-12-10',
  });

  assert.equal(reserve.remainingDisplay, 30000);
  assert.equal(reserve.monthsLeft, 2);
  assert.equal(reserve.monthlyReserveDisplay, 15000);
  assert.equal(reserve.progressPct, 25);

  const cal = buildMonthlyBudgetCalendar({
    month: '2026-12',
    transactions: [
      ...SAMPLE_TXS,
      {
        id: 't-books',
        title: 'Calculus Textbook',
        amount: 1200,
        currency: 'NTD',
        type: 'expense',
        category: 'School',
        date: '2026-12-08',
      },
    ],
    tasks: SAMPLE_TASKS,
    budgets: { ...SAMPLE_BUDGETS, ntdMonthlyBudget: 30000 },
    exchangeRate: 2.0,
    scope: 'NTD',
    todayStr: '2026-12-10',
  });

  const standard = computeBudgetAnalytics({
    calendar: cal,
    goals: SAMPLE_GOALS,
    exchangeRate: 2.0,
    scope: 'NTD',
    ruleId: 'balanced',
    mode: 'standard',
  });

  const student = computeBudgetAnalytics({
    calendar: cal,
    goals: SAMPLE_GOALS,
    exchangeRate: 2.0,
    scope: 'NTD',
    ruleId: 'balanced',
    mode: 'student',
    studentRuleId: 'tuition-focus',
    tuitionPlan: reserve.plan,
  });

  assert.equal(student.actualTuition, 1200);
  assert.equal(student.recommendedTuition, 15000);
  assert.ok(student.safeDailySpend < standard.safeDailySpend);
  assert.ok(student.recommendations.some((r) => r.includes('Spring Tuition')));
});
