import React, { useMemo, useState } from 'react';
import {
  AtSign,
  Bell,
  Check,
  CheckCheck,
  Heart,
  Loader2,
  MessageCircle,
  MessageSquare,
  PenLine,
  Repeat2,
  UserPlus,
} from 'lucide-react';
import type { VerifiedBadge as VerifiedBadgeRecord } from '../types';
import type { NotificationPermissionState } from '../utils/alerts';
import type { SocialNotificationItem } from '../utils/socialNotifications';
import { formatRelativeSocialTime } from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';

type NotifFilter = 'all' | 'unread' | 'mentions' | 'activity' | 'requests';

interface SocialNotificationsPanelProps {
  items: SocialNotificationItem[];
  unreadCount: number;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  followBusyUid: string | null;
  notifPermission?: NotificationPermissionState;
  onRequestNotifications?: () => void;
  onMarkAllRead: () => void;
  onOpenNotification: (item: SocialNotificationItem) => void;
  onAcceptRequest: (requesterUid: string) => void;
  onDeclineRequest: (requesterUid: string) => void;
}

const KIND_ICON_MAP = {
  friend_request: { icon: UserPlus, cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  message: { icon: MessageSquare, cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  board_note: { icon: PenLine, cls: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400' },
  spread: { icon: Repeat2, cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
  like: { icon: Heart, cls: 'bg-rose-500/15 text-rose-500' },
  comment: { icon: MessageCircle, cls: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400' },
  mention: { icon: AtSign, cls: 'bg-orange-500/15 text-orange-600 dark:text-orange-400' },
} as const;

export const SocialNotificationsPanel: React.FC<SocialNotificationsPanelProps> = ({
  items,
  unreadCount,
  verifiedBadges,
  followBusyUid,
  notifPermission,
  onRequestNotifications,
  onMarkAllRead,
  onOpenNotification,
  onAcceptRequest,
  onDeclineRequest,
}) => {
  const [filter, setFilter] = useState<NotifFilter>('all');

  const mentionCount = useMemo(
    () => items.filter((item) => item.kind === 'mention').length,
    [items]
  );

  const visibleItems = useMemo(() => {
    return items.filter((item) => {
      if (filter === 'unread') return item.unread;
      if (filter === 'mentions') return item.kind === 'mention';
      if (filter === 'requests') return item.kind === 'friend_request';
      if (filter === 'activity') {
        return item.kind !== 'friend_request' && item.kind !== 'message';
      }
      return true;
    });
  }, [items, filter]);

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50">
            Circle Alerts &amp; Mentions
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {unreadCount > 0
              ? `${unreadCount} unread update${unreadCount === 1 ? '' : 's'} — friends' likes, comments & @mentions`
              : 'All caught up with your circle'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {notifPermission === 'default' && onRequestNotifications && (
            <button
              type="button"
              onClick={onRequestNotifications}
              className="bl-accent-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-semibold cursor-pointer"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Enable phone pop-ups</span>
            </button>
          )}
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}
        </div>
      </div>

      {notifPermission === 'granted' && (
        <div className="rounded-xl px-3.5 py-2 bg-emerald-500/10 ring-1 ring-emerald-500/20 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <Bell className="w-3.5 h-3.5 shrink-0" />
          <span>Phone pop-up notifications are active for Corridor Circle messages, @mentions, likes &amp; comments.</span>
        </div>
      )}

      {/* Filter Row */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'unread', label: unreadCount > 0 ? `Unread (${unreadCount})` : 'Unread' },
            { id: 'mentions', label: mentionCount > 0 ? `Mentions (${mentionCount})` : 'Mentions' },
            { id: 'activity', label: 'Likes & Comments' },
            { id: 'requests', label: 'Requests' },
          ] as const
        ).map(({ id, label }) => {
          const active = filter === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-gradient-to-r from-rose-500/15 via-orange-500/15 to-amber-500/15 text-orange-600 dark:text-amber-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {visibleItems.length === 0 ? (
        <div className="bl-card rounded-2xl p-8 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-amber-500/12 text-amber-500 mx-auto flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            No updates in this filter
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Friends&rsquo; likes, comments, @mentions, messages, spreads, and board notes will appear here.
          </p>
        </div>
      ) : (
        <ul className="bl-card rounded-2xl divide-y divide-slate-200/70 dark:divide-white/8 overflow-hidden">
          {visibleItems.map((item) => {
            const { icon: Icon, cls } = KIND_ICON_MAP[item.kind];
            const busy = followBusyUid === item.actorUid;
            return (
              <li
                key={item.id}
                className={`p-3.5 sm:p-4 transition-colors ${
                  item.unread ? 'bg-amber-500/[0.06]' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenNotification(item)}
                    className="relative shrink-0 cursor-pointer"
                    aria-label={item.title}
                  >
                    <UserAvatar
                      photoUrl={item.actorPhotoUrl}
                      displayName={item.actorName}
                      avatarPreset={item.actorPreset}
                      size="md"
                    />
                    <span
                      aria-hidden="true"
                      className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center ring-2 ring-white dark:ring-slate-900 ${cls}`}
                    >
                      <Icon className="w-2.5 h-2.5" />
                    </span>
                  </button>

                  <div className="flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenNotification(item)}
                      className="w-full text-left cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug flex flex-wrap items-center gap-1">
                          <span>{item.title}</span>
                          {verifiedBadges?.has(item.actorUid) && (
                            <VerifiedBadge badge={verifiedBadges.get(item.actorUid)} size="xs" />
                          )}
                        </p>
                        <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] text-slate-400">
                          {item.unread && (
                            <span
                              aria-label="Unread"
                              className="w-2 h-2 rounded-full bg-rose-500"
                            />
                          )}
                          {formatRelativeSocialTime(item.createdAtMs)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-2">
                        {item.body}
                      </p>
                      {(item.isFriendActivity || item.mentionedYou) && (
                        <p className="text-[10px] font-semibold tracking-wide uppercase mt-1 text-amber-600 dark:text-amber-400">
                          {item.mentionedYou ? 'Mentioned you' : 'Friend activity'}
                        </p>
                      )}
                    </button>

                    {item.kind === 'friend_request' && (
                      <div className="flex items-center gap-2 mt-2.5">
                        <button
                          type="button"
                          onClick={() => onAcceptRequest(item.actorUid)}
                          disabled={busy}
                          className="bl-accent-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          <span>Accept</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeclineRequest(item.actorUid)}
                          disabled={busy}
                          className="px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer disabled:opacity-50"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
