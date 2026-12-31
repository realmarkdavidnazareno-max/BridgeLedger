import React, { useEffect, useMemo, useState } from 'react';
import {
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Loader2,
  Megaphone,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  Video,
  X,
} from 'lucide-react';
import type { AdminPromoItem, AdminPromoKind, AdminPromoPlacement, SocialPost } from '../types';
import {
  deleteAdminPromoItem,
  saveAdminPromoItem,
  toggleAdminPromoActive,
} from '../lib/adminStore';
import { uploadVideoToFirebaseStorage } from '../lib/storageUpload';
import { formatRelativeSocialTime, getYouTubeEmbedUrl } from '../utils/social';

interface AdminPromoManagerProps {
  items: AdminPromoItem[];
  adminUid: string;
  communityVideos?: SocialPost[];
  lockedKind?: AdminPromoKind;
  onToast: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

interface ActiveVideoModal {
  title: string;
  subtitle?: string;
  videoUrl: string;
  posterUrl?: string;
}

const ACCENT_OPTIONS = ['#10B981', '#0284C7', '#F59E0B', '#EC4899', '#8B5CF6', '#F43F5E'] as const;

export const AdminPromoManager: React.FC<AdminPromoManagerProps> = ({
  items,
  adminUid,
  communityVideos = [],
  lockedKind,
  onToast,
}) => {
  const [subKind, setSubKind] = useState<AdminPromoKind>(lockedKind ?? 'video_showcase');
  const [editing, setEditing] = useState<AdminPromoItem | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playingVideo, setPlayingVideo] = useState<ActiveVideoModal | null>(null);
  const [query, setQuery] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  useEffect(() => {
    if (lockedKind) {
      setSubKind(lockedKind);
      setComposerOpen(false);
      setEditing(null);
      setQuery('');
    }
  }, [lockedKind]);

