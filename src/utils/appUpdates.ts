export const APP_VERSION = '2.9.0';

export const UPDATE_SETTINGS_KEY = 'bridgeledger_update_settings_v1';
export const TERMS_ACCEPTED_KEY = 'bridgeledger_terms_accepted_v1';

export interface ReleaseNote {
  version: string;
  date: string;
  title: string;
  summary: string;
  highlights: string[];
}

export interface UpdateSettings {
  lastSeenVersion: string | null;
  autoNotifyUpdates: boolean;
  showUpdateBadge: boolean;
}

export interface HelpTopic {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface TermsSection {
  number: string;
  title: string;
  body: string;
}

export const APP_RELEASES: ReleaseNote[] = [
  {
    version: '2.9.0',
    date: 'December 23, 2026',
    title: 'Goal Withdrawals, Faster Devey & Safer Data',
    summary:
      'Your saved data stays protected when linking a username & password, goals now support withdrawals, Devey replies much faster, and production builds add stronger anti-inspect protection.',
    highlights: [
      'Protected encrypted workspaces from ever being overwritten by an empty state during sign-in or username/password setup.',
      'Added Withdraw / Decrease support in Goals (use the Withdraw toggle or type a negative amount like -3000).',
      'Fixed NT$500 bill image offline caching, +NT$500 clipping above the pinned jar, inline Add/Cancel overflow, duplicate offline banner, and Journal Paper button contrast.',
      'Sped up Devey chat responses with faster thinking mode, abort timeouts, and cached voice playback.',
      'Disabled production source maps, added security headers, and blocked right-click & DevTools shortcuts outside editable inputs in production.',
    ],
  },
  {
    version: '2.8.2',
    date: 'December 22, 2026',
    title: "Devey's Gentle Voice",
    summary:
      'Devey now automatically speaks every reply aloud in a warm, gentle male voice—with offline voice fallback too.',
    highlights: [
      'Added a natural, calm, gentle male voice powered by Gemini TTS for Devey’s replies.',
      'Turned auto-speak ON by default (tap the speaker button in Devey’s header anytime to mute or unmute).',
      'Caches played voice clips for instant replay and falls back to a gentle male device voice when offline.',
    ],
  },
  {
    version: '2.8.1',
    date: 'December 22, 2026',
    title: "Devey's New Look",
    summary:
      'Devey now features your custom illustrated face everywhere—in the top header button, chat bubbles, and greeting showcase.',
    highlights: [
      'Updated Devey across the header, chat messages, typing indicator, and greeting card with your custom portrait.',
      'Kept reactive mood rings, sparkles, and gentle bounce animations for listening, thinking, speaking, and celebrating.',
    ],
  },
  {
    version: '2.8.0',
    date: 'December 22, 2026',
    title: 'Google + Offline Username Login',
    summary:
      'Sign in with Google or with your own username and password—now works offline too. Existing accounts will be asked to create a username and password on this update.',
    highlights: [
      'Brought back Continue with Google right beside Username & Password sign-in.',
      'Existing Google and phone accounts now get a required pop-up to set up a username and password linked to their exact saved data.',
      'All workspaces automatically cache encrypted on your device so you can open and log expenses even when offline.',
    ],
  },
  {
    version: '2.7.0',
    date: 'December 22, 2026',
    title: 'Offline Username & Password Login',
    summary:
      'Sign in and create accounts with your own username and password—no Google account needed, and it works completely offline on your device.',
    highlights: [
      'Replaced Google-first sign-in with an offline-ready username and password login screen.',
      'Stores passwords only as unique salted hashes alongside AES-256 encrypted local workspaces, with brute-force cooldown protection.',
      'Added a Change Login Password section inside Profile → Security, plus multi-account quick switching on the same device.',
    ],
  },
  {
    version: '2.6.1',
    date: 'December 22, 2026',
    title: 'Meet Devey — Your Money Buddy',
    summary:
      'Your assistant is now Devey, with a friendly animated face, reactive moods, and a cheerful personality right inside your header and chat.',
    highlights: [
      'Introduced Devey with an animated character face that blinks, listens, thinks, talks, and celebrates when you save.',
      'Added Devey right in the top bar for one-tap chat anywhere in the app.',
      'Gave Devey a warm, encouraging Taiwan–Philippines money buddy personality.',
    ],
  },
  {
    version: '2.6.0',
    date: 'December 22, 2026',
    title: 'Smoother Jar Drop, Chat Assistant & Notepad Journal',
    summary:
      'Watch bills and coins arc, flutter, and sparkle right into your savings jar, chat naturally with your personal assistant, and write inside a tactile lined notepad.',
    highlights: [
      'Upgraded the jar deposit animation with curved 3D flutter, golden sparkles, a rim glow, and wider hinged lid action — now inside every goal sheet too.',
      'Redesigned the AI assistant as a full conversational companion with an animated orb avatar, multi-turn chat bubbles, inline Apply cards, and tappable follow-up suggestions.',
      'Restyled the Journal, To-Do checklist, and Planner like a warm spiral-bound lined notepad with binder rings, editorial titles, mood spines, and sticky-note highlights.',
    ],
  },
  {
    version: '2.5.1',
    date: 'December 22, 2026',
    title: 'Pinned 3D Jar & Instant In-App Updates',
    summary:
      'Watch your money drop into the 3D jar even when typing an amount, and update automatically right inside the app without ever uninstalling.',
    highlights: [
      'Pinned the 3D savings jar right beneath the goal header so it never scrolls off-screen while entering deposits.',
      'Auto-dismisses the mobile keyboard when you save a deposit so you clearly see bills and coins drop into the jar.',
      'Added automatic background update checks (version + service worker) with a pop-up Update & Reload Now button — no need to reinstall.',
    ],
  },
  {
    version: '2.5.0',
    date: 'December 22, 2026',
    title: 'Native App Feel, Full-Screen Goal Jar & Update Pop-Ups',
    summary:
      'Locked zoom for a true app feel, full-screen 3D goal deposit animation, automatic 60-second FX & FeeMobile tracking, and automatic news pop-ups.',
    highlights: [
      'Locked pinch, double-tap, and input-focus zoom so BudgetLedger stays crisp like a real mobile app.',
      'Fixed goal popup clipping — tapping any goal now opens a full-screen sheet with the 3D savings jar and quick-deposit buttons right on top.',
      'Live NTD→PHP and FeeMobile (FEE Remit) rates now refresh automatically every 60 seconds with First Bank, PhilMoney, and more.',
      'Added Journal & Planner, voice-enabled custom-named AI assistant, and Android home-screen app shortcuts.',
      'Automatic What’s New pop-up alerts you right inside the app whenever new features or changes are published.',
    ],
  },
  {
    version: '2.4.0',
    date: 'December 20, 2026',
    title: 'Help Center, Terms & Update Alerts',
    summary: 'New Get Help guide, clear Terms & Conditions, and automatic What’s New notifications.',
    highlights: [
      'Added searchable Get Help guides covering swipes, FX alerts, PIN locks, and encrypted backups.',
      'Added clear Terms & Conditions with acceptance tracking.',
      'Added Update Settings so you automatically get notified whenever BudgetLedger releases something new.',
      'Added a manual Check for Updates button and full release history.',
    ],
  },
  {
    version: '2.3.0',
    date: 'December 20, 2026',
    title: 'AES-256 Encrypted Privacy & iPhone Fix',
    summary: 'Encrypted local storage, password-locked backups, and sharper iPhone login spacing.',
    highlights: [
      'Local phone data is now encrypted automatically with AES-256-GCM.',
      'Download or restore passphrase-protected backup files (.blenc.json) from Privacy & Encryption.',
      'Fixed the iPhone top status-bar blur and overlap on the sign-in and lock screens.',
    ],
  },
  {
    version: '2.2.0',
    date: 'December 18, 2026',
    title: 'Edge Swipe Shortcuts & Phone Alerts',
    summary: 'Swipe from the left edge to open shortcuts and get pop-up reminders for FX and bills.',
    highlights: [
      'Swipe inward from the left side of your phone screen to pull open the quick navigation drawer.',
      'Added phone pop-up notifications and top heads-up banners for FX targets, due bills, and budget warnings.',
      'Added a quick Phone Alert shortcut right inside Remittances.',
    ],
  },
  {
    version: '2.1.0',
    date: 'December 15, 2026',
    title: 'Smooth Transitions & Dual-Currency Vault',
    summary: 'Smoother page transitions, swipeable mobile views, and cleaner ledger controls.',
    highlights: [
      'Added directional page transitions and a sliding active indicator on mobile navigation.',
      'Improved Ledger mobile toolbar layout so buttons never overlap on smaller screens.',
      'Added BudgetLedger branding and 6 workspace themes.',
    ],
  },
];

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'swipe-overview',
    category: 'Navigation',
    question: 'How do I swipe between views and open shortcuts on my phone?',
    answer:
      'Swipe left or right across the main content area to move between Overview, Ledger, Remit, Bills, and Goals. To open the full menu from anywhere, swipe right starting from the left edge of your phone screen.',
  },
  {
    id: 'dual-currency',
    category: 'Currency & FX',
    question: 'How do Taiwan (NTD) and Philippines (PHP) balances stay separate?',
    answer:
      'Daily expenses and income are tracked in their own currency (NTD or PHP) so your Taiwan living costs stay clear from your Philippines savings vault. When you log a remittance, BudgetLedger locks in the exchange rate used for that transfer.',
  },
  {
    id: 'fx-alerts',
    category: 'Alerts',
    question: 'How do phone pop-up notifications work?',
    answer:
      'Tap the bell icon at the top to turn on phone screen notifications and choose alerts for FX rate targets, upcoming bills, and budget caps. On iPhone, add BudgetLedger to your Home Screen (Share → Add to Home Screen) for best pop-up support.',
  },
  {
    id: 'encrypted-backup',
    category: 'Privacy & Backups',
    question: 'How do I create or restore a password-locked backup?',
    answer:
      'Open the shield icon in the sidebar or menu to reach Privacy & Encryption. Under Download Encrypted Backup, enter a passphrase (at least 6 characters) to save a locked .blenc.json file. Use Import anytime and enter the same passphrase to restore it.',
  },
  {
    id: 'pin-biometric',
    category: 'Security',
    question: 'How do I lock the app with a PIN or Face ID / Fingerprint?',
    answer:
      'Tap your profile name at the bottom of the menu and open the Security tab. Set a 4 to 6 digit PIN (stored only as a salted hash) or enable your phone’s built-in Face ID or fingerprint lock.',
  },
  {
    id: 'app-updates',
    category: 'Updates',
    question: 'How will I know when BudgetLedger gets updated?',
    answer:
      'Open What’s New & Update Settings to turn on automatic update alerts. Whenever a new version launches, you will see a pop-up notification banner and a New marker in the menu so you can review what changed.',
  },
  {
    id: 'install-pwa',
    category: 'Installation',
    question: 'Can I install BudgetLedger like a regular phone app?',
    answer:
      'Yes. On Android/Chrome, tap Install App in the menu. On iPhone/Safari, tap the Share button at the bottom and choose Add to Home Screen for full-screen access and offline support.',
  },
];

