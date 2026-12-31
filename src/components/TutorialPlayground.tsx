import React, { useState } from 'react';
import {
  ArrowLeftRight,
  BellRing,
  BookOpen,
  Car,
  Check,
  Heart,
  Home,
  Lock,
  LockOpen,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { TutorialIconKey } from '../utils/appTutorial';
import { DeveyAvatar } from './DeveyAvatar';

interface TutorialPlaygroundProps {
  stepId: TutorialIconKey;
  onInteract: (stepId: TutorialIconKey) => void;
  completed: boolean;
}

export const TutorialPlayground: React.FC<TutorialPlaygroundProps> = ({
  stepId,
  onInteract,
  completed,
}) => {
  // Welcome state
  const [focusGoal, setFocusGoal] = useState<string | null>(null);
  // Overview FX slider state
  const [fxNtd, setFxNtd] = useState(5000);
  // Ledger mini balance state
  const [ledgerBalance, setLedgerBalance] = useState(12500);
  const [ledgerCount, setLedgerCount] = useState(0);
  // Remit alert state
  const [targetRate, setTargetRate] = useState(1.88);
  // Bills demo state
  const [billPaid, setBillPaid] = useState(false);
  // Goals mini preview state
  const [goalChoice, setGoalChoice] = useState<'jar' | 'house' | 'toyota' | 'jeep'>('house');
  const [goalFill, setGoalFill] = useState(35);
  const [goalBurst, setGoalBurst] = useState(0);
  // Journal flip state
  const [bookMode, setBookMode] = useState<'2d' | '3d'>('3d');
  const [journalMood, setJournalMood] = useState('Grateful');
  const [customFeel, setCustomFeel] = useState('');
  // Community mini feed state
  const [socialTab, setSocialTab] = useState<'feed' | 'reels' | 'daylife'>('feed');
  const [liked, setLiked] = useState(false);
  // Devey & Lock demo state
  const [deveyReply, setDeveyReply] = useState<string | null>(null);
  const [deveyMood, setDeveyMood] = useState<'idle' | 'speaking' | 'happy'>('idle');
  const [previewLocked, setPreviewLocked] = useState(false);

  const markDone = () => onInteract(stepId);

  const renderBadge = () =>
    completed ? (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
        <Check className="w-3.5 h-3.5" aria-hidden="true" />
        Tried it
      </span>
    ) : (
      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
        Try it live
      </span>
    );

  // ==================== WELCOME ====================
  if (stepId === 'welcome') {
    const goals = [
      { id: 'save', label: 'Save for a dream', reply: 'Awesome! Check Step 6 to build a 3D House, Toyota SUV, or Jeep goal.' },
      { id: 'track', label: 'Track spending', reply: 'Smart move! Step 3 shows how to log NTD and PHP expenses in seconds.' },
      { id: 'remit', label: 'Send PH ↔ TW', reply: 'Perfect! Step 4 lets you track live rates and set target FX alerts.' },
      { id: 'journal', label: 'Journal & friends', reply: 'You will love Steps 7 and 8 — a 3D book journal plus Community chat.' },
    ];
    const selected = goals.find((g) => g.id === focusGoal);
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            What brings you here first?
          </p>
          {renderBadge()}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {goals.map((g) => {
            const active = focusGoal === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setFocusGoal(g.id);
                  markDone();
                }}
                className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium text-left transition-all active:scale-[0.98] cursor-pointer ${
                  active
                    ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                {g.label}
              </button>
            );
          })}
        </div>
        {selected && (
          <div className="flex items-center gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <DeveyAvatar size="xs" mood="happy" />
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
              {selected.reply}
            </p>
          </div>
        )}
      </div>
    );
  }

  // ==================== OVERVIEW ====================
  if (stepId === 'overview') {
    const rate = 1.84;
    const php = Math.round(fxNtd * rate);
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Live conversion preview
          </p>
          {renderBadge()}
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Taiwan</p>
            <p className="text-base font-bold font-mono-num text-slate-900 dark:text-white">
              NT${fxNtd.toLocaleString()}
            </p>
          </div>
          <ArrowLeftRight className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
          <div className="text-right">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Philippines · ₱{rate}</p>
            <p className="text-base font-bold font-mono-num text-emerald-600 dark:text-emerald-400">
              ₱{php.toLocaleString()}
            </p>
          </div>
        </div>
        <label className="block space-y-1">
          <span className="sr-only">Slide Taiwan dollar amount</span>
          <input
            type="range"
            min={500}
            max={30000}
            step={500}
            value={fxNtd}
            onChange={(e) => {
              setFxNtd(Number(e.target.value));
              markDone();
            }}
            className="w-full accent-emerald-500 cursor-pointer"
          />
          <span className="flex justify-between text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
            <span>NT$500</span>
            <span>Slide to preview</span>
            <span>NT$30,000</span>
          </span>
        </label>
      </div>
    );
  }

  // ==================== LEDGER ====================
  if (stepId === 'ledger') {
    const addSample = (delta: number) => {
      setLedgerBalance((prev) => prev + delta);
      setLedgerCount((prev) => prev + 1);
      markDone();
    };
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Tap to log a sample entry
          </p>
          {renderBadge()}
        </div>
        <div className="flex items-baseline justify-between gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Demo balance · {ledgerCount} logged
            </p>
            <p className="text-lg font-bold font-mono-num text-slate-900 dark:text-white">
              NT${ledgerBalance.toLocaleString()}
            </p>
          </div>
          {ledgerCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setLedgerBalance(12500);
                setLedgerCount(0);
              }}
              className="min-h-[32px] px-2 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Reset
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => addSample(-120)}
            className="min-h-[40px] px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:scale-95 transition-all cursor-pointer"
          >
            Coffee −120
          </button>
          <button
            type="button"
            onClick={() => addSample(-180)}
            className="min-h-[40px] px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:scale-95 transition-all cursor-pointer"
          >
            Lunch −180
          </button>
          <button
            type="button"
            onClick={() => addSample(5000)}
            className="min-h-[40px] px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 active:scale-95 transition-all cursor-pointer"
          >
            Pay +5,000
          </button>
        </div>
      </div>
    );
  }

  // ==================== REMITTANCES ====================
  if (stepId === 'remittances') {
    const liveRate = 1.84;
    const hit = liveRate >= targetRate;
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Test a target FX rate alert
          </p>
          {renderBadge()}
        </div>
        <div
          className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
            hit
              ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <BellRing
              className={`w-4 h-4 shrink-0 ${hit ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-500'}`}
              aria-hidden="true"
            />
            <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate">
              {hit
                ? `Alert triggered! Live rate ₱${liveRate} hit your target`
                : `Waiting for ₱${targetRate.toFixed(2)} (now ₱${liveRate})`}
            </span>
          </div>
        </div>
        <input
          type="range"
          min={1.74}
          max={1.96}
          step={0.01}
          value={targetRate}
          aria-label="Demo target FX rate"
          onChange={(e) => {
            setTargetRate(Number(e.target.value));
            markDone();
          }}
          className="w-full accent-amber-500 cursor-pointer"
        />
      </div>
    );
  }

  // ==================== TASKS / BILLS ====================
  if (stepId === 'tasks') {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Try one-tap Pay &amp; Log
          </p>
          {renderBadge()}
        </div>
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p
              className={`text-sm font-semibold transition-colors ${
                billPaid
                  ? 'line-through text-slate-400 dark:text-slate-500'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              Home Wi-Fi Bill
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {billPaid ? 'Marked paid · Logged to Ledger' : '₱1,499 · Due tomorrow'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setBillPaid((prev) => !prev);
              markDone();
            }}
            className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all active:scale-95 whitespace-nowrap cursor-pointer ${
              billPaid
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-600 hover:bg-rose-500 text-white'
            }`}
          >
            {billPaid ? 'Paid ✓' : 'Pay & Log'}
          </button>
        </div>
      </div>
    );
  }

  // ==================== GOALS (3D) ====================
  if (stepId === 'goals') {
    const shapes: Array<{ id: 'jar' | 'house' | 'toyota' | 'jeep'; label: string; color: string; icon: React.ComponentType<{ className?: string }> }> = [
      { id: 'jar', label: 'Jar', color: 'bg-amber-500', icon: Sparkles },
      { id: 'house', label: 'Modern House', color: 'bg-sky-500', icon: Home },
      { id: 'toyota', label: 'Toyota SUV', color: 'bg-slate-600', icon: Car },
      { id: 'jeep', label: 'Jeep 4×4', color: 'bg-emerald-600', icon: Car },
    ];
    const activeShape = shapes.find((s) => s.id === goalChoice) ?? shapes[1];
    const ActiveIcon = activeShape.icon;
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            Pick a 3D shape &amp; drop savings
          </p>
          {renderBadge()}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {shapes.map((s) => {
            const Icon = s.icon;
            const active = goalChoice === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setGoalChoice(s.id);
                  markDone();
                }}
                className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{s.label}</span>
              </button>
            );
          })}
        </div>
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div
              key={`${goalChoice}-${goalBurst}`}
              className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 transition-transform duration-200 ${activeShape.color} ${goalBurst > 0 ? 'scale-105' : ''}`}
            >
              <ActiveIcon className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-white truncate">
                  {activeShape.label}
                </span>
                <span className="font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
                  {goalFill}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${goalFill}%` }}
                />
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setGoalFill((prev) => (prev >= 100 ? 20 : Math.min(100, prev + 20)));
              setGoalBurst((prev) => prev + 1);
              markDone();
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{goalFill >= 100 ? 'Replay' : 'Deposit'}</span>
          </button>
        </div>
      </div>
    );
  }

  // ==================== JOURNAL ====================
  if (stepId === 'journal') {
    const moods = ['Great', 'Calm', 'Grateful', 'Other'];
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            {(['2d', '3d'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setBookMode(m);
                  markDone();
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  bookMode === m
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {m.toUpperCase()} View
              </button>
            ))}
          </div>
          {renderBadge()}
        </div>

        <div
          className={`rounded-xl border p-3 transition-transform duration-300 ${
            bookMode === '3d'
              ? 'border-amber-200 dark:border-amber-800/50 bg-[#fffaf0] dark:bg-slate-900 shadow-md -rotate-[0.6deg]'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <BookOpen className="w-3.5 h-3.5 text-violet-500" aria-hidden="true" />
              {bookMode === '3d' ? 'My Personal Journal · Page 1' : 'Journal Entry Card'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {journalMood === 'Other' ? customFeel.trim() || 'Your mood' : journalMood}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {moods.map((mood) => (
              <button
                key={mood}
                type="button"
                onClick={() => {
                  setJournalMood(mood);
                  markDone();
                }}
                className={`min-h-[32px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  journalMood === mood
                    ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {mood}
              </button>
            ))}
          </div>
          {journalMood === 'Other' && (
            <input
              type="text"
              value={customFeel}
              onChange={(e) => {
                setCustomFeel(e.target.value);
                markDone();
              }}
              placeholder="Write how you feel (e.g. Proud, Hopeful)..."
              className="mt-2 w-full min-h-[36px] px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-violet-500"
            />
          )}
        </div>
      </div>
    );
  }

  // ==================== COMMUNITY ====================
  if (stepId === 'community') {
    const captions: Record<'feed' | 'reels' | 'daylife', string> = {
      feed: 'Permanent posts with photos, music & @mentions.',
      reels: 'Full-screen vertical videos you can swipe through.',
      daylife: '24-hour story updates with friends & reactions.',
    };
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            {([
              ['feed', 'Feed'],
              ['reels', 'Reels'],
              ['daylife', 'Daylife 24h'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setSocialTab(id);
                  markDone();
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  socialTab === id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {renderBadge()}
        </div>
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
            {captions[socialTab]}
          </p>
          <button
            type="button"
            onClick={() => {
              setLiked((prev) => !prev);
              markDone();
            }}
            className={`min-h-[36px] px-3 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold transition-all active:scale-95 shrink-0 cursor-pointer ${
              liked
                ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 ${liked ? 'fill-current' : ''}`}
              aria-hidden="true"
            />
            <span className="tabular-nums">{liked ? 13 : 12}</span>
          </button>
        </div>
      </div>
    );
  }

  // ==================== DEVEY & SECURITY ====================
  const prompts = [
    { q: 'How much did I save?', a: 'You are doing great! Check Overview or Goals to watch every deposit add up.' },
    { q: 'Can I lock my app?', a: 'Yes! Open Settings → Security to turn on a private PIN or fingerprint lock.' },
  ];
  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          Say hi to Devey &amp; test privacy lock
        </p>
        {renderBadge()}
      </div>
      <div className="flex items-center gap-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
        <DeveyAvatar size="sm" mood={deveyMood} />
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug flex-1 min-w-0">
          {previewLocked
            ? 'Workspace hidden safely behind your PIN lock.'
            : deveyReply || 'Tap a question below to see how I help anytime.'}
        </p>
        <button
          type="button"
          aria-label={previewLocked ? 'Unlock preview' : 'Lock preview'}
          onClick={() => {
            setPreviewLocked((prev) => !prev);
            setDeveyMood('happy');
            markDone();
          }}
          className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          {previewLocked ? <Lock className="w-4 h-4 text-sky-500" /> : <LockOpen className="w-4 h-4" />}
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {prompts.map((p) => (
          <button
            key={p.q}
            type="button"
            onClick={() => {
              setPreviewLocked(false);
              setDeveyReply(p.a);
              setDeveyMood('speaking');
              markDone();
            }}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-left text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors cursor-pointer"
          >
            &ldquo;{p.q}&rdquo;
          </button>
        ))}
      </div>
    </div>
  );
};
