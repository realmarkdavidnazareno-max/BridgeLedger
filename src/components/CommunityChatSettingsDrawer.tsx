import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FileText,
  Flag,
  Ghost,
  Image as ImageIcon,
  Link2,
  Loader2,
  Palette,
  Pencil,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import type { ChatThemeId, SocialConversation, SocialMessage, VerifiedBadge as VerifiedBadgeRecord } from '../types';
import {
  CHAT_THEME_LIST,
  formatFileSize,
  formatRelativeSocialTime,
  getConversationGhostState,
  getConversationMyNickname,
  getOtherParticipant,
  partitionConversationArtifacts,
  sanitizeChatTheme,
  SOCIAL_LIMITS,
} from '../utils/social';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge } from './VerifiedBadge';
import { CommunityVideoPlayer } from './CommunityVideoPlayer';

type DrawerMediaTab = 'photos' | 'files' | 'links';

interface CommunityChatSettingsDrawerProps {
  open: boolean;
  conversation: SocialConversation;
  messages: ReadonlyArray<SocialMessage>;
  myUid: string;
  myDisplayName: string;
  verifiedBadges?: ReadonlyMap<string, VerifiedBadgeRecord>;
  onClose: () => void;
  onChangeTheme: (theme: ChatThemeId) => Promise<void>;
  onSaveNicknames: (nicknames: { nicknameA: string; nicknameB: string }) => Promise<void>;
  onToggleGhost: (nextGhost: boolean) => Promise<void>;
  onReportOther: () => void;
  onOpenOtherBoard: () => void;
  onPreviewPhoto: (url: string) => void;
  onJumpToMessage?: (messageId: string) => void;
}

