import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePullDistance,
  hasReachedRefreshThreshold,
  PULL_REFRESH_MAX_PX,
  PULL_REFRESH_TRIGGER_PX,
  shouldActivatePullToRefresh,
} from './pullToRefresh.ts';

test('computePullDistance respects deadzone, damping, and max cap', () => {
  assert.equal(computePullDistance(-20), 0);
  assert.equal(computePullDistance(0), 0);
  assert.equal(computePullDistance(14), 0);
  assert.ok(computePullDistance(50) > 0 && computePullDistance(50) < 50);
  assert.equal(computePullDistance(500), PULL_REFRESH_MAX_PX);
});

test('shouldActivatePullToRefresh blocks scrolled pages, horizontal swipes, and active refreshes', () => {
  assert.equal(
    shouldActivatePullToRefresh({
      deltaX: 6,
      deltaY: 80,
      scrollTop: 0,
      isRefreshing: false,
      isEligibleContext: true,
    }),
    true
  );

  // Scrolled down already -> normal scroll up back to top, not pull-to-refresh
  assert.equal(
    shouldActivatePullToRefresh({
      deltaX: 0,
      deltaY: 80,
      scrollTop: 42,
      isRefreshing: false,
      isEligibleContext: true,
    }),
    false
  );

  // Predominantly horizontal swipe -> tab swipe owns the gesture
  assert.equal(
    shouldActivatePullToRefresh({
      deltaX: 90,
      deltaY: 30,
      scrollTop: 0,
      isRefreshing: false,
      isEligibleContext: true,
    }),
    false
  );

  // Already refreshing or not on Feed
  assert.equal(
    shouldActivatePullToRefresh({
      deltaX: 0,
      deltaY: 80,
      scrollTop: 0,
      isRefreshing: true,
      isEligibleContext: true,
    }),
    false
  );
  assert.equal(
    shouldActivatePullToRefresh({
      deltaX: 0,
      deltaY: 80,
      scrollTop: 0,
      isRefreshing: false,
      isEligibleContext: false,
    }),
    false
  );
});

test('hasReachedRefreshThreshold compares cleanly against threshold', () => {
  assert.equal(hasReachedRefreshThreshold(PULL_REFRESH_TRIGGER_PX - 1), false);
  assert.equal(hasReachedRefreshThreshold(PULL_REFRESH_TRIGGER_PX), true);
  assert.equal(hasReachedRefreshThreshold(PULL_REFRESH_MAX_PX), true);
});
