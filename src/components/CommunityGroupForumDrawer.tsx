import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  LogOut,
  Palette,
  Pencil,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ChatThemeId, GroupForum, GroupForumMessage, SocialProfile, VerifiedBadge as VerifiedBadgeRecord } from '../types';
import {
  CHAT_THEME_LIST,
  formatFileSize,
  formatRelativeSocialTime,
  GROUP_FORUM_LIMITS,
  partitionConversationArtifacts,
  sanitizeChatTheme,
} from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';
import { CommunityVideoPlayer } from './CommunityVideoPlayer';

type DrawerMediaTab = 'photos' | 'files' | 'links';

interface CommunityGroupForumDrawerProps {
  open: boolean;
  forum: GroupForum;
  messages: ReadonlyArray<GroupForumMessage>;
  allProfiles: ReadonlyArray<SocialProfile>;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  myUid: string;
  onClose: () => void;
  onChangeTheme: (theme: ChatThemeId) => Promise<void>;
  onUpdateDetails: (patch: { name: string; topic: string }) => Promise<void>;
  onUpdateMembers: (nextMemberIds: string[]) => Promise<void>;
  onLeaveForum: () => Promise<void>;
  onDeleteForum: () => Promise<void>;
  onOpenMemberBoard: (uid: string, fallback?: SocialProfile) => void;
  onPreviewPhoto: (url: string) => void;
  onJumpToMessage?: (messageId: string) => void;
}

