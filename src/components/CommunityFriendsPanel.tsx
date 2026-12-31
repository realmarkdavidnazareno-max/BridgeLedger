import React from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  Search,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { SocialLocationTag, SocialProfile, VerifiedBadge as VerifiedBadgeRecord } from '../types';
import {
  formatCompactSocialCount,
  getFriendRelation,
  SOCIAL_LIMITS,
} from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';
import type { ConnectionsModalTab } from './CommunityFollowersModal';
import type { SocialReportTarget } from './CommunityReportModal';

export type PeopleFilter = 'discover' | 'requests' | 'friends' | 'following' | 'followers';

interface CommunityFriendsPanelProps {
  myProfile: SocialProfile;
  followerIds: Set<string>;
  followingIds: Set<string>;
  friendCount: number;
  incomingRequests: SocialProfile[];
  incomingRequestCount: number;
  visibleProfiles: SocialProfile[];
  profileSocialCounts: Record<string, { followersCount: number; followingCount: number }>;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  followBusyUid: string | null;
  profileEditorOpen: boolean;
  setProfileEditorOpen: React.Dispatch<React.SetStateAction<boolean>>;
  editName: string;
  setEditName: (value: string) => void;
  editUsername: string;
  setEditUsername: (value: string) => void;
  editBio: string;
  setEditBio: (value: string) => void;
  editLocation: SocialLocationTag;
  setEditLocation: (value: SocialLocationTag) => void;
  savingProfile: boolean;
  onSavePublicProfile: (e: React.FormEvent) => void;
  peopleQuery: string;
  setPeopleQuery: (value: string) => void;
  peopleFilter: PeopleFilter;
  setPeopleFilter: (filter: PeopleFilter) => void;
  onOpenProfile: (uid: string, fallback?: SocialProfile) => void;
  onToggleFollow: (uid: string) => void;
  onDeclineRequest: (uid: string) => void;
  onOpenMessage: (uid: string, fallback?: SocialProfile) => void;
  onOpenConnectionsModal: (modal: { profile: SocialProfile; tab: ConnectionsModalTab }) => void;
  onReportTarget: (target: SocialReportTarget) => void;
}

