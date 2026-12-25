export type Currency = 'NTD' | 'PHP';

export type TransactionType = 'expense' | 'income' | 'remittance';

export type TabId = 'overview' | 'ledger' | 'remittances' | 'tasks' | 'goals' | 'journal' | 'calculator' | 'community';

export type Priority = 'low' | 'medium' | 'high';

export type CompoundingFrequency = 'daily' | 'monthly' | 'quarterly' | 'annually';

export const TRANSACTION_CATEGORIES = [
  'Food & Dining',
  'Transit & EasyCard',
  'Rent & Utilities',
  'School',
  'Groceries',
  'Shopping',
  'Health & Insurance',
  'Remittance',
  'Salary & Bonus',
  'Bank Interest',
  'Family Support',
  'Savings Vault',
  'Leisure',
  'Other',
] as const;

export type TransactionCategory = (typeof TRANSACTION_CATEGORIES)[number] | string;

export interface Transaction {
  id: string;
  title: string;
  amount: number;
  currency: Currency;
  type: TransactionType;
  category: TransactionCategory;
  date: string; // YYYY-MM-DD
  note?: string;
  /** When type === 'remittance', stores the converted PHP credited to the PH vault */
  convertedPhpAmount?: number;
  /** Exchange rate locked when the remittance was sent */
  lockedRate?: number;
}

export interface TaskItem {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  amount?: number;
  currency: Currency;
  category: TransactionCategory;
  priority: Priority;
  completed: boolean;
  recurring?: boolean;
  note?: string;
}

export interface GoalDeposit {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  note?: string;
}

export interface SavingsGoal {
  id: string;
  title: string;
  region: 'PH' | 'TW';
  currency: Currency;
  targetAmount: number;
  currentAmount: number;
  targetDate: string; // YYYY-MM-DD
  institution?: string;
  note?: string;
  depositHistory?: GoalDeposit[];
}

export interface BudgetLimits {
  ntdMonthlyBudget: number;
  phpMonthlyBudget: number;
  monthlyRemittanceTargetNtd: number;
  openingPhpVaultBalance: number;
  openingNtdBalance: number;
}

export interface FxState {
  rate: number; // 1 NTD = X PHP
  updatedAt: string;
  fetchedAt?: string;
  provider?: string;
  source: 'live' | 'cached' | 'fallback' | 'manual';
}

export interface BankPreset {
  id: string;
  name: string;
  region: 'PH' | 'TW';
  currency: Currency;
  apy: number; // percentage e.g. 4.5
  withholdingTaxPct: number; // e.g. 20 for PH banks, 0 for MP2
  compounding: CompoundingFrequency;
  productType: string;
  notes: string;
}

export type ThemeId = 'dark' | 'light' | 'emerald' | 'ocean' | 'sunset' | 'paper';

export interface UserProfileData {
  displayName: string;
  username: string;
  email: string;
  phoneNumber: string;
  photoUrl: string;
  avatarPreset: string;
  pinHash?: string;
  pinSalt?: string;
  lockEnabled: boolean;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
}

export interface RememberedAccount {
  uid: string;
  displayName: string;
  username: string;
  email: string;
  phoneNumber: string;
  photoUrl: string;
  avatarPreset: string;
  hasPin: boolean;
  hasBiometric: boolean;
  provider: 'google' | 'phone' | 'local';
  lastLoginAt: string;
}

export type JournalMood = 'great' | 'good' | 'calm' | 'stressed' | 'grateful';

export interface JournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  content: string;
  mood: JournalMood;
  gratitude?: string;
  tags?: string[];
  updatedAt: string;
}

export interface PersonalTodo {
  id: string;
  title: string;
  done: boolean;
  priority: Priority;
  dueDate?: string; // YYYY-MM-DD
  category?: string;
  createdAt: string;
}

export interface PlannerItem {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  startTime?: string; // HH:mm
  done: boolean;
  kind: 'plan' | 'habit' | 'goal' | 'note';
  note?: string;
}

export interface AppState {
  version: number;
  activeMonth: string; // YYYY-MM
  theme: ThemeId;
  fx: FxState;
  budgets: BudgetLimits;
  transactions: Transaction[];
  tasks: TaskItem[];
  goals: SavingsGoal[];
  /** User-configured target FX rate (1 NTD = X PHP) for remittance timing alerts */
  targetRemittanceRate?: number;
  /** User-customizable AI assistant name (e.g. "Milo", "Kai") */
  assistantName?: string;
  /** Optional voice read-aloud toggle for AI replies */
  assistantAutoSpeak?: boolean;
  /** Personal reflection journal entries */
  journalEntries?: JournalEntry[];
  /** Personal daily to-do checklist (non-bill tasks) */
  personalTodos?: PersonalTodo[];
  /** Weekly & monthly planner items */
  plannerItems?: PlannerItem[];
}

