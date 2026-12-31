import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Camera,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Feather,
  FileText,
  Film,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  LockOpen,
  Music,
  Pencil,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  JournalBookSettings,
  JournalEntry,
  JournalMood,
  PersonalTodo,
  PlannerItem,
  Priority,
  TaskItem,
} from '../types';
import { CommunityCameraModal } from './CommunityCameraModal';
import { CommunityPhotoLightbox } from './CommunityPhotoCollage';
import { CommunitySongPickerModal } from './CommunitySongPickerModal';
import { CommunityVideoPlayer } from './CommunityVideoPlayer';
import { JournalBook3D } from './JournalBook3D';
import { JournalBookSettingsModal } from './JournalBookSettingsModal';
import { JournalTemplatesModal } from './JournalTemplatesModal';
import { uploadCollagePhotoFiles, uploadSocialMediaFile } from '../lib/socialStore';
import { formatCurrency } from '../utils/finance';
import {
  addDaysIso,
  canSaveJournalEntry,
  filterAndSortJournal,
  filterAndSortTodos,
  formatMonthYearTitle,
  formatShortDateLabel,
  formatWeekdayShort,
  getDaySummary,
  getJournalEntryMediaLabel,
  getJournalEntryPhotos,
  getJournalMoodDisplay,
  getMonthGrid,
  getWeekDates,
  JOURNAL_MOOD_META,
  MAX_CUSTOM_MOOD_LENGTH,
  MAX_JOURNAL_PHOTOS,
  REFLECTION_PROMPTS,
  sanitizeCustomMood,
  sanitizeJournalMedia,
  shiftYearMonth,
  toIsoDate,
} from '../utils/journal';
import {
  JOURNAL_COVER_PALETTES,
  sanitizeJournalBookSettings,
} from '../utils/journalBook';
import {
  BUILT_IN_JOURNAL_TEMPLATES,
  loadCustomJournalTemplates,
  saveCustomJournalTemplates,
  type JournalTemplate,
} from '../utils/journalTemplates';
import { verifyPinHash } from '../utils/security';
import { formatFileSize, isSafeAudioUrl } from '../utils/social';
import { VIDEO_FILE_INPUT_ACCEPT } from '../utils/videoUpload';

interface JournalViewProps {
  journalEntries: JournalEntry[];
  journalBook?: JournalBookSettings;
  defaultAuthorName?: string;
  personalTodos: PersonalTodo[];
  plannerItems: PlannerItem[];
  bills: TaskItem[];
  onSaveJournalEntry: (entry: JournalEntry, isNew: boolean) => void;
  onDeleteJournalEntry: (id: string) => void;
  onSaveJournalBook?: (next: JournalBookSettings) => void;
  onAddTodo: (todo: Omit<PersonalTodo, 'id' | 'createdAt'>) => void;
  onToggleTodo: (id: string) => void;
  onDeleteTodo: (id: string) => void;
  onAddPlannerItem: (item: Omit<PlannerItem, 'id'>) => void;
  onTogglePlannerItem: (id: string) => void;
  onDeletePlannerItem: (id: string) => void;
  onToast?: (message: string) => void;
}

type JournalSubTab = 'reflection' | 'todos' | 'planner';

const MOOD_LIST: JournalMood[] = ['great', 'good', 'calm', 'grateful', 'stressed', 'other'];
const PLAN_KINDS: Array<{ id: PlannerItem['kind']; label: string }> = [
  { id: 'plan', label: 'Plan' },
  { id: 'habit', label: 'Habit' },
  { id: 'goal', label: 'Goal' },
  { id: 'note', label: 'Note' },
];
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const MOOD_SPINE: Record<JournalMood, string> = {
  great: 'border-l-emerald-500',
  good: 'border-l-sky-500',
  calm: 'border-l-teal-500',
  grateful: 'border-l-amber-500',
  stressed: 'border-l-rose-500',
  other: 'border-l-purple-500',
};

const BinderRings: React.FC<{ count?: number }> = ({ count = 9 }) => (
  <div
    className="flex items-center justify-between px-4 sm:px-6 pt-3 pb-1.5 select-none pointer-events-none"
    aria-hidden="true"
  >
    {Array.from({ length: count }).map((_, i) => (
      <span key={i} className="relative flex flex-col items-center">
        <span className="w-[3px] h-2.5 rounded-t-full bg-slate-400/65 dark:bg-slate-500/70 -mb-1" />
        <span className="w-2.5 h-2.5 rounded-full bg-slate-900/18 dark:bg-black/55 ring-1 ring-inset ring-slate-500/40 dark:ring-white/15 shadow-inner" />
      </span>
    ))}
  </div>
);

