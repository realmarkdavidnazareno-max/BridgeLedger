import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Globe,
  Link2,
  Loader2,
  Music,
  Pause,
  Play,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { isSafeAudioUrl, isSafeHttpsUrl, SOCIAL_LIMITS } from '../utils/social';
import {
  filterSongCatalog,
  formatCatalogTrackTitle,
  getSongCategoryLabel,
  isSafeSongArtworkUrl,
  mergeCatalogSongs,
  QUICK_ENGLISH_SEARCHES,
  QUICK_OPM_SEARCHES,
  SONG_CATEGORIES,
  type SongCatalogItem,
} from '../utils/songLibrary';

interface CommunitySongPickerModalProps {
  open: boolean;
  selectedAudioUrl: string;
  onSelectSong: (song: { audioUrl: string; audioTitle: string }) => void;
  onPickLocalFile?: () => void;
  onClose: () => void;
  onToast: (message: string) => void;
}

const PAGE_SIZE = 40;

let cachedCatalogPromise: Promise<SongCatalogItem[]> | null = null;

function loadBundledSongCatalog(): Promise<SongCatalogItem[]> {
  if (!cachedCatalogPromise) {
    cachedCatalogPromise = fetch('/data/community-songs.json')
      .then((res) => {
        if (!res.ok) throw new Error('Could not load song library.');
        return res.json() as Promise<{ songs?: SongCatalogItem[] }>;
      })
      .then((data) => (Array.isArray(data.songs) ? data.songs : []))
      .catch((err) => {
        cachedCatalogPromise = null;
        throw err;
      });
  }
  return cachedCatalogPromise;
}

