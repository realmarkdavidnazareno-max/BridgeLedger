export const PULL_REFRESH_MAX_PX = 96;
export const PULL_REFRESH_TRIGGER_PX = 56;
export const PULL_REFRESH_START_DEADZONE_PX = 14;

/**
 * Converts a raw vertical touch delta into a damped rubber-band pull offset.
 */
export function computePullDistance(
  deltaY: number,
  maxPull: number = PULL_REFRESH_MAX_PX
): number {
  if (!Number.isFinite(deltaY) || deltaY <= PULL_REFRESH_START_DEADZONE_PX) {
    return 0;
  }
  const effectiveDelta = deltaY - PULL_REFRESH_START_DEADZONE_PX;
  const damped = effectiveDelta * 0.56;
  return Math.min(maxPull, Math.round(damped));
}

/**
 * Guards when downward touch motion should activate pull-to-refresh vs horizontal tab swipes or normal scroll.
 */
export function shouldActivatePullToRefresh(params: {
  deltaX: number;
  deltaY: number;
  scrollTop: number;
  isRefreshing: boolean;
  isEligibleContext: boolean;
}): boolean {
  const { deltaX, deltaY, scrollTop, isRefreshing, isEligibleContext } = params;
  if (!isEligibleContext || isRefreshing) return false;
  if (!Number.isFinite(scrollTop) || scrollTop > 2) return false;
  if (!Number.isFinite(deltaY) || deltaY <= PULL_REFRESH_START_DEADZONE_PX) return false;
  return deltaY > Math.abs(deltaX) * 1.35;
}

/**
 * Returns true once the damped pull distance crosses the release-to-refresh threshold.
 */
export function hasReachedRefreshThreshold(
  pullDistance: number,
  threshold: number = PULL_REFRESH_TRIGGER_PX
): boolean {
  return Number.isFinite(pullDistance) && pullDistance >= threshold;
}
