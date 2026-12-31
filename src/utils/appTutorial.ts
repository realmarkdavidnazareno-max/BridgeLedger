import type { TabId } from '../types';

export const TUTORIAL_STORAGE_KEY = 'budgetledger_tutorial_completed_v2';

export type TutorialIconKey =
  | 'welcome'
  | 'overview'
  | 'ledger'
  | 'history'
  | 'remittances'
  | 'tasks'
  | 'goals'
  | 'markets'
  | 'journal'
  | 'community'
  | 'devey';

export interface TutorialStep {
  id: string;
  shortLabel: string;
  category: string;
  title: string;
  summary: string;
  howTo: string[];
  tip: string;
  icon: TutorialIconKey;
  targetTab?: TabId;
  /** Actual app screen navigated to while spotlighting this step (stays inside main shell). */
  focusTab?: TabId;
  /** Ordered CSS selectors for the primary real DOM target to cut out and glow. */
  targetSelectors: string[];
  /** Optional nav/button selectors that pulse simultaneously (e.g. sidebar or bottom bar item). */
  secondarySelectors?: string[];
  /** Short plain-English name of the glowing element. */
  spotLabel: string;
  /** First-person spoken explanation displayed inside Devey's coachmark bubble. */
  deveyLine: string;
  deveyMood: 'speaking' | 'happy' | 'thinking';
  actionLabel?: string;
  accent: 'sky' | 'emerald' | 'amber' | 'violet' | 'rose' | 'indigo';
  /** Compact visual preview chips shown inside the tutorial card illustration */
  previewItems: string[];
}