export const CommunityFriendsPanel: React.FC<CommunityFriendsPanelProps> = ({
  myProfile,
  followerIds,
  followingIds,
  friendCount,
  incomingRequests,
  incomingRequestCount,
  visibleProfiles,
  profileSocialCounts,
  verifiedBadges,
  followBusyUid,
  profileEditorOpen,
  setProfileEditorOpen,
  editName,
  setEditName,
  editUsername,
  setEditUsername,
  editBio,
  setEditBio,
  editLocation,
  setEditLocation,
  savingProfile,
  onSavePublicProfile,
  peopleQuery,
  setPeopleQuery,
  peopleFilter,
  setPeopleFilter,
  onOpenProfile,
  onToggleFollow,
  onDeclineRequest,
  onOpenConnectionsModal,
}) => {
  return (
    <div className="w-full max-w-6xl mx-auto space-y-3.5 sm:space-y-4">
      {/* Compact Self-Profile Summary Strip */}
      <div className="bl-card rounded-2xl px-3.5 py-3 sm:px-4 sm:py-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              photoUrl={myProfile.photoUrl}
              displayName={myProfile.displayName}
              avatarPreset={myProfile.avatarPreset}
              size="md"
              className="!rounded-full shrink-0"
            />
            <div className="min-w-0">
              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-50 leading-tight flex items-center gap-1.5 min-w-0">
                <span className="truncate">{myProfile.displayName}</span>
                {verifiedBadges?.has(myProfile.uid) && (
                  <VerifiedBadge badge={verifiedBadges.get(myProfile.uid)} size="xs" />
                )}
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {myProfile.username ? `@${myProfile.username}` : 'Set a handle'}
                {myProfile.locationTag ? ` · ${myProfile.locationTag}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setProfileEditorOpen((prev) => !prev)}
            aria-expanded={profileEditorOpen}
            className="inline-flex items-center gap-1 h-8 px-2.5 sm:px-3 rounded-lg bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
          >
            <span>Edit</span>
            {profileEditorOpen ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className="mt-2.5 pt-2 border-t border-slate-200/70 dark:border-white/8 flex items-center justify-between sm:justify-start gap-4 sm:gap-6 text-[11px] sm:text-xs">
          <button
            type="button"
            onClick={() => onOpenConnectionsModal({ profile: myProfile, tab: 'followers' })}
            className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer whitespace-nowrap"
          >
            <span className="font-mono-num">{formatCompactSocialCount(followerIds.size)}</span>
            <span>Followers</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenConnectionsModal({ profile: myProfile, tab: 'friends' })}
            className="inline-flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-200 hover:underline cursor-pointer whitespace-nowrap"
          >
            <span className="font-mono-num">{formatCompactSocialCount(friendCount)}</span>
            <span>Friends</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenConnectionsModal({ profile: myProfile, tab: 'following' })}
            className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer whitespace-nowrap"
          >
            <span className="font-mono-num">{formatCompactSocialCount(followingIds.size)}</span>
            <span>Following</span>
          </button>
        </div>

        {myProfile.bio && (
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-1">
            {myProfile.bio}
          </p>
        )}

        {profileEditorOpen && (
          <form
            onSubmit={onSavePublicProfile}
            className="mt-3.5 pt-3.5 border-t border-slate-200/70 dark:border-white/8 grid sm:grid-cols-2 gap-3"
          >
            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Display Name
              </span>
              <input
                type="text"
                required
                maxLength={SOCIAL_LIMITS.displayNameMax}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Username
              </span>
              <input
                type="text"
                maxLength={SOCIAL_LIMITS.usernameMax}
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                placeholder="your.handle"
                className="w-full px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Bio (public only — never share passwords or bank info)
              </span>
              <textarea
                rows={2}
                maxLength={SOCIAL_LIMITS.bioMax}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                placeholder="Say hi to friends across Taiwan & Philippines…"
                className="w-full px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 resize-none focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </label>

            <label className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Region
              </span>
              <select
                value={editLocation}
                onChange={(e) => setEditLocation(e.target.value as SocialLocationTag)}
                className="w-full px-3 py-2 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="">Not specified</option>
                <option value="TW">Taiwan (TW)</option>
                <option value="PH">Philippines (PH)</option>
                <option value="TW-PH">Taiwan ↔ Philippines</option>
              </select>
            </label>

            <div className="flex items-end justify-end gap-2">
              <button
                type="button"
                onClick={() => setProfileEditorOpen(false)}
                className="px-3.5 py-2 rounded-xl bl-card-inset text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="bl-accent-btn px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingProfile ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Incoming Friend Requests Banner */}
      {incomingRequests.length > 0 && (
        <section className="bl-card rounded-2xl p-3.5 sm:p-4 space-y-2.5 ring-1 ring-amber-500/30">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-50">
              Friend requests ({incomingRequests.length})
            </h3>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Accept to connect
            </span>
          </div>
          <ul className="divide-y divide-slate-200/70 dark:divide-white/8">
            {incomingRequests.map((reqProfile) => {
              const busy = followBusyUid === reqProfile.uid;
              return (
                <li
                  key={reqProfile.uid}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onOpenProfile(reqProfile.uid, reqProfile)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <UserAvatar
                      photoUrl={reqProfile.photoUrl}
                      displayName={reqProfile.displayName}
                      avatarPreset={reqProfile.avatarPreset}
                      size="sm"
                      className="!rounded-full"
                    />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1 min-w-0">
                        <span className="truncate">{reqProfile.displayName}</span>
                        {verifiedBadges?.has(reqProfile.uid) && (
                          <VerifiedBadge badge={verifiedBadges.get(reqProfile.uid)} size="xs" />
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {reqProfile.username ? `@${reqProfile.username}` : 'Friend request'}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onToggleFollow(reqProfile.uid)}
                      disabled={busy}
                      className="bl-accent-btn inline-flex items-center gap-1 h-8 px-3 rounded-lg text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Check className="w-3 h-3" />
                      )}
                      <span>Accept</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeclineRequest(reqProfile.uid)}
                      disabled={busy}
                      className="inline-flex items-center h-8 px-2.5 rounded-lg bl-card-inset text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer disabled:opacity-50"
                    >
                      <span>Decline</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Search & Non-Clipping 5-Tab Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <input
            type="search"
            value={peopleQuery}
            onChange={(e) => setPeopleQuery(e.target.value)}
            placeholder="Search people by name or @handle…"
            aria-label="Search people"
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl bl-card text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <div
          role="tablist"
          aria-label="Directory filters"
          className="grid grid-cols-5 sm:inline-flex items-center gap-0.5 p-1 rounded-xl bl-card-inset w-full lg:w-auto"
        >
          {(
            [
              { id: 'discover', label: 'Discover', badge: 0 },
              { id: 'requests', label: 'Requests', badge: incomingRequestCount },
              { id: 'friends', label: 'Friends', badge: 0 },
              { id: 'following', label: 'Following', badge: 0 },
              { id: 'followers', label: 'Followers', badge: 0 },
            ] as const
          ).map(({ id, label, badge }) => {
            const active = peopleFilter === id;
            return (
              <button
                key={id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setPeopleFilter(id)}
                className={`h-8 px-1 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap text-center cursor-pointer flex items-center justify-center gap-1 ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-sky-600 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span>{label}</span>
                {badge > 0 && (
                  <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sleek Compact People Directory Grid */}
      {visibleProfiles.length === 0 ? (
        <div className="bl-card rounded-2xl p-8 text-center space-y-1.5">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            No matching members found
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Invite friends to sign in with Google and join your BudgetLedger Community.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {visibleProfiles.map((member) => {
            const relation = getFriendRelation(followingIds, followerIds, member.uid);
            const busy = followBusyUid === member.uid;
            const counts = profileSocialCounts[member.uid];
            const followersN = counts?.followersCount ?? (followingIds.has(member.uid) ? 1 : 0);
            return (
              <div
                key={member.uid}
                data-testid={`member-card-${member.uid}`}
                className="bl-card rounded-xl px-3 py-2.5 flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(member.uid, member)}
                    aria-label={`Open ${member.displayName}'s profile`}
                    className="shrink-0 rounded-full cursor-pointer"
                  >
                    <UserAvatar
                      photoUrl={member.photoUrl}
                      displayName={member.displayName}
                      avatarPreset={member.avatarPreset}
                      size="sm"
                      className="!rounded-full"
                    />
                  </button>

                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onOpenProfile(member.uid, member)}
                      className="flex items-center gap-1 max-w-full text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 hover:underline text-left cursor-pointer"
                    >
                      <span className="truncate">{member.displayName}</span>
                      {verifiedBadges?.has(member.uid) && (
                        <VerifiedBadge badge={verifiedBadges.get(member.uid)} size="xs" />
                      )}
                    </button>
                    <button
                      type="button"
                      data-testid={`member-stats-${member.uid}`}
                      onClick={() => onOpenConnectionsModal({ profile: member, tab: 'followers' })}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                    >
                      <span className="font-mono-num">
                        {formatCompactSocialCount(followersN)}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 font-normal">
                        followers
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleFollow(member.uid)}
                    disabled={busy}
                    className={`inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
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

                  {relation === 'incoming' && (
                    <button
                      type="button"
                      onClick={() => onDeclineRequest(member.uid)}
                      disabled={busy}
                      aria-label={`Decline friend request from ${member.displayName}`}
                      className="w-8 h-8 rounded-lg bl-card-inset text-slate-500 hover:text-rose-500 flex items-center justify-center cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
