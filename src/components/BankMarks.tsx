import React from 'react';
import type { BankBrandId } from '../utils/bankBrand';

interface BankMarkProps {
  id: BankBrandId;
  fallbackLabel?: string;
  className?: string;
}

/**
 * Custom vector SVG brand marks faithfully styled after real Philippine & Taiwan bank identities.
 */
export const BankMarkSvg: React.FC<BankMarkProps> = ({
  id,
  fallbackLabel = 'VA',
  className = 'w-full h-full',
}) => {
  const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `bk-${id}-${uid}`;
  switch (id) {
    case 'bdo':
      // BDO Unibank — Deep navy blue tile, bold white BDO wordmark, iconic gold arc swoosh
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0047AB" />
              <stop offset="100%" stopColor="#002D72" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill={`url(#${gradId})`} />
          {/* Signature gold diagonal arc band */}
          <path d="M0 29.5C11 26.2 26 26 40 23.2V28.4C26 30.8 11 31.2 0 33.4Z" fill="#FDB913" />
          <text
            x="20"
            y="22.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="Inter, 'Plus Jakarta Sans', system-ui, sans-serif"
            fontWeight="900"
            fontSize="14.5"
            letterSpacing="-0.5"
          >
            BDO
          </text>
          <text
            x="20"
            y="36.2"
            textAnchor="middle"
            fill="#FDB913"
            fontFamily="Inter, system-ui, sans-serif"
            fontWeight="700"
            fontSize="4.6"
            letterSpacing="0.8"
          >
            UNIBANK
          </text>
        </svg>
      );

    case 'bpi':
      // BPI — Classic crimson red crest, gold neoclassical arched columns, white BPI serif wordmark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C8102E" />
              <stop offset="100%" stopColor="#990C1C" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill={`url(#${gradId})`} />
          {/* Stylized arched colonnade crest */}
          <path
            d="M8.5 14.5L20 7.5L31.5 14.5H8.5Z"
            fill="#F5B82E"
          />
          <rect x="9.5" y="15.4" width="21" height="1.6" rx="0.6" fill="#F5B82E" />
          <g fill="#FFFFFF" fillOpacity="0.95">
            <rect x="11.2" y="17.8" width="2.2" height="4.8" rx="0.4" />
            <rect x="16.2" y="17.8" width="2.2" height="4.8" rx="0.4" />
            <rect x="21.6" y="17.8" width="2.2" height="4.8" rx="0.4" />
            <rect x="26.6" y="17.8" width="2.2" height="4.8" rx="0.4" />
          </g>
          <rect x="8.5" y="23.2" width="23" height="1.2" rx="0.5" fill="#F5B82E" />
          <text
            x="20"
            y="34.2"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="Georgia, 'Times New Roman', serif"
            fontWeight="700"
            fontSize="11.2"
            letterSpacing="1.2"
          >
            BPI
          </text>
        </svg>
      );

    case 'gotyme':
      // GoTyme Bank — Signature electric cyan/aqua background, crisp obsidian "go" + "tyme" stacked mark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1EF2F2" />
              <stop offset="100%" stopColor="#00C8D7" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill={`url(#${gradId})`} />
          <text
            x="19.5"
            y="22.5"
            textAnchor="middle"
            fill="#071525"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="18.5"
            letterSpacing="-1.2"
          >
            go
          </text>
          <circle cx="32.2" cy="19.8" r="2.1" fill="#071525" />
          <text
            x="20"
            y="33"
            textAnchor="middle"
            fill="#071525"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="800"
            fontSize="8.8"
            letterSpacing="-0.2"
          >
            tyme
          </text>
        </svg>
      );

    case 'seabank':
      // SeaBank / MariBank — Vibrant orange gradient with white wave/dolphin-S swirl emblem
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FF7A18" />
              <stop offset="100%" stopColor="#EE4D2D" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill={`url(#${gradId})`} />
          {/* Iconic crisp white SeaBank wave-S emblem */}
          <path
            d="M27.2 12.2C24.2 9.4 18.2 9.4 14.5 12.4C11.4 14.9 11.7 19.3 15.8 20.6L23.5 22.8C26.4 23.7 26.8 26.7 24.1 28.4C20.9 30.3 15.3 29.8 12.5 27.1"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
          {/* Subtle lower sea crest wave */}
          <path
            d="M8.5 32.5C12.5 30 16.5 34.5 20.5 32C24.5 29.5 28.2 33.8 31.8 31.4"
            fill="none"
            stroke="#FFFFFF"
            strokeOpacity="0.45"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'maya':
      // Maya — Iconic obsidian icon with vivid Maya bright green lowercase "maya" wordmark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#0B1114" />
          <rect
            x="1"
            y="1"
            width="38"
            height="38"
            rx="9"
            fill="none"
            stroke="#00E57A"
            strokeOpacity="0.35"
            strokeWidth="1.2"
          />
          <text
            x="20"
            y="24.2"
            textAnchor="middle"
            fill="#00E57A"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="12.2"
            letterSpacing="-0.5"
          >
            maya
          </text>
          <rect x="13" y="27.2" width="14" height="2" rx="1" fill="#00E57A" fillOpacity="0.85" />
        </svg>
      );

    case 'ownbank':
      // OwnBank — Royal blue/indigo icon with white open-ring coin emblem and cyan spark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2846C8" />
              <stop offset="100%" stopColor="#162175" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill={`url(#${gradId})`} />
          <circle cx="19" cy="18.5" r="7.5" fill="none" stroke="#FFFFFF" strokeWidth="3.6" />
          <circle cx="28.2" cy="10.8" r="3" fill="#38BDF8" />
          <text
            x="20"
            y="34.2"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="800"
            fontSize="8.5"
            letterSpacing="0.3"
          >
            own
          </text>
        </svg>
      );

    case 'mp2':
      // Pag-IBIG MP2 — Official blue shield with iconic yellow house roof, white home, red accent & MP2 bar
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#00479F" />
          {/* Iconic yellow Pag-IBIG roof chevron */}
          <path d="M8.5 17.5L20 7.2L31.5 17.5H27.4L20 10.9L12.6 17.5H8.5Z" fill="#FDB913" />
          {/* House base */}
          <path d="M13 17.8H27V24.5H13V17.8Z" fill="#FFFFFF" />
          {/* Red heart/door accent */}
          <rect x="18" y="19.6" width="4" height="4.9" rx="0.8" fill="#CE1126" />
          {/* MP2 badge strip */}
          <rect x="6" y="26.5" width="28" height="9.2" rx="3" fill="#FDB913" />
          <text
            x="20"
            y="33.7"
            textAnchor="middle"
            fill="#003272"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="7.6"
            letterSpacing="0.5"
          >
            MP2
          </text>
        </svg>
      );

    case 'tonik':
      // Tonik — Signature bold violet tile with neon-mint/white geometric lowercase 't' + smile spark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#8B3DFF" />
              <stop offset="100%" stopColor="#5818D8" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill={`url(#${gradId})`} />
          {/* Stylized Tonik lowercase t */}
          <path
            d="M19.2 9.5V24.2C19.2 27.6 21.6 29.2 25.2 28.4"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
          <path d="M13.5 16.5H26" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
          <circle cx="29" cy="11.2" r="2.6" fill="#2FFFD5" />
          <text
            x="20"
            y="35.6"
            textAnchor="middle"
            fill="#E9D5FF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="800"
            fontSize="6.4"
            letterSpacing="0.8"
          >
            tonik
          </text>
        </svg>
      );

    case 'gcash':
      // GCash — Vivid blue tile with iconic bold white 'G' and curved wireless payment waves
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#008BFF" />
              <stop offset="100%" stopColor="#0066E5" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill={`url(#${gradId})`} />
          <path
            d="M22.2 14.5A7.6 7.6 0 1 0 23.2 24.4V20.2H17.2"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Clean outer signal arcs */}
          <path d="M27.4 13.4A10.5 10.5 0 0 1 27.4 26.6" fill="none" stroke="#FFFFFF" strokeOpacity="0.88" strokeWidth="2.1" strokeLinecap="round" />
          <path d="M31.2 10.8A14.5 14.5 0 0 1 31.2 29.2" fill="none" stroke="#FFFFFF" strokeOpacity="0.52" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );

    case 'unionbank':
      // UnionBank — Bold orange tile with white geometric double-ribbon UB emblem
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#FF5A00" />
          <path
            d="M11 12.5L16.2 12.5V22.5C16.2 25 18 26.6 20.5 26.6C23 26.6 24.8 25 24.8 22.5V12.5H30V23C30 28.1 26 31.2 20.5 31.2C15 31.2 11 28.1 11 23V12.5Z"
            fill="#FFFFFF"
          />
          <rect x="11" y="9" width="19" height="2" rx="1" fill="#FDE68A" />
        </svg>
      );

    case 'metrobank':
      // Metrobank — Classic deep navy with crisp white diamond-M crest
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#003E86" />
          <polygon points="20,6.5 33,20 20,33.5 7,20" fill="#009FE3" fillOpacity="0.3" stroke="#FFFFFF" strokeWidth="1.6" />
          <text
            x="20"
            y="25.2"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="15.5"
          >
            M
          </text>
        </svg>
      );

    case 'landbank':
      // LandBank — Heritage green with golden wheat arc and crisp white mark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#007A3D" />
          <path d="M9 28C11 16 19 9.5 31 10.5C27.5 21 20 28 9 28Z" fill="#FDB913" fillOpacity="0.95" />
          <path d="M9 28C16 22 23 16.5 31 10.5" fill="none" stroke="#007A3D" strokeWidth="2.2" />
          <text
            x="27"
            y="34"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="8.5"
          >
            LB
          </text>
        </svg>
      );

    case 'richart':
      // Taishin Richart — Iconic crimson red tile with white terrier ears / friendly 'R' mascot silhouette
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#D6001C" />
          {/* Iconic Richart dog ears + head silhouette */}
          <path
            d="M11 18L13.2 8.5L19.5 14H20.5L26.8 8.5L29 18C29 24.8 25.4 29 20 29C14.6 29 11 24.8 11 18Z"
            fill="#FFFFFF"
          />
          <circle cx="16.5" cy="19.8" r="1.5" fill="#1F2937" />
          <circle cx="23.5" cy="19.8" r="1.5" fill="#1F2937" />
          <path d="M18 23.2Q20 25 22 23.2" fill="none" stroke="#D6001C" strokeWidth="1.6" strokeLinecap="round" />
          <text
            x="20"
            y="36.2"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="800"
            fontSize="5.8"
            letterSpacing="0.4"
          >
            Richart
          </text>
        </svg>
      );

    case 'bankee':
      // FEIB Bankee — Fresh sky blue tile with crisp white rounded 'B' bubble mark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0EA5E9" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
          </defs>
          <rect width="40" height="40" rx="10" fill={`url(#${gradId})`} />
          <circle cx="20" cy="18.5" r="10.2" fill="#FFFFFF" />
          <text
            x="20"
            y="23.5"
            textAnchor="middle"
            fill="#0284C7"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="14.5"
          >
            B
          </text>
          <text
            x="20"
            y="35.6"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="800"
            fontSize="6.1"
            letterSpacing="0.4"
          >
            Bankee
          </text>
        </svg>
      );

    case 'linebank':
      // LINE Bank — Iconic LINE green tile with white speech-bubble housing bold green LINE mark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#06C755" />
          <path
            d="M20 8C12.3 8 6.5 13 6.5 19.2C6.5 23.9 9.9 27.9 14.8 29.5L14 33.4L19.6 30.2C19.7 30.2 19.9 30.2 20 30.2C27.7 30.2 33.5 25.2 33.5 19.2C33.5 13 27.7 8 20 8Z"
            fill="#FFFFFF"
          />
          <text
            x="20"
            y="21.8"
            textAnchor="middle"
            fill="#06C755"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="8.6"
            letterSpacing="0.2"
          >
            LINE
          </text>
        </svg>
      );

    case 'ctbc':
      // CTBC Bank — Heritage deep teal with iconic red/green butterfly ribbon mark
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#006A67" />
          {/* Iconic dual wing ribbon */}
          <path d="M20 18.5C15.5 12 9.5 12.8 11 18.2C12 21.8 16.5 22.8 20 20Z" fill="#E11D48" />
          <path d="M20 18.5C24.5 12 30.5 12.8 29 18.2C28 21.8 23.5 22.8 20 20Z" fill="#10B981" />
          <circle cx="20" cy="11.2" r="2.2" fill="#FDE047" />
          <text
            x="20"
            y="32.8"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="9.2"
            letterSpacing="0.6"
          >
            CTBC
          </text>
        </svg>
      );

    case 'cathay':
      // Cathay United Bank — Bright emerald tile with iconic white minimalist tree emblem
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#00A94F" />
          {/* Minimalist Cathay tree canopy */}
          <circle cx="20" cy="15.5" r="7.5" fill="#FFFFFF" />
          <rect x="18.2" y="19" width="3.6" height="10.5" rx="1.2" fill="#00A94F" />
          <rect x="14" y="29" width="12" height="2.4" rx="1.2" fill="#FFFFFF" />
          <text
            x="20"
            y="36.6"
            textAnchor="middle"
            fill="#ECFDF5"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="800"
            fontSize="5.4"
            letterSpacing="0.4"
          >
            CATHAY
          </text>
        </svg>
      );

    case 'firstbank':
      // First Bank Taiwan (第一銀行 / iLEO) — Forest emerald & warm gold crest
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#006A4E" />
          <path d="M11 21L20 9.5L29 21H23.5L20 15.8L16.5 21H11Z" fill="#F5B700" />
          <rect x="14" y="22.5" width="12" height="2.4" rx="1.2" fill="#FFFFFF" opacity="0.92" />
          <text
            x="20"
            y="33.8"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="7.6"
            letterSpacing="0.5"
          >
            FIRST
          </text>
        </svg>
      );

    case 'feemobile':
      // FeeMobile (FEE Remit) — Taiwan-to-PH mobile remittance badge
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#0B5ED7" />
          <path
            d="M11 16.5C15 11.5 25 11.5 29 16.5"
            fill="none"
            stroke="#34D399"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <path d="M27.5 12.2L29.6 16.8L24.6 16.5" fill="none" stroke="#34D399" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <text
            x="20"
            y="29.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="10.2"
            letterSpacing="0.6"
          >
            FEE
          </text>
        </svg>
      );

    case 'philmoney':
      // PhilMoney (EUI) — Royal blue with warm gold sun accent
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#1E3A8A" />
          <circle cx="20" cy="13.5" r="4.2" fill="#FACC15" />
          <path d="M10 29.5H30" stroke="#EF4444" strokeWidth="2.4" strokeLinecap="round" opacity="0.9" />
          <text
            x="20"
            y="25.8"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="900"
            fontSize="10"
            letterSpacing="0.5"
          >
            PM
          </text>
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
          <rect width="40" height="40" rx="10" fill="#334155" />
          <text
            x="20"
            y="24.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="'Plus Jakarta Sans', Inter, system-ui, sans-serif"
            fontWeight="800"
            fontSize="13.5"
          >
            {fallbackLabel.slice(0, 3)}
          </text>
        </svg>
      );
  }
};
