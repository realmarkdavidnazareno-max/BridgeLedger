import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBookPages,
  findPageIndexForEntry,
  getDefaultJournalBookSettings,
  getJournalDateSpanLabel,
  JOURNAL_BOOK_LIMITS,
  sanitizeJournalBookSettings,
  sanitizeJournalCoverTheme,
  sanitizeJournalViewMode,
} from './journalBook';
import type { JournalEntry } from '../types';

function makeEntry(id: string, date: string, title = `Entry ${id}`): JournalEntry {
  return {
    id,
    date,
    title,
    content: `Body for ${id}`,
    mood: 'good',
    updatedAt: `${date}T10:00:00Z`,
  };
}

describe('Journal book settings & spread pagination helpers', () => {
  it('sanitizes title, author, cover theme, view mode, and lock invariants', () => {
    const fallback = getDefaultJournalBookSettings('Mark David');
    assert.equal(fallback.title, 'My Personal Journal');
    assert.equal(fallback.author, 'Mark David');
    assert.equal(fallback.viewMode, '2d');
    assert.equal(fallback.lockEnabled, false);

    // Lock cannot stay enabled without both hash and salt
    const incompleteLock = sanitizeJournalBookSettings({
      title: 'A'.repeat(120),
      author: '   ',
      coverTheme: 'invalid' as never,
      viewMode: '3d',
      lockEnabled: true,
      pinHash: 'abc',
    }, 'Alex');
    assert.equal(incompleteLock.title.length, JOURNAL_BOOK_LIMITS.titleMax);
    assert.equal(incompleteLock.author, 'Alex');
    assert.equal(incompleteLock.coverTheme, 'espresso');
    assert.equal(incompleteLock.viewMode, '3d');
    assert.equal(incompleteLock.lockEnabled, false);
    assert.equal(incompleteLock.pinHash, undefined);

    const validLock = sanitizeJournalBookSettings({
      title: 'Taipei Reflections',
      author: 'M.D.',
      coverTheme: 'forest',
      viewMode: '3d',
      lockEnabled: true,
      pinHash: 'hash-value',
      pinSalt: 'salt-value',
    });
    assert.equal(validLock.lockEnabled, true);
    assert.equal(validLock.coverTheme, 'forest');
    assert.equal(validLock.pinHash, 'hash-value');
    assert.equal(validLock.pinSalt, 'salt-value');

    assert.equal(sanitizeJournalCoverTheme('linen'), 'linen');
    assert.equal(sanitizeJournalViewMode('other'), '2d');
  });

  it('paginates entries into individual single pages newest-first (Title, Contents, Entry 1..N)', () => {
    const emptyPages = buildBookPages([]);
    assert.equal(emptyPages.length, 2);
    assert.equal(emptyPages[0].kind, 'title');
    assert.equal(emptyPages[1].kind, 'contents');

    const entries = [
      makeEntry('a', '2026-01-05'),
      makeEntry('b', '2026-12-20'),
      makeEntry('c', '2026-08-12'),
    ];
    const pages = buildBookPages(entries);
    assert.equal(pages.length, 5);
    assert.equal(pages[0].kind, 'title');
    assert.equal(pages[1].kind, 'contents');
    if (pages[2].kind === 'entry') {
      assert.equal(pages[2].entry.id, 'b');
      assert.equal(pages[2].pageNum, 1);
    }
    if (pages[3].kind === 'entry') {
      assert.equal(pages[3].entry.id, 'c');
      assert.equal(pages[3].pageNum, 2);
    }
    if (pages[4].kind === 'entry') {
      assert.equal(pages[4].entry.id, 'a');
      assert.equal(pages[4].pageNum, 3);
    }

    assert.equal(findPageIndexForEntry(pages, 'b'), 2);
    assert.equal(findPageIndexForEntry(pages, 'c'), 3);
    assert.equal(findPageIndexForEntry(pages, 'a'), 4);
    assert.equal(findPageIndexForEntry(pages, 'missing'), 1);
  });

  it('computes clean year spans for the book cover', () => {
    assert.equal(getJournalDateSpanLabel([]), 'First Edition');
    assert.equal(getJournalDateSpanLabel([makeEntry('1', '2026-05-01')]), '2026');
    assert.equal(
      getJournalDateSpanLabel([makeEntry('1', '2024-02-01'), makeEntry('2', '2026-12-25')]),
      '2024–2026'
    );
  });
});