  const effectiveKind = lockedKind ?? subKind;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sponsorLabel, setSponsorLabel] = useState('');
  const [mediaUrl, setMediaUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [durationLabel, setDurationLabel] = useState('');
  const [accentColor, setAccentColor] = useState('#0284C7');
  const [placement, setPlacement] = useState<AdminPromoPlacement>('community');
  const [active, setActive] = useState(true);
  const [sortOrder, setSortOrder] = useState(0);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (item.kind !== effectiveKind) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.sponsorLabel || '').toLowerCase().includes(q)
      );
    });
  }, [items, effectiveKind, query]);

  const adCount = useMemo(() => items.filter((i) => i.kind === 'ad').length, [items]);
  const videoCount = useMemo(
    () => items.filter((i) => i.kind === 'video_showcase').length,
    [items]
  );

  const openCreate = (kind: AdminPromoKind, prefill?: Partial<SocialPost>) => {
    setSubKind(kind);
    setEditing(null);
    setTitle(prefill?.caption ? prefill.caption.slice(0, 80) : '');
    setDescription(
      prefill ? `Saved from Community (${prefill.authorName || 'member'})` : ''
    );
    setSponsorLabel(kind === 'ad' ? 'Sponsored' : prefill ? 'Community Clip' : 'Showcase');
    setMediaUrl(prefill?.mediaUrl || '');
    setThumbnailUrl('');
    setLinkUrl('');
    setCtaLabel(kind === 'ad' ? 'Learn more' : 'Watch video');
    setDurationLabel(kind === 'video_showcase' ? '0:45' : '');
    setAccentColor(kind === 'ad' ? '#10B981' : '#0284C7');
    setPlacement('community');
    setActive(kind === 'video_showcase');
    setSortOrder(visibleItems.length);
    setComposerOpen(true);
  };

  const openEdit = (item: AdminPromoItem) => {
    setSubKind(item.kind);
    setEditing(item);
    setTitle(item.title);
    setDescription(item.description || '');
    setSponsorLabel(item.sponsorLabel || '');
    setMediaUrl(item.mediaUrl || '');
    setThumbnailUrl(item.thumbnailUrl || '');
    setLinkUrl(item.linkUrl || '');
    setCtaLabel(item.ctaLabel || '');
    setDurationLabel(item.durationLabel || '');
    setAccentColor(item.accentColor || (item.kind === 'ad' ? '#10B981' : '#0284C7'));
    setPlacement(item.placement);
    setActive(item.active);
    setSortOrder(item.sortOrder);
    setComposerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await saveAdminPromoItem(
        {
          id: editing?.id,
          kind: effectiveKind,
          title,
          description,
          sponsorLabel,
          mediaUrl,
          thumbnailUrl,
          linkUrl,
          ctaLabel,
          durationLabel,
          accentColor,
          placement: effectiveKind === 'video_showcase' ? 'community' : placement,
          active,
          sortOrder,
        },
        adminUid,
        editing || undefined
      );
      onToast(
        `${effectiveKind === 'ad' ? 'Advertisement' : 'Showcase video'} ${editing ? 'updated' : 'saved'}.`,
        'success'
      );
      setComposerOpen(false);
      setEditing(null);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save item.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: AdminPromoItem) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await toggleAdminPromoActive(item, !item.active);
      onToast(
        item.kind === 'video_showcase'
          ? item.active
            ? `"${item.title}" moved to archive.`
            : `"${item.title}" featured in console.`
          : item.active
            ? `"${item.title}" paused.`
            : `"${item.title}" published to app.`,
        'info'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: AdminPromoItem) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await deleteAdminPromoItem(item.id);
      onToast(`Deleted "${item.title}".`, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not delete item.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDirectVideoUpload = async (file: File | undefined) => {
    if (!file || uploadingVideo) return;
    if (!file.type.startsWith('video/')) {
      onToast('Please choose a valid video file (MP4, WebM, or MOV).', 'error');
      return;
    }
    setUploadingVideo(true);
    setUploadProgress(0);
    try {
      const result = await uploadVideoToFirebaseStorage(file, file.type, {
        folder: 'showcase',
        onProgress: (p) => setUploadProgress(p.percent),
      });
      setMediaUrl(result.url);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, '').slice(0, 80));
      }
      onToast('Video uploaded permanently to Firebase Storage.', 'success');
    } catch (err) {
      onToast(
        err instanceof Error ? err.message : 'Could not upload video to Firebase Storage.',
        'error'
      );
    } finally {
      setUploadingVideo(false);
      setUploadProgress(0);
    }
  };

  const activeYouTubeEmbed = playingVideo ? getYouTubeEmbedUrl(playingVideo.videoUrl) : null;

  return (
    <section className="space-y-6">
      {/* Section Header & Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
        <div className="space-y-1 min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
            {effectiveKind === 'video_showcase' ? 'Video Showcase' : 'Advertisements'}
          </h2>
          <p className="text-xs text-zinc-400 max-w-2xl">
            {effectiveKind === 'video_showcase'
              ? 'Private media library stored strictly inside this console and removed from the main app feed. Play direct MP4 links, YouTube URLs, or saved app video clips.'
              : 'Manage promotional banners displayed across the main app. Drafts and paused entries remain hidden until activated.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!lockedKind && (
            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-900">
              <button
                type="button"
                onClick={() => setSubKind('video_showcase')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  effectiveKind === 'video_showcase'
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Videos ({videoCount})
              </button>
              <button
                type="button"
                onClick={() => setSubKind('ad')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  effectiveKind === 'ad'
                    ? 'bg-zinc-800 text-zinc-50'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Ads ({adCount})
              </button>
            </div>
          )}

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter items…"
              className="w-44 sm:w-52 pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
            />
          </div>

          <button
            type="button"
            onClick={() => openCreate(effectiveKind)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{effectiveKind === 'ad' ? 'New ad' : 'Add video'}</span>
          </button>
        </div>
      </div>

      {/* Create / Edit Form Panel */}
      {composerOpen && (
        <form
          onSubmit={(e) => void handleSave(e)}
          className="rounded-xl border border-zinc-700/80 bg-zinc-900/90 p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-800">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-zinc-100">
                {editing ? 'Edit' : 'Create'}{' '}
                {effectiveKind === 'ad' ? 'Advertisement' : 'Showcase Video'}
              </h3>
              <p className="text-xs text-zinc-400">
                {effectiveKind === 'ad'
                  ? 'Only safe https:// URLs are accepted for banners and destination links.'
                  : 'Stored privately in Admin Console only. Never shown in the public feed.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              aria-label="Close form"
              className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Title</label>
              <input
                type="text"
                required
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  effectiveKind === 'ad'
                    ? 'Zero-fee remittance offer'
                    : 'Product walkthrough clip'
                }
                className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                {effectiveKind === 'ad' ? 'Sponsor label' : 'Category label'}
              </label>
              <input
                type="text"
                maxLength={40}
                value={sponsorLabel}
                onChange={(e) => setSponsorLabel(e.target.value)}
                placeholder={effectiveKind === 'ad' ? 'Sponsored' : 'Showcase'}
                className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Description</label>
              <textarea
                rows={2}
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief summary or internal note…"
                className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 resize-none"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-300">
                  {effectiveKind === 'ad'
                    ? 'Banner image URL (https://)'
                    : 'Video URL (MP4, YouTube, or upload)'}
                </label>
                {effectiveKind === 'video_showcase' && (
                  <label className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300 cursor-pointer">
                    <Upload className="w-3 h-3" />
                    <span>{uploadingVideo ? `Uploading ${uploadProgress}%` : 'Upload video'}</span>
                    <input
                      type="file"
                      accept="video/*"
                      disabled={uploadingVideo}
                      onChange={(e) => {
                        const picked = e.target.files?.[0];
                        e.target.value = '';
                        void handleDirectVideoUpload(picked);
                      }}
                      className="hidden"
                    />
                  </label>
                )}
              </div>
              <input
                type="text"
                maxLength={500}
                value={mediaUrl}
                onChange={(e) => setMediaUrl(e.target.value)}
                placeholder="https://…"
                className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 font-mono"
              />
              {uploadingVideo && (
                <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-sky-500 transition-all duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              )}
            </div>

            {effectiveKind === 'video_showcase' ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Poster image URL (optional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="https://…"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 font-mono"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">
                  Destination URL (https://)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://…"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 font-mono"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">
                {effectiveKind === 'ad' ? 'Action label' : 'Duration'}
              </label>
              {effectiveKind === 'ad' ? (
                <input
                  type="text"
                  maxLength={28}
                  value={ctaLabel}
                  onChange={(e) => setCtaLabel(e.target.value)}
                  placeholder="Learn more"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              ) : (
                <input
                  type="text"
                  maxLength={16}
                  value={durationLabel}
                  onChange={(e) => setDurationLabel(e.target.value)}
                  placeholder="0:45"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 tabular-nums"
                />
              )}
            </div>

            {effectiveKind === 'ad' ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Placement</label>
                  <select
                    value={placement}
                    onChange={(e) => setPlacement(e.target.value as AdminPromoPlacement)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 focus:outline-none focus:border-zinc-500"
                  >
                    <option value="community">Community</option>
                    <option value="dashboard">Dashboard</option>
                    <option value="both">Both</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-zinc-300">Order</label>
                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={sortOrder}
                    onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-300">Sort order</label>
                <input
                  type="number"
                  min={0}
                  max={9999}
                  value={sortOrder}
                  onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 tabular-nums focus:outline-none focus:border-zinc-500"
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400">Accent</span>
              {ACCENT_OPTIONS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setAccentColor(hex)}
                  aria-label={`Select accent ${hex}`}
                  className={`w-5 h-5 rounded-full cursor-pointer transition-transform ${
                    accentColor === hex ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900 scale-105' : 'opacity-75 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>

            {effectiveKind === 'ad' ? (
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded accent-emerald-500"
                />
                <span>Publish immediately</span>
              </label>
            ) : (
              <span className="text-xs text-zinc-400">Visibility · Console only</span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="px-4 py-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editing ? 'Save changes' : 'Save entry'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Content Grid */}
      {visibleItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 py-14 text-center space-y-2">
          {effectiveKind === 'ad' ? (
            <Megaphone className="w-6 h-6 text-zinc-600 mx-auto" />
          ) : (
            <Film className="w-6 h-6 text-zinc-600 mx-auto" />
          )}
          <p className="text-sm font-medium text-zinc-200">
            {query.trim()
              ? 'No matching entries'
              : effectiveKind === 'ad'
                ? 'No advertisements created'
                : 'No showcase videos saved yet'}
          </p>
          <p className="text-xs text-zinc-500">
            {effectiveKind === 'ad'
              ? 'Create a banner whenever you want to promote an offer in the app.'
              : 'Add a YouTube or direct video link to keep and play inside this console.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleItems.map((item) => {
            const busy = busyId === item.id;
            const accent = item.accentColor || (item.kind === 'ad' ? '#10B981' : '#0284C7');
            const previewImg =
              !brokenImages[item.id] &&
              (item.thumbnailUrl || (item.kind === 'ad' ? item.mediaUrl : undefined));
            const canPlay = item.kind === 'video_showcase' && Boolean(item.mediaUrl);

            return (
              <article
                key={item.id}
                className="rounded-xl border border-zinc-800/90 bg-zinc-900/50 overflow-hidden flex flex-col hover:border-zinc-700 transition-colors"
              >
                <div
                  className="aspect-video relative bg-zinc-950 flex items-center justify-center overflow-hidden border-b border-zinc-800/80"
                  style={{
                    background: previewImg
                      ? undefined
                      : `linear-gradient(145deg, ${accent}22 0%, #09090B 100%)`,
                  }}
                >
                  {previewImg ? (
                    <img
                      src={previewImg}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : item.kind === 'video_showcase' ? (
                    <Film className="w-8 h-8 text-zinc-700" />
                  ) : (
                    <Megaphone className="w-7 h-7 text-zinc-700" />
                  )}

                  {canPlay && (
                    <button
                      type="button"
                      onClick={() =>
                        setPlayingVideo({
                          title: item.title,
                          subtitle: item.sponsorLabel || 'Console Video Showcase',
                          videoUrl: item.mediaUrl!,
                          posterUrl: item.thumbnailUrl,
                        })
                      }
                      aria-label={`Play ${item.title}`}
                      className="absolute inset-0 bg-black/30 hover:bg-black/45 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <span className="w-11 h-11 rounded-full bg-zinc-100 text-zinc-950 shadow-lg flex items-center justify-center hover:scale-105 transition-transform">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    </button>
                  )}

                  {item.durationLabel && (
                    <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-zinc-100 text-[11px] font-mono tabular-nums">
                      {item.durationLabel}
                    </span>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                      <span className="font-medium text-zinc-300">
                        {item.sponsorLabel || (item.kind === 'ad' ? 'Sponsored' : 'Showcase')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          item.active ? 'text-emerald-400 font-medium' : 'text-zinc-500'
                        }
                      >
                        {item.kind === 'video_showcase'
                          ? item.active
                            ? 'Featured'
                            : 'Archived'
                          : item.active
                            ? 'Active'
                            : 'Paused'}
                      </span>
                      {item.kind === 'ad' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{item.placement}</span>
                        </>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-zinc-100 line-clamp-1">
                      {item.title}
                    </h4>
                    {item.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800/80">
                    <div className="flex items-center gap-1.5">
                      {canPlay && (
                        <button
                          type="button"
                          onClick={() =>
                            setPlayingVideo({
                              title: item.title,
                              subtitle: item.sponsorLabel || 'Console Video Showcase',
                              videoUrl: item.mediaUrl!,
                              posterUrl: item.thumbnailUrl,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" /> Play
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleActive(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-800 hover:bg-zinc-800 text-xs font-medium text-zinc-300 cursor-pointer disabled:opacity-50"
                      >
                        {item.active ? (
                          <>
                            <EyeOff className="w-3 h-3" />
                            <span>{item.kind === 'video_showcase' ? 'Archive' : 'Pause'}</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>{item.kind === 'video_showcase' ? 'Feature' : 'Publish'}</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      {item.linkUrl && (
                        <a
                          href={item.linkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open destination link"
                          className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEdit(item)}
                        aria-label="Edit item"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(item)}
                        aria-label="Delete item"
                        className="p-1.5 rounded-md text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* App Video Posts Table inside Video Showcase */}
      {effectiveKind === 'video_showcase' && (
        <div className="space-y-3 pt-4 border-t border-zinc-800/90">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                Uploaded App Videos
              </h3>
              <p className="text-xs text-zinc-400">
                Videos posted inside Community. Preview or import any clip into your private showcase.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-zinc-500">
              {communityVideos.length} records
            </span>
          </div>

          <div className="rounded-xl border border-zinc-800/90 overflow-x-auto bg-zinc-900/40">
            <table className="w-full text-left border-collapse min-w-[580px]">
              <thead>
                <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
                  <th className="py-2.5 px-4">Author</th>
                  <th className="py-2.5 px-4">Caption</th>
                  <th className="py-2.5 px-4">Storage</th>
                  <th className="py-2.5 px-4 text-right">Uploaded</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 text-xs">
                {communityVideos.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-zinc-500">
                      <Video className="w-5 h-5 mx-auto mb-1.5 text-zinc-600" />
                      No uploaded community video posts yet.
                    </td>
                  </tr>
                ) : (
                  communityVideos.map((post) => {
                    const isLocal = post.mediaUrl.startsWith('/api/social/media/');
                    return (
                      <tr key={post.id} className="hover:bg-zinc-800/35 transition-colors">
                        <td className="py-2.5 px-4 font-medium text-zinc-200 whitespace-nowrap">
                          {post.authorName}
                        </td>
                        <td className="py-2.5 px-4 text-zinc-400 max-w-xs truncate">
                          {post.caption || 'Untitled video'}
                        </td>
                        <td className="py-2.5 px-4 text-zinc-400 whitespace-nowrap">
                          {isLocal ? 'Server disk' : 'External URL'}
                        </td>
                        <td className="py-2.5 px-4 text-right text-zinc-400 font-mono tabular-nums whitespace-nowrap">
                          {formatRelativeSocialTime(post.createdAtMs)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {post.mediaUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPlayingVideo({
                                    title: post.caption || `Video by ${post.authorName}`,
                                    subtitle: `Uploaded by ${post.authorName}`,
                                    videoUrl: post.mediaUrl,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-[11px] font-medium cursor-pointer"
                              >
                                <Play className="w-3 h-3 fill-current" /> Play
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openCreate('video_showcase', post)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-100 hover:bg-white text-zinc-950 text-[11px] font-semibold cursor-pointer"
                            >
                              <Plus className="w-3 h-3" /> Import
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Cinema Video Modal */}
      {playingVideo && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPlayingVideo(null);
          }}
        >
          <div className="w-full max-w-3xl rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 shadow-2xl">
            <div className="px-4 py-3 flex items-center justify-between gap-3 border-b border-zinc-800">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-zinc-100 truncate">{playingVideo.title}</p>
                {playingVideo.subtitle && (
                  <p className="text-xs text-zinc-400 truncate">{playingVideo.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPlayingVideo(null)}
                aria-label="Close video player"
                className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {activeYouTubeEmbed ? (
              <div className="aspect-video w-full bg-black">
                <iframe
                  src={activeYouTubeEmbed}
                  title={playingVideo.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <video
                src={playingVideo.videoUrl}
                poster={playingVideo.posterUrl}
                controls
                autoPlay
                playsInline
                className="w-full max-h-[72vh] bg-black"
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
};