export const TERMS_EFFECTIVE_DATE = 'December 20, 2026';

export const TERMS_SECTIONS: TermsSection[] = [
  {
    number: '01',
    title: 'Using BudgetLedger',
    body: 'BudgetLedger is a personal budgeting, expense, remittance, and savings tracker created for everyday financial organization. It does not provide licensed financial, investment, tax, or legal advice. You remain responsible for verifying bank balances, transfers, and tax obligations with your financial institution.',
  },
  {
    number: '02',
    title: 'Your Account & Access Security',
    body: 'You are responsible for keeping your username, password, app lock PIN, and backup passphrases private. If you export an encrypted backup (.blenc.json), BudgetLedger cannot recover it without your chosen passphrase because encryption happens strictly on your device.',
  },
  {
    number: '03',
    title: 'Privacy & Local Encryption',
    body: 'Connections use HTTPS and cloud workspace records are scoped to your signed-in account. Local phone workspaces are encrypted automatically with AES-256-GCM inside your browser keystore. BudgetLedger does not run ads or sell your personal financial records to third parties.',
  },
  {
    number: '04',
    title: 'Exchange Rates & Estimates',
    body: 'Live NTD to PHP exchange rates and bank interest yield calculations are provided for informational planning only. Actual remittance providers and banks may apply different spreads, transfer fees, or withholding taxes.',
  },
  {
    number: '05',
    title: 'App Updates & Release Notes',
    body: 'BudgetLedger may roll out feature improvements, security fixes, and layout updates over time. You can control whether update notifications appear under What’s New & Update Settings. Continuing to use updated versions means you accept these terms as revised.',
  },
  {
    number: '06',
    title: 'Developer & Ownership',
    body: 'BudgetLedger is developed and maintained by Nazareno Finance Industry. You retain ownership of the personal financial records you enter and may export or delete them at any time.',
  },
];

