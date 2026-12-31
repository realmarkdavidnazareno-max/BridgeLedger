import React, { useId } from 'react';
import type { BadgeDisplayStyle, BadgeType, VerifiedBadge as VerifiedBadgeData } from '../types';
import {
  getBadgePreset,
  getCustomPillColors,
  normalizeBadgeColor,
  resolveBadgeLabel,
} from '../utils/badges';

export interface VerifiedBadgeProps {
  badge?: Partial<VerifiedBadgeData> & { badgeType?: BadgeType };
  size?: 'xs' | 'sm' | 'md' | 'lg';
  displayStyle?: BadgeDisplayStyle;
  title?: string;
  className?: string;
}

const ICON_SIZES = {
  xs: 'w-4 h-4',
  sm: 'w-[18px] h-[18px]',
  md: 'w-5 h-5',
  lg: 'w-9 h-9',
} as const;

const PILL_ICON_SIZES = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-[18px] h-[18px]',
  lg: 'w-5 h-5',
} as const;

const PILL_TEXT_CLASSES = {
  xs: 'text-[9.5px] px-1.5 py-[1px] gap-1',
  sm: 'text-[10.5px] px-2 py-[2px] gap-1',
  md: 'text-[11px] px-2.5 py-[3px] gap-1.5',
  lg: 'text-xs px-3 py-1 gap-1.5',
} as const;

// Classic scalloped "tansan" (bottle-cap) verified seal silhouette
const TANSAN_SEAL_PATH =
  'M18 2.4 L21.7 5.2 L26.3 4.8 L28.2 9.1 L32.2 11.4 L31.5 16 L34 20 L31.1 23.6 L30.8 28.2 L26.4 29.7 L23.5 33.4 L19 32.3 L14.5 33.4 L11.6 29.7 L7.2 28.2 L6.9 23.6 L4 20 L6.5 16 L5.8 11.4 L9.8 9.1 L11.7 4.8 L16.3 5.2 Z';

interface TansanFrameProps {
  fill: string;
  stroke?: string;
  strokeWidth?: number;
  glossId: string;
  children: React.ReactNode;
}

const TansanSealSvg: React.FC<
  TansanFrameProps & { className: string; stops?: React.ReactNode; gradId?: string }
> = ({ className, fill, stroke = '#FFFFFF', strokeWidth = 1.35, glossId, children }) => (
  <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
    <defs>
      <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18.5" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.42" />
        <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
      </linearGradient>
    </defs>
    <path
      d={TANSAN_SEAL_PATH}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinejoin="round"
    />
    <ellipse cx="18" cy="11.5" rx="9.5" ry="6.2" fill={`url(#${glossId})`} />
    {children}
  </svg>
);

interface EmblemProps {
  badgeType: BadgeType;
  customIcon?: string;
  customColor?: string;
  className: string;
}

