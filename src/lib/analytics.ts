export type AnalyticsDeviceType = 'mobile' | 'tablet' | 'desktop';

const SESSION_FLAG_PREFIX = 'bl_analytics_session_v1_';
const LIVE_SESSION_ID_KEY = 'bl_analytics_live_sid_v1';

function isPreviewOrAdminContext(): boolean {
  if (typeof window === 'undefined') return true;
  if (window.location.pathname.startsWith('/admin')) return true;
  const params = new URLSearchParams(window.location.search);
  if (params.has('adminPreview')) return true;
  return false;
}

function getOrCreateLiveSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(LIVE_SESSION_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,48}$/.test(existing)) return existing;
    const next = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(LIVE_SESSION_ID_KEY, next);
    return next;
  } catch {
    return `s_${Math.random().toString(36).slice(2, 12)}`;
  }
}

function detectDeviceType(): AnalyticsDeviceType {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 768) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function detectPwaStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const standaloneMatch = window.matchMedia('(display-mode: standalone)').matches;
    const iosStandalone = Boolean(
      (window.navigator as Navigator & { standalone?: boolean }).standalone
    );
    return standaloneMatch || iosStandalone;
  } catch {
    return false;
  }
}

function detectFromInvite(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref') || '';
    return /^[a-zA-Z0-9_-]{4,16}$/.test(ref);
  } catch {
    return false;
  }
}

function sendAnalyticsEvent(payload: {
  eventType: 'app_open' | 'tab_view' | 'heartbeat' | 'invite_share';
  screen?: string;
  device: AnalyticsDeviceType;
  isPwa: boolean;
  fromInvite?: boolean;
  sessionId: string;
}): void {
  try {
    const body = JSON.stringify(payload);
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/analytics/event', blob);
      if (sent) return;
    }
    void fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {
      // Non-fatal: analytics must never disrupt the app
    });
  } catch {
    // Ignore client analytics errors
  }
}

/**
 * Records a single anonymous daily session visit.
 * Never sends emails, UIDs, IP metadata, or financial data.
 */
export function trackAppOpen(): void {
  if (isPreviewOrAdminContext()) return;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const key = `${SESSION_FLAG_PREFIX}${today}`;
    if (window.sessionStorage.getItem(key) === '1') return;
    window.sessionStorage.setItem(key, '1');
  } catch {
    // Continue even if sessionStorage is restricted
  }
  sendAnalyticsEvent({
    eventType: 'app_open',
    device: detectDeviceType(),
    isPwa: detectPwaStandalone(),
    fromInvite: detectFromInvite(),
    sessionId: getOrCreateLiveSessionId(),
  });
}

/**
 * Records an anonymous screen/tab visit.
 */
export function trackTabView(tabId: string): void {
  if (isPreviewOrAdminContext()) return;
  const safeScreen = tabId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  if (!safeScreen) return;
  sendAnalyticsEvent({
    eventType: 'tab_view',
    screen: safeScreen,
    device: detectDeviceType(),
    isPwa: detectPwaStandalone(),
    sessionId: getOrCreateLiveSessionId(),
  });
}

/**
 * Sends a lightweight anonymous heartbeat so live active visitor counts stay accurate.
 */
export function trackLiveHeartbeat(tabId: string): void {
  if (isPreviewOrAdminContext()) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  const safeScreen = tabId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  sendAnalyticsEvent({
    eventType: 'heartbeat',
    screen: safeScreen || 'overview',
    device: detectDeviceType(),
    isPwa: detectPwaStandalone(),
    sessionId: getOrCreateLiveSessionId(),
  });
}

/**
 * Records an anonymous invite/share action (copy, native share, or social button).
 */
export function trackInviteShare(): void {
  if (isPreviewOrAdminContext()) return;
  sendAnalyticsEvent({
    eventType: 'invite_share',
    device: detectDeviceType(),
    isPwa: detectPwaStandalone(),
    sessionId: getOrCreateLiveSessionId(),
  });
}
