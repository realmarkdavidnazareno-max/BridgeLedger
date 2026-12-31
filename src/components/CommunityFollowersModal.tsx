import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Loader2,
  MessageSquare,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { SocialProfile, VerifiedBadge as VerifiedBadgeRecord } from '../types';
import { fetchProfilesByIds, fetchUserFollowGraph } from '../lib/socialStore';
import {
  computeProfileRelationshipStats,
  formatCompactSocialCount,
  getFriendRelation,
} from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';

export type ConnectionsModalTab = 'followers' | 'friends' | 'following' | 'familiar';

interface CommunityFollowersModalProps {
  open: boolean;
  targetProfile: SocialProfile | null;
  initialTab?: ConnectionsModalTab;
  myUid: string;
  myFollowingIds: ReadonlySet<string>;
  myFollowerIds: ReadonlySet<string>;
  allProfiles: ReadonlyArray<SocialProfile>;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  preloadedGraph?: { followingIds: ReadonlySet<string>; followerIds: ReadonlySet<string> } | null;
  followBusyUid: string | null;
  onToggleFollow: (targetUid: string) => void;
  onMessage: (targetUid: string, fallback: SocialProfile) => void;
  onOpenProfile: (targetUid: string, fallback?: SocialProfile) => void;
  onClose: () => void;
}