export interface ParsedAiAction {
  actionType: 'add_transaction' | 'add_task' | 'add_goal_deposit';
  title: string;
  amount?: number;
  currency: Currency;
  txType?: TransactionType;
  category?: TransactionCategory;
  date?: string;
  dueDate?: string;
  priority?: Priority;
  goalId?: string;
  note?: string;
}

export type SocialLocationTag = '' | 'PH' | 'TW' | 'TW-PH';

export type SocialMediaType = 'none' | 'image' | 'video' | 'file' | 'sticker';

export type ChatThemeId =
  | 'default'
  | 'ocean'
  | 'sunset'
  | 'emerald'
  | 'lavender'
  | 'midnight';

export type SocialBoardStyle = 'banner' | 'transparent';

export type SocialReportReason =
  | 'harassment'
  | 'spam'
  | 'inappropriate'
  | 'impersonation'
  | 'other';

export interface SocialProfile {
  uid: string;
  ownerId: string;
  displayName: string;
  username: string;
  bio?: string;
  photoUrl?: string;
  coverPhotoUrl?: string;
  boardStyle?: SocialBoardStyle;
  avatarPreset?: string;
  locationTag?: SocialLocationTag;
  createdAtMs: number;
  updatedAtMs: number;
}

export type SocialDispatchTag = '' | 'life' | 'tip' | 'milestone' | 'food' | 'music';

export type SocialPostKind = 'post' | 'daylife' | 'reel';

export type SocialCollageLayout = 'auto' | 'grid' | 'split' | 'spotlight' | 'mosaic' | 'strip';

export interface SocialPost {
  id: string;
  ownerId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  authorPreset?: string;
  caption: string;
  mediaType: SocialMediaType;
  mediaUrl: string;
  mediaUrls?: string[];
  collageLayout?: SocialCollageLayout;
  audioUrl?: string;
  audioTitle?: string;
  dispatchTag?: SocialDispatchTag;
  postKind?: SocialPostKind;
  expiresAtMs?: number;
  mentionedUids?: string[];
  wallOwnerId?: string;
  wallOwnerName?: string;
  spreadFromId?: string;
  spreadFromAuthorName?: string;
  spreadFromAuthorUsername?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface PostComment {
  id: string;
  ownerId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  authorPreset?: string;
  text: string;
  mentionedUids?: string[];
  replyToName?: string;
  createdAtMs: number;
}

export interface SocialConversation {
  id: string;
  participantA: string;
  participantB: string;
  participantAName: string;
  participantBName: string;
  participantAPhoto?: string;
  participantBPhoto?: string;
  participantAPreset?: string;
  participantBPreset?: string;
  nicknameA?: string;
  nicknameB?: string;
  chatTheme?: ChatThemeId;
  pinnedMessageId?: string;
  pinnedMessageText?: string;
  pinnedMessageMediaType?: SocialMediaType;
  pinnedMessageSenderId?: string;
  ghostedByA?: boolean;
  ghostedByB?: boolean;
  lastMessage: string;
  lastSenderId: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SocialMessage {
  id: string;
  ownerId: string;
  text: string;
  mediaType: SocialMediaType;
  mediaUrl: string;
  fileName?: string;
  fileSize?: number;
  isEdited?: boolean;
  editedAtMs?: number;
  createdAtMs: number;
}

export interface GroupForum {
  id: string;
  ownerId: string;
  name: string;
  topic?: string;
  memberIds: string[];
  chatTheme?: ChatThemeId;
  pinnedMessageId?: string;
  pinnedMessageText?: string;
  pinnedMessageMediaType?: SocialMediaType;
  pinnedMessageSenderId?: string;
  lastMessage: string;
  lastSenderId: string;
  lastSenderName?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GroupForumMessage extends SocialMessage {
  senderName: string;
  senderPhotoUrl?: string;
  senderPreset?: string;
}

export interface GroupedDaylifeAuthor {
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorPhotoUrl?: string;
  authorPreset?: string;
  latestCreatedAtMs: number;
  posts: SocialPost[];
}

