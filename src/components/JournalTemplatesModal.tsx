import React, { useEffect, useState } from 'react';
import {
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { JournalMood } from '../types';
import { JOURNAL_MOOD_META } from '../utils/journal';
import {
  type JournalTemplate,
  type JournalTemplateMediaHint,
} from '../utils/journalTemplates';

interface JournalTemplatesModalProps {
  open: boolean;
  builtInTemplates: ReadonlyArray<JournalTemplate>;
  customTemplates: ReadonlyArray<JournalTemplate>;
  initialDraft?: Partial<JournalTemplate> | null;
  onApplyTemplate: (template: JournalTemplate) => void;
  onSaveCustomTemplate: (template: JournalTemplate) => void;
  onDeleteCustomTemplate: (templateId: string) => void;
  onClose: () => void;
}

const MOOD_OPTIONS: JournalMood[] = ['great', 'good', 'calm', 'grateful', 'stressed', 'other'];

export const JournalTemplatesModal: React.FC<JournalTemplatesModalProps> = ({
  open,
  builtInTemplates,
  customTemplates,
  initialDraft,
  onApplyTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  onClose,
}) => {
  const [view, setView] = useState<'browse' | 'editor'>('browse');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [mood, setMood] = useState<JournalMood>('grateful');
  const [titleStarter, setTitleStarter] = useState('');
  const [bodyStarter, setBodyStarter] = useState('');
  const [gratitudePrompt, setGratitudePrompt] = useState('');
  const [mediaHint, setMediaHint] = useState<JournalTemplateMediaHint>('video');

  useEffect(() => {
    if (!open) return;
    if (initialDraft) {
      setEditingId(null);
      setName(initialDraft.name || '');
      setDescription(initialDraft.description || '');
      setMood(initialDraft.mood || 'good');
      setTitleStarter(initialDraft.titleStarter || '');
      setBodyStarter(initialDraft.bodyStarter || '');
      setGratitudePrompt(initialDraft.gratitudePrompt || '');
      setMediaHint(initialDraft.mediaHint || 'any');
      setView('editor');
    } else {
      setView('browse');
    }
  }, [open, initialDraft]);

  if (!open) return null;

  const openNewEditor = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setMood('grateful');
    setTitleStarter('');
    setBodyStarter('');
    setGratitudePrompt('');
    setMediaHint('video');
    setView('editor');
  };

  const openEditEditor = (tpl: JournalTemplate) => {
    setEditingId(tpl.id);
    setName(tpl.name);
    setDescription(tpl.description);
    setMood(tpl.mood);
    setTitleStarter(tpl.titleStarter);
    setBodyStarter(tpl.bodyStarter);
    setGratitudePrompt(tpl.gratitudePrompt || '');
    setMediaHint(tpl.mediaHint);
    setView('editor');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const saved: JournalTemplate = {
      id: editingId || `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.slice(0, 60),
      description: description.trim().slice(0, 140),
      mood,
      titleStarter: (titleStarter.trim() || cleanName).slice(0, 120),
      bodyStarter: bodyStarter.slice(0, 2000),
      ...(gratitudePrompt.trim() ? { gratitudePrompt: gratitudePrompt.trim().slice(0, 260) } : {}),
      mediaHint,
      isBuiltIn: false,
      updatedAt: new Date().toISOString(),
    };
    onSaveCustomTemplate(saved);
    setView('browse');
  };

  const renderMediaBadge = (hint: JournalTemplateMediaHint) => {
    if (hint === 'video') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-rose-500/12 text-rose-600 dark:text-rose-300">
          <Film className="w-3 h-3" />
          Video
        </span>
      );
    }
    if (hint === 'photo') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
          <ImageIcon className="w-3 h-3" />
          Photos
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/12 text-amber-700 dark:text-amber-300">
        <Layers className="w-3 h-3" />
        Any media
      </span>
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Journal templates"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bl-card shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 pt-4 pb-3 border-b border-slate-200/70 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 text-slate-950 flex items-center justify-center shadow-sm shrink-0">
              <FileText className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                {view === 'editor'
                  ? editingId
                    ? 'Edit Template'
                    : 'Create Journal Template'
                  : 'Journal Templates'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {view === 'editor'
                  ? 'Reusable layout for your videos, photos, and notes'
                  : 'Pick a starter like Last 2026 Videos or create your own'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {view === 'browse' && (
              <button
                type="button"
                onClick={openNewEditor}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-xs font-bold hover:brightness-105 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close templates modal"
              className="w-8 h-8 rounded-full bl-card-inset flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {view === 'browse' ? (
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
            {/* Custom Templates */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  My Templates ({customTemplates.length})
                </h3>
                <button
                  type="button"
                  onClick={openNewEditor}
                  className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  + Create template
                </button>
              </div>
              {customTemplates.length === 0 ? (
                <button
                  type="button"
                  onClick={openNewEditor}
                  className="w-full p-4 rounded-2xl border border-dashed border-amber-400/50 bg-amber-500/5 hover:bg-amber-500/10 text-left flex items-center gap-3 transition-colors cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Build your own custom template
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Save a reusable format for year-end video recaps, trips, or monthly logs.
                    </p>
                  </div>
                </button>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {customTemplates.map((tpl) => {
                    const meta = JOURNAL_MOOD_META[tpl.mood];
                    return (
                      <div
                        key={tpl.id}
                        className="rounded-2xl bl-card-inset p-3.5 flex flex-col justify-between gap-2.5"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                              {tpl.name}
                            </p>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditEditor(tpl)}
                                aria-label={`Edit ${tpl.name}`}
                                className="p-1 rounded-md text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteCustomTemplate(tpl.id)}
                                aria-label={`Delete ${tpl.name}`}
                                className="p-1 rounded-md text-slate-400 hover:text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {tpl.description && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                              {tpl.description}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {renderMediaBadge(tpl.mediaHint)}
                            <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${meta.colorClass}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                              {meta.label}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyTemplate(tpl);
                            onClose();
                          }}
                          className="w-full py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          Use Template
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Built-in Templates */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Ready-Made Templates
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {builtInTemplates.map((tpl) => {
                  const meta = JOURNAL_MOOD_META[tpl.mood];
                  return (
                    <div
                      key={tpl.id}
                      className="rounded-2xl bl-card-inset p-3.5 flex flex-col justify-between gap-2.5 border border-slate-200/50 dark:border-white/5"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                            {tpl.name}
                          </p>
                          {tpl.id === 'builtin-last-2026-videos' && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase bg-rose-500 text-white shrink-0">
                              2026
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                          {tpl.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {renderMediaBadge(tpl.mediaHint)}
                          <span className={`inline-flex items-center gap-1 text-[10px] font-medium ${meta.colorClass}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                            {meta.label}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyTemplate(tpl);
                          onClose();
                        }}
                        className="w-full py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:brightness-105 text-slate-950 text-xs font-bold cursor-pointer transition-all"
                      >
                        Use Template
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Template Name *
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Last 2026 Videos, Taiwan Weekend Recap"
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Short Description
              </label>
              <input
                type="text"
                maxLength={140}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What is this template for?"
                className="w-full px-3 py-2 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Default Mood
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {MOOD_OPTIONS.map((m) => {
                    const meta = JOURNAL_MOOD_META[m];
                    const active = mood === m;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMood(m)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border cursor-pointer ${
                          active
                            ? 'border-amber-500 bg-amber-500/20 text-slate-900 dark:text-amber-100'
                            : 'border-slate-300/60 dark:border-white/10 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Media Focus
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'video', label: 'Video', icon: Film },
                      { id: 'photo', label: 'Photos', icon: ImageIcon },
                      { id: 'any', label: 'Any', icon: Layers },
                    ] as const
                  ).map(({ id, label, icon: Icon }) => {
                    const active = mediaHint === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setMediaHint(id)}
                        className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          active
                            ? 'border-amber-500 bg-amber-500/20 text-slate-900 dark:text-amber-100'
                            : 'border-slate-300/60 dark:border-white/10 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Default Note Title
              </label>
              <input
                type="text"
                maxLength={120}
                value={titleStarter}
                onChange={(e) => setTitleStarter(e.target.value)}
                placeholder="e.g., Last 2026 Video Memories"
                className="w-full px-3 py-2 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Starter Prompt / Outline
              </label>
              <textarea
                rows={4}
                maxLength={2000}
                value={bodyStarter}
                onChange={(e) => setBodyStarter(e.target.value)}
                placeholder="Favorite moment in this video:&#10;&#10;Lessons from 2026:&#10;&#10;Hopes for 2027:"
                className="w-full px-3 py-2 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-y"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Daily Highlight / Gratitude Line
              </label>
              <input
                type="text"
                maxLength={260}
                value={gratitudePrompt}
                onChange={(e) => setGratitudePrompt(e.target.value)}
                placeholder="Optional highlight line"
                className="w-full px-3 py-2 text-xs rounded-xl bl-card-inset text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
              <button
                type="button"
                onClick={() => setView('browse')}
                className="px-4 py-2 rounded-xl bl-card-inset text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={!name.trim()}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-xs font-bold hover:brightness-105 disabled:opacity-45 cursor-pointer"
              >
                {editingId ? 'Save Changes' : 'Save Template'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