export const CommunityChatSettingsDrawer: React.FC<CommunityChatSettingsDrawerProps> = ({
  open,
  conversation,
  messages,
  myUid,
  myDisplayName,
  verifiedBadges,
  onClose,
  onChangeTheme,
  onSaveNicknames,
  onToggleGhost,
  onReportOther,
  onOpenOtherBoard,
  onPreviewPhoto,
  onJumpToMessage,
}) => {
  const other = useMemo(
    () => getOtherParticipant(conversation, myUid),
    [conversation, myUid]
  );
  const myNickname = useMemo(
    () => getConversationMyNickname(conversation, myUid),
    [conversation, myUid]
  );
  const ghostState = useMemo(
    () => getConversationGhostState(conversation, myUid),
    [conversation, myUid]
  );
  const activeTheme = sanitizeChatTheme(conversation.chatTheme);
  const artifacts = useMemo(
    () => partitionConversationArtifacts(messages),
    [messages]
  );

  const [editingNames, setEditingNames] = useState(false);
  const [otherNickInput, setOtherNickInput] = useState(other.nickname);
  const [myNickInput, setMyNickInput] = useState(myNickname);
  const [savingNames, setSavingNames] = useState(false);
  const [savingThemeId, setSavingThemeId] = useState<ChatThemeId | null>(null);
  const [ghostBusy, setGhostBusy] = useState(false);
  const [mediaTab, setMediaTab] = useState<DrawerMediaTab>('photos');

  useEffect(() => {
    setOtherNickInput(other.nickname);
    setMyNickInput(myNickname);
    setEditingNames(false);
  }, [conversation.id, other.nickname, myNickname]);

  if (!open) return null;

  const iAmA = conversation.participantA === myUid;

  const handleSubmitNames = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingNames) return;
    setSavingNames(true);
    try {
      await onSaveNicknames({
        nicknameA: iAmA ? myNickInput : otherNickInput,
        nicknameB: iAmA ? otherNickInput : myNickInput,
      });
      setEditingNames(false);
    } finally {
      setSavingNames(false);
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

  const handleGhostClick = async () => {
    if (ghostBusy) return;
    setGhostBusy(true);
    try {
      await onToggleGhost(!ghostState.ghostedByMe);
    } finally {
      setGhostBusy(false);
    }
  };

  return (
    <aside
      aria-label="Conversation details and settings"
      className="absolute inset-0 md:static md:w-[320px] lg:w-[340px] z-20 flex flex-col h-full min-h-0 bg-[var(--bl-surface)] md:border-l border-slate-200/75 dark:border-white/10 overflow-hidden"
    >
      {/* Top Bar */}
      <div className="px-4 py-3 border-b border-slate-200/70 dark:border-white/8 flex items-center justify-between shrink-0">
        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Chat Info &amp; Settings
        </h4>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chat details"
          className="p-1.5 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-5">
        {/* Participant Summary */}
        <div className="flex flex-col items-center text-center gap-2 pb-3 border-b border-slate-200/60 dark:border-white/8">
          <UserAvatar
            photoUrl={other.photoUrl}
            displayName={other.displayName}
            avatarPreset={other.avatarPreset}
            size="lg"
          />
          <div className="min-w-0 max-w-full">
            <p className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center justify-center gap-1.5 min-w-0">
              <span className="truncate">{other.displayName}</span>
              {verifiedBadges?.has(other.uid) && (
                <VerifiedBadge badge={verifiedBadges.get(other.uid)} size="xs" />
              )}
            </p>
            {other.nickname && other.nickname !== other.originalName && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Profile name: {other.originalName}
              </p>
            )}
            {ghostState.isGhosted && (
              <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                <Ghost className="w-3 h-3" />
                {ghostState.ghostedByMe ? 'You ghosted this chat' : 'Ghosted'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenOtherBoard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-sky-600 dark:hover:text-sky-400 cursor-pointer"
          >
            <UserCircle2 className="w-3.5 h-3.5" />
            <span>View Board</span>
          </button>
        </div>

        {/* 1. Background Themes */}
        <section aria-labelledby="chat-theme-heading" className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Palette className="w-4 h-4 text-sky-500 shrink-0" />
            <h5
              id="chat-theme-heading"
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

        {/* 2. Change Names (Nicknames) */}
        <section aria-labelledby="chat-nicknames-heading" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Pencil className="w-4 h-4 text-amber-500 shrink-0" />
              <h5
                id="chat-nicknames-heading"
                className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
              >
                Change Names
              </h5>
            </div>
            {!editingNames && (
              <button
                type="button"
                onClick={() => setEditingNames(true)}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Edit
              </button>
            )}
          </div>

          {!editingNames ? (
            <div className="rounded-2xl bl-card-inset p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  {other.originalName}
                </span>
                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {other.nickname || 'Default name'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 truncate">
                  You ({myDisplayName})
                </span>
                <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {myNickname || 'Default name'}
                </span>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmitNames(e)} className="rounded-2xl bl-card-inset p-3 space-y-2.5">
              <div>
                <label
                  htmlFor="chat-other-nickname"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Nickname for {other.originalName}
                </label>
                <input
                  id="chat-other-nickname"
                  type="text"
                  value={otherNickInput}
                  onChange={(e) => setOtherNickInput(e.target.value)}
                  maxLength={SOCIAL_LIMITS.displayNameMax}
                  placeholder={other.originalName}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label
                  htmlFor="chat-my-nickname"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                >
                  Your nickname
                </label>
                <input
                  id="chat-my-nickname"
                  type="text"
                  value={myNickInput}
                  onChange={(e) => setMyNickInput(e.target.value)}
                  maxLength={SOCIAL_LIMITS.displayNameMax}
                  placeholder={myDisplayName}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setOtherNickInput(other.nickname);
                    setMyNickInput(myNickname);
                    setEditingNames(false);
                  }}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNames}
                  className="bl-accent-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {savingNames && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>Save names</span>
                </button>
              </div>
            </form>
          )}
        </section>

        {/* 3. View Photos, Files & Links */}
        <section aria-labelledby="chat-media-heading" className="space-y-2.5">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-emerald-500 shrink-0" />
            <h5
              id="chat-media-heading"
              className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Shared Photos, Files &amp; Links
            </h5>
          </div>

          <div
            role="tablist"
            aria-label="Shared conversation items"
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

          {mediaTab === 'photos' && (
            artifacts.photosAndVideos.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4 rounded-xl bl-card-inset">
                No photos or videos shared yet.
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
                        alt="Shared chat media"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div
                      key={item.id}
                      className="col-span-3 rounded-xl overflow-hidden bg-black"
                    >
                      <CommunityVideoPlayer
                        src={item.mediaUrl}
                        compact
                        className="w-full max-h-40 object-contain"
                      />
                    </div>
                  )
                )}
              </div>
            )
          )}

          {mediaTab === 'files' && (
            artifacts.files.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4 rounded-xl bl-card-inset">
                No files shared yet. Use the paperclip button in chat to send documents.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {artifacts.files.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bl-card-inset"
                  >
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
                      className="p-1.5 rounded-lg text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-500/10 shrink-0"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  </li>
                ))}
              </ul>
            )
          )}

          {mediaTab === 'links' && (
            artifacts.links.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-4 rounded-xl bl-card-inset">
                No links shared in messages yet.
              </p>
            ) : (
              <ul className="space-y-1.5">
                {artifacts.links.map((link) => (
                  <li
                    key={link.id}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bl-card-inset"
                  >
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
                        title="Jump to message"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )
          )}
        </section>

        {/* 4. Privacy & Support (with Ghost & Report) */}
        <section aria-labelledby="chat-privacy-heading" className="space-y-2.5 pt-1">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-rose-500 shrink-0" />
            <h5
              id="chat-privacy-heading"
              className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Privacy &amp; Support
            </h5>
          </div>

          <div className="rounded-2xl bl-card-inset p-3 space-y-2.5">
            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
              Only you and {other.displayName} can access messages, photos, files, and themes in
              this 1:1 thread. Your personal BudgetLedger accounts, balances, email, and phone
              number are never shared here.
            </p>

            <button
              type="button"
              onClick={() => void handleGhostClick()}
              disabled={ghostBusy}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                ghostState.ghostedByMe
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-amber-500/12 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                {ghostBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Ghost className="w-4 h-4" />
                )}
                <span>
                  {ghostState.ghostedByMe
                    ? `Unghost ${other.displayName}`
                    : `Ghost ${other.displayName}`}
                </span>
              </span>
              <span className="text-[10px] opacity-80">
                {ghostState.ghostedByMe ? 'Restore chat' : 'Mute & pause'}
              </span>
            </button>

            <button
              type="button"
              onClick={onReportOther}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/18 transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Flag className="w-4 h-4" />
                <span>Report {other.displayName}</span>
              </span>
              <span className="text-[10px] opacity-80">Safety review</span>
            </button>
          </div>
        </section>
      </div>
    </aside>
  );
};