export const JournalView: React.FC<JournalViewProps> = ({
  journalEntries,
  journalBook,
  defaultAuthorName,
  personalTodos,
  plannerItems,
  bills,
  onSaveJournalEntry,
  onDeleteJournalEntry,
  onSaveJournalBook,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onAddPlannerItem,
  onTogglePlannerItem,
  onDeletePlannerItem,
  onToast,
}) => {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [subTab, setSubTab] = useState<JournalSubTab>('reflection');

  // --- Book Style, Cover Metadata & Optional Lock state ---
  const bookSettings = useMemo(
    () => sanitizeJournalBookSettings(journalBook, defaultAuthorName),
    [journalBook, defaultAuthorName]
  );
  const bookPalette = JOURNAL_COVER_PALETTES[bookSettings.coverTheme];
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [bookSettingsOpen, setBookSettingsOpen] = useState(false);
  const [writingFromBook, setWritingFromBook] = useState(false);
  const [lock2dPin, setLock2dPin] = useState('');
  const [lock2dError, setLock2dError] = useState<string | null>(null);
  const [lock2dVerifying, setLock2dVerifying] = useState(false);
  const [lock2dShake, setLock2dShake] = useState(false);

  const isBookLocked = bookSettings.lockEnabled && !isUnlocked;
  const activeViewMode = bookSettings.viewMode;

  const handleSetViewMode = (mode: '2d' | '3d') => {
    setWritingFromBook(false);
    if (mode === activeViewMode) return;
    onSaveJournalBook?.({ ...bookSettings, viewMode: mode });
  };

  const handleSaveBookSettings = (next: JournalBookSettings) => {
    onSaveJournalBook?.(next);
    if (!next.lockEnabled) {
      setIsUnlocked(false);
    } else {
      // Keep book open right after the user sets/changes their own PIN
      setIsUnlocked(true);
    }
    onToast?.('Journal book updated.');
  };

  const handleLockBookNow = () => {
    setIsUnlocked(false);
    setWritingFromBook(false);
    setLock2dPin('');
    setLock2dError(null);
    onToast?.('Journal locked.');
  };

  const handleUnlock2d = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookSettings.pinHash || !bookSettings.pinSalt) {
      setIsUnlocked(true);
      return;
    }
    setLock2dVerifying(true);
    setLock2dError(null);
    try {
      const ok = await verifyPinHash(lock2dPin, bookSettings.pinHash, bookSettings.pinSalt);
      if (!ok) {
        setLock2dError('Incorrect PIN. Try again.');
        setLock2dPin('');
        setLock2dShake(true);
        window.setTimeout(() => setLock2dShake(false), 380);
        return;
      }
      setIsUnlocked(true);
      setLock2dPin('');
    } finally {
      setLock2dVerifying(false);
    }
  };

  // --- Reflection Journal state ---
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryDate, setEntryDate] = useState(todayIso);
  const [entryTitle, setEntryTitle] = useState('');
  const [entryContent, setEntryContent] = useState('');
  const [entryMood, setEntryMood] = useState<JournalMood>('good');
  const [entryCustomMood, setEntryCustomMood] = useState('');
  const [entryGratitude, setEntryGratitude] = useState('');
  const [entryPhotos, setEntryPhotos] = useState<string[]>([]);
  const [entryVideoUrl, setEntryVideoUrl] = useState('');
  const [entryVideoMeta, setEntryVideoMeta] = useState<string>('');
  const [entryAudioUrl, setEntryAudioUrl] = useState('');
  const [entryAudioTitle, setEntryAudioTitle] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templateDraft, setTemplateDraft] = useState<Partial<JournalTemplate> | null>(null);
  const [customTemplates, setCustomTemplates] = useState<JournalTemplate[]>(() =>
    loadCustomJournalTemplates()
  );
  const [activeTemplateHint, setActiveTemplateHint] = useState<'any' | 'video' | 'photo' | null>(null);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [mediaUploadLabel, setMediaUploadLabel] = useState('');
  const [mediaUploadPercent, setMediaUploadPercent] = useState(0);
  const [mediaUploadBytesText, setMediaUploadBytesText] = useState('');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    photos: string[];
    initialIndex: number;
    caption?: string;
  } | null>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const [journalSearch, setJournalSearch] = useState('');
  const [moodFilter, setMoodFilter] = useState<'all' | JournalMood>('all');

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
    };
  }, []);

  // --- Personal To-Do state ---
  const [todoTitle, setTodoTitle] = useState('');
  const [todoPriority, setTodoPriority] = useState<Priority>('medium');
  const [todoDueDate, setTodoDueDate] = useState('');
  const [todoCategory, setTodoCategory] = useState('Personal');
  const [todoFilter, setTodoFilter] = useState<'all' | 'active' | 'done'>('active');

  // --- Weekly & Monthly Planner state ---
  const [plannerMode, setPlannerMode] = useState<'weekly' | 'monthly'>('weekly');
  const [weekAnchor, setWeekAnchor] = useState(todayIso);
  const [monthCursor, setMonthCursor] = useState(todayIso.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(todayIso);
  const [planTitle, setPlanTitle] = useState('');
  const [planTime, setPlanTime] = useState('');
  const [planKind, setPlanKind] = useState<PlannerItem['kind']>('plan');

  const filteredJournal = useMemo(
    () => filterAndSortJournal(journalEntries, journalSearch, moodFilter),
    [journalEntries, journalSearch, moodFilter]
  );

  const filteredTodos = useMemo(
    () => filterAndSortTodos(personalTodos, todoFilter),
    [personalTodos, todoFilter]
  );

  const todoStats = useMemo(() => {
    const total = personalTodos.length;
    const done = personalTodos.filter((t) => t.done).length;
    return { total, done, active: total - done, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  }, [personalTodos]);

  const weekDates = useMemo(() => getWeekDates(weekAnchor), [weekAnchor]);
  const monthCells = useMemo(() => getMonthGrid(monthCursor), [monthCursor]);
  const selectedDaySummary = useMemo(
    () => getDaySummary(selectedDay, plannerItems, bills, journalEntries),
    [selectedDay, plannerItems, bills, journalEntries]
  );

  const wordCount = useMemo(() => {
    const trimmed = entryContent.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [entryContent]);

  const canSaveEntry = useMemo(
    () =>
      !mediaUploading &&
      canSaveJournalEntry({
        title: entryTitle,
        content: entryContent,
        mediaType: entryVideoUrl ? 'video' : entryPhotos.length > 0 ? 'image' : 'none',
        mediaUrl: entryVideoUrl || entryPhotos[0] || '',
        mediaUrls: entryPhotos.length > 1 ? entryPhotos : undefined,
      }),
    [mediaUploading, entryTitle, entryContent, entryVideoUrl, entryPhotos]
  );

  const cancelMediaUpload = () => {
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setMediaUploading(false);
    setMediaUploadLabel('');
    setMediaUploadPercent(0);
    setMediaUploadBytesText('');
  };

  const resetJournalForm = () => {
    cancelMediaUpload();
    setEditingEntryId(null);
    setEntryDate(todayIso);
    setEntryTitle('');
    setEntryContent('');
    setEntryMood('good');
    setEntryCustomMood('');
    setEntryGratitude('');
    setEntryPhotos([]);
    setEntryVideoUrl('');
    setEntryVideoMeta('');
    setEntryAudioUrl('');
    setEntryAudioTitle('');
    setActiveTemplateHint(null);
    setMediaError(null);
    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (photoInputRef.current) photoInputRef.current.value = '';
    if (videoInputRef.current) videoInputRef.current.value = '';
  };

  const applyJournalTemplate = (tpl: JournalTemplate) => {
    setEditingEntryId(null);
    setEntryMood(tpl.mood);
    setEntryCustomMood(tpl.mood === 'other' ? tpl.customMood ?? '' : '');
    setEntryTitle(tpl.titleStarter);
    setEntryContent(tpl.bodyStarter);
    if (tpl.gratitudePrompt) setEntryGratitude(tpl.gratitudePrompt);
    setActiveTemplateHint(tpl.mediaHint);
    onToast?.(`Template "${tpl.name}" applied!`);
  };

  const handleSaveCustomTemplate = (tpl: JournalTemplate) => {
    setCustomTemplates((prev) => {
      const exists = prev.some((item) => item.id === tpl.id);
      const next = exists
        ? prev.map((item) => (item.id === tpl.id ? tpl : item))
        : [tpl, ...prev];
      saveCustomJournalTemplates(next);
      return next;
    });
    setTemplateDraft(null);
    onToast?.(`Template "${tpl.name}" saved.`);
  };

  const handleDeleteCustomTemplate = (templateId: string) => {
    setCustomTemplates((prev) => {
      const next = prev.filter((item) => item.id !== templateId);
      saveCustomJournalTemplates(next);
      return next;
    });
    onToast?.('Template deleted.');
  };

  const processSelectedImages = async (files: File[]) => {
    if (files.length === 0) return;
    setMediaError(null);
    const basePhotos = entryVideoUrl ? [] : entryPhotos;
    if (basePhotos.length >= MAX_JOURNAL_PHOTOS) {
      setMediaError(`You can attach up to ${MAX_JOURNAL_PHOTOS} photos per journal page.`);
      return;
    }

    const controller = new AbortController();
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = controller;
    setMediaUploading(true);
    setMediaUploadLabel(
      files.length === 1
        ? 'Adding photo…'
        : `Adding ${Math.min(files.length, MAX_JOURNAL_PHOTOS - basePhotos.length)} photos…`
    );
    setMediaUploadPercent(0);
    setMediaUploadBytesText('');

    try {
      const nextPhotos = await uploadCollagePhotoFiles(files, basePhotos, {
        maxPhotos: MAX_JOURNAL_PHOTOS,
        signal: controller.signal,
        onProgress: (completed, total) => {
          setMediaUploadPercent(Math.round((completed / Math.max(1, total)) * 100));
          setMediaUploadBytesText(`${completed} / ${total}`);
        },
      });
      if (controller.signal.aborted) return;
      setEntryVideoUrl('');
      setEntryVideoMeta('');
      setEntryPhotos(nextPhotos);
      if (files.length > MAX_JOURNAL_PHOTOS - basePhotos.length) {
        onToast?.(`Attached up to ${MAX_JOURNAL_PHOTOS} photos.`);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Could not add selected photo(s).';
      setMediaError(msg);
      onToast?.(msg);
    } finally {
      if (uploadAbortRef.current === controller) {
        uploadAbortRef.current = null;
        setMediaUploading(false);
        setMediaUploadLabel('');
        setMediaUploadPercent(0);
        setMediaUploadBytesText('');
      }
    }
  };

  const processSelectedVideo = async (file: File) => {
    setMediaError(null);
    const controller = new AbortController();
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = controller;
    setMediaUploading(true);
    setMediaUploadLabel('Uploading video…');
    setMediaUploadPercent(0);
    setMediaUploadBytesText(formatFileSize(file.size));

    try {
      const uploaded = await uploadSocialMediaFile(file, {
        signal: controller.signal,
        onProgress: (percent, loadedBytes, totalBytes, stage) => {
          setMediaUploadPercent(Math.max(0, Math.min(100, Math.round(percent))));
          if (stage === 'optimizing') {
            setMediaUploadLabel('Optimizing video for smooth playback…');
            setMediaUploadBytesText(formatFileSize(totalBytes || file.size));
          } else {
            setMediaUploadLabel('Uploading video…');
            setMediaUploadBytesText(
              `${formatFileSize(loadedBytes)} / ${formatFileSize(totalBytes || file.size)}`
            );
          }
        },
      });
      if (controller.signal.aborted) return;
      if (uploaded.mediaType !== 'video') {
        throw new Error('Please choose a video file.');
      }
      setEntryPhotos([]);
      setEntryVideoUrl(uploaded.mediaUrl);
      const parts: string[] = [];
      if (uploaded.resolutionLabel) parts.push(uploaded.resolutionLabel);
      if (uploaded.sizeBytes) parts.push(formatFileSize(uploaded.sizeBytes));
      setEntryVideoMeta(parts.join(' · '));
    } catch (err) {
      if (controller.signal.aborted) return;
      const msg = err instanceof Error ? err.message : 'Could not upload video. Please try again.';
      setMediaError(msg);
      onToast?.(msg);
    } finally {
      if (uploadAbortRef.current === controller) {
        uploadAbortRef.current = null;
        setMediaUploading(false);
        setMediaUploadLabel('');
        setMediaUploadPercent(0);
        setMediaUploadBytesText('');
      }
    }
  };

  const handleGalleryPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    const videoFiles = files.filter((f) => f.type.startsWith('video/'));
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));

    if (videoFiles.length > 0 && imageFiles.length === 0) {
      await processSelectedVideo(videoFiles[0]);
      if (videoFiles.length > 1) {
        onToast?.('Attached your first selected video (1 video per journal page).');
      }
      return;
    }
    if (imageFiles.length > 0) {
      if (videoFiles.length > 0) {
        onToast?.('Journal holds either photos or a video per page — attaching your selected video.');
        await processSelectedVideo(videoFiles[0]);
        return;
      }
      await processSelectedImages(imageFiles);
      return;
    }
    // Fallback for files where MIME type is empty on older Android pickers
    const first = files[0];
    if (/\.(mp4|mov|webm|mkv|m4v|3gp)$/i.test(first.name)) {
      await processSelectedVideo(first);
    } else {
      await processSelectedImages(files);
    }
  };

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    await processSelectedImages(fileList);
  };

  const handleVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processSelectedVideo(file);
  };

  const handleCameraCapture = async (file: File) => {
    setCameraOpen(false);
    if (file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv|m4v|3gp)$/i.test(file.name)) {
      await processSelectedVideo(file);
    } else {
      await processSelectedImages([file]);
    }
  };

  const handleSubmitJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveEntry) return;
    const isNew = !editingEntryId;
    const hasVideo = Boolean(entryVideoUrl);
    const hasPhotos = !hasVideo && entryPhotos.length > 0;
    const fallbackTitle = hasVideo
      ? `Video Note · ${formatShortDateLabel(entryDate || todayIso)}`
      : hasPhotos
        ? `${entryPhotos.length === 1 ? 'Photo' : 'Gallery'} Note · ${formatShortDateLabel(entryDate || todayIso)}`
        : `Reflection · ${formatShortDateLabel(entryDate || todayIso)}`;

    const media = sanitizeJournalMedia({
      mediaType: hasVideo ? 'video' : hasPhotos ? 'image' : 'none',
      mediaUrl: hasVideo ? entryVideoUrl : hasPhotos ? entryPhotos[0] : '',
      mediaUrls: hasPhotos && entryPhotos.length > 1 ? entryPhotos : undefined,
    });

    const cleanCustomMood = entryMood === 'other' ? sanitizeCustomMood(entryCustomMood) : undefined;
    const entry: JournalEntry = {
      id: editingEntryId ?? `jrn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: entryDate || todayIso,
      title: entryTitle.trim() || fallbackTitle,
      content: entryContent.trim(),
      mood: entryMood,
      ...(cleanCustomMood ? { customMood: cleanCustomMood } : {}),
      ...(entryGratitude.trim() ? { gratitude: entryGratitude.trim() } : {}),
      ...(media.mediaType !== 'none'
        ? {
            mediaType: media.mediaType,
            mediaUrl: media.mediaUrl,
            ...(media.mediaUrls ? { mediaUrls: media.mediaUrls } : {}),
          }
        : {}),
      ...(entryAudioUrl && isSafeAudioUrl(entryAudioUrl)
        ? {
            audioUrl: entryAudioUrl,
            ...(entryAudioTitle.trim() ? { audioTitle: entryAudioTitle.trim().slice(0, 100) } : {}),
          }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    onSaveJournalEntry(entry, isNew);
    resetJournalForm();
    if (writingFromBook) setWritingFromBook(false);
  };

  const handleEditEntry = (entry: JournalEntry) => {
    cancelMediaUpload();
    setMediaError(null);
    setEditingEntryId(entry.id);
    setEntryDate(entry.date);
    setEntryTitle(entry.title);
    setEntryContent(entry.content);
    setEntryMood(entry.mood);
    setEntryCustomMood(entry.mood === 'other' ? entry.customMood ?? '' : '');
    setEntryGratitude(entry.gratitude ?? '');
    const sanitized = sanitizeJournalMedia(entry);
    if (sanitized.mediaType === 'video') {
      setEntryPhotos([]);
      setEntryVideoUrl(sanitized.mediaUrl);
      setEntryVideoMeta('');
    } else if (sanitized.mediaType === 'image') {
      setEntryPhotos(getJournalEntryPhotos(sanitized));
      setEntryVideoUrl('');
      setEntryVideoMeta('');
    } else {
      setEntryPhotos([]);
      setEntryVideoUrl('');
      setEntryVideoMeta('');
    }
    setEntryAudioUrl(entry.audioUrl && isSafeAudioUrl(entry.audioUrl) ? entry.audioUrl : '');
    setEntryAudioTitle(entry.audioTitle ?? '');
    setActiveTemplateHint(null);
    setSubTab('reflection');
    if (activeViewMode === '3d') {
      setWritingFromBook(true);
    }
  };

  const handleSubmitTodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoTitle.trim()) return;
    onAddTodo({
      title: todoTitle.trim(),
      done: false,
      priority: todoPriority,
      ...(todoDueDate ? { dueDate: todoDueDate } : {}),
      category: todoCategory.trim() || 'Personal',
    });
    setTodoTitle('');
    setTodoDueDate('');
  };

  const handleSubmitPlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!planTitle.trim()) return;
    onAddPlannerItem({
      date: selectedDay,
      title: planTitle.trim(),
      ...(planTime ? { startTime: planTime } : {}),
      done: false,
      kind: planKind,
    });
    setPlanTitle('');
    setPlanTime('');
  };

  return (
    <div className="space-y-3 sm:space-y-5">
      {/* Book Cover Header, 2D/3D Switch & Bookmark Tabs */}
      <section className="bl-card rounded-2xl p-3.5 sm:p-5 flex flex-col gap-3 sm:gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div
              className="w-11 h-12 rounded-r-lg rounded-l-[3px] flex items-center justify-center shadow-md shrink-0 relative overflow-hidden bl-book-grain"
              style={{ background: bookPalette.coverBg, color: bookPalette.accent }}
              aria-hidden="true"
            >
              <span
                className="absolute left-0 top-0 bottom-0 w-1.5"
                style={{ background: bookPalette.spineBg }}
              />
              {isBookLocked ? (
                <Lock className="w-4 h-4 ml-1" />
              ) : (
                <Feather className="w-4 h-4 ml-1" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="font-editorial text-lg font-semibold text-slate-900 dark:text-slate-100 leading-tight truncate">
                {bookSettings.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                <span>by {bookSettings.author}</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-num">{journalEntries.length} notes</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-num">{todoStats.active} to-dos</span>
                <span aria-hidden="true"> · </span>
                <span className="font-mono-num">{plannerItems.length} plans</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 2D / 3D Book Toggle */}
            <div
              data-tour="journal-mode"
              role="group"
              aria-label="Journal view mode"
              className="inline-flex items-center gap-0.5 p-1 rounded-xl bl-card-inset"
            >
              <button
                type="button"
                aria-pressed={activeViewMode === '2d'}
                onClick={() => handleSetViewMode('2d')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  activeViewMode === '2d'
                    ? 'bg-amber-500/18 dark:bg-amber-400/20 text-amber-800 dark:text-amber-200 border border-amber-500/30'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>2D</span>
              </button>
              <button
                type="button"
                aria-pressed={activeViewMode === '3d'}
                onClick={() => handleSetViewMode('3d')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  activeViewMode === '3d'
                    ? 'bg-amber-500/18 dark:bg-amber-400/20 text-amber-800 dark:text-amber-200 border border-amber-500/30'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>3D Book</span>
              </button>
            </div>

            {!isBookLocked && (
              <button
                type="button"
                onClick={() => setBookSettingsOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bl-card-inset text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white whitespace-nowrap cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Customize</span>
              </button>
            )}

            {bookSettings.lockEnabled && isUnlocked && (
              <button
                type="button"
                onClick={handleLockBookNow}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bl-card-inset text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 whitespace-nowrap cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Lock</span>
              </button>
            )}
          </div>
        </div>

        {/* Section Tabs (shown once unlocked or when no lock is set) */}
        {!isBookLocked && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-white/8">
            <div
              role="tablist"
              aria-label="Journal workspace sections"
              className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bl-card-inset w-full sm:w-auto"
            >
              {[
                { id: 'reflection' as const, label: 'Notes', icon: BookOpen },
                { id: 'todos' as const, label: 'To-Do', icon: CheckSquare },
                { id: 'planner' as const, label: 'Planner', icon: CalendarDays },
              ].map(({ id, label, icon: Icon }) => {
                const active = subTab === id;
                return (
                  <button
                    key={id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => {
                      setSubTab(id);
                      if (id !== 'reflection') setWritingFromBook(false);
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-amber-500/18 dark:bg-amber-400/20 text-amber-800 dark:text-amber-200 border border-amber-500/30 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            {activeViewMode === '3d' && subTab === 'reflection' && writingFromBook && (
              <button
                type="button"
                onClick={() => {
                  resetJournalForm();
                  setWritingFromBook(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/10 whitespace-nowrap cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Back to 3D Book</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* 3D BOOK MODE (handles both locked cover & open flipping spreads) */}
      {activeViewMode === '3d' && (isBookLocked || (subTab === 'reflection' && !writingFromBook)) && (
        <JournalBook3D
          entries={journalEntries}
          settings={bookSettings}
          isLocked={isBookLocked}
          onUnlock={() => setIsUnlocked(true)}
          onLockNow={handleLockBookNow}
          onOpenSettings={() => setBookSettingsOpen(true)}
          onWriteNew={() => {
            resetJournalForm();
            setSubTab('reflection');
            setWritingFromBook(true);
          }}
          onEditEntry={handleEditEntry}
          onDeleteEntry={onDeleteJournalEntry}
        />
      )}

      {/* 2D LOCK SCREEN (hides entries, photos, videos, to-dos & planner when locked) */}
      {activeViewMode === '2d' && isBookLocked && (
        <section className="bl-card rounded-2xl p-8 sm:p-12 flex flex-col items-center text-center gap-5">
          <div
            className={`w-16 h-20 rounded-r-lg rounded-l-[3px] flex items-center justify-center shadow-xl bl-book-grain relative overflow-hidden ${
              lock2dShake ? 'bl-book-shake' : ''
            }`}
            style={{ background: bookPalette.coverBg, color: bookPalette.accent }}
            aria-hidden="true"
          >
            <span
              className="absolute left-0 top-0 bottom-0 w-2"
              style={{ background: bookPalette.spineBg }}
            />
            <Lock className="w-6 h-6 ml-1" />
          </div>
          <div className="space-y-1 max-w-sm">
            <h3 className="font-editorial text-xl font-semibold text-slate-900 dark:text-slate-50">
              {bookSettings.title} is locked
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              By {bookSettings.author} · Enter your PIN to view your pages, photos, and videos.
            </p>
          </div>
          <form onSubmit={handleUnlock2d} className="w-full max-w-xs space-y-3">
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={lock2dPin}
              onChange={(e) => setLock2dPin(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter PIN"
              aria-label="Journal unlock PIN"
              className="w-full px-4 py-2.5 text-center text-base font-mono-num tracking-[0.35em] rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            {lock2dError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {lock2dError}
              </p>
            )}
            <button
              type="submit"
              disabled={lock2dVerifying || lock2dPin.length < 4}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-sm font-semibold disabled:opacity-45 whitespace-nowrap cursor-pointer"
            >
              <LockOpen className="w-4 h-4" />
              <span>{lock2dVerifying ? 'Unlocking…' : 'Unlock Journal'}</span>
            </button>
          </form>
        </section>
      )}

      {/* TAB 1: LINED NOTEPAD REFLECTION JOURNAL (2D or writing from 3D Book) */}
      {!isBookLocked && subTab === 'reflection' && (activeViewMode === '2d' || writingFromBook) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Spiral-Bound Lined Notepad Composer */}
          <form
            onSubmit={handleSubmitJournal}
            className="lg:col-span-5 bl-notepad-sheet rounded-2xl overflow-hidden"
          >
            <BinderRings count={9} />

            {/* Notepad header strip with date stamp */}
            <div className="pl-12 pr-4 sm:pr-5 pb-3 pt-1 flex items-center justify-between gap-2 border-b border-amber-500/20 dark:border-amber-400/15">
              <div>
                <p className="text-[10px] font-mono-num uppercase tracking-[0.14em] text-amber-700 dark:text-amber-400">
                  {editingEntryId ? 'Editing Page' : 'Daily Page'}
                </p>
                <p className="font-editorial text-sm font-semibold text-stone-800 dark:text-slate-100">
                  {formatWeekdayShort(entryDate)} · {formatShortDateLabel(entryDate)}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {editingEntryId && (
                  <button
                    type="button"
                    onClick={resetJournalForm}
                    className="px-2 py-1 rounded-md text-[11px] font-medium text-stone-500 hover:text-stone-800 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <input
                  id="journal-date"
                  type="date"
                  aria-label="Entry date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="px-2 py-1 text-[11px] font-mono-num rounded-md bg-stone-100/80 dark:bg-slate-900/60 border border-stone-300/70 dark:border-white/10 text-stone-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="pl-12 pr-4 sm:pr-5 py-4 space-y-4">
              {/* Mood Stamp Row */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {MOOD_LIST.map((m) => {
                    const meta = JOURNAL_MOOD_META[m];
                    const active = entryMood === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setEntryMood(m)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium border transition-all cursor-pointer ${
                          active
                            ? 'border-amber-500/70 bg-amber-500/18 text-stone-900 dark:text-amber-100 shadow-xs'
                            : 'border-stone-300/70 dark:border-white/10 bg-white/60 dark:bg-white/4 text-stone-500 dark:text-slate-400 hover:border-amber-400/50'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>

                {entryMood === 'other' && (
                  <div className="pt-0.5">
                    <label htmlFor="journal-custom-mood" className="sr-only">
                      Describe how you feel
                    </label>
                    <input
                      id="journal-custom-mood"
                      type="text"
                      maxLength={MAX_CUSTOM_MOOD_LENGTH}
                      value={entryCustomMood}
                      onChange={(e) => setEntryCustomMood(e.target.value)}
                      placeholder="How are you feeling? (e.g., Excited, Tired, Hopeful)"
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-purple-400/55 bg-purple-50/55 dark:bg-purple-950/25 text-stone-900 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-purple-500/60"
                    />
                  </div>
                )}
              </div>

              {/* Editorial Title Line (no boxy border) */}
              <div>
                <label htmlFor="journal-title" className="sr-only">
                  Title
                </label>
                <input
                  id="journal-title"
                  type="text"
                  maxLength={140}
                  value={entryTitle}
                  onChange={(e) => setEntryTitle(e.target.value)}
                  placeholder="Give this page a title..."
                  className="font-editorial w-full bg-transparent border-0 border-b border-stone-300/90 dark:border-white/15 pb-1.5 text-lg font-semibold text-stone-900 dark:text-slate-50 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Templates & Prompt Starter Chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTemplateDraft(null);
                    setTemplatesOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-500/20 text-amber-900 dark:text-amber-200 border border-amber-500/35 hover:bg-amber-500/30 transition-colors cursor-pointer"
                >
                  <FileText className="w-3 h-3" />
                  <span>Templates</span>
                </button>
                <button
                  type="button"
                  onClick={() => applyJournalTemplate(BUILT_IN_JOURNAL_TEMPLATES[0])}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-rose-500/12 text-rose-700 dark:text-rose-300 hover:bg-rose-500/22 transition-colors cursor-pointer"
                >
                  <Film className="w-2.5 h-2.5" />
                  <span>Last 2026 Videos</span>
                </button>
                {REFLECTION_PROMPTS.slice(0, 2).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() =>
                      setEntryContent((prev) =>
                        prev.trim() ? `${prev.trim()}\n\n${prompt}\n` : `${prompt}\n`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-amber-800 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/22 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    {prompt}
                  </button>
                ))}
              </div>

              {/* Ruled Notepad Writing Area */}
              <div>
                <label htmlFor="journal-content" className="sr-only">
                  Thoughts and reflection
                </label>
                <textarea
                  id="journal-content"
                  rows={6}
                  maxLength={4000}
                  value={entryContent}
                  onChange={(e) => setEntryContent(e.target.value)}
                  placeholder="Dear notepad, write freely about your day, money wins, lessons, or anything on your mind..."
                  className="bl-notepad-lined-textarea w-full bg-transparent border-0 text-sm text-stone-800 dark:text-slate-100 placeholder:text-stone-400 dark:placeholder:text-slate-500 focus:outline-none resize-y"
                />
                <div className="flex items-center justify-end text-[10px] font-mono-num text-stone-400 dark:text-slate-500 mt-1">
                  {wordCount} {wordCount === 1 ? 'word' : 'words'}
                </div>
              </div>

              {/* Sticky-note highlight strip */}
              <div className="bl-notepad-sticky rounded-lg px-3 py-2 space-y-1">
                <label
                  htmlFor="journal-gratitude"
                  className="block text-[10px] font-mono-num uppercase tracking-wider font-semibold text-amber-800 dark:text-amber-300"
                >
                  Daily Highlight / Gratitude
                </label>
                <input
                  id="journal-gratitude"
                  type="text"
                  maxLength={600}
                  value={entryGratitude}
                  onChange={(e) => setEntryGratitude(e.target.value)}
                  placeholder="Something good from today..."
                  className="w-full bg-transparent border-0 text-xs text-stone-800 dark:text-amber-100 placeholder:text-amber-800/50 dark:placeholder:text-amber-200/40 focus:outline-none"
                />
              </div>

              {/* Hidden file pickers — NO capture attribute so phones open internal gallery/storage */}
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*,video/*"
                multiple
                onChange={handleGalleryPick}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
              <input
                ref={photoInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                multiple
                onChange={handlePhotoPick}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />
              <input
                ref={videoInputRef}
                type="file"
                accept={VIDEO_FILE_INPUT_ACCEPT}
                onChange={handleVideoPick}
                className="sr-only"
                tabIndex={-1}
                aria-hidden="true"
              />

              {/* Camera, Gallery (Photos & Videos), Music & Template Controls */}
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={mediaUploading}
                    onClick={() => setCameraOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-stone-300/80 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] text-stone-700 dark:text-slate-200 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    <span>Camera</span>
                  </button>
                  <button
                    type="button"
                    disabled={mediaUploading}
                    onClick={() => galleryInputRef.current?.click()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                      activeTemplateHint === 'video' || activeTemplateHint === 'photo'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-900 dark:text-amber-100 ring-1 ring-amber-500/40'
                        : 'border-stone-300/80 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] text-stone-700 dark:text-slate-200 hover:border-emerald-500/60 hover:text-emerald-700 dark:hover:text-emerald-300'
                    }`}
                  >
                    <ImagePlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {entryVideoUrl
                        ? 'Gallery (Video)'
                        : entryPhotos.length > 0
                          ? `Gallery (${entryPhotos.length}/${MAX_JOURNAL_PHOTOS})`
                          : 'Gallery (Photo/Video)'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={mediaUploading}
                    onClick={() => videoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-stone-300/80 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] text-stone-700 dark:text-slate-200 hover:border-rose-500/60 hover:text-rose-700 dark:hover:text-rose-300 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Film className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                    <span>{entryVideoUrl ? 'Replace Video' : 'Video'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSongPickerOpen(true)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      entryAudioUrl
                        ? 'border-violet-500/60 bg-violet-500/15 text-violet-800 dark:text-violet-200'
                        : 'border-stone-300/80 dark:border-white/12 bg-white/70 dark:bg-white/[0.05] text-stone-700 dark:text-slate-200 hover:border-violet-500/60 hover:text-violet-700 dark:hover:text-violet-300'
                    }`}
                  >
                    <Music className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                    <span>{entryAudioUrl ? 'Change Song' : 'Song'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {(entryTitle.trim() || entryContent.trim()) && (
                    <button
                      type="button"
                      onClick={() => {
                        setTemplateDraft({
                          name: entryTitle.trim().slice(0, 60),
                          titleStarter: entryTitle.trim().slice(0, 120),
                          bodyStarter: entryContent.slice(0, 2000),
                          gratitudePrompt: entryGratitude.trim().slice(0, 260),
                          mood: entryMood,
                          mediaHint: entryVideoUrl ? 'video' : entryPhotos.length > 0 ? 'photo' : 'any',
                        });
                        setTemplatesOpen(true);
                      }}
                      className="text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                    >
                      Save current note as template
                    </button>
                  )}
                  {(entryPhotos.length > 0 || entryVideoUrl || entryAudioUrl) && !mediaUploading && (
                    <button
                      type="button"
                      onClick={() => {
                        setEntryPhotos([]);
                        setEntryVideoUrl('');
                        setEntryVideoMeta('');
                        setEntryAudioUrl('');
                        setEntryAudioTitle('');
                        setMediaError(null);
                      }}
                      className="text-[11px] font-medium text-stone-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 cursor-pointer ml-auto"
                    >
                      Remove media
                    </button>
                  )}
                </div>

                {entryAudioUrl && (
                  <div className="rounded-xl border border-violet-500/30 bg-violet-500/8 dark:bg-violet-400/10 p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-800 dark:text-violet-200 min-w-0 truncate">
                        <Music className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{entryAudioTitle || 'Attached Song'}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEntryAudioUrl('');
                          setEntryAudioTitle('');
                        }}
                        aria-label="Remove attached song"
                        className="p-0.5 text-violet-600 hover:text-rose-600 dark:text-violet-300 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <audio controls src={entryAudioUrl} preload="none" className="w-full h-8" />
                  </div>
                )}
              </div>

              {/* Live Upload Progress */}
              {mediaUploading && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 dark:bg-amber-400/10 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-stone-800 dark:text-amber-100 min-w-0 truncate">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="truncate">{mediaUploadLabel || 'Uploading…'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={cancelMediaUpload}
                      className="text-[11px] font-semibold text-stone-500 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-stone-200/90 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-200"
                      style={{ width: `${Math.max(4, mediaUploadPercent)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono-num text-stone-500 dark:text-slate-400">
                    <span>{mediaUploadBytesText}</span>
                    <span>{mediaUploadPercent}%</span>
                  </div>
                </div>
              )}

              {/* Inline Media Error */}
              {mediaError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 flex items-start justify-between gap-2 text-xs text-rose-700 dark:text-rose-300"
                >
                  <span>{mediaError}</span>
                  <button
                    type="button"
                    onClick={() => setMediaError(null)}
                    aria-label="Dismiss media error"
                    className="p-0.5 text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Composer Photo Previews */}
              {entryPhotos.length > 0 && (
                <div
                  className={`grid gap-1.5 ${
                    entryPhotos.length === 1
                      ? 'grid-cols-1'
                      : entryPhotos.length === 2 || entryPhotos.length === 4
                        ? 'grid-cols-2'
                        : 'grid-cols-3'
                  }`}
                >
                  {entryPhotos.map((url, idx) => (
                    <div
                      key={`${idx}-${url.slice(0, 24)}`}
                      className={`relative rounded-xl overflow-hidden bg-stone-200/60 dark:bg-white/5 ring-1 ring-black/8 dark:ring-white/10 group ${
                        entryPhotos.length === 1 ? 'h-48' : 'aspect-square'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxState({
                            photos: entryPhotos,
                            initialIndex: idx,
                            caption: entryTitle.trim() || undefined,
                          })
                        }
                        aria-label={`Preview photo ${idx + 1}`}
                        className="w-full h-full block cursor-pointer"
                      >
                        <img
                          src={url}
                          alt={`Attachment ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full ${entryPhotos.length === 1 ? 'object-contain bg-stone-950/90' : 'object-cover'}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEntryPhotos((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove photo ${idx + 1}`}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Composer Video Preview */}
              {entryVideoUrl && (
                <div className="relative rounded-xl overflow-hidden ring-1 ring-black/10 dark:ring-white/12 bg-black">
                  <CommunityVideoPlayer
                    src={entryVideoUrl}
                    compact
                    className="w-full max-h-64 object-contain bg-black"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setEntryVideoUrl('');
                      setEntryVideoMeta('');
                    }}
                    aria-label="Remove attached video"
                    className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/75 hover:bg-rose-600 text-white flex items-center justify-center transition-colors z-10 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  {entryVideoMeta && (
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/70 text-white text-[10px] font-mono-num pointer-events-none">
                      {entryVideoMeta}
                    </span>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={!canSaveEntry}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-sm font-semibold shadow-sm disabled:from-stone-200 disabled:to-stone-200 disabled:text-stone-500 disabled:border disabled:border-stone-300/80 dark:disabled:from-amber-500/20 dark:disabled:to-orange-500/20 dark:disabled:text-slate-300 dark:disabled:border-amber-400/20 disabled:shadow-none disabled:cursor-not-allowed transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{editingEntryId ? 'Update Page' : 'Save to Notepad'}</span>
              </button>
            </div>
          </form>

          {/* Saved Notebook Pages */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bl-card rounded-2xl p-3.5 flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={journalSearch}
                  onChange={(e) => setJournalSearch(e.target.value)}
                  placeholder="Flip through saved pages..."
                  aria-label="Search journal entries"
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <select
                aria-label="Filter journal by mood"
                value={moodFilter}
                onChange={(e) => setMoodFilter(e.target.value as 'all' | JournalMood)}
                className="px-3 py-2 text-xs rounded-lg bl-card-inset text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All moods</option>
                {MOOD_LIST.map((m) => (
                  <option key={m} value={m}>
                    {JOURNAL_MOOD_META[m].label}
                  </option>
                ))}
              </select>
            </div>

            {filteredJournal.length === 0 ? (
              <div className="bl-notepad-entry rounded-2xl p-10 text-center space-y-2 border-l-4 border-l-amber-400/70">
                <Feather className="w-6 h-6 text-amber-500 mx-auto" />
                <p className="font-editorial text-base font-semibold text-stone-800 dark:text-slate-200">
                  Your notebook is blank
                </p>
                <p className="text-xs text-stone-500 dark:text-slate-400 max-w-xs mx-auto">
                  Jot down your first thought, win, or daily highlight on the notepad page to start your journal.
                </p>
              </div>
            ) : (
              <ul className="space-y-3.5">
                {filteredJournal.map((entry) => {
                  const meta = JOURNAL_MOOD_META[entry.mood];
                  return (
                    <li
                      key={entry.id}
                      className={`bl-notepad-entry rounded-2xl border-l-4 ${MOOD_SPINE[entry.mood]} p-4 sm:p-5 space-y-2.5`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            <span className="font-mono-num px-2 py-0.5 rounded bg-stone-200/70 dark:bg-white/8 text-stone-600 dark:text-slate-300">
                              {formatWeekdayShort(entry.date)} · {entry.date}
                            </span>
                            <span className={`inline-flex items-center gap-1 font-medium ${meta.colorClass}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                              {getJournalMoodDisplay(entry)}
                            </span>
                          </div>
                          <h3 className="font-editorial mt-1.5 text-base font-semibold text-stone-900 dark:text-slate-50 leading-snug">
                            {entry.title}
                          </h3>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleEditEntry(entry)}
                            aria-label={`Edit ${entry.title}`}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-stone-200/60 dark:hover:bg-white/8 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteJournalEntry(entry.id)}
                            aria-label={`Delete ${entry.title}`}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-stone-200/60 dark:hover:bg-white/8 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {entry.content && (
                        <p className="text-sm text-stone-700 dark:text-slate-300 whitespace-pre-wrap leading-[26px]">
                          {entry.content}
                        </p>
                      )}
                      {(() => {
                        const entryMedia = sanitizeJournalMedia(entry);
                        if (entryMedia.mediaType === 'video') {
                          return (
                            <div className="rounded-xl overflow-hidden ring-1 ring-black/10 dark:ring-white/10 bg-black">
                              <CommunityVideoPlayer
                                src={entryMedia.mediaUrl}
                                compact
                                className="w-full max-h-[380px] object-contain bg-black"
                              />
                            </div>
                          );
                        }
                        const photos = getJournalEntryPhotos(entryMedia);
                        if (photos.length === 0) return null;
                        return (
                          <div
                            className={`grid gap-1.5 ${
                              photos.length === 1
                                ? 'grid-cols-1'
                                : photos.length === 2 || photos.length === 4
                                  ? 'grid-cols-2'
                                  : 'grid-cols-3'
                            }`}
                          >
                            {photos.map((url, idx) => (
                              <button
                                key={`${entry.id}-img-${idx}`}
                                type="button"
                                onClick={() =>
                                  setLightboxState({
                                    photos,
                                    initialIndex: idx,
                                    caption: entry.title,
                                  })
                                }
                                aria-label={`Open photo ${idx + 1} of ${photos.length} from ${entry.title}`}
                                className={`relative overflow-hidden rounded-xl bg-stone-200/60 dark:bg-white/5 ring-1 ring-black/6 dark:ring-white/10 group cursor-pointer ${
                                  photos.length === 1 ? 'max-h-[360px]' : 'aspect-square'
                                }`}
                              >
                                <img
                                  src={url}
                                  alt={`${entry.title} — photo ${idx + 1}`}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className={`w-full h-full ${photos.length === 1 ? 'object-contain bg-slate-950/90' : 'object-cover'}`}
                                />
                              </button>
                            ))}
                          </div>
                        );
                      })()}
                      {entry.audioUrl && isSafeAudioUrl(entry.audioUrl) && (
                        <div className="rounded-xl border border-violet-500/25 bg-violet-500/8 dark:bg-violet-400/10 p-2.5 space-y-1.5">
                          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-800 dark:text-violet-200">
                            <Music className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{entry.audioTitle || 'Journal Soundtrack'}</span>
                          </p>
                          <audio controls src={entry.audioUrl} preload="none" className="w-full h-8" />
                        </div>
                      )}
                      {entry.gratitude && (
                        <div className="bl-notepad-sticky rounded-lg px-3 py-2 text-xs text-stone-800 dark:text-amber-200">
                          <span className="font-mono-num uppercase text-[10px] tracking-wider font-semibold text-amber-800 dark:text-amber-300 mr-1.5">
                            Highlight:
                          </span>
                          {entry.gratitude}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: RULED NOTEPAD TO-DO LIST */}
      {!isBookLocked && subTab === 'todos' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={handleSubmitTodo}
            className="lg:col-span-4 bl-card rounded-2xl p-5 space-y-4"
          >
            <div>
              <h2 className="font-editorial text-base font-semibold text-slate-900 dark:text-slate-100">
                Jot Down a Task
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Everyday errands, study goals, or personal tasks separate from bills.
              </p>
            </div>

            <div>
              <label
                htmlFor="todo-title"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Task
              </label>
              <input
                id="todo-title"
                type="text"
                maxLength={180}
                value={todoTitle}
                onChange={(e) => setTodoTitle(e.target.value)}
                placeholder="e.g., Renew ARC appointment or grocery run"
                className="w-full px-3 py-2 text-sm rounded-lg bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="todo-priority"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Priority
                </label>
                <select
                  id="todo-priority"
                  value={todoPriority}
                  onChange={(e) => setTodoPriority(e.target.value as Priority)}
                  className="w-full px-3 py-2 text-xs rounded-lg bl-card-inset text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="todo-due"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Due date
                </label>
                <input
                  id="todo-due"
                  type="date"
                  value={todoDueDate}
                  onChange={(e) => setTodoDueDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono-num rounded-lg bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="todo-category"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Group
              </label>
              <input
                id="todo-category"
                type="text"
                maxLength={40}
                value={todoCategory}
                onChange={(e) => setTodoCategory(e.target.value)}
                placeholder="Personal, Work, Health, Family"
                className="w-full px-3 py-2 text-xs rounded-lg bl-card-inset text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <button
              type="submit"
              disabled={!todoTitle.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 text-sm font-semibold disabled:opacity-45 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add to Checklist</span>
            </button>
          </form>

          <div className="lg:col-span-8 bl-notepad-sheet rounded-2xl overflow-hidden">
            <BinderRings count={11} />
            <div className="pl-12 pr-4 sm:pr-6 pt-1 pb-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 dark:border-amber-400/15 pb-3">
                <div className="space-y-1.5">
                  <h2 className="font-editorial text-base font-semibold text-stone-900 dark:text-slate-100">
                    Checklist Pad ({todoStats.done}/{todoStats.total})
                  </h2>
                  <div className="w-44 h-1.5 rounded-full bg-stone-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-300"
                      style={{ width: `${todoStats.pct}%` }}
                    />
                  </div>
                </div>

                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-stone-100/80 dark:bg-slate-900/60 border border-stone-200/80 dark:border-white/10">
                  {(['active', 'all', 'done'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTodoFilter(f)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                        todoFilter === f
                          ? 'bg-white dark:bg-slate-700 text-stone-900 dark:text-slate-50 shadow-xs'
                          : 'text-stone-500 dark:text-slate-400 hover:text-stone-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {filteredTodos.length === 0 ? (
                <div className="py-10 text-center text-xs text-stone-500 dark:text-slate-400">
                  No {todoFilter === 'all' ? '' : `${todoFilter} `}tasks scribbled down yet.
                </div>
              ) : (
                <ul className="divide-y divide-stone-200/70 dark:divide-white/8">
                  {filteredTodos.map((todo) => (
                    <li key={todo.id} className="py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onToggleTodo(todo.id)}
                        className="flex items-start gap-3 text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-all ${
                            todo.done
                              ? 'bg-emerald-500 border-emerald-500 text-white'
                              : 'border-stone-400/70 dark:border-slate-500 bg-white/50 dark:bg-transparent'
                          }`}
                        >
                          {todo.done && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-medium transition-colors ${
                              todo.done
                                ? 'line-through text-stone-400 dark:text-slate-500'
                                : 'text-stone-900 dark:text-slate-100'
                            }`}
                          >
                            {todo.title}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 mt-0.5">
                            <span className="inline-flex items-center gap-1 font-medium">
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  todo.priority === 'high'
                                    ? 'bg-rose-500'
                                    : todo.priority === 'medium'
                                      ? 'bg-amber-500'
                                      : 'bg-slate-400'
                                }`}
                              />
                              {todo.priority}
                            </span>
                            {todo.category && <span>· {todo.category}</span>}
                            {todo.dueDate && <span className="font-mono-num">· Due {todo.dueDate}</span>}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTodo(todo.id)}
                        aria-label={`Delete ${todo.title}`}
                        className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-stone-200/60 dark:hover:bg-white/8 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* TAB 3: DESK-PAD WEEKLY & MONTHLY PLANNER */}
      {!isBookLocked && subTab === 'planner' && (
        <section className="space-y-5">
          <div className="bl-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={plannerMode === 'weekly' ? 'Previous week' : 'Previous month'}
                onClick={() => {
                  if (plannerMode === 'weekly') {
                    setWeekAnchor((w) => addDaysIso(w, -7));
                  } else {
                    setMonthCursor((m) => shiftYearMonth(m, -1));
                  }
                }}
                className="p-2 rounded-lg bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-editorial text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 min-w-[150px] text-center">
                {plannerMode === 'weekly'
                  ? `${formatShortDateLabel(weekDates[0])} – ${formatShortDateLabel(weekDates[6])}`
                  : formatMonthYearTitle(monthCursor)}
              </span>
              <button
                type="button"
                aria-label={plannerMode === 'weekly' ? 'Next week' : 'Next month'}
                onClick={() => {
                  if (plannerMode === 'weekly') {
                    setWeekAnchor((w) => addDaysIso(w, 7));
                  } else {
                    setMonthCursor((m) => shiftYearMonth(m, 1));
                  }
                }}
                className="p-2 rounded-lg bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setWeekAnchor(todayIso);
                  setMonthCursor(todayIso.slice(0, 7));
                  setSelectedDay(todayIso);
                }}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer"
              >
                Today
              </button>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bl-card-inset">
              {(['weekly', 'monthly'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPlannerMode(mode)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors cursor-pointer ${
                    plannerMode === mode
                      ? 'bg-amber-500/18 dark:bg-amber-400/20 text-amber-800 dark:text-amber-200 border border-amber-500/30 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 border border-transparent'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-8">
              {plannerMode === 'weekly' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {weekDates.map((iso) => {
                    const summary = getDaySummary(iso, plannerItems, bills, journalEntries);
                    const isToday = iso === todayIso;
                    const isSelected = iso === selectedDay;
                    return (
                      <div
                        key={iso}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedDay(iso)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedDay(iso);
                          }
                        }}
                        className={`bl-notepad-entry rounded-2xl p-3.5 min-h-[140px] border transition-all cursor-pointer flex flex-col gap-2 ${
                          isSelected
                            ? 'ring-2 ring-amber-500 border-amber-500/70'
                            : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-stone-200/70 dark:border-white/10">
                          <span className="text-[11px] font-mono-num uppercase tracking-wide font-semibold text-stone-500 dark:text-slate-400">
                            {formatWeekdayShort(iso)}
                          </span>
                          <span
                            className={`text-xs font-mono-num font-bold w-6 h-6 rounded-full inline-flex items-center justify-center ${
                              isToday
                                ? 'bg-amber-500 text-slate-950'
                                : 'text-stone-900 dark:text-slate-100'
                            }`}
                          >
                            {Number(iso.slice(8))}
                          </span>
                        </div>
                        <div className="space-y-1.5 flex-1">
                          {summary.plans.slice(0, 3).map((p) => (
                            <p
                              key={p.id}
                              className={`text-[11px] leading-snug line-clamp-2 ${
                                p.done
                                  ? 'line-through text-stone-400 dark:text-slate-500'
                                  : 'text-stone-700 dark:text-slate-200'
                              }`}
                            >
                              {p.startTime ? `${p.startTime} ` : ''}
                              {p.title}
                            </p>
                          ))}
                          {summary.bills.slice(0, 2).map((b) => (
                            <p key={b.id} className="text-[11px] leading-snug line-clamp-2 text-amber-700 dark:text-amber-400">
                              Bill: {b.title}
                            </p>
                          ))}
                          {summary.journals.length > 0 && (
                            <p className="text-[10px] text-emerald-600 dark:text-emerald-400">
                              {summary.journals.length} notepad page{summary.journals.length > 1 ? 's' : ''}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bl-card rounded-2xl p-3 sm:p-4">
                  <div className="grid grid-cols-7 gap-1 mb-2 text-center text-[11px] font-mono-num uppercase tracking-wider font-semibold text-slate-500 dark:text-slate-400">
                    {WEEKDAY_HEADERS.map((h) => (
                      <div key={h} className="py-1">
                        {h}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {monthCells.map((cell) => {
                      const summary = getDaySummary(cell.iso, plannerItems, bills, journalEntries);
                      const isToday = cell.iso === todayIso;
                      const isSelected = cell.iso === selectedDay;
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          onClick={() => setSelectedDay(cell.iso)}
                          className={`h-14 sm:h-16 rounded-xl p-1.5 flex flex-col items-start justify-between border transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-amber-500 bg-amber-500/12'
                              : cell.inCurrentMonth
                                ? 'border-slate-200/60 dark:border-white/6 hover:bg-slate-100/70 dark:hover:bg-white/5'
                                : 'border-transparent opacity-40 hover:opacity-70'
                          }`}
                        >
                          <span
                            className={`text-[11px] font-mono-num font-semibold w-5 h-5 rounded-full inline-flex items-center justify-center ${
                              isToday ? 'bg-amber-500 text-slate-950' : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            {cell.day}
                          </span>
                          <div className="flex items-center gap-1">
                            {summary.plans.length > 0 && (
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-500" title="Plans" />
                            )}
                            {summary.bills.length > 0 && (
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title="Bills due" />
                            )}
                            {summary.journals.length > 0 && (
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Notepad" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-white/8 flex flex-wrap gap-4 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-sky-500" />
                      Plans
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      Bills due
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Notepad
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Selected Day Tear-Off Sheet */}
            <div className="xl:col-span-4 bl-notepad-sheet rounded-2xl overflow-hidden">
              <BinderRings count={7} />
              <div className="pl-12 pr-4 sm:pr-5 pt-1 pb-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-amber-500/20 dark:border-amber-400/15">
                  <div>
                    <h2 className="font-editorial text-base font-semibold text-stone-900 dark:text-slate-100">
                      {formatShortDateLabel(selectedDay)}
                    </h2>
                    <p className="text-[11px] text-stone-500 dark:text-slate-400 font-mono-num">
                      {formatWeekdayShort(selectedDay)} · {selectedDay}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEntryDate(selectedDay);
                      setSubTab('reflection');
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/22 cursor-pointer"
                  >
                    + Write Note
                  </button>
                </div>

                <form onSubmit={handleSubmitPlan} className="space-y-2.5">
                  <input
                    type="text"
                    maxLength={180}
                    value={planTitle}
                    onChange={(e) => setPlanTitle(e.target.value)}
                    placeholder="Add a plan, habit, or goal..."
                    className="w-full px-3 py-2 text-xs rounded-lg bg-white/70 dark:bg-slate-900/60 border border-stone-300/70 dark:border-white/10 text-stone-900 dark:text-slate-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={planTime}
                      onChange={(e) => setPlanTime(e.target.value)}
                      aria-label="Start time"
                      className="px-2.5 py-1.5 text-xs font-mono-num rounded-lg bg-white/70 dark:bg-slate-900/60 border border-stone-300/70 dark:border-white/10 text-stone-900 dark:text-slate-100"
                    />
                    <select
                      aria-label="Plan type"
                      value={planKind}
                      onChange={(e) => setPlanKind(e.target.value as PlannerItem['kind'])}
                      className="flex-1 px-2.5 py-1.5 text-xs rounded-lg bg-white/70 dark:bg-slate-900/60 border border-stone-300/70 dark:border-white/10 text-stone-800 dark:text-slate-100"
                    >
                      {PLAN_KINDS.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={!planTitle.trim()}
                      className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-xs font-semibold disabled:opacity-45 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </form>

                <div className="space-y-3 pt-2 border-t border-stone-200/70 dark:border-white/10">
                  {selectedDaySummary.plans.length > 0 ? (
                    <ul className="space-y-2">
                      {selectedDaySummary.plans.map((p) => (
                        <li key={p.id} className="flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => onTogglePlannerItem(p.id)}
                            className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                          >
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                p.done
                                  ? 'bg-emerald-500 border-emerald-500 text-white'
                                  : 'border-stone-400/70 dark:border-slate-500'
                              }`}
                            >
                              {p.done && <Check className="w-3 h-3" />}
                            </span>
                            <span
                              className={`truncate ${
                                p.done
                                  ? 'line-through text-stone-400 dark:text-slate-500'
                                  : 'text-stone-800 dark:text-slate-100'
                              }`}
                            >
                              {p.startTime ? `${p.startTime} · ` : ''}
                              {p.title}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePlannerItem(p.id)}
                            aria-label={`Delete ${p.title}`}
                            className="p-1 text-stone-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-stone-500 dark:text-slate-400">
                      Nothing planned for this day yet.
                    </p>
                  )}

                  {selectedDaySummary.bills.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-stone-200/70 dark:border-white/10">
                      <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        Bills due
                      </p>
                      {selectedDaySummary.bills.map((b) => (
                        <div key={b.id} className="flex items-center justify-between text-xs text-stone-700 dark:text-slate-300">
                          <span className="truncate">{b.title}</span>
                          {typeof b.amount === 'number' && (
                            <span className="font-mono-num shrink-0 ml-2">
                              {formatCurrency(b.amount, b.currency)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedDaySummary.journals.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-stone-200/70 dark:border-white/10">
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Notepad Pages
                      </p>
                      {selectedDaySummary.journals.map((j) => {
                        const label = getJournalEntryMediaLabel(j);
                        return (
                          <button
                            key={j.id}
                            type="button"
                            onClick={() => handleEditEntry(j)}
                            className="w-full flex items-center justify-between gap-2 text-left text-xs text-stone-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                          >
                            <span className="truncate">{j.title}</span>
                            {label && (
                              <span className="text-[10px] font-mono-num text-stone-400 dark:text-slate-500 shrink-0">
                                {label}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {lightboxState && (
        <CommunityPhotoLightbox
          photos={lightboxState.photos}
          initialIndex={lightboxState.initialIndex}
          caption={lightboxState.caption}
          onClose={() => setLightboxState(null)}
        />
      )}

      <JournalBookSettingsModal
        open={bookSettingsOpen}
        settings={bookSettings}
        onClose={() => setBookSettingsOpen(false)}
        onSave={handleSaveBookSettings}
      />

      <CommunityCameraModal
        open={cameraOpen}
        title="Journal Camera"
        allowLayoutMode
        onCapture={(file) => void handleCameraCapture(file)}
        onClose={() => setCameraOpen(false)}
      />

      <CommunitySongPickerModal
        open={songPickerOpen}
        selectedAudioUrl={entryAudioUrl}
        onSelectSong={({ audioUrl, audioTitle }) => {
          setEntryAudioUrl(audioUrl);
          setEntryAudioTitle(audioTitle);
          onToast?.(`Attached song: ${audioTitle}`);
        }}
        onClose={() => setSongPickerOpen(false)}
        onToast={(msg) => onToast?.(msg)}
      />

      <JournalTemplatesModal
        open={templatesOpen}
        builtInTemplates={BUILT_IN_JOURNAL_TEMPLATES}
        customTemplates={customTemplates}
        initialDraft={templateDraft}
        onApplyTemplate={applyJournalTemplate}
        onSaveCustomTemplate={handleSaveCustomTemplate}
        onDeleteCustomTemplate={handleDeleteCustomTemplate}
        onClose={() => {
          setTemplatesOpen(false);
          setTemplateDraft(null);
        }}
      />
    </div>
  );
};
