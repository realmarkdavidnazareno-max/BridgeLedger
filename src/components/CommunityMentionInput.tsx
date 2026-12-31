import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AtSign } from 'lucide-react';
import type { SocialProfile, VerifiedBadge as VerifiedBadgeRecord } from '../types';
import {
  applyMentionSuggestion,
  filterMentionCandidates,
  formatSocialHandle,
  getActiveMentionQuery,
  isMutualFriend,
  type MentionQueryMatch,
} from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';

interface CommunityMentionInputProps {
  value: string;
  onChange: (next: string) => void;
  allProfiles: ReadonlyArray<SocialProfile>;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  myUid: string;
  followingIds?: ReadonlySet<string>;
  followerIds?: ReadonlySet<string>;
  multiline?: boolean;
  rows?: number;
  maxLength: number;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  inputRef?: React.RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
  onFocus?: () => void;
  onBlur?: () => void;
  dropdownPosition?: 'top' | 'bottom';
}

export const CommunityMentionInput: React.FC<CommunityMentionInputProps> = ({
  value,
  onChange,
  allProfiles,
  verifiedBadges,
  myUid,
  followingIds,
  followerIds,
  multiline = false,
  rows = 2,
  maxLength,
  placeholder,
  ariaLabel,
  className = '',
  inputRef: externalRef,
  onFocus,
  onBlur,
  dropdownPosition = 'bottom',
}) => {
  const internalRef = useRef<HTMLTextAreaElement | HTMLInputElement | null>(null);
  const elRef = externalRef || internalRef;
  const containerRef = useRef<HTMLDivElement>(null);
  const [cursorPos, setCursorPos] = useState<number>(value.length);
  const [dismissedAtStart, setDismissedAtStart] = useState<number | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(0);

  const mentionMatch: MentionQueryMatch | null = useMemo(() => {
    const match = getActiveMentionQuery(value, cursorPos);
    if (!match) return null;
    if (dismissedAtStart !== null && dismissedAtStart === match.start) return null;
    return match;
  }, [value, cursorPos, dismissedAtStart]);

  const candidates = useMemo(() => {
    if (!mentionMatch) return [];
    return filterMentionCandidates(
      allProfiles,
      mentionMatch.query,
      myUid,
      followingIds,
      followerIds,
      6
    );
  }, [mentionMatch, allProfiles, myUid, followingIds, followerIds]);

  useEffect(() => {
    setHighlightedIdx(0);
  }, [mentionMatch?.query, mentionMatch?.start]);

  useEffect(() => {
    if (!mentionMatch) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDismissedAtStart(mentionMatch.start);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [mentionMatch]);

  const pickCandidate = (profile: SocialProfile) => {
    if (!mentionMatch) return;
    const { nextText, nextCursor } = applyMentionSuggestion(
      value,
      mentionMatch,
      profile.username
    );
    const clamped = nextText.slice(0, maxLength);
    onChange(clamped);
    setDismissedAtStart(null);
    setCursorPos(Math.min(nextCursor, clamped.length));
    window.requestAnimationFrame(() => {
      const el = elRef.current;
      if (el) {
        el.focus();
        const safePos = Math.min(nextCursor, clamped.length);
        try {
          el.setSelectionRange(safePos, safePos);
        } catch {
          // Ignore selection errors on unsupported elements
        }
      }
    });
  };

  const syncCaret = (target: HTMLTextAreaElement | HTMLInputElement) => {
    const pos = target.selectionStart ?? target.value.length;
    setCursorPos(pos);
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const nextVal = e.target.value;
    const nextCaret = e.target.selectionStart ?? nextVal.length;
    setDismissedAtStart(null);
    setCursorPos(nextCaret);
    onChange(nextVal);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    if (!mentionMatch || candidates.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % candidates.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 + candidates.length) % candidates.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      const target = candidates[highlightedIdx] || candidates[0];
      if (target) pickCandidate(target);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setDismissedAtStart(mentionMatch.start);
    }
  };

  const showPopover = Boolean(mentionMatch && candidates.length > 0);

  return (
    <div ref={containerRef} className="relative w-full min-w-0">
      {multiline ? (
        <textarea
          ref={elRef as React.RefObject<HTMLTextAreaElement>}
          value={value}
          rows={rows}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-autocomplete={showPopover ? 'list' : undefined}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onClick={(e) => syncCaret(e.currentTarget)}
          onKeyUp={(e) => syncCaret(e.currentTarget)}
          onFocus={onFocus}
          onBlur={onBlur}
          className={className}
        />
      ) : (
        <input
          ref={elRef as React.RefObject<HTMLInputElement>}
          type="text"
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-autocomplete={showPopover ? 'list' : undefined}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onClick={(e) => syncCaret(e.currentTarget)}
          onKeyUp={(e) => syncCaret(e.currentTarget)}
          onFocus={onFocus}
          onBlur={onBlur}
          className={className}
        />
      )}

      {showPopover && (
        <div
          role="listbox"
          aria-label="Mention a friend"
          className={`absolute left-0 right-0 z-40 rounded-2xl bl-card shadow-2xl ring-1 ring-black/10 dark:ring-white/15 overflow-hidden ${
            dropdownPosition === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          <div className="px-3 py-1.5 border-b border-slate-200/70 dark:border-white/8 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <AtSign className="w-3 h-3 text-amber-500" />
            <span>Mention a member</span>
          </div>
          <ul className="max-h-52 overflow-y-auto divide-y divide-slate-200/50 dark:divide-white/5">
            {candidates.map((cand, idx) => {
              const handle = formatSocialHandle(cand.username);
              const isFriend = isMutualFriend(followingIds || new Set(), followerIds || new Set(), cand.uid);
              const selected = idx === highlightedIdx;
              return (
                <li key={cand.uid}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickCandidate(cand);
                    }}
                    className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-500/12 text-slate-900 dark:text-white'
                        : 'hover:bg-slate-100/80 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar
                        photoUrl={cand.photoUrl}
                        displayName={cand.displayName}
                        avatarPreset={cand.avatarPreset}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1 min-w-0">
                          <span className="truncate">{cand.displayName}</span>
                          {verifiedBadges?.has(cand.uid) && (
                            <VerifiedBadge badge={verifiedBadges.get(cand.uid)} size="xs" displayStyle="icon" />
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          @{handle}
                        </p>
                      </div>
                    </div>
                    {isFriend && (
                      <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                        Friend
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
