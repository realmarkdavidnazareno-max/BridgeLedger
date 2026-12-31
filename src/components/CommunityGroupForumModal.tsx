import React, { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Search, Users, X } from 'lucide-react';
import type { SocialProfile, VerifiedBadge as VerifiedBadgeRecord } from '../types';
import { GROUP_FORUM_LIMITS, isMutualFriend } from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';

interface CommunityGroupForumModalProps {
  open: boolean;
  myUid: string;
  allProfiles: ReadonlyArray<SocialProfile>;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  followingIds: ReadonlySet<string>;
  followerIds: ReadonlySet<string>;
  onCreate: (input: { name: string; topic: string; memberIds: string[] }) => Promise<void>;
  onClose: () => void;
}

export const CommunityGroupForumModal: React.FC<CommunityGroupForumModalProps> = ({
  open,
  myUid,
  allProfiles,
  verifiedBadges,
  followingIds,
  followerIds,
  onCreate,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setTopic('');
    setSearch('');
    setSelectedIds(new Set());
    setSubmitting(false);
    setError(null);
  }, [open]);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allProfiles
      .filter((p) => p.uid !== myUid)
      .filter((p) => {
        if (!q) return true;
        return (
          p.displayName.toLowerCase().includes(q) ||
          p.username.toLowerCase().includes(q) ||
          (p.bio || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const af = isMutualFriend(followingIds, followerIds, a.uid) ? 1 : 0;
        const bf = isMutualFriend(followingIds, followerIds, b.uid) ? 1 : 0;
        if (af !== bf) return bf - af;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [allProfiles, myUid, search, followingIds, followerIds]);

  if (!open) return null;

  const maxOthers = GROUP_FORUM_LIMITS.maxMembers - 1;

  const toggleMember = (uid: string) => {
    setError(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(uid)) {
        next.delete(uid);
      } else {
        if (next.size >= maxOthers) {
          setError(`A Group Forum supports up to ${GROUP_FORUM_LIMITS.maxMembers} members.`);
          return prev;
        }
        next.add(uid);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Please enter a Group Forum name.');
      return;
    }
    if (selectedIds.size < 1) {
      setError('Pick at least 1 other member to create a Group Forum.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        name: cleanName,
        topic: topic.trim(),
        memberIds: Array.from(selectedIds),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create Group Forum.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Group Forum"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bl-card shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-slate-200/75 dark:border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 text-white flex items-center justify-center shadow-sm">
              <Users className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
                New Group Forum
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Multi-member discussion &amp; shared files
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Group Forum Name
              </span>
              <input
                type="text"
                required
                maxLength={GROUP_FORUM_LIMITS.nameMax}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Taipei ↔ Manila Savers"
                className="w-full px-3.5 py-2.5 text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Topic <span className="text-slate-400 font-normal">(optional)</span>
              </span>
              <input
                type="text"
                maxLength={GROUP_FORUM_LIMITS.topicMax}
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Remittance rates, trip planning, shared goals…"
                className="w-full px-3.5 py-2 text-xs sm:text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </label>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Add Members
                </span>
                <span className="text-[11px] font-medium text-orange-600 dark:text-amber-400 tabular-nums">
                  {selectedIds.size} selected
                </span>
              </div>

              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search friends or members…"
                  aria-label="Search members to invite"
                  className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>

              <ul className="max-h-52 overflow-y-auto divide-y divide-slate-200/60 dark:divide-white/8 rounded-2xl bl-card-inset">
                {candidates.length === 0 ? (
                  <li className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    No matching members available yet.
                  </li>
                ) : (
                  candidates.map((member) => {
                    const checked = selectedIds.has(member.uid);
                    const friend = isMutualFriend(followingIds, followerIds, member.uid);
                    return (
                      <li key={member.uid}>
                        <button
                          type="button"
                          onClick={() => toggleMember(member.uid)}
                          className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                            checked ? 'bg-orange-500/10' : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar
                              photoUrl={member.photoUrl}
                              displayName={member.displayName}
                              avatarPreset={member.avatarPreset}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                  {member.displayName}
                                </p>
                                {verifiedBadges?.has(member.uid) && (
                                  <VerifiedBadge badge={verifiedBadges.get(member.uid)} size="xs" />
                                )}
                                {friend && (
                                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                                    Friend
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {member.username ? `@${member.username}` : 'Member'}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                              checked
                                ? 'bg-orange-500 border-orange-500 text-white'
                                : 'border-slate-300 dark:border-white/25 bg-white/60 dark:bg-slate-900/60'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </span>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-rose-500">
                {error}
              </p>
            )}
          </div>

          <div className="px-5 py-3.5 border-t border-slate-200/75 dark:border-white/10 flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bl-card-inset text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim() || selectedIds.size < 1}
              className="bl-accent-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Create Group Forum</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
