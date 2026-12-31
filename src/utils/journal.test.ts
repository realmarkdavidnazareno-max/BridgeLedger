import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysIso,
  canSaveJournalEntry,
  filterAndSortJournal,
  filterAndSortTodos,
  formatRelativeUpdateTime,
  getDaySummary,
  getJournalEntryMediaLabel,
  getJournalEntryPhotos,
  getJournalMoodDisplay,
  getMonthGrid,
  getWeekDates,
  MAX_CUSTOM_MOOD_LENGTH,
  MAX_JOURNAL_PHOTOS,
  sanitizeCustomMood,
  sanitizeJournalMedia,
  shiftYearMonth,
} from './journal';
import { matchSingleBankId, BANK_QUICK_PICKS } from './bankBrand';
import { BANK_PRESETS } from '../data/bankPresets';
import { compareRemittanceChannels, getOverviewRemittanceQuotes } from './remittance';
import type { JournalEntry, PersonalTodo, PlannerItem, TaskItem } from '../types';

describe('Journal & planner helpers', () => {
  it('computes Monday-to-Sunday week dates cleanly', () => {
    const week = getWeekDates('2026-12-23'); // Wednesday
    assert.equal(week.length, 7);
    assert.equal(week[0], '2026-12-21');
    assert.equal(week[6], '2026-12-27');
    assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  });

  it('builds a 42-cell month grid and shifts year-month across year boundaries', () => {
    const grid = getMonthGrid('2026-12');
    assert.equal(grid.length, 42);
    assert.equal(grid.filter((c) => c.inCurrentMonth).length, 31);
    assert.equal(shiftYearMonth('2026-12', 1), '2027-01');
    assert.equal(shiftYearMonth('2026-01', -1), '2025-12');
  });

  it('filters and sorts journal entries and personal to-dos', () => {
    const entries: JournalEntry[] = [
      { id: '1', date: '2026-12-10', title: 'Old note', content: 'Rent paid', mood: 'calm', updatedAt: '2026-12-10T10:00:00Z' },
      { id: '2', date: '2026-12-20', title: 'Great weekend', content: 'Saved money in Taiwan', mood: 'great', updatedAt: '2026-12-20T12:00:00Z' },
    ];
    assert.equal(filterAndSortJournal(entries, '')[0].id, '2');
    assert.equal(filterAndSortJournal(entries, 'taiwan').length, 1);
    assert.equal(filterAndSortJournal(entries, '', 'calm')[0].id, '1');

    const todos: PersonalTodo[] = [
      { id: 't1', title: 'Done low', done: true, priority: 'low', createdAt: '2026-12-01' },
      { id: 't2', title: 'Active med', done: false, priority: 'medium', createdAt: '2026-12-02' },
      { id: 't3', title: 'Active high', done: false, priority: 'high', createdAt: '2026-12-03' },
    ];
    assert.deepEqual(filterAndSortTodos(todos, 'active').map((t) => t.id), ['t3', 't2']);
    assert.deepEqual(filterAndSortTodos(todos, 'all').map((t) => t.id), ['t3', 't2', 't1']);
  });

  it('combines plans, bills, and journal notes in day summary', () => {
    const plans: PlannerItem[] = [
      { id: 'p2', date: '2026-12-21', title: 'Gym', startTime: '18:00', done: false, kind: 'habit' },
      { id: 'p1', date: '2026-12-21', title: 'Morning walk', startTime: '07:00', done: true, kind: 'habit' },
    ];
    const bills: TaskItem[] = [
      { id: 'b1', title: 'Phone bill', dueDate: '2026-12-21', currency: 'NTD', category: 'Rent & Utilities', priority: 'medium', completed: false },
    ];
    const journals: JournalEntry[] = [
      { id: 'j1', date: '2026-12-21', title: 'Check-in', content: 'Good day', mood: 'good', updatedAt: '2026-12-21T08:00:00Z' },
    ];
    const summary = getDaySummary('2026-12-21', plans, bills, journals);
    assert.deepEqual(summary.plans.map((p) => p.id), ['p1', 'p2']);
    assert.equal(summary.bills.length, 1);
    assert.equal(summary.journals.length, 1);
  });

  it('formats relative update times clearly', () => {
    const base = Date.parse('2026-12-21T10:00:00Z');
    assert.equal(formatRelativeUpdateTime('2026-12-21T09:59:40Z', base), 'Just now');
    assert.equal(formatRelativeUpdateTime('2026-12-21T09:55:00Z', base), '5m ago');
    assert.equal(formatRelativeUpdateTime('2026-12-21T07:00:00Z', base), '3h ago');
  });

  it('sanitizes journal photo and video attachments safely', () => {
    const photoUrls = Array.from(
      { length: MAX_JOURNAL_PHOTOS + 2 },
      (_, idx) => `/api/social/media/photo-${idx}.jpg`
    );
    const extracted = getJournalEntryPhotos({
      mediaType: 'image',
      mediaUrl: photoUrls[0],
      mediaUrls: [...photoUrls, 'javascript:alert(1)'],
    });
    assert.equal(extracted.length, MAX_JOURNAL_PHOTOS);
    assert.equal(extracted[0], '/api/social/media/photo-0.jpg');

    const video = sanitizeJournalMedia({
      mediaType: 'video',
      mediaUrl: '/api/social/media/clip-123.mp4',
      mediaUrls: ['/api/social/media/ignored.jpg'],
    });
    assert.deepEqual(video, {
      mediaType: 'video',
      mediaUrl: '/api/social/media/clip-123.mp4',
    });
    assert.equal(getJournalEntryMediaLabel(video), 'Video');

    const rejected = sanitizeJournalMedia({
      mediaType: 'video',
      mediaUrl: 'http://insecure.example.com/v.mp4',
    });
    assert.deepEqual(rejected, { mediaType: 'none', mediaUrl: '' });

    assert.equal(
      canSaveJournalEntry({ title: '', content: '', mediaType: 'image', mediaUrl: '/api/social/media/a.jpg' }),
      true
    );
    assert.equal(
      canSaveJournalEntry({ title: '', content: '', mediaType: 'none', mediaUrl: '' }),
      false
    );
  });

  it('supports custom "other" mood labels and searches them', () => {
    assert.equal(sanitizeCustomMood('   Hopeful  '), 'Hopeful');
    assert.equal(sanitizeCustomMood('   '), undefined);
    const tooLong = 'x'.repeat(MAX_CUSTOM_MOOD_LENGTH + 15);
    assert.equal(sanitizeCustomMood(tooLong)?.length, MAX_CUSTOM_MOOD_LENGTH);

    assert.equal(getJournalMoodDisplay({ mood: 'other', customMood: 'Hopeful' }), 'Hopeful');
    assert.equal(getJournalMoodDisplay({ mood: 'other', customMood: '   ' }), 'Other');
    assert.equal(getJournalMoodDisplay({ mood: 'great', customMood: 'Ignored' }), 'Great');

    const entries: JournalEntry[] = [
      { id: 'a', date: '2026-12-26', title: 'Late shift', content: 'Long day', mood: 'other', customMood: 'Exhausted', updatedAt: '2026-12-26T10:00:00Z' },
      { id: 'b', date: '2026-12-25', title: 'Holiday', content: 'Family dinner', mood: 'grateful', updatedAt: '2026-12-25T10:00:00Z' },
    ];
    assert.deepEqual(filterAndSortJournal(entries, 'exhausted').map((e) => e.id), ['a']);
    assert.deepEqual(filterAndSortJournal(entries, '', 'other').map((e) => e.id), ['a']);
  });
});

