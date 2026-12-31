export type Currency = 'NTD' | 'PHP';

export type TransactionType = 'expense' | 'income' | 'remittance';

export type TabId = 'overview' | 'ledger' | 'history' | 'calendar' | 'remittances' | 'tasks' | 'goals' | 'couples365' | 'journal' | 'markets' | 'calculator' | 'community';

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

export type GoalVisualType =
  | 'jar'
  | 'house'
  | 'car'
  | 'travel'
  | 'laptop'
  | 'ring'
  | 'education'
  | 'vault';

export type GoalVisualStyle = 'classic' | 'modern' | 'luxe' | 'pastel';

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
  visualType?: GoalVisualType;
  visualStyle?: GoalVisualStyle;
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

export type JournalMood = 'great' | 'good' | 'calm' | 'stressed' | 'grateful' | 'other';

export type JournalCoverTheme = 'espresso' | 'forest' | 'navy' | 'burgundy' | 'linen';
export type JournalViewMode = '2d' | '3d';

export interface JournalBookSettings {
  title: string;
  author: string;
  coverTheme: JournalCoverTheme;
  viewMode: JournalViewMode;
  lockEnabled: boolean;
  pinHash?: string;
  pinSalt?: string;
}

export interface JournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  content: string;
  mood: JournalMood;
  customMood?: string;
  gratitude?: string;
  tags?: string[];
  mediaType?: 'none' | 'image' | 'video';
  mediaUrl?: string;
  mediaUrls?: string[];
  audioUrl?: string;
  audioTitle?: string;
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
  /** Custom book cover title, author, 2D/3D view mode, and optional PIN lock */
  journalBook?: JournalBookSettings;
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

export type SocialCallMode = 'audio' | 'video';

export type SocialCallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'missed';

export interface SocialCallSession {
  id: string;
  convId: string;
  callerId: string;
  calleeId: string;
  callerName: string;
  callerPhotoUrl?: string;
  mode: SocialCallMode;
  status: SocialCallStatus;
  offerSdp: string;
  answerSdp?: string;
  callerMicMuted?: boolean;
  calleeMicMuted?: boolean;
  callerCamOff?: boolean;
  calleeCamOff?: boolean;
  endedBy?: string;
  endedReason?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface SocialCallIceCandidate {
  id: string;
  ownerId: string;
  candidate: string;
  sdpMid: string;
  sdpMLineIndex: number;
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
  activeCallId?: string;
  activeCallMode?: SocialCallMode;
  activeCallBy?: string;
  activeCallByName?: string;
  activeCallStatus?: 'idle' | 'ringing' | 'active';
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
  activeCallId?: string;
  activeCallMode?: SocialCallMode;
  activeCallBy?: string;
  activeCallByName?: string;
  activeCallStatus?: 'idle' | 'active';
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

export type SocialReportStatus = 'open' | 'resolved' | 'dismissed';

export interface SocialReportRecord {
  id: string;
  reporterId: string;
  targetType: 'post' | 'user';
  targetId: string;
  targetUserId?: string;
  reason: SocialReportReason;
  details?: string;
  status: SocialReportStatus;
  resolutionNote?: string;
  resolvedBy?: string;
  resolvedAtMs?: number;
  createdAtMs: number;
}

export type BadgeType =
  | 'green'
  | 'cinnamoroll'
  | 'anime'
  | 'sakura'
  | 'crown'
  | 'cat'
  | 'star'
  | 'cyber'
  | 'ocean'
  | 'fire'
  | 'sparkle'
  | 'custom';

export type BadgeDisplayStyle = 'icon' | 'pill';

export interface VerifiedBadge {
  userId: string;
  badgeType: BadgeType;
  grantedBy: string;
  grantedAtMs: number;
  note?: string;
  customLabel?: string;
  customIcon?: string;
  customColor?: string;
  badgeStyle?: BadgeDisplayStyle;
}

export type AdminPromoKind = 'ad' | 'video_showcase';

export type AdminPromoPlacement = 'community' | 'dashboard' | 'both';

export interface AdminPromoItem {
  id: string;
  kind: AdminPromoKind;
  title: string;
  description?: string;
  sponsorLabel?: string;
  mediaUrl?: string;
  thumbnailUrl?: string;
  linkUrl?: string;
  ctaLabel?: string;
  durationLabel?: string;
  accentColor?: string;
  placement: AdminPromoPlacement;
  active: boolean;
  sortOrder: number;
  createdBy: string;
  createdAtMs: number;
  updatedAtMs: number;
}
export type CoupleChallengePlanMode = 'classic' | 'fixed' | 'flexible';

export type CoupleChallengeStatus = 'waiting' | 'active' | 'completed';

export interface CoupleChallenge {
  id: string;
  ownerId: string;
  partnerIds: string[];
  partnerBId?: string;
  partnerAName: string;
  partnerBName?: string;
  partnerAPhoto?: string;
  partnerBPhoto?: string;
  title: string;
  motto?: string;
  year: number;
  currency: Currency;
  planMode: CoupleChallengePlanMode;
  fixedDailyAmount?: number;
  targetTotal: number;
  inviteCode: string;
  status: CoupleChallengeStatus;
  lastDepositBy?: string;
  lastDepositByName?: string;
  lastDepositDay?: number;
  lastDepositAmount?: number;
  lastDepositDateLabel?: string;
  lastDepositAtMs?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CoupleChallengeEntry {
  id: string;
  challengeId: string;
  ownerId: string;
  ownerName: string;
  dayNumber: number; // 1..366
  dateIso: string; // YYYY-MM-DD
  dateLabel: string; // e.g. "Jan 1"
  amount: number;
  currency: Currency;
  note?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface CoupleChallengeInvite {
  inviteCode: string;
  ownerId: string;
  challengeId: string;
  title: string;
  partnerAName: string;
  currency: Currency;
  year: number;
  planMode: CoupleChallengePlanMode;
  targetTotal: number;
  status: 'open' | 'claimed';
  createdAtMs: number;
}

export type CoupleNotificationType = 'deposit' | 'nudge' | 'joined';

export interface CoupleNotification {
  id: string;
  recipientUid: string;
  senderUid: string;
  senderName: string;
  challengeId: string;
  challengeTitle: string;
  type: CoupleNotificationType;
  dayNumber?: number;
  dateLabel?: string;
  amount?: number;
  currency: Currency;
  message: string;
  read: boolean;
  createdAtMs: number;
}

export interface GroupForumCallSession {
  id: string;
  forumId: string;
  hostId: string;
  hostName: string;
  mode: SocialCallMode;
  status: 'active' | 'ended';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface GroupForumCallParticipant {
  uid: string;
  displayName: string;
  photoUrl?: string;
  avatarPreset?: string;
  micMuted: boolean;
  camOff: boolean;
  joinedAtMs: number;
  updatedAtMs: number;
}

export interface GroupForumCallSignal {
  id: string;
  fromUid: string;
  toUid: string;
  type: 'offer' | 'answer' | 'candidate';
  sdp?: string;
  candidate?: string;
  sdpMid?: string;
  sdpMLineIndex?: number;
  createdAtMs: number;
}

