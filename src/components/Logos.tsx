import React from 'react';
import {
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  PiggyBank,
  Plane,
  Send,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  TrainFront,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';
import type { Currency, TransactionCategory } from '../types';
import { resolveBankIds, type BankBrandId } from '../utils/bankBrand';
import { BankMarkSvg } from './BankMarks';

/**
 * Official Christmas BudgetLedger logo badge generated from the user-provided artwork.
 * Use variant="full" for large lockups that show full margins around the wordmark.
 */
export const BrandLogo: React.FC<{
  className?: string;
  variant?: 'mark' | 'full';
}> = ({ className = 'w-8 h-8', variant = 'mark' }) => {
  return (
    <span
      className={`${className} inline-flex items-center justify-center rounded-[26%] bg-white overflow-hidden ring-1 ring-slate-900/10 dark:ring-white/20 shrink-0`}
    >
      <img
        src="/assets/aistudio/image_3e9c8217.png"
        alt="BudgetLedger logo"
        className={`w-full h-full select-none ${
          variant === 'full'
            ? 'object-contain'
            : 'object-cover object-center scale-[1.22]'
        }`}
        draggable={false}
      />
    </span>
  );
};

/**
 * Clean circular region flag emblem for Taiwan (NTD) and Philippines (PHP).
 */
export const CurrencyFlagBadge: React.FC<{
  currency: Currency;
  size?: 'sm' | 'md' | 'lg';
}> = ({ currency, size = 'md' }) => {
  const dim =
    size === 'sm' ? 'w-5 h-5' : size === 'lg' ? 'w-9 h-9' : 'w-6 h-6';

  if (currency === 'NTD') {
    return (
      <span
        className={`${dim} inline-flex items-center justify-center rounded-full overflow-hidden ring-1 ring-black/10 dark:ring-white/15 shrink-0`}
        title="Taiwan (NTD)"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" className="w-full h-full">
          <rect width="24" height="24" fill="#DC2626" />
          <rect width="12.5" height="12.5" fill="#1D4ED8" />
          <circle cx="6.25" cy="6.25" r="2.7" fill="#FFFFFF" />
          <circle cx="6.25" cy="6.25" r="1.75" fill="#1D4ED8" />
          <circle cx="6.25" cy="6.25" r="1.2" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }

  return (
    <span
      className={`${dim} inline-flex items-center justify-center rounded-full overflow-hidden ring-1 ring-black/10 dark:ring-white/15 shrink-0`}
      title="Philippines (PHP)"
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="w-full h-full">
        <rect width="24" height="12" fill="#1D4ED8" />
        <rect y="12" width="24" height="12" fill="#DC2626" />
        <polygon points="0,0 11.5,12 0,24" fill="#FFFFFF" />
        <circle cx="4.3" cy="12" r="2.1" fill="#FACC15" />
        <circle cx="2" cy="4.2" r="0.7" fill="#FACC15" />
        <circle cx="2" cy="19.8" r="0.7" fill="#FACC15" />
        <circle cx="8.6" cy="12" r="0.7" fill="#FACC15" />
      </svg>
    </span>
  );
};

function getFallbackLabel(nameOrId: string): string {
  const letters = nameOrId
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  return letters || 'VA';
}

const REAL_BANK_DOMAINS: Partial<Record<BankBrandId, string>> = {
  bdo: 'bdo.com.ph',
  bpi: 'bpi.com.ph',
  gotyme: 'gotyme.com.ph',
  seabank: 'seabank.ph',
  maya: 'maya.ph',
  ownbank: 'ownbank.com.ph',
  mp2: 'pagibigfundservices.com',
  tonik: 'tonikbank.com',
  gcash: 'gcash.com',
  unionbank: 'unionbankph.com',
  metrobank: 'metrobank.com.ph',
  landbank: 'landbank.com',
  richart: 'taishinbank.com.tw',
  linebank: 'line.me',
  ctbc: 'ctbc.com',
};

const CUSTOM_BANK_LOGO_IMAGES: Partial<Record<BankBrandId, string>> = {
  firstbank: '/assets/aistudio/image_06583f2b.png',
  philmoney: '/assets/aistudio/image_2204008b.png',
  gotyme: '/assets/aistudio/image_e039b2f4.png',
  gcash: '/assets/aistudio/image_227c021c.png',
  bdo: '/assets/aistudio/image_04e14d69.png',
  ctbc: '/assets/aistudio/image_84ffd044.png',
  bpi: '/assets/aistudio/image_502c0a27.png',
  maya: '/assets/aistudio/image_ff234344.png',
};

const BankBrandIcon: React.FC<{ id: BankBrandId; fallbackLabel: string }> = ({
  id,
  fallbackLabel,
}) => {
  const [imgFailed, setImgFailed] = React.useState(false);
  const customSrc = CUSTOM_BANK_LOGO_IMAGES[id];

  if (customSrc && !imgFailed) {
    return (
      <img
        src={customSrc}
        alt=""
        loading="lazy"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-cover select-none"
        draggable={false}
      />
    );
  }

  const domain = REAL_BANK_DOMAINS[id];

  if (!domain || imgFailed) {
    return <BankMarkSvg id={id} fallbackLabel={fallbackLabel} />;
  }

  return (
    <span className="w-full h-full bg-white flex items-center justify-center p-[3px]">
      <img
        src={`https://www.google.com/s2/favicons?domain=${domain}&sz=128`}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="w-full h-full object-contain select-none"
        draggable={false}
      />
    </span>
  );
};

/**
 * Real vector brand logo badge for banks and vaults in Calculator presets, Savings Goals, and Overview.
 * Renders overlapping dual logos when an institution string combines two banks (e.g. "SeaBank + Maya Savings").
 */
export const BankLogoBadge: React.FC<{
  name: string;
  size?: 'sm' | 'md' | 'lg';
  customImgSrc?: string;
}> = ({ name, size = 'md', customImgSrc }) => {
  const imgSrc = customImgSrc || (name === 'Favorite Branch' ? '/assets/aistudio/image_22357891.png' : undefined);
  if (imgSrc) {
    const imgSizeCls =
      size === 'sm'
        ? 'w-7 h-7'
        : size === 'lg'
          ? 'w-12 h-12'
          : 'w-10 h-10';
    return (
      <span
        aria-hidden="true"
        className={`${imgSizeCls} inline-flex items-center justify-center rounded-full overflow-hidden shrink-0 bg-white shadow-xs ring-1 ring-black/10 dark:ring-white/15`}
      >
        <img
          src={imgSrc}
          alt=""
          className="w-full h-full object-cover select-none"
          draggable={false}
        />
      </span>
    );
  }

  const ids = resolveBankIds(name);
  const fallback = getFallbackLabel(name);

  if (ids.length > 1) {
    const pairCls =
      size === 'sm'
        ? 'w-6 h-6 rounded-[7px]'
        : size === 'lg'
          ? 'w-10 h-10 rounded-[10px]'
          : 'w-8 h-8 rounded-[9px]';
    return (
      <span
        aria-hidden="true"
        className="inline-flex items-center gap-1 shrink-0"
      >
        {ids.map((id) => (
          <span
            key={id}
            className={`${pairCls} overflow-hidden ring-1 ring-black/10 dark:ring-white/15 bg-white shadow-xs inline-flex`}
          >
            <BankBrandIcon id={id} fallbackLabel={fallback} />
          </span>
        ))}
      </span>
    );
  }

  const sizeCls =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
        ? 'w-12 h-12 rounded-xl'
        : 'w-10 h-10 rounded-[11px]';

  return (
    <span
      aria-hidden="true"
      className={`${sizeCls} inline-flex items-center justify-center overflow-hidden shrink-0 bg-white shadow-xs ring-1 ring-black/10 dark:ring-white/15`}
    >
      <BankBrandIcon id={ids[0]} fallbackLabel={fallback} />
    </span>
  );
};

interface CategoryVisual {
  icon: React.ComponentType<{ className?: string }>;
  wrap: string;
  color: string;
}

function resolveCategoryVisual(category: TransactionCategory): CategoryVisual {
  switch (category) {
    case 'Food & Dining':
      return {
        icon: Utensils,
        wrap: 'bg-amber-500/12 dark:bg-amber-500/15',
        color: 'text-amber-600 dark:text-amber-400',
      };
    case 'Transit & EasyCard':
      return {
        icon: TrainFront,
        wrap: 'bg-sky-500/12 dark:bg-sky-500/15',
        color: 'text-sky-600 dark:text-sky-400',
      };
    case 'Rent & Utilities':
      return {
        icon: Home,
        wrap: 'bg-indigo-500/12 dark:bg-indigo-500/15',
        color: 'text-indigo-600 dark:text-indigo-400',
      };
    case 'School':
      return {
        icon: GraduationCap,
        wrap: 'bg-violet-500/12 dark:bg-violet-500/15',
        color: 'text-violet-600 dark:text-violet-400',
      };
    case 'Groceries':
      return {
        icon: ShoppingBasket,
        wrap: 'bg-lime-500/12 dark:bg-lime-500/15',
        color: 'text-lime-700 dark:text-lime-400',
      };
    case 'Shopping':
      return {
        icon: ShoppingBag,
        wrap: 'bg-pink-500/12 dark:bg-pink-500/15',
        color: 'text-pink-600 dark:text-pink-400',
      };
    case 'Health & Insurance':
      return {
        icon: HeartPulse,
        wrap: 'bg-rose-500/12 dark:bg-rose-500/15',
        color: 'text-rose-600 dark:text-rose-400',
      };
    case 'Remittance':
      return {
        icon: Send,
        wrap: 'bg-cyan-500/12 dark:bg-cyan-500/15',
        color: 'text-cyan-600 dark:text-cyan-400',
      };
    case 'Salary & Bonus':
      return {
        icon: Wallet,
        wrap: 'bg-emerald-500/12 dark:bg-emerald-500/15',
        color: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'Bank Interest':
      return {
        icon: Landmark,
        wrap: 'bg-teal-500/12 dark:bg-teal-500/15',
        color: 'text-teal-600 dark:text-teal-400',
      };
    case 'Family Support':
      return {
        icon: Users,
        wrap: 'bg-orange-500/12 dark:bg-orange-500/15',
        color: 'text-orange-600 dark:text-orange-400',
      };
    case 'Savings Vault':
      return {
        icon: PiggyBank,
        wrap: 'bg-emerald-500/12 dark:bg-emerald-500/15',
        color: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'Leisure':
      return {
        icon: Plane,
        wrap: 'bg-fuchsia-500/12 dark:bg-fuchsia-500/15',
        color: 'text-fuchsia-600 dark:text-fuchsia-400',
      };
    default:
      return {
        icon: Tag,
        wrap: 'bg-slate-500/12 dark:bg-slate-500/15',
        color: 'text-slate-600 dark:text-slate-400',
      };
  }
}

export const CategoryIconBadge: React.FC<{
  category: TransactionCategory;
  size?: 'sm' | 'md';
}> = ({ category, size = 'md' }) => {
  const { icon: Icon, wrap, color } = resolveCategoryVisual(category);
  const box = size === 'sm' ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-lg';
  const ic = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span
      aria-hidden="true"
      className={`${box} ${wrap} ${color} inline-flex items-center justify-center shrink-0`}
    >
      <Icon className={ic} />
    </span>
  );
};
