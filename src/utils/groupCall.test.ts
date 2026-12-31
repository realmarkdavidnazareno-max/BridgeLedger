import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeGroupGridClass,
  formatGroupCallSummaryLabel,
  shouldInitiatePeerOffer,
} from './groupCall.ts';

test('shouldInitiatePeerOffer guarantees exactly one peer initiates offer per pair', () => {
  assert.equal(shouldInitiatePeerOffer('uid-alpha', 'uid-beta'), true);
  assert.equal(shouldInitiatePeerOffer('uid-beta', 'uid-alpha'), false);
  assert.equal(shouldInitiatePeerOffer('same', 'same'), false);
  assert.equal(shouldInitiatePeerOffer('', 'uid-beta'), false);
});

test('computeGroupGridClass scales cleanly across participant counts', () => {
  assert.match(computeGroupGridClass(1), /grid-cols-1/);
  assert.match(computeGroupGridClass(2), /sm:grid-cols-2/);
  assert.equal(computeGroupGridClass(4), 'grid-cols-2');
  assert.match(computeGroupGridClass(6), /sm:grid-cols-3/);
});

test('formatGroupCallSummaryLabel formats voice and video call recaps', () => {
  assert.equal(formatGroupCallSummaryLabel('video', 75), '📹 Group video call · 01:15');
  assert.equal(formatGroupCallSummaryLabel('audio', 5), '📞 Group voice call · 00:05');
});
