import React from 'react';
import {
  Car,
  Gem,
  GraduationCap,
  Home,
  Laptop,
  Plane,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { GoalVisualStyle, GoalVisualType } from '../types';
import {
  GOAL_VISUAL_LIST,
  getGoalStyleMeta,
  getGoalStyleOptions,
  sanitizeGoalVisualStyle,
} from '../utils/goalVisual';

export const GoalVisualIcon: React.FC<{ type?: GoalVisualType; className?: string }> = ({
  type = 'jar',
  className = 'w-4 h-4',
}) => {
  switch (type) {
    case 'house':
      return <Home className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'travel':
      return <Plane className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    case 'ring':
      return <Gem className={className} />;
    case 'education':
      return <GraduationCap className={className} />;
    case 'vault':
      return <ShieldCheck className={className} />;
    case 'jar':
    default:
      return <Sparkles className={className} />;
  }
};

interface GoalVisualPickerProps {
  value: GoalVisualType;
  onChange: (next: GoalVisualType) => void;
  styleValue?: GoalVisualStyle;
  onStyleChange?: (next: GoalVisualStyle) => void;
  region?: 'PH' | 'TW';
  compact?: boolean;
}

export const GoalVisualPicker: React.FC<GoalVisualPickerProps> = ({
  value,
  onChange,
  styleValue = 'classic',
  onStyleChange,
  region = 'PH',
  compact = false,
}) => {
  const safeStyle = sanitizeGoalVisualStyle(styleValue);
  const styleOptions = getGoalStyleOptions(value);
  const activeStyleMeta = getGoalStyleMeta(value, safeStyle);
  const activeClasses =
    region === 'PH'
      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shadow-xs'
      : 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300 shadow-xs';

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div
        role="radiogroup"
        aria-label="Choose 3D goal model"
        className={`grid ${compact ? 'grid-cols-4 gap-1.5' : 'grid-cols-4 sm:grid-cols-8 gap-1.5'}`}
      >
        {GOAL_VISUAL_LIST.map((opt) => {
          const selected = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={selected}
              title={opt.hint}
              onClick={() => onChange(opt.id)}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl border transition-all cursor-pointer ${
                compact ? 'py-2 px-1.5' : 'py-2.5 px-2'
              } ${
                selected
                  ? activeClasses
                  : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-900/50 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
              }`}
            >
              <GoalVisualIcon type={opt.id} className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
              <span className="text-[10px] font-medium leading-none truncate max-w-full">
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>

      {onStyleChange && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[10px]">
            <span className="font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Style
            </span>
            <span className="text-slate-400 dark:text-slate-500 truncate">
              {activeStyleMeta.hint}
            </span>
          </div>
          <div
            role="radiogroup"
            aria-label="Choose 3D goal style"
            className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
          >
            {styleOptions.map((st) => {
              const selected = safeStyle === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  title={st.hint}
                  onClick={() => onStyleChange(st.id)}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 transition-all cursor-pointer text-left ${
                    selected
                      ? activeClasses
                      : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-900/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full shrink-0 border border-black/10 dark:border-white/15 shadow-xs"
                    style={{
                      background: `linear-gradient(135deg, ${st.swatchPrimary} 50%, ${st.swatchAccent} 50%)`,
                    }}
                    aria-hidden="true"
                  />
                  <span className="text-[11px] font-medium leading-none truncate">
                    {st.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