const DEFAULT_UPDATE_SETTINGS: UpdateSettings = {
  lastSeenVersion: null,
  autoNotifyUpdates: true,
  showUpdateBadge: true,
};

function parseVersionParts(version: string): [number, number, number] | null {
  const cleaned = version.trim().replace(/^v/i, '');
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(cleaned);
  if (!match) return null;
  return [
    Number.parseInt(match[1], 10) || 0,
    Number.parseInt(match[2] ?? '0', 10) || 0,
    Number.parseInt(match[3] ?? '0', 10) || 0,
  ];
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function hasUnreadUpdate(
  lastSeenVersion: string | null | undefined,
  latestVersion: string = APP_VERSION
): boolean {
  if (!lastSeenVersion) return true;
  return compareVersions(latestVersion, lastSeenVersion) > 0;
}

export function getUnreadReleases(
  lastSeenVersion: string | null | undefined,
  releases: ReleaseNote[] = APP_RELEASES
): ReleaseNote[] {
  if (!lastSeenVersion) return releases.slice(0, 1);
  return releases.filter((r) => compareVersions(r.version, lastSeenVersion) > 0);
}

export function filterHelpTopics(query: string, topics: HelpTopic[] = HELP_TOPICS): HelpTopic[] {
  const q = query.trim().toLowerCase();
  if (!q) return topics;
  return topics.filter(
    (topic) =>
      topic.question.toLowerCase().includes(q) ||
      topic.answer.toLowerCase().includes(q) ||
      topic.category.toLowerCase().includes(q)
  );
}

export function loadUpdateSettings(): UpdateSettings {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_UPDATE_SETTINGS };
    }
    const raw = window.localStorage.getItem(UPDATE_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_UPDATE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UpdateSettings>;
    return {
      lastSeenVersion: typeof parsed.lastSeenVersion === 'string' ? parsed.lastSeenVersion : null,
      autoNotifyUpdates:
        typeof parsed.autoNotifyUpdates === 'boolean' ? parsed.autoNotifyUpdates : true,
      showUpdateBadge: typeof parsed.showUpdateBadge === 'boolean' ? parsed.showUpdateBadge : true,
    };
  } catch {
    return { ...DEFAULT_UPDATE_SETTINGS };
  }
}

export function saveUpdateSettings(next: UpdateSettings): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(UPDATE_SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota / privacy mode errors
  }
}

export function loadTermsAcceptedAt(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(TERMS_ACCEPTED_KEY);
  } catch {
    return null;
  }
}

export function saveTermsAcceptedAt(isoDate: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(TERMS_ACCEPTED_KEY, isoDate);
  } catch {
    // ignore storage errors
  }
}
