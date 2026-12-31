import type { AppState, TabId } from '../types';
import { formatCurrency } from './finance';
import { DEFAULT_TARGET_REMITTANCE_RATE } from './remittance';

export type AlertKind = 'fx' | 'bill' | 'budget' | 'couples';
export type AlertTone = 'emerald' | 'amber' | 'rose' | 'sky';
export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface AlertItem {
  id: string;
  kind: AlertKind;
  title: string;
  body: string;
  targetTab: TabId;
  tone: AlertTone;
  dedupeKey: string;
}

export interface NotificationPrefs {
  fxEnabled: boolean;
  billsEnabled: boolean;
  budgetEnabled: boolean;
  corridorEnabled: boolean;
  soundAndHapticsEnabled: boolean;
  nativeForegroundOnly: boolean;
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  fxEnabled: true,
  billsEnabled: true,
  budgetEnabled: true,
  corridorEnabled: true,
  soundAndHapticsEnabled: true,
  nativeForegroundOnly: true,
};

const PREFS_KEY = 'bridgeledger_notif_prefs_v1';
const SENT_KEYS_KEY = 'bridgeledger_alerts_sent_v1';

export function isStandaloneApp(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/**
 * Soft native app notification chime & subtle mobile haptic vibration.
 */
export function triggerNativeAppFeedback(
  tone: AlertTone = 'sky',
  enabled = true
): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(tone === 'rose' ? [26, 40, 26] : [18, 36, 18]);
    }
  } catch {
    // Ignore unsupported vibrate
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const freqs =
      tone === 'emerald'
        ? [659.25, 880]
        : tone === 'amber'
          ? [587.33, 783.99]
          : tone === 'rose'
            ? [523.25, 659.25]
            : [698.46, 932.33];

    freqs.forEach((freq, idx) => {
      const start = now + idx * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.045, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.24);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Ignore audio context autoplay blocks before gesture
  }
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dayDiff(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return Number.NaN;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/**
 * Pure alert evaluator for FX targets, upcoming/overdue bills, and monthly budget caps.
 */
export function evaluateWorkspaceAlerts(
  state: AppState,
  prefs: NotificationPrefs = DEFAULT_NOTIFICATION_PREFS,
  todayIso: string = getTodayIso()
): AlertItem[] {
  const alerts: AlertItem[] = [];

  // 1. Target FX rate reached
  if (prefs.fxEnabled) {
    const targetRate =
      typeof state.targetRemittanceRate === 'number' && state.targetRemittanceRate > 0
        ? state.targetRemittanceRate
        : DEFAULT_TARGET_REMITTANCE_RATE;
    if (state.fx.rate > 0 && state.fx.rate >= targetRate) {
      alerts.push({
        id: 'fx-target-hit',
        kind: 'fx',
        title: 'FX Target Reached',
        body: `1 NTD = ${state.fx.rate.toFixed(4)} PHP (at or above your ${targetRate.toFixed(2)} target). Good time to send!`,
        targetTab: 'remittances',
        tone: 'emerald',
        dedupeKey: `fx:${todayIso}:${targetRate.toFixed(2)}`,
      });
    }
  }

  // 2. Overdue or due-soon incomplete bills/tasks (within 3 days)
  if (prefs.billsEnabled) {
    const relevantTasks = state.tasks
      .filter((t) => !t.completed && t.dueDate)
      .map((t) => ({ task: t, daysLeft: dayDiff(todayIso, t.dueDate) }))
      .filter((item) => Number.isFinite(item.daysLeft) && item.daysLeft <= 3)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 5);

    for (const { task, daysLeft } of relevantTasks) {
      const amountLabel =
        task.amount && task.amount > 0
          ? ` · ${formatCurrency(task.amount, task.currency)}`
          : '';
      if (daysLeft < 0) {
        const overdue = Math.abs(daysLeft);
        alerts.push({
          id: `bill-${task.id}`,
          kind: 'bill',
          title: `Overdue: ${task.title}`,
          body: `${overdue} ${overdue === 1 ? 'day' : 'days'} overdue${amountLabel}`,
          targetTab: 'tasks',
          tone: 'rose',
          dedupeKey: `bill:${todayIso}:${task.id}`,
        });
      } else if (daysLeft === 0) {
        alerts.push({
          id: `bill-${task.id}`,
          kind: 'bill',
          title: `Due Today: ${task.title}`,
          body: `Scheduled for today (${task.dueDate})${amountLabel}`,
          targetTab: 'tasks',
          tone: 'amber',
          dedupeKey: `bill:${todayIso}:${task.id}`,
        });
      } else {
        alerts.push({
          id: `bill-${task.id}`,
          kind: 'bill',
          title: `Due Soon: ${task.title}`,
          body: `Due in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} (${task.dueDate})${amountLabel}`,
          targetTab: 'tasks',
          tone: 'sky',
          dedupeKey: `bill:${todayIso}:${task.id}`,
        });
      }
    }
  }

  // 3. Monthly spending approaching or exceeding budget cap (>= 90%)
  if (prefs.budgetEnabled) {
    let ntdSpend = 0;
    let phpSpend = 0;
    for (const tx of state.transactions) {
      if (tx.type !== 'expense' || !tx.date.startsWith(state.activeMonth)) continue;
      if (tx.currency === 'NTD') ntdSpend += tx.amount;
      else phpSpend += tx.amount;
    }

    if (state.budgets.ntdMonthlyBudget > 0) {
      const pct = Math.round((ntdSpend / state.budgets.ntdMonthlyBudget) * 100);
      if (pct >= 90) {
        alerts.push({
          id: `budget-ntd-${state.activeMonth}`,
          kind: 'budget',
          title: pct >= 100 ? 'Taiwan Budget Exceeded' : 'Taiwan Budget Near Limit',
          body: `${formatCurrency(ntdSpend, 'NTD')} of ${formatCurrency(state.budgets.ntdMonthlyBudget, 'NTD')} (${pct}%) spent.`,
          targetTab: 'overview',
          tone: pct >= 100 ? 'rose' : 'amber',
          dedupeKey: `budget-ntd:${todayIso}:${state.activeMonth}:${pct >= 100 ? 'over' : 'near'}`,
        });
      }
    }

    if (state.budgets.phpMonthlyBudget > 0) {
      const pct = Math.round((phpSpend / state.budgets.phpMonthlyBudget) * 100);
      if (pct >= 90) {
        alerts.push({
          id: `budget-php-${state.activeMonth}`,
          kind: 'budget',
          title: pct >= 100 ? 'Philippines Budget Exceeded' : 'Philippines Budget Near Limit',
          body: `${formatCurrency(phpSpend, 'PHP')} of ${formatCurrency(state.budgets.phpMonthlyBudget, 'PHP')} (${pct}%) spent.`,
          targetTab: 'overview',
          tone: pct >= 100 ? 'rose' : 'amber',
          dedupeKey: `budget-php:${todayIso}:${state.activeMonth}:${pct >= 100 ? 'over' : 'near'}`,
        });
      }
    }
  }

  return alerts;
}

export function loadNotificationPrefs(): NotificationPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      fxEnabled: typeof parsed.fxEnabled === 'boolean' ? parsed.fxEnabled : true,
      billsEnabled: typeof parsed.billsEnabled === 'boolean' ? parsed.billsEnabled : true,
      budgetEnabled: typeof parsed.budgetEnabled === 'boolean' ? parsed.budgetEnabled : true,
      corridorEnabled: typeof parsed.corridorEnabled === 'boolean' ? parsed.corridorEnabled : true,
      soundAndHapticsEnabled:
        typeof parsed.soundAndHapticsEnabled === 'boolean' ? parsed.soundAndHapticsEnabled : true,
      nativeForegroundOnly:
        typeof parsed.nativeForegroundOnly === 'boolean' ? parsed.nativeForegroundOnly : true,
    };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function saveNotificationPrefs(prefs: NotificationPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSentAlertKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(SENT_KEYS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? new Set(parsed.filter((k): k is string => typeof k === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markAlertKeysSent(keys: string[]): void {
  try {
    const existing = Array.from(getSentAlertKeys());
    const merged = Array.from(new Set([...existing, ...keys])).slice(-80);
    localStorage.setItem(SENT_KEYS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}

export function getNotificationPermissionState(): NotificationPermissionState {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function requestPhoneNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return getNotificationPermissionState();
  }
}

/**
 * Triggers a background OS/PWA notification only when appropriate:
 * Suppresses Chrome's browser popup while the user is actively viewing the app in foreground
 * so the app's native floating heads-up banner takes priority with zero Chrome UI clutter.
 */
export async function showSystemNotification(
  title: string,
  body: string,
  tag?: string,
  config?: { forceBrowserPopup?: boolean }
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const prefs = loadNotificationPrefs();
  const isVisible = typeof document !== 'undefined' && document.visibilityState === 'visible';
  if (!config?.forceBrowserPopup && (prefs.nativeForegroundOnly || isVisible)) {
    // While the app is open on screen (or native-only mode is preferred), skip Chrome's browser popup.
    if (isVisible || !isStandaloneApp()) {
      return false;
    }
  }

  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: tag || `bl-${Date.now()}`,
    renotify: true,
    vibrate: [120, 60, 120],
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // Fall through to window Notification fallback
  }

  // Only fall back to window.Notification if running installed PWA and SW registration wasn't ready
  if (!isStandaloneApp() && !config?.forceBrowserPopup) {
    return false;
  }

  try {
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: options.tag,
    });
    return true;
  } catch {
    return false;
  }
}