const BadgeEmblemSvg: React.FC<EmblemProps> = ({
  badgeType,
  customIcon,
  customColor,
  className,
}) => {
  const uid = useId().replace(/:/g, '');
  const g1 = `bg1_${uid}`;
  const g2 = `bg2_${uid}`;
  const glossId = `bgl_${uid}`;

  switch (badgeType) {
    case 'cinnamoroll':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="55%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#F472B6" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Tansan scalloped seal */}
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          {/* Tiny sparkles inside seal */}
          <circle cx="10.2" cy="11.2" r="1.05" fill="#FFFFFF" opacity="0.9" />
          <path
            d="M25.8 9.2 L26.4 10.6 L27.8 11.2 L26.4 11.8 L25.8 13.2 L25.2 11.8 L23.8 11.2 L25.2 10.6 Z"
            fill="#FFFFFF"
          />
          {/* Cute Cinnamoroll floppy cloud ears */}
          <ellipse
            cx="9.8"
            cy="21.4"
            rx="5.2"
            ry="2.65"
            transform="rotate(-16 9.8 21.4)"
            fill="#FFFFFF"
          />
          <ellipse
            cx="26.2"
            cy="21.4"
            rx="5.2"
            ry="2.65"
            transform="rotate(16 26.2 21.4)"
            fill="#FFFFFF"
          />
          {/* Chubby white cloud head */}
          <ellipse cx="18" cy="19.6" rx="7.6" ry="5.9" fill="#FFFFFF" />
          {/* Cute pastel sky bow on top */}
          <g transform="translate(18 13.2)">
            <ellipse cx="-2.4" cy="0" rx="2.15" ry="1.25" transform="rotate(-18 -2.4 0)" fill="#BAE6FD" stroke="#0284C7" strokeWidth="0.6" />
            <ellipse cx="2.4" cy="0" rx="2.15" ry="1.25" transform="rotate(18 2.4 0)" fill="#BAE6FD" stroke="#0284C7" strokeWidth="0.6" />
            <circle cx="0" cy="0" r="0.95" fill="#0284C7" />
          </g>
          {/* Rosy blush cheeks */}
          <ellipse cx="13.2" cy="21" rx="1.6" ry="0.9" fill="#F9A8D4" opacity="0.9" />
          <ellipse cx="22.8" cy="21" rx="1.6" ry="0.9" fill="#F9A8D4" opacity="0.9" />
          {/* Sky-blue oval eyes */}
          <ellipse cx="14.9" cy="19.3" rx="1.05" ry="1.35" fill="#0284C7" />
          <ellipse cx="21.1" cy="19.3" rx="1.05" ry="1.35" fill="#0284C7" />
          <circle cx="15.25" cy="18.8" r="0.4" fill="#FFFFFF" />
          <circle cx="21.45" cy="18.8" r="0.4" fill="#FFFFFF" />
          {/* Sweet smile */}
          <path
            d="M16.55 21.2 C17.15 22, 17.8 22, 18 21.4 C18.2 22, 18.85 22, 19.45 21.2"
            stroke="#0284C7"
            strokeWidth="1"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      );

    case 'anime':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F43F5E" />
              <stop offset="50%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#38BDF8" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          {/* Bold white anime 4-point starburst crest */}
          <path
            d="M18 8.2 L20.6 15.4 L27.8 18 L20.6 20.6 L18 27.8 L15.4 20.6 L8.2 18 L15.4 15.4 Z"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="18" r="2.7" fill={`url(#${g1})`} />
          <circle cx="18" cy="18" r="1.15" fill="#FEF08A" />
          <circle cx="11.2" cy="11.2" r="1.1" fill="#FEF08A" />
          <circle cx="25" cy="24.8" r="1.0" fill="#BAE6FD" />
        </svg>
      );

    case 'sakura':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F9A8D4" />
              <stop offset="55%" stopColor="#F472B6" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          {[0, 72, 144, 216, 288].map((deg) => (
            <path
              key={deg}
              d="M18 18 C14.6 14.8, 13.6 10.2, 16.6 8.9 L18 10.6 L19.4 8.9 C22.4 10.2, 21.4 14.8, 18 18 Z"
              fill="#FFFFFF"
              transform={`rotate(${deg} 18 18)`}
            />
          ))}
          <circle cx="18" cy="18" r="2.7" fill="#FEF08A" stroke="#F59E0B" strokeWidth="0.65" />
          <circle cx="18" cy="14.7" r="0.65" fill="#FDE047" />
          <circle cx="20.9" cy="17" r="0.65" fill="#FDE047" />
          <circle cx="15.1" cy="17" r="0.65" fill="#FDE047" />
        </svg>
      );

    case 'cat':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C084FC" />
              <stop offset="55%" stopColor="#A855F7" />
              <stop offset="100%" stopColor="#F472B6" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          {/* Cute white neko ears & face */}
          <path d="M11 17 L12.5 11.2 L16.4 14.8 Z" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="0.6" strokeLinejoin="round" />
          <path d="M25 17 L23.5 11.2 L19.6 14.8 Z" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth="0.6" strokeLinejoin="round" />
          <path d="M12.6 15.6 L13.2 13 L15 14.8 Z" fill="#F472B6" />
          <path d="M23.4 15.6 L22.8 13 L21 14.8 Z" fill="#F472B6" />
          <ellipse cx="18" cy="20.4" rx="7.6" ry="6.1" fill="#FFFFFF" />
          <circle cx="14.9" cy="19.8" r="1.25" fill="#4C1D95" />
          <circle cx="21.1" cy="19.8" r="1.25" fill="#4C1D95" />
          <circle cx="15.3" cy="19.35" r="0.4" fill="#FFFFFF" />
          <circle cx="21.5" cy="19.35" r="0.4" fill="#FFFFFF" />
          <ellipse cx="12.7" cy="21.7" rx="1.4" ry="0.75" fill="#F9A8D4" opacity="0.88" />
          <ellipse cx="23.3" cy="21.7" rx="1.4" ry="0.75" fill="#F9A8D4" opacity="0.88" />
          <path d="M17.3 21.4 L18.7 21.4 L18 22.3 Z" fill="#F472B6" />
          <path d="M16.4 22.9 Q17.2 23.6 18 22.7 Q18.8 23.6 19.6 22.9" stroke="#7E22CE" strokeWidth="0.9" strokeLinecap="round" fill="none" />
          <line x1="9.2" y1="20.5" x2="11.8" y2="21" stroke="#F5D0FE" strokeWidth="0.85" strokeLinecap="round" />
          <line x1="9.4" y1="22.6" x2="11.8" y2="22.1" stroke="#F5D0FE" strokeWidth="0.85" strokeLinecap="round" />
          <line x1="26.8" y1="20.5" x2="24.2" y2="21" stroke="#F5D0FE" strokeWidth="0.85" strokeLinecap="round" />
          <line x1="26.6" y1="22.6" x2="24.2" y2="22.1" stroke="#F5D0FE" strokeWidth="0.85" strokeLinecap="round" />
        </svg>
      );

    case 'crown':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FACC15" />
              <stop offset="55%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          <path
            d="M10.4 22.8 L9.1 13.8 L14.3 17.6 L18 11.2 L21.7 17.6 L26.9 13.8 L25.6 22.8 Z"
            fill="#FFFFFF"
            stroke="#FEF3C7"
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <rect x="10.8" y="23.4" width="14.4" height="2.4" rx="1.2" fill="#FFFFFF" />
          <circle cx="18" cy="19.6" r="1.55" fill="#F43F5E" />
          <circle cx="13.6" cy="20.4" r="1.05" fill="#38BDF8" />
          <circle cx="22.4" cy="20.4" r="1.05" fill="#10B981" />
        </svg>
      );

    case 'star':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="55%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#4338CA" />
            </linearGradient>
            <linearGradient id={g2} x1="18" y1="9" x2="18" y2="27" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FEF9C3" />
              <stop offset="100%" stopColor="#FACC15" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          <path
            d="M18 9.2 L20.7 14.8 L26.9 15.6 L22.4 19.9 L23.5 26 L18 23.1 L12.5 26 L13.6 19.9 L9.1 15.6 L15.3 14.8 Z"
            fill={`url(#${g2})`}
            stroke="#FFFFFF"
            strokeWidth="0.95"
            strokeLinejoin="round"
          />
          <circle cx="16.3" cy="16.3" r="1.2" fill="#FFFFFF" opacity="0.8" />
        </svg>
      );

    case 'cyber':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="50%" stopColor="#818CF8" />
              <stop offset="100%" stopColor="#F472B6" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Neon gradient rimmed dark tansan seal */}
          <path
            d={TANSAN_SEAL_PATH}
            fill="#0F172A"
            stroke={`url(#${g1})`}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          {/* Crisp neon lightning bolt */}
          <path
            d="M19.8 9.2 L12.1 19.1 H17.4 L16 26.8 L23.9 16.9 H18.6 Z"
            fill="#67E8F9"
            stroke="#FFFFFF"
            strokeWidth="0.85"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'ocean':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22D3EE" />
              <stop offset="55%" stopColor="#0EA5E9" />
              <stop offset="100%" stopColor="#0369A1" />
            </linearGradient>
            <radialGradient id={g2} cx="38%" cy="35%" r="60%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="75%" stopColor="#E0F2FE" />
              <stop offset="100%" stopColor="#7DD3FC" />
            </radialGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          <circle cx="18" cy="16.4" r="5.5" fill={`url(#${g2})`} stroke="#FFFFFF" strokeWidth="0.85" />
          <circle cx="16.1" cy="14.4" r="1.15" fill="#FFFFFF" />
          <path
            d="M9.6 23.8 C13 21.1, 16.5 23.5, 19.5 22.1 C22.3 20.8, 24.5 22.8, 26.6 21.6"
            stroke="#FFFFFF"
            strokeWidth="1.75"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M11.6 26.4 C15 24.6, 21 24.6, 24.4 26.4"
            stroke="#BAE6FD"
            strokeWidth="1.35"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      );

    case 'fire':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FACC15" />
              <stop offset="48%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#DC2626" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          <path
            d="M18.6 8.6 C21.8 12.6, 25.1 15.6, 25.1 20.1 C25.1 24, 21.9 26.8, 18 26.8 C14.1 26.8, 10.9 24, 10.9 20.1 C10.9 17.3, 12.5 14.9, 14.3 13.3 C14.2 15.4, 15.3 16.4, 16.1 15.9 C15.8 13, 16.9 10.4, 18.6 8.6 Z"
            fill="#FFFFFF"
            stroke="#FEF3C7"
            strokeWidth="0.6"
            strokeLinejoin="round"
          />
          <path
            d="M18.3 16.9 C19.8 19.1, 21.2 20.4, 21.2 22.2 C21.2 24, 19.8 25.3, 18 25.3 C16.2 25.3, 14.8 24, 14.8 22.2 C14.8 20.5, 16 19.2, 18.3 16.9 Z"
            fill="#FACC15"
          />
        </svg>
      );

    case 'sparkle':
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#A78BFA" />
              <stop offset="52%" stopColor="#F472B6" />
              <stop offset="100%" stopColor="#34D399" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          <polygon
            points="18,8.5 24.4,18 18,27.5 11.6,18"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="0.7"
            strokeLinejoin="round"
          />
          <polygon points="18,8.5 24.4,18 18,18" fill="#DDD6FE" />
          <polygon points="11.6,18 18,18 18,27.5" fill="#99F6E4" />
          <circle cx="25.2" cy="11.5" r="1.2" fill="#FEF08A" />
          <circle cx="10.8" cy="24.2" r="1.0" fill="#FFFFFF" />
        </svg>
      );

    case 'custom': {
      const hex = normalizeBadgeColor(customColor) || '#6366F1';
      return (
        <span className={`${className} relative inline-flex items-center justify-center shrink-0`}>
          <TansanSealSvg
            className="w-full h-full"
            fill={hex}
            stroke="#FFFFFF"
            strokeWidth={1.4}
            glossId={glossId}
          >
            <text
              x="18"
              y="19.8"
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="15.5"
              style={{ userSelect: 'none' }}
            >
              {customIcon?.trim() || '⭐'}
            </text>
          </TansanSealSvg>
        </span>
      );
    }

    case 'green':
    default:
      return (
        <svg viewBox="0 0 36 36" fill="none" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={g1} x1="4" y1="3" x2="32" y2="33" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="55%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
            <linearGradient id={glossId} x1="18" y1="2.5" x2="18" y2="18" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={TANSAN_SEAL_PATH}
            fill={`url(#${g1})`}
            stroke="#FFFFFF"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <ellipse cx="18" cy="11.5" rx="9.5" ry="6" fill={`url(#${glossId})`} />
          <path
            d="M12.5 18.6 L16.2 22.3 L24 14.3"
            stroke="#FFFFFF"
            strokeWidth="3.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </svg>
      );
  }
};

