import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Feather,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  JournalEntry,
  JournalMood,
  PersonalTodo,
  PlannerItem,
  Priority,
  TaskItem,
} from '../types';
import { formatCurrency } from '../utils/finance';
import {
  addDaysIso,
  filterAndSortJournal,
  filterAndSortTodos,
  formatMonthYearTitle,
  formatShortDateLabel,
  formatWeekdayShort,
  getDaySummary,
  getMonthGrid,
  getWeekDates,
  JOURNAL_MOOD_META,
  REFLECTION_PROMPTS,
  shiftYearMonth,
  toIsoDate,
} from '../utils/journal';

interface JournalViewProps {
  journalEntries: JournalEntry[];
  personalTodos: PersonalTodo[];
  plannerItems: PlannerItem[];
  bills: TaskItem[];
  onSaveJournalEntry: (entry: JournalEntry, isNew: boolean) => void;
  onDeleteJournalEntry: (id: string) => void;
  onAddTodo: (todo: Omit<PersonalTodo, 'id' | 'createdAt'>) => void;
  onToggleTodo: (id: string) => void;
  onDeleteTodo: (id: string) => void;
  onAddPlannerItem: (item: Omit<PlannerItem, 'id'>) => void;
  onTogglePlannerItem: (id: string) => void;
  onDeletePlannerItem: (id: string) => void;
}

type JournalSubTab = 'reflection' | 'todos' | 'planner';

const MOOD_LIST: JournalMood[] = ['great', 'good', 'calm', 'grateful', 'stressed'];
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
  personalTodos,
  plannerItems,
  bills,
  onSaveJournalEntry,
  onDeleteJournalEntry,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
  onAddPlannerItem,
  onTogglePlannerItem,
  onDeletePlannerItem,
}) => {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [subTab, setSubTab] = useState<JournalSubTab>('reflection');

  // --- Reflection Journal state ---
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryDate, setEntryDate] = useState(todayIso);
  const [entryTitle, setEntryTitle] = useState('');
  const [entryContent, setEntryContent] = useState('');
  const [entryMood, setEntryMood] = useState<JournalMood>('good');
  const [entryGratitude, setEntryGratitude] = useState('');
  const [journalSearch, setJournalSearch] = useState('');
  const [moodFilter, setMoodFilter] = useState<'all' | JournalMood>('all');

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

  const resetJournalForm = () => {
    setEditingEntryId(null);
    setEntryDate(todayIso);
    setEntryTitle('');
    setEntryContent('');
    setEntryMood('good');
    setEntryGratitude('');
  };

  const handleSubmitJournal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryTitle.trim() && !entryContent.trim()) return;
    const isNew = !editingEntryId;
    const entry: JournalEntry = {
      id: editingEntryId ?? `jrn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: entryDate || todayIso,
      title: entryTitle.trim() || `Reflection · ${formatShortDateLabel(entryDate || todayIso)}`,
      content: entryContent.trim(),
      mood: entryMood,
      ...(entryGratitude.trim() ? { gratitude: entryGratitude.trim() } : {}),
      updatedAt: new Date().toISOString(),
    };
    onSaveJournalEntry(entry, isNew);
    resetJournalForm();
  };

  const handleEditEntry = (entry: JournalEntry) => {
    setEditingEntryId(entry.id);
    setEntryDate(entry.date);
    setEntryTitle(entry.title);
    setEntryContent(entry.content);
    setEntryMood(entry.mood);
    setEntryGratitude(entry.gratitude ?? '');
    setSubTab('reflection');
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
    <div className="space-y-5 sm:space-y-6">
      {/* Notebook Cover Header & Bookmark Tabs */}
      <section className="bl-card rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-sm shrink-0">
            <Feather className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-editorial text-lg font-semibold text-slate-900 dark:text-slate-100 leading-tight truncate">
              Personal Notepad
            </h2>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
              <span>
                <strong className="text-slate-800 dark:text-slate-100">{journalEntries.length}</strong> notes
              </span>
              <span>
                <strong className="text-slate-800 dark:text-slate-100">{todoStats.active}</strong> to-dos
              </span>
              <span>
                <strong className="text-slate-800 dark:text-slate-100">{plannerItems.length}</strong> plans
              </span>
            </div>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Journal workspace sections"
          className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bl-card-inset w-full md:w-auto"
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
                onClick={() => setSubTab(id)}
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
      </section>

      {/* TAB 1: LINED NOTEPAD REFLECTION JOURNAL */}
      {subTab === 'reflection' && (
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

              {/* Prompt starter chips */}
              <div className="flex flex-wrap gap-1.5">
                {REFLECTION_PROMPTS.slice(0, 3).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() =>
                      setEntryContent((prev) =>
                        prev.trim() ? `${prev.trim()}\n\n${prompt}\n` : `${prompt}\n`
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-amber-800 dark:text-amber-300 bg-amber-500/12 hover:bg-amber-500/22 transition-colors cursor-pointer"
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

              <button
                type="submit"
                disabled={!entryTitle.trim() && !entryContent.trim()}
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
                              {meta.label}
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
      {subTab === 'todos' && (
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
      {subTab === 'planner' && (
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
                      {selectedDaySummary.journals.map((j) => (
                        <button
                          key={j.id}
                          type="button"
                          onClick={() => handleEditEntry(j)}
                          className="w-full text-left text-xs text-stone-700 dark:text-slate-300 hover:text-amber-600 dark:hover:text-amber-400 truncate cursor-pointer"
                        >
                          {j.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
