import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Plus,
  RotateCw,
  Trash2,
} from 'lucide-react';
import {
  TRANSACTION_CATEGORIES,
  type Currency,
  type Priority,
  type TaskItem,
} from '../types';
import { formatCurrency } from '../utils/finance';
import { CategoryIconBadge } from './Logos';

interface TasksViewProps {
  tasks: TaskItem[];
  activeMonth: string;
  onAddTask: (task: Omit<TaskItem, 'id'>) => void;
  onToggleTask: (id: string) => void;
  onPayAndLogTask: (task: TaskItem) => void;
  onDeleteTask: (id: string) => void;
}

export const TasksView: React.FC<TasksViewProps> = ({
  tasks,
  activeMonth,
  onAddTask,
  onToggleTask,
  onPayAndLogTask,
  onDeleteTask,
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed'>('all');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(`${activeMonth}-25`);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<Currency>('NTD');
  const [category, setCategory] = useState<string>('Rent & Utilities');
  const [priority, setPriority] = useState<Priority>('medium');
  const [recurring, setRecurring] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const stats = useMemo(() => {
    let pendingNtd = 0;
    let pendingPhp = 0;
    let pendingCount = 0;
    let completedCount = 0;
    for (const t of tasks) {
      if (t.completed) {
        completedCount++;
      } else {
        pendingCount++;
        if (t.amount && t.amount > 0) {
          if (t.currency === 'NTD') pendingNtd += t.amount;
          else pendingPhp += t.amount;
        }
      }
    }
    return { pendingNtd, pendingPhp, pendingCount, completedCount };
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (filter === 'pending') return !t.completed;
        if (filter === 'completed') return t.completed;
        return true;
      })
      .sort((a, b) => {
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [tasks, filter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Enter a bill or reminder title.');
      return;
    }
    if (!dueDate) {
      setError('Select a due date.');
      return;
    }
    const parsedAmt = amount.trim() ? Number(amount) : undefined;
    if (parsedAmt !== undefined && (!Number.isFinite(parsedAmt) || parsedAmt < 0)) {
      setError('Amount must be zero or positive.');
      return;
    }

    onAddTask({
      title: title.trim(),
      dueDate,
      amount: parsedAmt && parsedAmt > 0 ? parsedAmt : undefined,
      currency,
      category,
      priority,
      completed: false,
      recurring,
    });

    setTitle('');
    setAmount('');
    setError(null);
  };

  return (
    <div className="space-y-3.5 sm:space-y-6">
      {/* Compact Summary Metrics Strip (single slim row on phone) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <div className="bl-card rounded-xl sm:rounded-2xl px-2.5 py-2 sm:p-5 min-w-0">
          <p className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
            <span className="sm:hidden">TW Bills</span>
            <span className="hidden sm:inline">Upcoming Taiwan Bills · NTD</span>
          </p>
          <p className="mt-0.5 sm:mt-1.5 text-xs sm:text-2xl font-semibold font-mono-num text-slate-900 dark:text-slate-100 truncate">
            {formatCurrency(stats.pendingNtd, 'NTD')}
          </p>
        </div>
        <div className="bl-card rounded-xl sm:rounded-2xl px-2.5 py-2 sm:p-5 min-w-0">
          <p className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
            <span className="sm:hidden">PH Bills</span>
            <span className="hidden sm:inline">Upcoming Philippines Bills · PHP</span>
          </p>
          <p className="mt-0.5 sm:mt-1.5 text-xs sm:text-2xl font-semibold font-mono-num text-emerald-600 dark:text-emerald-400 truncate">
            {formatCurrency(stats.pendingPhp, 'PHP')}
          </p>
        </div>
        <div className="bl-card rounded-xl sm:rounded-2xl px-2.5 py-2 sm:p-5 min-w-0">
          <p className="text-[10px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
            <span className="sm:hidden">Done</span>
            <span className="hidden sm:inline">Checklist Progress</span>
          </p>
          <p className="mt-0.5 sm:mt-1.5 text-xs sm:text-2xl font-semibold font-mono-num text-slate-900 dark:text-slate-100 truncate">
            {stats.completedCount} / {tasks.length}
          </p>
          <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {stats.pendingCount} pending reminder{stats.pendingCount === 1 ? '' : 's'}
          </p>
        </div>
      </div>

      {/* Add Bill / Task Form */}
      <form
        data-tour="tasks-form"
        onSubmit={handleSubmit}
        noValidate
        className="bl-card rounded-2xl p-3.5 sm:p-5 space-y-3 sm:space-y-4"
      >
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Add Daily Task or Bill Reminder
        </h2>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-3">
          <div className="col-span-2 lg:col-span-2">
            <label htmlFor="task-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Task or Bill Name
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Pay Chunghwa Fiber or Maya Mission"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label htmlFor="task-due" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Due Date
            </label>
            <input
              id="task-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div>
            <label htmlFor="task-amount" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Amount (optional)
            </label>
            <div className="flex gap-1.5">
              <input
                id="task-amount"
                type="number"
                min="0"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full px-2.5 py-2 text-sm font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <select
                aria-label="Reminder currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="px-2 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                <option value="NTD">NTD</option>
                <option value="PHP">PHP</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="task-category" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Category
            </label>
            <select
              id="task-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {TRANSACTION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="task-priority" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Priority
            </label>
            <select
              id="task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={recurring}
              onChange={(e) => setRecurring(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-700 text-sky-600 focus:ring-sky-500"
            />
            Monthly recurring bill
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Add Reminder
          </button>
        </div>
      </form>

      {/* Filter & Task List */}
      <div className="bl-card rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Scheduled Bills & Tasks
          </h2>
          <div
            role="group"
            aria-label="Filter tasks"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80"
          >
            {(['all', 'pending', 'completed'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3 py-1 text-xs font-medium rounded-md capitalize transition-colors ${
                  filter === f
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {visibleTasks.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No reminders in this view.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {visibleTasks.map((task) => (
              <li
                key={task.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    aria-label={
                      task.completed
                        ? `Mark "${task.title}" as pending`
                        : `Mark "${task.title}" as completed`
                    }
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      task.completed
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'border-slate-300 dark:border-slate-600 hover:border-sky-500'
                    }`}
                  >
                    {task.completed && <Check className="w-3.5 h-3.5" />}
                  </button>
                  <CategoryIconBadge category={task.category} size="sm" />
                  <div className="min-w-0">
                    <p
                      className={`text-sm font-medium ${
                        task.completed
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                      <span className="font-mono-num">Due {task.dueDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>{task.category}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          task.priority === 'high'
                            ? 'text-rose-600 dark:text-rose-400 font-medium'
                            : task.priority === 'medium'
                              ? 'text-amber-600 dark:text-amber-400'
                              : ''
                        }
                      >
                        {task.priority.charAt(0).toUpperCase() + task.priority.slice(1)} priority
                      </span>
                      {task.recurring && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <RotateCw className="w-3 h-3" /> Monthly
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
                  {typeof task.amount === 'number' && task.amount > 0 && (
                    <span className="text-sm font-mono-num font-medium text-slate-800 dark:text-slate-200">
                      {formatCurrency(task.amount, task.currency)}
                    </span>
                  )}

                  {!task.completed && typeof task.amount === 'number' && task.amount > 0 && (
                    <button
                      type="button"
                      onClick={() => onPayAndLogTask(task)}
                      aria-label={`Pay and log "${task.title}"`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Pay & Log
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onDeleteTask(task.id)}
                    aria-label={`Delete "${task.title}"`}
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
