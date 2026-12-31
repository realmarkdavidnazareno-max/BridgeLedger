import React from 'react';
import {
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  CheckCircle2,
  Send,
  Smartphone,
  X,
} from 'lucide-react';
import type { TabId } from '../types';
import type {
  AlertItem,
  NotificationPermissionState,
  NotificationPrefs,
} from '../utils/alerts';

import type { BackgroundPushStatus } from '../lib/pushNotifications';

interface NotificationsModalProps {
  open: boolean;
  permission: NotificationPermissionState;
  prefs: NotificationPrefs;
  alerts: AlertItem[];
  backgroundPushStatus?: BackgroundPushStatus;
  onClose: () => void;
  onRequestPermission: () => void;
  onTogglePref: (key: keyof NotificationPrefs) => void;
  onSendTestNotification: () => void;
  onOpenAlertTarget: (tab: TabId) => void;
}

const TONE_STYLES: Record<AlertItem['tone'], string> = {
  emerald: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  amber: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  rose: 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  sky: 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300',
};

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  open,
  permission,
  prefs,
  alerts,
  backgroundPushStatus = 'idle',
  onClose,
  onRequestPermission,
  onTogglePref,
  onSendTestNotification,
  onOpenAlertTarget,
}) => {
  if (!open) return null;

  const isGranted = permission === 'granted';
  const isDenied = permission === 'denied';
  const isUnsupported = permission === 'unsupported';
  const isIosInstallNeeded = backgroundPushStatus === 'ios-install';
  const isBackgroundPushActive = isGranted && prefs.corridorEnabled && backgroundPushStatus === 'active';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bl-popover-enter w-full sm:max-w-md max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0F172A] shadow-2xl overflow-hidden pb-[env(safe-area-inset-bottom)]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="notifications-modal-title"
                className="text-sm font-bold text-slate-900 dark:text-slate-50 truncate"
              >
                Phone Alerts & Notifications
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Pop-up reminders for FX rates, bills, budgets &amp; Corridor Circle
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          {/* Phone Pop-up Permission Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 p-3.5 space-y-3">
            <div className="flex items-start gap-3">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  isGranted
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : isDenied
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                }`}
              >
                {isGranted ? (
                  <CheckCircle2 className="w-4.5 h-4.5" />
                ) : isDenied ? (
                  <BellOff className="w-4.5 h-4.5" />
                ) : (
                  <Smartphone className="w-4.5 h-4.5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {isIosInstallNeeded
                    ? 'Add to Home Screen for background pop-ups'
                    : isBackgroundPushActive
                      ? 'Background phone pop-ups are active'
                      : isGranted
                        ? 'Phone screen notifications are ON'
                        : isDenied
                          ? 'Notifications are blocked'
                          : isUnsupported
                            ? 'Install app for phone pop-ups'
                            : 'Enable phone pop-up notifications'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {isIosInstallNeeded
                    ? 'On iPhone/iPad, tap Share → Add to Home Screen, then open BudgetLedger from your Home Screen and tap Enable Alerts so Corridor Circle messages pop up even when closed.'
                    : isBackgroundPushActive
                      ? 'Corridor Circle messages will pop up on your screen even when you are not using the app, alongside FX, bill, and budget alerts.'
                      : isGranted
                        ? prefs.corridorEnabled
                          ? 'Phone alerts are enabled. Corridor Circle messages and workspace reminders will pop up on your screen.'
                          : 'Workspace alerts are ON. Turn on Corridor Circle Activity below to receive message pop-ups even when the app is closed.'
                        : isDenied
                          ? 'Re-enable notifications in your phone browser or app settings to receive screen pop-ups. In-app banners still work.'
                          : isUnsupported
                            ? 'On iPhone, tap Share → Add to Home Screen to unlock screen notifications. In-app pop-up banners stay active.'
                            : 'Allow alerts so someone messaging you in Corridor Circle pops up on your phone even when you are not using the app.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isGranted && !isDenied && !isUnsupported && (
                <button
                  type="button"
                  onClick={onRequestPermission}
                  className="bl-accent-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer"
                >
                  <Bell className="w-3.5 h-3.5" />
                  Enable Background Alerts
                </button>
              )}
              <button
                type="button"
                data-testid="test-popup-notification-btn"
                onClick={onSendTestNotification}
                className={`${
                  !isGranted && !isDenied && !isUnsupported ? 'flex-none' : 'flex-1'
                } inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer`}
              >
                <Send className="w-3.5 h-3.5" />
                Preview Native Pop-up
              </button>
            </div>
          </div>

          {/* Native Experience & Alert Category Toggles */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
              App Style &amp; Alert Triggers
            </h3>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
              {(
                [
                  {
                    key: 'nativeForegroundOnly',
                    title: 'Native App Mode (Hide Chrome Pop-ups)',
                    desc: 'Use sleek built-in app banners instead of browser Chrome pop-ups while using the app',
                  },
                  {
                    key: 'soundAndHapticsEnabled',
                    title: 'Notification Sound & Haptics',
                    desc: 'Play a soft native chime and subtle vibration when a notification drops in',
                  },
                  {
                    key: 'fxEnabled',
                    title: 'Target FX Rate Hit',
                    desc: 'Alert when 1 NTD reaches your target PHP rate',
                  },
                  {
                    key: 'billsEnabled',
                    title: 'Bills & Tasks Due Soon',
                    desc: 'Alert for overdue bills or due within 3 days',
                  },
                  {
                    key: 'budgetEnabled',
                    title: 'Budget Cap Warning',
                    desc: 'Alert when NTD or PHP spending hits 90%+',
                  },
                  {
                    key: 'corridorEnabled',
                    title: 'Corridor Circle Messages & Calls',
                    desc: 'Heads-up alerts for messages, DMs, and live Group Forum calls',
                  },
                ] as const
              ).map(({ key, title, desc }) => {
                const enabled = prefs[key];
                return (
                  <button
                    key={key}
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    onClick={() => onTogglePref(key)}
                    className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left bg-white/60 dark:bg-slate-900/40 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{desc}</p>
                    </div>
                    <span
                      className={`w-10 h-6 rounded-full p-0.5 shrink-0 transition-colors ${
                        enabled ? 'bg-sky-500' : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          enabled ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Alerts Feed */}
          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 px-1">
              Active Alerts ({alerts.length})
            </h3>
            {alerts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  All clear right now
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  No due bills, budget warnings, or FX target hits yet.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {alerts.map((alert) => (
                  <button
                    key={alert.id}
                    type="button"
                    onClick={() => onOpenAlertTarget(alert.targetTab)}
                    className={`w-full rounded-xl border p-3 text-left flex items-center justify-between gap-3 transition-transform active:scale-[0.99] cursor-pointer ${TONE_STYLES[alert.tone]}`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{alert.title}</p>
                      <p className="text-[11px] opacity-90 mt-0.5">{alert.body}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 shrink-0 opacity-80" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