describe('First Bank & Taiwan remittance corridors', () => {
  it('recognizes First Bank, FeeMobile, and PhilMoney brand identifiers', () => {
    assert.equal(matchSingleBankId('First Bank'), 'firstbank');
    assert.equal(matchSingleBankId('firsbank'), 'firstbank');
    assert.equal(matchSingleBankId('第一銀行 iLEO'), 'firstbank');
    assert.equal(matchSingleBankId('FeeMobile'), 'feemobile');
    assert.equal(matchSingleBankId('PhilMoney (EUI)'), 'philmoney');
    assert.ok(BANK_QUICK_PICKS.some((b) => b.id === 'firstbank'));
    assert.ok(BANK_PRESETS.some((p) => p.id === 'tw-firstbank-ileo' && p.apy === 2.0));
  });

  it('includes FeeMobile, PhilMoney, and First Bank in daily remittance comparisons', () => {
    const rows = compareRemittanceChannels(10000, 1.85);
    assert.ok(rows.some((r) => r.id === 'feemobile-ph'));
    assert.ok(rows.some((r) => r.id === 'philmoney-eui'));
    assert.ok(rows.some((r) => r.id === 'firstbank-ph'));
    const overviewQuotes = getOverviewRemittanceQuotes(10000, 1.85);
    assert.equal(overviewQuotes.length, 6);
    assert.ok(overviewQuotes[0].netPhp >= overviewQuotes[overviewQuotes.length - 1].netPhp);
  });
});