export const TUTORIAL_STEPS: ReadonlyArray<TutorialStep> = [
  {
    id: 'welcome',
    shortLabel: 'Welcome',
    category: 'Start Here',
    title: 'Welcome to BudgetLedger',
    summary:
      'Your complete money hub, monthly archive, live stock terminal, 3D goals, journal, and community built for Taiwan (NTD) and Philippines (PHP).',
    howTo: [
      'Use the side menu (or bottom bar on mobile) to jump between your daily tools.',
      'Your data saves automatically and stays encrypted and available offline.',
      'Replay this tour anytime from the menu, Settings, or Get Help.',
    ],
    tip: 'Swipe left or right inside this card (or use arrow keys) to move through steps.',
    icon: 'welcome',
    focusTab: 'overview',
    targetSelectors: ['[data-tour="overview-hero-desktop"]', '[data-tour="overview-hero-mobile"]'],
    secondarySelectors: ['[data-tour="nav-overview"]', '[data-tour="bottom-overview"]'],
    spotLabel: 'Balance Hub',
    deveyLine:
      "Hi, I'm Devey! I'll light up each real control in your app and walk you through all the newest features — including History, Live Stock Market AI Tips, Community Badges, and my new Filipino & Bisaya voice!",
    deveyMood: 'happy',
    accent: 'sky',
    previewItems: ['TW NTD & PH PHP', 'Works Offline', 'PH Legal Lock'],
  },
  {
    id: 'overview',
    shortLabel: 'Overview',
    category: 'Dashboard',
    title: 'Pick a month & check alerts',
    summary:
      'Overview shows your monthly income, expenses, remaining balance, and the live NTD to PHP exchange rate.',
    howTo: [
      'Pick any month from the Active Period selector at the top to view current or past budgets.',
      'Check live NTD → PHP rates (auto-refreshed every 60 seconds).',
      'Tap the bell icon anytime to review due bills, FX alerts, and budget warnings.',
    ],
    tip: 'Swipe across tabs on mobile for one-handed navigation.',
    icon: 'overview',
    targetTab: 'overview',
    focusTab: 'overview',
    targetSelectors: ['[data-tour="period-desktop"]', '[data-tour="period-mobile"]'],
    secondarySelectors: ['[data-tour="top-notifications"]'],
    spotLabel: 'Active Period',
    deveyLine:
      'This glowing selector switches your active month anytime. Your dashboard balances, charts, and live NTD to PHP rate update right away!',
    deveyMood: 'speaking',
    actionLabel: 'Stay on Overview',
    accent: 'emerald',
    previewItems: ['Income & Balance', 'Live FX Rate', 'Smart Alerts'],
  },
  {
    id: 'ledger',
    shortLabel: 'Ledger',
    category: 'Daily Tracking',
    title: 'Log expenses & income',
    summary:
      'Record every meal, salary, bill, or remittance in NTD or PHP so your totals and monthly charts stay accurate.',
    howTo: [
      'Tap Add Transaction to save an expense, income, or remittance entry.',
      'Pick a category, currency, date, and note so everything stays searchable.',
      'Set monthly budget caps so BudgetLedger warns you before you overspend.',
    ],
    tip: 'Entries convert automatically using your active exchange rate.',
    icon: 'ledger',
    targetTab: 'ledger',
    focusTab: 'ledger',
    targetSelectors: ['[data-tour="ledger-add"]'],
    secondarySelectors: ['[data-tour="nav-ledger"]', '[data-tour="bottom-ledger"]'],
    spotLabel: 'Add Transaction',
    deveyLine:
      "You're inside the Expense Ledger now! Tap this glowing Add Transaction button to log food, salary, bills, or transfers in NTD or PHP.",
    deveyMood: 'speaking',
    actionLabel: 'Try Adding Entry',
    accent: 'sky',
    previewItems: ['Add Expense', 'Set Budgets', 'CSV Export'],
  },
  {
    id: 'history',
    shortLabel: 'History',
    category: 'Archive',
    title: 'Browse previous months',
    summary:
      'Every past month rolls safely into Budget History so you can inspect older transactions, spending trends, and monthly savings.',
    howTo: [
      'Tap History inside Expense Ledger (or from the menu) to open past months.',
      'Compare NTD and PHP totals side by side across months.',
      'Search or export older records whenever you need them.',
    ],
    tip: 'Previous months are preserved automatically — nothing is lost when a new month starts.',
    icon: 'history',
    targetTab: 'history',
    focusTab: 'ledger',
    targetSelectors: ['[data-tour="ledger-history"]', '[data-tour="nav-history"]'],
    secondarySelectors: ['[data-tour="nav-history"]'],
    spotLabel: 'Budget History',
    deveyLine:
      'Tap this glowing History button anytime to review previous months’ budgets, spending summaries, and archived transactions!',
    deveyMood: 'thinking',
    actionLabel: 'Open History',
    accent: 'indigo',
    previewItems: ['Monthly Archive', 'Past Comparisons', 'Full Export'],
  },
  {
    id: 'remittances',
    shortLabel: 'Remit',
    category: 'Cross-Border',
    title: 'Track remittances & FX alerts',
    summary:
      'Compare Taiwan-to-Philippines banks and e-wallets (First Bank, CTBC, BDO, GCash, GoTyme, PhilMoney) and set rate alerts.',
    howTo: [
      'Open Remittances to inspect live rates across banks and remittance partners.',
      'Save your favorite branch for faster one-tap transfer logging.',
      'Set a target exchange rate to get notified when rates climb.',
    ],
    tip: 'Use Bank Calculator in the menu to estimate savings interest yields too.',
    icon: 'remittances',
    targetTab: 'remittances',
    focusTab: 'remittances',
    targetSelectors: ['[data-tour="remit-alert"]'],
    secondarySelectors: ['[data-tour="nav-remittances"]', '[data-tour="bottom-remittances"]'],
    spotLabel: 'FX Target Alert',
    deveyLine:
      "Watch this glowing FX signal! Set your target NTD to PHP rate and I'll alert you the moment it's a great time to send money home.",
    deveyMood: 'thinking',
    actionLabel: 'Stay on Remit',
    accent: 'amber',
    previewItems: ['Updated Bank Logos', 'Target Rate Alert', 'Transfer Log'],
  },
  {
    id: 'tasks',
    shortLabel: 'Bills',
    category: 'Reminders',
    title: 'Never miss a bill or task',
    summary:
      'Keep recurring rent, Wi-Fi, phone plans, and daily chores organized with due dates and one-tap payment logging.',
    howTo: [
      'Add a bill or task with its amount, currency, and due date.',
      'Check off everyday chores as you finish them.',
      'Tap Pay & Log to mark a bill paid AND record it in your Ledger.',
    ],
    tip: 'The badge beside Bills & Tasks shows how many items are still pending.',
    icon: 'tasks',
    targetTab: 'tasks',
    focusTab: 'tasks',
    targetSelectors: ['[data-tour="tasks-form"]'],
    secondarySelectors: ['[data-tour="nav-tasks"]', '[data-tour="bottom-tasks"]'],
    spotLabel: 'Add Bill or Task',
    deveyLine:
      'Add rent, Wi-Fi, or chores in this glowing form. Later, tap Pay & Log to mark it paid and record the expense automatically!',
    deveyMood: 'speaking',
    actionLabel: 'Add a Bill',
    accent: 'rose',
    previewItems: ['Due Reminders', 'Pay & Log', 'Task Checklist'],
  },
  {
    id: 'goals',
    shortLabel: 'Goals',
    category: '3D Savings',
    title: 'Save with 3D goal models',
    summary:
      'Turn each savings target into an interactive 3D object that grows, spins 360°, and celebrates every deposit.',
    howTo: [
      'Pick a 3D shape: Jar, House, Car, Travel, Tech, Wedding, School, or Vault.',
      'Customize styles — like Modern House, Toyota SUV, Jeep 4×4, and Royal Gold Jar.',
      'Deposit or Withdraw anytime and drag the 3D model to inspect it from every angle.',
    ],
    tip: 'Enter a negative amount or choose Withdraw if you take savings back out.',
    icon: 'goals',
    targetTab: 'goals',
    focusTab: 'goals',
    targetSelectors: ['[data-tour="goals-stage"]'],
    secondarySelectors: ['[data-tour="nav-goals"]', '[data-tour="bottom-goals"]'],
    spotLabel: '3D Goal Stage',
    deveyLine:
      'Your interactive 3D savings model glows right here! Pick Jar, House, or SUV — drag it to spin 360 degrees as your savings grow.',
    deveyMood: 'happy',
    actionLabel: 'Explore 3D Goals',
    accent: 'emerald',
    previewItems: ['8 3D Shapes', 'Deposit & Withdraw', 'Spin 360°'],
  },
  {
    id: 'markets',
    shortLabel: 'Markets',
    category: 'Stock Terminal',
    title: 'Stock analytics & AI Tips',
    summary:
      'Track Taiwan, Philippines, and US stocks with candlestick charts, technical indicators, screeners, and live AI analysis.',
    howTo: [
      'Open Stock Market to inspect candlesticks, RSI, MACD, ATR, and watchlists.',
      'Tap Ask AI (or AI Tips) for instant bull/bear breakdown and key price levels.',
      'Export price history CSV anytime from the bottom workbench.',
    ],
    tip: 'AI Tips are for educational insight only — not licensed financial advice.',
    icon: 'markets',
    targetTab: 'markets',
    focusTab: 'markets',
    targetSelectors: ['[data-tour="markets-ai-btn"]', '[data-tour="nav-markets"]'],
    secondarySelectors: ['[data-tour="nav-markets"]'],
    spotLabel: 'Ask AI Tips',
    deveyLine:
      'Welcome to your live Stock Market terminal! Tap this glowing Ask AI button for bull and bear breakdowns, support levels, and smart market tips.',
    deveyMood: 'thinking',
    actionLabel: 'Open Markets',
    accent: 'sky',
    previewItems: ['Live Candlesticks', 'RSI · MACD · ATR', 'AI Market Tips'],
  },
  {
    id: 'journal',
    shortLabel: 'Journal',
    category: 'Personal Space',
    title: '2D & 3D journal book',
    summary:
      'Capture daily thoughts, attach photos and videos, track moods, and organize your private To-Do and Planner.',
    howTo: [
      'Switch between 2D cards and a 3D hardcover book tailored for phone and tablet.',
      'Upload photos or videos and pick a mood — or enter your own custom feeling.',
      'Customize your cover title, author, and add a private PIN lock.',
    ],
    tip: 'Use To-Do and Planner tabs inside Journal right beside your diary.',
    icon: 'journal',
    targetTab: 'journal',
    focusTab: 'journal',
    targetSelectors: ['[data-tour="journal-mode"]'],
    secondarySelectors: ['[data-tour="nav-journal"]', '[data-tour="bottom-journal"]'],
    spotLabel: '2D & 3D Switch',
    deveyLine:
      'Switch right here between 2D cards and your 3D hardcover book! Add photos, videos, custom moods, and lock it with your private PIN.',
    deveyMood: 'speaking',
    actionLabel: 'Open Journal',
    accent: 'violet',
    previewItems: ['2D & 3D Book', 'Photos & Videos', 'Private PIN'],
  },
  {
    id: 'community',
    shortLabel: 'Social',
    category: 'Community',
    title: 'Badges, stories & invite friends',
    summary:
      'Share posts, Reels, and 24h Daylife stories, see verified badges across Discover, chat in groups, and invite friends easily.',
    howTo: [
      'Tap the People icon to enter Community — verified badges now shine right in Discover and search.',
      'Post Feed updates, Reels, or Daylife 24h stories with photos, videos, and music.',
      'Tap the Share icon in the top bar to invite friends directly.',
    ],
    tip: 'Tap back inside Community anytime to return to your budget workspace.',
    icon: 'community',
    targetTab: 'community',
    focusTab: 'overview',
    targetSelectors: ['[data-tour="top-community"]', '[data-tour="nav-community"]'],
    secondarySelectors: ['[data-tour="top-invite"]', '[data-tour="nav-community"]'],
    spotLabel: 'Community & Invite',
    deveyLine:
      'Tap this glowing People icon to explore Community with verified badges in Discover, stories, and group chats — and use Share to invite friends!',
    deveyMood: 'happy',
    actionLabel: 'Visit Community',
    accent: 'indigo',
    previewItems: ['Verified Badges', 'Reels & Daylife', 'Invite & Share'],
  },
  {
    id: 'devey',
    shortLabel: 'Devey',
    category: 'Voice & Safety',
    title: 'Smarter Devey, voice & legal lock',
    summary:
      'Chat faster with Devey using your real spending data, listen in natural English, Filipino, or Bisaya, and keep your account locked & compliant.',
    howTo: [
      'Tap Devey anytime for fast advice in English, Tagalog, Bisaya, or Chinese.',
      'Devey now automatically uses a gentle Filipino/Bisaya voice when speaking Tagalog or Cebuano.',
      'View your locked Philippine-law Terms & Data Privacy receipt anytime under Support → Terms.',
    ],
    tip: 'Enable App Lock (PIN or biometrics) and AES-256 encrypted backups inside Settings.',
    icon: 'devey',
    targetTab: 'overview',
    focusTab: 'overview',
    targetSelectors: ['[data-tour="top-devey"]'],
    secondarySelectors: ['[data-tour="sidebar-settings"]', '[data-tour="menu-toggle"]'],
    spotLabel: 'Devey AI',
    deveyLine:
      "I live right up here! I reply much faster now with a warm natural voice for English, Filipino, and Bisaya. Tap me anytime you need help with your money!",
    deveyMood: 'happy',
    actionLabel: 'Finish Tour',
    accent: 'sky',
    previewItems: ['Faster AI Buddy', 'Natural PH/Bisaya', 'PIN & Legal Lock'],
  },
];

function buildAccountKey(uid?: string | null): string {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  return clean ? `${TUTORIAL_STORAGE_KEY}:${clean}` : TUTORIAL_STORAGE_KEY;
}

export function hasCompletedTutorial(uid?: string | null): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    return window.localStorage.getItem(buildAccountKey(uid)) === '1';
  } catch {
    return true;
  }
}

export function markTutorialCompleted(uid?: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(buildAccountKey(uid), '1');
  } catch {
    // Ignore storage quota/privacy failures gracefully
  }
}

export function resetTutorialCompleted(uid?: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(buildAccountKey(uid));
  } catch {
    // Ignore storage failures gracefully
  }
}

export function clampTutorialIndex(index: number, total: number = TUTORIAL_STEPS.length): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(total - 1, Math.trunc(index)));
}

export function getNextTutorialIndex(
  current: number,
  delta: number,
  total: number = TUTORIAL_STEPS.length
): number {
  return clampTutorialIndex(current + delta, total);
}

export function getTutorialProgressPercent(
  current: number,
  total: number = TUTORIAL_STEPS.length
): number {
  if (total <= 0) return 0;
  const safe = clampTutorialIndex(current, total);
  return Math.round(((safe + 1) / total) * 100);
}