export const CommunityGroupForumDrawer: React.FC<CommunityGroupForumDrawerProps> = ({
  open,
  forum,
  messages,
  allProfiles,
  verifiedBadges,
  myUid,
  onClose,
  onChangeTheme,
  onUpdateDetails,
  onUpdateMembers,
  onLeaveForum,
  onDeleteForum,
  onOpenMemberBoard,
  onPreviewPhoto,
  onJumpToMessage,
}) => {
  const isOwner = forum.ownerId === myUid;
  const activeTheme = sanitizeChatTheme(forum.chatTheme);
  const artifacts = useMemo(() => partitionConversationArtifacts(messages), [messages]);
  const profileByUid = useMemo(() => new Map(allProfiles.map((p) => [p.uid, p])), [allProfiles]);

  const [editingDetails, setEditingDetails] = useState(false);
  const [nameInput, setNameInput] = useState(forum.name);
  const [topicInput, setTopicInput] = useState(forum.topic || '');
  const [savingDetails, setSavingDetails] = useState(false);
  const [savingThemeId, setSavingThemeId] = useState<ChatThemeId | null>(null);
  const [addingMemberOpen, setAddingMemberOpen] = useState(false);
  const [memberBusy, setMemberBusy] = useState(false);
  const [mediaTab, setMediaTab] = useState<DrawerMediaTab>('photos');

  useEffect(() => {
    setNameInput(forum.name);
    setTopicInput(forum.topic || '');
    setEditingDetails(false);
    setAddingMemberOpen(false);
  }, [forum.id, forum.name, forum.topic]);

  if (!open) return null;

  const memberProfiles = forum.memberIds.map((uid) => {
    const found = profileByUid.get(uid);
    return (
      found || {
        uid,
        ownerId: uid,
        displayName: uid === myUid ? 'You' : 'Member',
        username: '',
        createdAtMs: forum.createdAtMs,
        updatedAtMs: forum.updatedAtMs,
      }
    );
  });

  const nonMembers = allProfiles.filter(
    (p) => p.uid !== myUid && !forum.memberIds.includes(p.uid)
  );

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingDetails || !nameInput.trim()) return;
    setSavingDetails(true);
    try {
      await onUpdateDetails({ name: nameInput.trim(), topic: topicInput.trim() });
      setEditingDetails(false);
    } finally {
      setSavingDetails(false);
    }
  };

  const handlePickTheme = async (themeId: ChatThemeId) => {
    if (savingThemeId || themeId === activeTheme) return;
    setSavingThemeId(themeId);
    try {
      await onChangeTheme(themeId);
    } finally {
      setSavingThemeId(null);
    }
  };

  const handleAddMember = async (uid: string) => {
    if (memberBusy || forum.memberIds.length >= GROUP_FORUM_LIMITS.maxMembers) return;
    setMemberBusy(true);
    try {
      await onUpdateMembers([...forum.memberIds, uid]);
    } finally {
      setMemberBusy(false);
    }
  };

  const handleRemoveMember = async (uid: string) => {
    if (memberBusy || uid === forum.ownerId) return;
    setMemberBusy(true);
    try {
      await onUpdateMembers(forum.memberIds.filter((id) => id !== uid));
    } finally {
      setMemberBusy(false);
    }
  };

  return (
    <aside
      aria-label="Group Forum details and settings"
      className="absolute inset-0 md:static md:w-[320px] lg:w-[340px] z-20 flex flex-col h-full min-h-0 bg-[var(--bl-surface)] md:border-l border-slate-200/75 dark:border-white/10 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/8 flex items-center justify-between shrink-0">
        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Group Forum Info
        </h4>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Group Forum details"
          className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-5">
        {/* Summary */}
        <div className="flex flex-col items-center text-center gap-2 pb-3 border-b border-slate-200/60 dark:border-white/8">
          <span className="w-14 h-14 rounded-2xl bg-gradient-to-br from-rose-500 via-orange-500 to-amber-400 text-white flex items-center justify-center shadow-md">
            <Users className="w-7 h-7" />
          </span>
          <div className="min-w-0 max-w-full">
            <p className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {forum.name}
            </p>
            {forum.topic && (
              <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                {forum.topic}
              </p>
            )}
            <p className="text-[11px] font-semibold text-orange-600 dark:text-amber-400 mt-1">
              Group Forum · {forum.memberIds.length} members
            </p>
          </div>
          {isOwner && !editingDetails && (
            <button
              type="button"
              onClick={() => setEditingDetails(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-orange-600 dark:hover:text-amber-400 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Edit Forum Name</span>
            </button>
          )}
        </div>

        {isOwner && editingDetails && (
          <form onSubmit={(e) => void handleSaveDetails(e)} className="rounded-2xl bl-card-inset p-3 space-y-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Group Forum Name
              </span>
              <input
                type="text"
                required
                maxLength={GROUP_FORUM_LIMITS.nameMax}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Topic
              </span>
              <input
                type="text"
                maxLength={GROUP_FORUM_LIMITS.topicMax}
                value={topicInput}
                onChange={(e) => setTopicInput(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingDetails(false)}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingDetails || !nameInput.trim()}
                className="bl-accent-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {savingDetails && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>Save</span>
              </button>
            </div>
          </form>
        )}

        {/* Background Theme */}
        <section aria-labelledby="forum-theme-heading" className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-sky-500 shrink-0" />
            <h5
              id="forum-theme-heading"
              className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Background Theme
            </h5>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {CHAT_THEME_LIST.map((theme) => {
              const selected = activeTheme === theme.id;
              const loading = savingThemeId === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => void handlePickTheme(theme.id)}
                  disabled={savingThemeId !== null}
                  aria-pressed={selected}
                  className={`flex flex-col items-center gap-1.5 p-2 rounded-xl border text-center transition-all cursor-pointer disabled:opacity-60 ${
                    selected
                      ? 'border-sky-500 bg-sky-500/10 ring-1 ring-sky-500/40'
                      : 'border-slate-200/70 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full bg-gradient-to-br ${theme.swatchClass} ring-1 ring-black/10 dark:ring-white/20 flex items-center justify-center`}
                  >
                    {loading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-white drop-shadow" />
                    ) : selected ? (
                      <Check
                        className={`w-3.5 h-3.5 ${
                          theme.id === 'default' ? 'text-slate-800' : 'text-white drop-shadow'
                        }`}
                      />
                    ) : null}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 leading-tight truncate max-w-full">
                    {theme.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Members */}
        <section aria-labelledby="forum-members-heading" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-orange-500 shrink-0" />
              <h5
                id="forum-members-heading"
                className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
              >
                Members ({forum.memberIds.length})
              </h5>
            </div>
            {isOwner && nonMembers.length > 0 && forum.memberIds.length < GROUP_FORUM_LIMITS.maxMembers && (
              <button
                type="button"
                onClick={() => setAddingMemberOpen((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{addingMemberOpen ? 'Done' : 'Add'}</span>
              </button>
            )}
          </div>

          {isOwner && addingMemberOpen && nonMembers.length > 0 && (
            <div className="rounded-2xl bl-card-inset p-2 space-y-1 max-h-40 overflow-y-auto">
              {nonMembers.map((candidate) => (
                <button
                  key={candidate.uid}
                  type="button"
                  disabled={memberBusy}
                  onClick={() => void handleAddMember(candidate.uid)}
                  className="w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <UserAvatar
                      photoUrl={candidate.photoUrl}
                      displayName={candidate.displayName}
                      avatarPreset={candidate.avatarPreset}
                      size="xs"
                    />
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1 min-w-0">
                      <span className="truncate">{candidate.displayName}</span>
                      {verifiedBadges?.has(candidate.uid) && (
                        <VerifiedBadge badge={verifiedBadges.get(candidate.uid)} size="xs" />
                      )}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-orange-600 dark:text-amber-400 shrink-0">
                    + Add
                  </span>
                </button>
              ))}
            </div>
          )}

          <ul className="space-y-1.5">
            {memberProfiles.map((member) => {
              const memberIsOwner = member.uid === forum.ownerId;
              return (
                <li
                  key={member.uid}
                  className="flex items-center justify-between gap-2 p-2 rounded-xl bl-card-inset"
                >
                  <button
                    type="button"
                    onClick={() => onOpenMemberBoard(member.uid, member)}
                    className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                  >
                    <UserAvatar
                      photoUrl={member.photoUrl}
                      displayName={member.displayName}
                      avatarPreset={member.avatarPreset}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1 min-w-0">
                        <span className="truncate">
                          {member.uid === myUid ? `${member.displayName} (You)` : member.displayName}
                        </span>
                        {verifiedBadges?.has(member.uid) && (
                          <VerifiedBadge badge={verifiedBadges.get(member.uid)} size="xs" />
                        )}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {memberIsOwner ? 'Forum Owner' : member.username ? `@${member.username}` : 'Member'}
                      </p>
                    </div>
                  </button>

                  {isOwner && !memberIsOwner && forum.memberIds.length > GROUP_FORUM_LIMITS.minMembers && (
                    <button
                      type="button"
                      disabled={memberBusy}
                      onClick={() => void handleRemoveMember(member.uid)}
                      aria-label={`Remove ${member.displayName}`}
                      className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 px-2 py-1 cursor-pointer shrink-0"
                    >
                      Remove
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Shared Photos, Files & Links */}
        <section aria-labelledby="forum-media-heading" className="space-y-2.5">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-emerald-500 shrink-0" />
            <h5
              id="forum-media-heading"
              className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Shared Photos, Files &amp; Links
            </h5>
          </div>

          <div
            role="tablist"
            aria-label="Shared Group Forum items"
            className="grid grid-cols-3 gap-1 p-1 rounded-xl bl-card-inset"
          >
            {(
              [
                { id: 'photos', label: 'Photos', count: artifacts.photosAndVideos.length },
                { id: 'files', label: 'Files', count: artifacts.files.length },
                { id: 'links', label: 'Links', count: artifacts.links.length },
              ] as const
            ).map((tab) => {
              const active = mediaTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMediaTab(tab.id)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          {mediaTab === 'photos' &&
            (artifacts.photosAndVideos.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4 rounded-xl bl-card-inset">
                No photos or videos shared in this Group Forum yet.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {artifacts.photosAndVideos.map((item) =>
                  item.mediaType === 'image' ? (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onPreviewPhoto(item.mediaUrl)}
                      aria-label="View shared photo"
                      className="aspect-square rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      <img
                        src={item.mediaUrl}
                        alt="Shared Group Forum media"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div key={item.id} className="col-span-3 rounded-xl overflow-hidden bg-black">
                      <CommunityVideoPlayer
                        src={item.mediaUrl}
                        compact
                        className="w-full max-h-40 object-contain"
                      />
                    </div>
                  )
                )}
              </div>
            ))}

          {mediaTab === 'files' &&
            (artifacts.files.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4 rounded-xl bl-card-inset">
                No files shared yet.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {artifacts.files.map((item) => (
                  <li key={item.id} className="flex items-center gap-2.5 p-2.5 rounded-xl bl-card-inset">
                    <span className="w-8 h-8 rounded-lg bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.fileName || 'Shared document'}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400">
                        {typeof item.fileSize === 'number' ? `${formatFileSize(item.fileSize)} · ` : ''}
                        {formatRelativeSocialTime(item.createdAtMs)}
                      </p>
                    </div>
                    <a
                      href={item.mediaUrl}
                      download={item.fileName || true}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Download ${item.fileName || 'file'}`}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 shrink-0"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </li>
                ))}
              </ul>
            ))}

          {mediaTab === 'links' &&
            (artifacts.links.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4 rounded-xl bl-card-inset">
                No links shared yet.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {artifacts.links.map((link) => (
                  <li key={link.id} className="flex items-center gap-2.5 p-2.5 rounded-xl bl-card-inset">
                    <span className="w-8 h-8 rounded-lg bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
                      <Link2 className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline truncate block"
                      >
                        {link.host}
                      </a>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {link.url}
                      </p>
                    </div>
                    {onJumpToMessage && (
                      <button
                        type="button"
                        onClick={() => onJumpToMessage(link.messageId)}
                        aria-label="Jump to message with link"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ))}
        </section>

        {/* Privacy & Support / Leave / Delete */}
        <section className="space-y-2.5 pt-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-rose-500 shrink-0" />
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Privacy &amp; Support
            </h5>
          </div>
          <div className="rounded-2xl bl-card-inset p-3 space-y-2.5">
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              Only invited members of this Group Forum can read or post messages. Personal balances, emails, and private ledgers remain hidden.
            </p>
            {isOwner ? (
              <button
                type="button"
                disabled={memberBusy}
                onClick={() => void onDeleteForum()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
                <span>Delete Group Forum</span>
              </button>
            ) : (
              forum.memberIds.length > GROUP_FORUM_LIMITS.minMembers && (
                <button
                  type="button"
                  disabled={memberBusy}
                  onClick={() => void onLeaveForum()}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Leave Group Forum</span>
                </button>
              )
            )}
          </div>
        </section>
      </div>
    </aside>
  );
};