export const CommunityFollowersModal: React.FC<CommunityFollowersModalProps> = ({
  open,
  targetProfile,
  initialTab = 'followers',
  myUid,
  myFollowingIds,
  myFollowerIds,
  allProfiles,
  verifiedBadges,
  preloadedGraph = null,
  followBusyUid,
  onToggleFollow,
  onMessage,
  onOpenProfile,
  onClose,
}) => {
  const [tab, setTab] = useState<ConnectionsModalTab>(initialTab);
  const [queryText, setQueryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [targetFollowingIds, setTargetFollowingIds] = useState<Set<string>>(() => new Set());
  const [targetFollowerIds, setTargetFollowerIds] = useState<Set<string>>(() => new Set());
  const [hydratedProfiles, setHydratedProfiles] = useState<SocialProfile[]>([]);

  const isMe = Boolean(targetProfile && targetProfile.uid === myUid);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setQueryText('');
  }, [open, initialTab, targetProfile?.uid]);

  useEffect(() => {
    if (!open || !targetProfile) return;
    let cancelled = false;

    const load = async () => {
      let nextFollowing: Set<string>;
      let nextFollowers: Set<string>;

      if (targetProfile.uid === myUid) {
        nextFollowing = new Set(myFollowingIds);
        nextFollowers = new Set(myFollowerIds);
      } else if (preloadedGraph) {
        nextFollowing = new Set(preloadedGraph.followingIds);
        nextFollowers = new Set(preloadedGraph.followerIds);
      } else {
        setLoading(true);
        const fetched = await fetchUserFollowGraph(targetProfile.uid);
        if (cancelled) return;
        nextFollowing = fetched.followingIds;
        nextFollowers = fetched.followerIds;
      }

      setTargetFollowingIds(nextFollowing);
      setTargetFollowerIds(nextFollowers);

      const knownUids = new Set(allProfiles.map((p) => p.uid));
      const missing = Array.from(new Set([...nextFollowing, ...nextFollowers])).filter(
        (uid) => uid && !knownUids.has(uid)
      );

      if (missing.length > 0) {
        setLoading(true);
        const extra = await fetchProfilesByIds(missing);
        if (!cancelled) {
          setHydratedProfiles(extra);
        }
      } else {
        setHydratedProfiles([]);
      }
      if (!cancelled) setLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, targetProfile, myUid, myFollowingIds, myFollowerIds, preloadedGraph, allProfiles]);

  const profileMap = useMemo(() => {
    const map = new Map<string, SocialProfile>();
    for (const p of allProfiles) map.set(p.uid, p);
    for (const p of hydratedProfiles) map.set(p.uid, p);
    return map;
  }, [allProfiles, hydratedProfiles]);

  const stats = useMemo(() => {
    if (!targetProfile) {
      return {
        friendsCount: 0,
        followersCount: 0,
        followingCount: 0,
        familiarFriendsCount: 0,
        familiarFriendIds: [] as string[],
      };
    }
    return computeProfileRelationshipStats({
      myUid,
      myFollowingIds,
      myFollowerIds,
      targetUid: targetProfile.uid,
      targetFollowingIds,
      targetFollowerIds,
    });
  }, [targetProfile, myUid, myFollowingIds, myFollowerIds, targetFollowingIds, targetFollowerIds]);

  const friendUidList = useMemo(() => {
    const list: string[] = [];
    targetFollowingIds.forEach((uid) => {
      if (uid !== targetProfile?.uid && targetFollowerIds.has(uid)) {
        list.push(uid);
      }
    });
    return list;
  }, [targetFollowingIds, targetFollowerIds, targetProfile?.uid]);

  const activeUidList = useMemo(() => {
    if (tab === 'friends') return friendUidList;
    if (tab === 'following') return Array.from(targetFollowingIds);
    if (tab === 'familiar') return stats.familiarFriendIds;
    return Array.from(targetFollowerIds);
  }, [tab, friendUidList, targetFollowingIds, targetFollowerIds, stats.familiarFriendIds]);

  const visibleMembers = useMemo(() => {
    const q = queryText.trim().toLowerCase().replace(/^@+/, '');
    const resolved = activeUidList.map((uid) => {
      return (
        profileMap.get(uid) || {
          uid,
          ownerId: uid,
          displayName: 'Community Member',
          username: '',
          createdAtMs: 0,
          updatedAtMs: 0,
        }
      );
    });
    resolved.sort((a, b) => a.displayName.localeCompare(b.displayName));
    if (!q) return resolved;
    return resolved.filter(
      (m) =>
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        (m.bio || '').toLowerCase().includes(q)
    );
  }, [activeUidList, profileMap, queryText]);

  if (!open || !targetProfile) return null;

  const tabs: Array<{ id: ConnectionsModalTab; label: string; count: number }> = [
    { id: 'followers', label: 'Followers', count: stats.followersCount },
    { id: 'friends', label: 'Friends', count: stats.friendsCount },
    { id: 'following', label: 'Following', count: stats.followingCount },
    ...(isMe
      ? []
      : [{ id: 'familiar' as const, label: 'Familiar', count: stats.familiarFriendsCount }]),
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${targetProfile.displayName}'s circle connections`}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg max-h-[85dvh] rounded-t-3xl sm:rounded-3xl bl-card shadow-2xl ring-1 ring-black/10 dark:ring-white/15 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              photoUrl={targetProfile.photoUrl}
              displayName={targetProfile.displayName}
              avatarPreset={targetProfile.avatarPreset}
              size="sm"
            />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-slate-50 flex items-center gap-1.5 min-w-0">
                <span className="truncate">
                  {isMe ? 'Your Circle' : `${targetProfile.displayName}'s Circle`}
                </span>
                {verifiedBadges?.has(targetProfile.uid) && (
                  <VerifiedBadge badge={verifiedBadges.get(targetProfile.uid)} size="xs" />
                )}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {formatCompactSocialCount(stats.followersCount)} followers ·{' '}
                {formatCompactSocialCount(stats.friendsCount)} friends ·{' '}
                {formatCompactSocialCount(stats.followingCount)} following
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connections"
            className="p-2 rounded-xl bl-card-inset text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Underline Tabs */}
        <div
          role="tablist"
          aria-label="Connection type"
          className="px-5 flex items-center gap-5 border-b border-slate-200/70 dark:border-white/10 overflow-x-auto shrink-0"
        >
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`relative py-3 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <span>{item.label}</span>
                <span className="ml-1.5 font-mono-num text-[11px] opacity-75">{item.count}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-rose-500 via-orange-500 to-amber-400"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Filter */}
        <div className="px-5 pt-3 pb-2 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={`Filter ${tab} by name or @handle…`}
              aria-label={`Filter ${tab}`}
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
          </div>
        </div>

        {/* List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-2 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-amber-500" />
              <p className="text-xs">Loading members…</p>
            </div>
          ) : visibleMembers.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/12 text-amber-600 dark:text-amber-300 mx-auto flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                No {tab} found
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {tab === 'followers'
                  ? 'People who follow this board will show up here.'
                  : tab === 'friends'
                    ? 'Mutual followers appear here as friends.'
                    : tab === 'familiar'
                      ? 'Friends you both share will appear here.'
                      : 'Boards followed will show up here.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200/70 dark:divide-white/8">
              {visibleMembers.map((member) => {
                const isSelf = member.uid === myUid;
                const relation = getFriendRelation(myFollowingIds, myFollowerIds, member.uid);
                const busy = followBusyUid === member.uid;
                return (
                  <li
                    key={member.uid}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProfile(member.uid, member);
                      }}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                    >
                      <UserAvatar
                        photoUrl={member.photoUrl}
                        displayName={member.displayName}
                        avatarPreset={member.avatarPreset}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1 min-w-0">
                          <span className="group-hover:underline truncate">{member.displayName}</span>
                          {verifiedBadges?.has(member.uid) && (
                            <VerifiedBadge badge={verifiedBadges.get(member.uid)} size="xs" />
                          )}
                          {isSelf && (
                            <span className="ml-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0">
                              (You)
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {member.username ? `@${member.username}` : 'Community member'}
                          {member.locationTag ? ` · ${member.locationTag}` : ''}
                        </p>
                      </div>
                    </button>

                    {!isSelf && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleFollow(member.uid)}
                          disabled={busy}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                            relation === 'friends' || relation === 'requested'
                              ? 'bl-card-inset text-slate-700 dark:text-slate-200'
                              : 'bl-accent-btn text-white'
                          }`}
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : relation === 'friends' ? (
                            <UserCheck className="w-3.5 h-3.5 text-emerald-500" />
                          ) : relation === 'requested' ? (
                            <Clock className="w-3.5 h-3.5 text-amber-500" />
                          ) : (
                            <UserPlus className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {relation === 'friends'
                              ? 'Friends'
                              : relation === 'requested'
                                ? 'Requested'
                                : relation === 'incoming'
                                  ? 'Accept'
                                  : 'Follow'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onMessage(member.uid, member);
                          }}
                          aria-label={`Message ${member.displayName}`}
                          className="p-2 rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
