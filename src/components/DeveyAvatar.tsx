import React from 'react';

export type DeveyMood = 'idle' | 'listening' | 'thinking' | 'speaking' | 'happy';

interface DeveyAvatarProps {
  mood?: DeveyMood;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showStatusDot?: boolean;
  className?: string;
}

const SIZE_MAP: Record<NonNullable<DeveyAvatarProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-12 h-12',
  lg: 'w-24 h-24',
};

const DEVEY_PORTRAIT_SRC = '/assets/aistudio/image_0d1813df.webp';

/**
 * Devey — BudgetLedger's personal finance companion featuring the user's custom portrait,
 * tightly framed on Devey's smiling face, glasses, and glowing earpiece with reactive
 * mood rings and gentle live motion.
 */
export const DeveyAvatar: React.FC<DeveyAvatarProps> = ({
  mood = 'idle',
  size = 'md',
  showStatusDot = true,
  className = '',
}) => {
  const dim = SIZE_MAP[size];
  const isMini = size === 'xs';
  const isLarge = size === 'lg';

  const ringClass =
    mood === 'listening'
      ? 'ring-rose-400 shadow-[0_0_16px_rgba(251,113,133,0.55)]'
      : mood === 'thinking'
        ? 'ring-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.5)]'
        : mood === 'happy'
          ? 'ring-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.55)]'
          : mood === 'speaking'
            ? 'ring-sky-400 shadow-[0_0_16px_rgba(56,189,248,0.55)]'
            : 'ring-sky-400/75 shadow-[0_3px_12px_rgba(14,165,233,0.35)]';

  const haloClass =
    mood === 'listening'
      ? 'bg-rose-500/35'
      : mood === 'thinking'
        ? 'bg-amber-400/30'
        : mood === 'speaking' || mood === 'happy'
          ? 'bg-emerald-400/32'
          : 'bg-sky-400/22';

  const motionClass =
    mood === 'listening'
      ? 'bl-devey-listen'
      : mood === 'thinking'
        ? 'bl-devey-think'
        : mood === 'speaking'
          ? 'bl-devey-speak'
          : mood === 'happy'
            ? 'bl-devey-happy'
            : isMini
              ? ''
              : 'bl-devey-bob';

  const badgeDotClass =
    mood === 'listening'
      ? 'bg-rose-400'
      : mood === 'thinking'
        ? 'bg-amber-400'
        : mood === 'happy'
          ? 'bg-emerald-400'
          : 'bg-sky-400';

  return (
    <div
      className={`relative ${dim} inline-flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {/* Reactive outer pulse aura for active moods */}
      {!isMini && (mood === 'listening' || mood === 'speaking' || mood === 'happy') && (
        <span className={`bl-orb-pulse-ring absolute inset-0 rounded-full ${haloClass}`} />
      )}

      {/* Portrait Circle Frame */}
      <div
        className={`relative w-full h-full rounded-full overflow-hidden bg-slate-900 ${
          isMini ? 'ring-[1.5px]' : 'ring-2'
        } ${ringClass} ${motionClass}`}
      >
        <img
          src={DEVEY_PORTRAIT_SRC}
          alt="Devey"
          draggable={false}
          className="w-full h-full object-cover select-none pointer-events-none"
          style={{
            objectPosition: '54% 22%',
            transform: isLarge ? 'scale(2.1)' : 'scale(2.35)',
            transformOrigin: '54% 25%',
          }}
        />
        {/* Subtle glossy edge highlight for crisp app-avatar polish */}
        <span className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/15 via-transparent to-slate-950/20" />
      </div>

      {/* Tiny live status dot on md/lg */}
      {showStatusDot && (size === 'md' || size === 'lg') && (
        <span
          className={`absolute bottom-0 right-0 rounded-full ring-2 ring-white dark:ring-[#0B1222] ${badgeDotClass} ${
            isLarge ? 'w-4 h-4' : 'w-3 h-3'
          }`}
        />
      )}

      {/* Twinkling golden sparkle on happy / thinking */}
      {!isMini && (mood === 'happy' || mood === 'thinking') && (
        <svg
          viewBox="0 0 24 24"
          className={`pointer-events-none absolute -top-1 -right-1 ${
            isLarge ? 'w-6 h-6' : 'w-4 h-4'
          } ${mood === 'thinking' ? 'bl-devey-sparkle-spin' : 'bl-devey-sparkle'}`}
        >
          <path
            d="M12 2 L14.4 9.6 L22 12 L14.4 14.4 L12 22 L9.6 14.4 L2 12 L9.6 9.6 Z"
            fill={mood === 'thinking' ? '#FBBF24' : '#FEF08A'}
          />
        </svg>
      )}
    </div>
  );
};
