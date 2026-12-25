import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_RELEASES,
  compareVersions,
  filterHelpTopics,
  getUnreadReleases,
  hasUnreadUpdate,
} from './appUpdates';

test('compareVersions orders semantic versions numerically', () => {
  assert.equal(compareVersions('2.4.0', '2.3.0'), 1);
  assert.equal(compareVersions('2.3.0', '2.4.0'), -1);
  assert.equal(compareVersions('2.4.0', '2.4.0'), 0);
  assert.equal(compareVersions('2.10.0', '2.9.9'), 1);
  assert.equal(compareVersions('v2.4.0', '2.4'), 0);
  assert.equal(compareVersions('invalid', '2.0.0'), -1);
});

test('hasUnreadUpdate flags null and older seen versions', () => {
  assert.equal(hasUnreadUpdate(null, '2.4.0'), true);
  assert.equal(hasUnreadUpdate('2.3.0', '2.4.0'), true);
  assert.equal(hasUnreadUpdate('2.4.0', '2.4.0'), false);
  assert.equal(hasUnreadUpdate('2.5.0', '2.4.0'), false);
});

test('getUnreadReleases returns latest for new users and strictly newer releases for returning users', () => {
  const newUserUnread = getUnreadReleases(null, APP_RELEASES);
  assert.equal(newUserUnread.length, 1);
  assert.equal(newUserUnread[0].version, APP_RELEASES[0].version);

  const returningUnread = getUnreadReleases('2.2.0', APP_RELEASES);
  assert.deepEqual(
    returningUnread.map((r) => r.version),
    ['2.9.0', '2.8.2', '2.8.1', '2.8.0', '2.7.0', '2.6.1', '2.6.0', '2.5.1', '2.5.0', '2.4.0', '2.3.0']
  );

  const caughtUp = getUnreadReleases(APP_RELEASES[0].version, APP_RELEASES);
  assert.equal(caughtUp.length, 0);
});

test('filterHelpTopics filters case-insensitively by question, answer, and category', () => {
  const all = filterHelpTopics('');
  assert.ok(all.length >= 5);

  const backupMatches = filterHelpTopics('BLENC');
  assert.ok(backupMatches.some((t) => t.id === 'encrypted-backup'));

  const categoryMatches = filterHelpTopics('navigation');
  assert.ok(categoryMatches.some((t) => t.id === 'swipe-overview'));

  const none = filterHelpTopics('zzzz-no-such-topic');
  assert.equal(none.length, 0);
});