const SparkleStar: React.FC<{
  className: string;
  color: string;
  delay: string;
}> = ({ className, color, delay }) => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    aria-hidden="true"
    className={`pointer-events-none absolute bl-badge-sparkle ${className}`}
    style={{
      animationDelay: delay,
      filter: `drop-shadow(0 0 3px ${color}) drop-shadow(0 0 6px ${color})`,
    }}
  >
    <path
      d="M8 0.8 L9.9 6.1 L15.2 8 L9.9 9.9 L8 15.2 L6.1 9.9 L0.8 8 L6.1 6.1 Z"
      fill="#FFFFFF"
    />
    <path
      d="M8 2.4 L9.3 6.7 L13.6 8 L9.3 9.3 L8 13.6 L6.7 9.3 L2.4 8 L6.7 6.7 Z"
      fill={color}
      opacity="0.55"
    />
  </svg>
);

const SPARKLE_SCALES = {
  xs: {
    s1: 'w-2 h-2 -top-1 -right-1',
    s2: 'w-1.5 h-1.5 -bottom-0.5 -left-1',
    s3: 'w-[5px] h-[5px] -top-0.5 -left-0.5',
    halo: '-inset-1',
  },
  sm: {
    s1: 'w-2.5 h-2.5 -top-1.5 -right-1.5',
    s2: 'w-2 h-2 -bottom-1 -left-1',
    s3: 'w-1.5 h-1.5 -top-0.5 -left-1',
    halo: '-inset-1',
  },
  md: {
    s1: 'w-2.5 h-2.5 -top-1.5 -right-1.5',
    s2: 'w-2 h-2 -bottom-1 -left-1.5',
    s3: 'w-1.5 h-1.5 top-0 -left-1.5',
    halo: '-inset-1.5',
  },
  lg: {
    s1: 'w-3.5 h-3.5 -top-1.5 -right-1.5',
    s2: 'w-3 h-3 -bottom-1 -left-1.5',
    s3: 'w-2 h-2 top-0.5 -left-2',
    halo: '-inset-2',
  },
} as const;