export const CommunitySongPickerModal: React.FC<CommunitySongPickerModalProps> = ({
  open,
  selectedAudioUrl,
  onSelectSong,
  onPickLocalFile,
  onClose,
  onToast,
}) => {
  const [tab, setTab] = useState<'library' | 'upload'>('library');
  const [catalog, setCatalog] = useState<SongCatalogItem[]>([]);
  const [onlineResults, setOnlineResults] = useState<SongCatalogItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [searchingOnline, setSearchingOnline] = useState(false);
  const [lastOnlineQuery, setLastOnlineQuery] = useState('');
  const [onlineOffset, setOnlineOffset] = useState(0);
  const [onlineHasMore, setOnlineHasMore] = useState(false);
  const [category, setCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [linkInput, setLinkInput] = useState('');
  const searchAbortRef = useRef<AbortController | null>(null);

  // Single active audio preview inside the modal
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [previewErrorId, setPreviewErrorId] = useState<string | null>(null);

  const stopPreview = () => {
    const el = previewAudioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
    }
    setPlayingId(null);
  };

  useEffect(() => {
    if (!open) {
      stopPreview();
      return;
    }
    let cancelled = false;
    setLoadingCatalog(true);
    setCatalogError(null);
    loadBundledSongCatalog()
      .then((songs) => {
        if (!cancelled) setCatalog(songs);
      })
      .catch(() => {
        if (!cancelled) {
          setCatalogError('Could not load the built-in song library right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [category, searchQuery]);

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  const mergedCatalog = useMemo(
    () => mergeCatalogSongs(catalog, onlineResults),
    [catalog, onlineResults]
  );

  const filteredSongs = useMemo(
    () => filterSongCatalog(mergedCatalog, category, searchQuery),
    [mergedCatalog, category, searchQuery]
  );

  const visibleSongs = useMemo(
    () => filteredSongs.slice(0, visibleCount),
    [filteredSongs, visibleCount]
  );

  const handleTogglePreview = (song: SongCatalogItem) => {
    const el = previewAudioRef.current;
    if (!el) return;
    if (playingId === song.id) {
      stopPreview();
      return;
    }
    setPreviewErrorId(null);
    el.src = song.audioUrl;
    el.currentTime = 0;
    setPlayingId(song.id);
    void el.play().catch(() => {
      setPlayingId(null);
      setPreviewErrorId(song.id);
    });
  };

  const runOnlineSearch = async (rawQuery: string, regionOverride?: string, offset = 0, silent = false) => {
    const q = rawQuery.trim();
    if (q.length < 2) return;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchingOnline(true);

    const activeRegion =
      regionOverride ??
      (category === 'opm' ? 'ph' : category === 'english' ? 'us' : 'all');

    try {
      const res = await fetch(
        `/api/social/songs/search?q=${encodeURIComponent(q)}&region=${encodeURIComponent(activeRegion)}&offset=${offset}`,
        { credentials: 'include', signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      if (!res.ok) {
        if (!silent) onToast('Online song search is temporarily unavailable.');
        return;
      }
      const data = (await res.json()) as { songs?: SongCatalogItem[]; hasMore?: boolean };
      const hits = Array.isArray(data.songs) ? data.songs : [];
      setLastOnlineQuery(`${activeRegion}::${q.toLowerCase()}`);
      setOnlineOffset(offset + hits.length);
      setOnlineHasMore(Boolean(data.hasMore) && offset + hits.length < 200);
      if (hits.length === 0) {
        if (!silent) onToast(`No more online songs found for "${q}".`);
      } else {
        setOnlineResults((prev) => mergeCatalogSongs(hits, prev));
        if (!silent) onToast(`Loaded ${hits.length} songs for "${q}".`);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!silent) onToast('Could not search online songs right now.');
    } finally {
      if (searchAbortRef.current === controller) {
        setSearchingOnline(false);
      }
    }
  };

  const handleSearchOnline = async (queryOverride?: string, regionOverride?: string) => {
    const q = (queryOverride ?? searchQuery).trim();
    if (queryOverride !== undefined) {
      setSearchQuery(queryOverride);
    }
    await runOnlineSearch(q, regionOverride, 0, false);
  };

  // Auto-search millions of online English & OPM songs as the user types (debounced)
  useEffect(() => {
    if (!open || tab !== 'library') return;
    const q = searchQuery.trim();
    if (q.length < 2) return;
    const activeRegion = category === 'opm' ? 'ph' : category === 'english' ? 'us' : 'all';
    if (lastOnlineQuery === `${activeRegion}::${q.toLowerCase()}`) return;
    const timer = window.setTimeout(() => {
      void runOnlineSearch(q, activeRegion, 0, true);
    }, 420);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, searchQuery, category]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  const handleApplyDirectLink = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = linkInput.trim();
    if (!isSafeHttpsUrl(trimmed) || !isSafeAudioUrl(trimmed)) {
      onToast('Enter a valid https:// song link.');
      return;
    }
    let title = 'Attached song';
    try {
      const last = new URL(trimmed).pathname.split('/').pop() || '';
      const clean = decodeURIComponent(last).replace(/\.[^/.]+$/, '').replace(/[_]+/g, ' ').trim();
      if (clean) title = clean.slice(0, SOCIAL_LIMITS.audioTitleMax);
    } catch {
      // keep fallback title
    }
    stopPreview();
    onSelectSong({ audioUrl: trimmed, audioTitle: title });
    setLinkInput('');
    onClose();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Pick a song for your post"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        stopPreview();
        onClose();
      }}
    >
      <audio
        ref={previewAudioRef}
        preload="none"
        onEnded={() => setPlayingId(null)}
        onError={() => {
          if (playingId) setPreviewErrorId(playingId);
          setPlayingId(null);
        }}
      />

      <div
        className="w-full sm:max-w-xl max-h-[88vh] sm:max-h-[82vh] flex flex-col rounded-t-3xl sm:rounded-3xl bl-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200/70 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              aria-hidden="true"
              className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white flex items-center justify-center shadow-sm shrink-0"
            >
              <Music className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                Pick a Song
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {catalog.length > 0
                  ? `${mergedCatalog.length.toLocaleString()} ready · live search millions of English & OPM songs`
                  : 'Search millions of English & OPM songs online'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              onClose();
            }}
            aria-label="Close song picker"
            className="w-8 h-8 rounded-full bl-card-inset flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1 mx-4 sm:mx-5 mt-3 p-1 rounded-xl bl-card-inset">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              tab === 'library'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Song Library{catalog.length > 0 ? ` (${mergedCatalog.length.toLocaleString()})` : ''}
          </button>
          <button
            type="button"
            onClick={() => {
              stopPreview();
              setTab('upload');
            }}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              tab === 'upload'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            Upload / Link
          </button>
        </div>

        {tab === 'library' ? (
          <>
            {/* Search & Online Search */}
            <div className="px-4 sm:px-5 pt-3 space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 rounded-xl bl-card-inset focus-within:ring-2 focus-within:ring-violet-500/40">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && searchQuery.trim() && filteredSongs.length < 5) {
                        e.preventDefault();
                        void handleSearchOnline();
                      }
                    }}
                    placeholder="Search millions of English & OPM songs, artists…"
                    aria-label="Search songs"
                    className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {searchQuery.trim().length >= 2 && (
                  <button
                    type="button"
                    onClick={() => void handleSearchOnline()}
                    disabled={searchingOnline}
                    title="Search millions more songs online"
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bl-card-inset text-xs font-semibold text-violet-600 dark:text-violet-300 hover:bg-violet-500/10 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {searchingOnline ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Globe className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden sm:inline">More</span>
                  </button>
                )}
              </div>

              {/* Scrollable Genre Filter Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                {SONG_CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                        active
                          ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-xs'
                          : 'bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>

              {/* Quick OPM & English Artist Picks */}
              {(category === 'opm' || category === 'english' || (category === 'all' && !searchQuery.trim())) && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 pr-0.5">
                    {category === 'opm' ? 'OPM:' : category === 'english' ? 'English:' : 'Trending:'}
                  </span>
                  {(category === 'opm'
                    ? QUICK_OPM_SEARCHES
                    : category === 'english'
                      ? QUICK_ENGLISH_SEARCHES
                      : [...QUICK_OPM_SEARCHES.slice(0, 4), ...QUICK_ENGLISH_SEARCHES.slice(0, 4)]
                  ).map((artist) => (
                    <button
                      key={artist}
                      type="button"
                      onClick={() => {
                        const targetRegion = QUICK_OPM_SEARCHES.includes(artist) ? 'ph' : 'us';
                        void handleSearchOnline(artist, targetRegion);
                      }}
                      className="px-2.5 py-0.5 rounded-md text-[10.5px] font-medium bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 whitespace-nowrap cursor-pointer shrink-0 transition-colors"
                    >
                      {artist}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Song List */}
            <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-2.5 space-y-1.5 min-h-[240px]">
              {loadingCatalog ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin text-violet-500" />
                  <p className="text-xs font-medium">Loading song library…</p>
                </div>
              ) : catalogError ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-xs font-medium text-rose-500">{catalogError}</p>
                  <button
                    type="button"
                    onClick={() => setTab('upload')}
                    className="text-xs font-semibold text-violet-600 dark:text-violet-300 hover:underline cursor-pointer"
                  >
                    Upload your own song instead
                  </button>
                </div>
              ) : filteredSongs.length === 0 ? (
                <div className="py-12 text-center space-y-2.5">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    No built-in matches for &ldquo;{searchQuery}&rdquo;.
                  </p>
                  {searchQuery.trim().length >= 2 && (
                    <button
                      type="button"
                      onClick={() => void handleSearchOnline()}
                      disabled={searchingOnline}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {searchingOnline ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Globe className="w-3.5 h-3.5" />
                      )}
                      <span>Search online for &ldquo;{searchQuery.trim()}&rdquo;</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {visibleSongs.map((song) => {
                    const isPlaying = playingId === song.id;
                    const isSelected = selectedAudioUrl === song.audioUrl;
                    const hasError = previewErrorId === song.id;
                    const safeArt = isSafeSongArtworkUrl(song.artworkUrl) ? song.artworkUrl : '';

                    return (
                      <div
                        key={song.id}
                        className={`flex items-center gap-2.5 p-2 rounded-xl transition-colors ${
                          isSelected
                            ? 'bg-violet-500/12 ring-1 ring-violet-500/30'
                            : 'hover:bg-slate-100/80 dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        {/* Artwork + Play Preview Overlay */}
                        <button
                          type="button"
                          onClick={() => handleTogglePreview(song)}
                          aria-label={
                            isPlaying ? `Pause ${song.title}` : `Preview ${song.title} by ${song.artist}`
                          }
                          className="relative w-11 h-11 rounded-lg overflow-hidden bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 flex items-center justify-center shrink-0 cursor-pointer group"
                        >
                          {safeArt ? (
                            <img
                              src={safeArt}
                              alt=""
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Music className="w-4 h-4 text-violet-500" aria-hidden="true" />
                          )}
                          <span
                            className={`absolute inset-0 flex items-center justify-center transition-opacity ${
                              isPlaying
                                ? 'bg-black/55 opacity-100'
                                : 'bg-black/40 opacity-0 group-hover:opacity-100 sm:opacity-0'
                            }`}
                          >
                            {isPlaying ? (
                              <Pause className="w-4 h-4 text-white fill-current" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                            )}
                          </span>
                        </button>

                        {/* Track Info */}
                        <div className="flex-1 min-w-0">
                          <p className="text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {song.title}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {song.artist} · {getSongCategoryLabel(song.category)}
                            {hasError ? ' · Preview unavailable' : ''}
                          </p>
                        </div>

                        {/* Mobile Preview Button */}
                        <button
                          type="button"
                          onClick={() => handleTogglePreview(song)}
                          aria-label={isPlaying ? 'Pause preview' : 'Play preview'}
                          className="sm:hidden w-8 h-8 rounded-full bl-card-inset flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
                        >
                          {isPlaying ? (
                            <Pause className="w-3.5 h-3.5 fill-current text-violet-500" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          )}
                        </button>

                        {/* Select Button */}
                        <button
                          type="button"
                          onClick={() => {
                            stopPreview();
                            onSelectSong({
                              audioUrl: song.audioUrl,
                              audioTitle: formatCatalogTrackTitle(song),
                            });
                            onClose();
                          }}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 transition-transform active:scale-95 ${
                            isSelected
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white hover:brightness-110'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Added</span>
                            </>
                          ) : (
                            <span>Use</span>
                          )}
                        </button>
                      </div>
                    );
                  })}

                  {(filteredSongs.length > visibleCount || (onlineHasMore && searchQuery.trim().length >= 2)) && (
                    <div className="pt-2 pb-1 flex flex-wrap items-center justify-center gap-2">
                      {filteredSongs.length > visibleCount && (
                        <button
                          type="button"
                          onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                          className="px-4 py-2 rounded-xl bl-card-inset text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-violet-600 dark:hover:text-violet-300 cursor-pointer"
                        >
                          Show more ({(filteredSongs.length - visibleCount).toLocaleString()} left)
                        </button>
                      )}
                      {onlineHasMore && searchQuery.trim().length >= 2 && (
                        <button
                          type="button"
                          disabled={searchingOnline}
                          onClick={() =>
                            void runOnlineSearch(
                              searchQuery,
                              category === 'opm' ? 'ph' : category === 'english' ? 'us' : 'all',
                              onlineOffset,
                              false
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300 text-xs font-semibold hover:bg-violet-500/25 cursor-pointer disabled:opacity-50"
                        >
                          {searchingOnline ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
                          <span>Fetch more online</span>
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-4 sm:px-5 py-2.5 border-t border-slate-200/70 dark:border-white/10 text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
              <span className="truncate">
                Live catalog searches millions of English & OPM songs (30s previews)
              </span>
              <span className="font-mono-num shrink-0">
                {filteredSongs.length.toLocaleString()} shown
              </span>
            </div>
          </>
        ) : (
          <div className="p-5 space-y-4 overflow-y-auto">
            {onPickLocalFile && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPickLocalFile();
                }}
                className="w-full flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-violet-400/45 bg-violet-500/5 hover:bg-violet-500/10 transition-colors cursor-pointer"
              >
                <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white flex items-center justify-center shadow-sm">
                  <Upload className="w-5 h-5" />
                </span>
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Upload song from your device
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  MP3, M4A, WAV, OGG, AAC, or FLAC · up to 50 MB
                </span>
              </button>
            )}

            <form onSubmit={handleApplyDirectLink} className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                <Link2 className="w-3.5 h-3.5 text-violet-500" />
                <span>Or paste a direct HTTPS song link</span>
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  placeholder="https://example.com/song.mp3"
                  className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  Attach
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