const PILL_SPARKLE_SCALES = {
  xs: {
    s1: 'w-2 h-2 -top-1 -right-1',
    s2: 'w-1.5 h-1.5 -bottom-1 left-2',
    s3: 'w-[5px] h-[5px] -top-1 left-1/3',
    halo: '-inset-0.5',
  },
  sm: {
    s1: 'w-2.5 h-2.5 -top-1.5 -right-1',
    s2: 'w-2 h-2 -bottom-1 left-2.5',
    s3: 'w-1.5 h-1.5 -top-1 left-1/3',
    halo: '-inset-0.5',
  },
  md: {
    s1: 'w-2.5 h-2.5 -top-1.5 -right-1.5',
    s2: 'w-2 h-2 -bottom-1 left-3',
    s3: 'w-1.5 h-1.5 -top-1 left-1/3',
    halo: '-inset-1',
  },
  lg: {
    s1: 'w-3 h-3 -top-1.5 -right-1.5',
    s2: 'w-2.5 h-2.5 -bottom-1 left-3',
    s3: 'w-2 h-2 -top-1 left-1/3',
    halo: '-inset-1',
  },
} as const;

export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  badge,
  size = 'sm',
  displayStyle,
  title,
  className = '',
}) => {
  const badgeType: BadgeType = badge?.badgeType || 'green';
  const preset = getBadgePreset(badgeType);
  const label = resolveBadgeLabel({ badgeType, customLabel: badge?.customLabel });
  const effectiveStyle: BadgeDisplayStyle = displayStyle || badge?.badgeStyle || 'icon';
  const customColor = normalizeBadgeColor(badge?.customColor);
  const glowColor = customColor || preset.accentColor;
  const tooltip = title || (badge?.note ? `${label} — ${badge.note}` : label);

  if (effectiveStyle === 'pill') {
    const useCustomColors = badgeType === 'custom' || Boolean(customColor);
    const customColors = useCustomColors ? getCustomPillColors(glowColor) : null;
    const sp = PILL_SPARKLE_SCALES[size];

    return (
      <span
        title={tooltip}
        aria-label={tooltip}
        className={`relative inline-flex items-center shrink-0 align-middle overflow-visible select-none transition-transform duration-200 hover:scale-105 ${className}`}
      >
        {/* Ambient breathing glow behind pill */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute rounded-full blur-[5px] bl-badge-glow ${sp.halo}`}
          style={{
            background: `radial-gradient(circle, ${glowColor}99 0%, ${glowColor}28 65%, transparent 100%)`,
          }}
        />
        <span
          className={`relative z-10 inline-flex items-center rounded-full border font-bold tracking-tight whitespace-nowrap ${PILL_TEXT_CLASSES[size]}`}
          style={{
            background: customColors ? customColors.bg : preset.pillBg,
            color: customColors ? customColors.text : preset.pillText,
            borderColor: customColors ? customColors.border : preset.pillBorder,
            boxShadow: `0 0 8px -1px ${glowColor}88, 0 2px 6px -1px ${glowColor}55`,
          }}
        >
          <BadgeEmblemSvg
            badgeType={badgeType}
            customIcon={badge?.customIcon}
            customColor={customColor}
            className={`${PILL_ICON_SIZES[size]} shrink-0`}
          />
          <span className="leading-none truncate max-w-[110px]">{label}</span>
        </span>
        {/* Outer twinkling sparkles */}
        <SparkleStar className={`${sp.s1} z-20`} color={glowColor} delay="0s" />
        <SparkleStar className={`${sp.s2} z-20`} color={glowColor} delay="0.75s" />
        <SparkleStar className={`${sp.s3} z-20`} color={glowColor} delay="1.45s" />
      </span>
    );
  }

  const sp = SPARKLE_SCALES[size];

  return (
    <span
      title={tooltip}
      aria-label={tooltip}
      className={`relative inline-flex items-center justify-center shrink-0 align-middle overflow-visible transition-transform duration-200 hover:scale-110 ${className}`}
    >
      {/* Ambient breathing glow halo behind tansan seal */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-full blur-[4.5px] bl-badge-glow ${sp.halo}`}
        style={{
          background: `radial-gradient(circle, ${glowColor}B8 0%, ${glowColor}38 58%, transparent 100%)`,
        }}
      />
      <BadgeEmblemSvg
        badgeType={badgeType}
        customIcon={badge?.customIcon}
        customColor={customColor}
        className={`relative z-10 ${ICON_SIZES[size]}`}
      />
      {/* Matching colored luminous halo shadow on the outer seal */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full z-0"
        style={{
          boxShadow: `0 0 8px 0px ${glowColor}80`,
        }}
      />
      {/* 3 delicate twinkling sparkles floating just outside the tansan */}
      <SparkleStar className={`${sp.s1} z-20`} color={glowColor} delay="0s" />
      <SparkleStar className={`${sp.s2} z-20`} color={glowColor} delay="0.75s" />
      <SparkleStar className={`${sp.s3} z-20`} color={glowColor} delay="1.45s" />
    </span>
  );
};

