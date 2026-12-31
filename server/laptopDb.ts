import crypto from 'crypto';
import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';
import type {
  AdminPromoItem,
  AppState,
  BudgetLimits,
  CoupleChallenge,
  CoupleChallengeEntry,
  CoupleChallengeInvite,
  CoupleNotification,
  GoalDeposit,
  GoalVisualStyle,
  GoalVisualType,
  GroupForum,
  GroupForumCallParticipant,
  GroupForumCallSession,
  GroupForumCallSignal,
  GroupForumMessage,
  JournalBookSettings,
  JournalEntry,
  PersonalTodo,
  PlannerItem,
  PostComment,
  SavingsGoal,
  SocialCallIceCandidate,
  SocialCallSession,
  SocialConversation,
  SocialMessage,
  SocialPost,
  SocialProfile,
  SocialReportRecord,
  SocialReportStatus,
  TaskItem,
  ThemeId,
  Transaction,
  UserProfileData,
  VerifiedBadge,
} from '../src/types';
import type { LegalAcceptanceRecord } from '../src/utils/legalAgreement';

export const ADMIN_CONSOLE_EMAIL = 'realmarkdavidnazareno@gmail.com';
export const DEFAULT_LAPTOP_DB_DIR = path.resolve(
  process.cwd(),
  process.env.LAPTOP_DB_DIR?.trim() || 'laptop-db'
);

export type AuthUserRole = 'admin' | 'member';

export interface LaptopAuthUserRecord {
  uid: string;
  username: string;
  usernameNorm: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  photoUrl: string;
  avatarPreset: string;
  role: AuthUserRole;
  emailVerified?: boolean;
  passwordSalt: string;
  passwordHash: string;
  failedAttempts: number;
  lockedUntilMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LaptopAuthUserPublic {
  uid: string;
  username: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  photoUrl: string;
  avatarPreset: string;
  role: AuthUserRole;
  emailVerified: boolean;
  createdAtMs: number;
}

export interface RememberedServerAccount {
  uid: string;
  username: string;
  displayName: string;
  avatarPreset: string;
  photoUrl: string;
  role: AuthUserRole;
  lastLoginAtMs: number;
}

export interface StoredWorkspaceRecord {
  ownerId: string;
  profile: UserProfileData;
  activeMonth: string;
  theme: ThemeId;
  budgets: BudgetLimits;
  targetRemittanceRate: number;
  assistantName: string;
  assistantAutoSpeak: boolean;
  journalBook: JournalBookSettings;
  transactions: Record<string, Transaction>;
  tasks: Record<string, TaskItem>;
  goals: Record<string, SavingsGoal>;
  journalEntries: Record<string, JournalEntry>;
  personalTodos: Record<string, PersonalTodo>;
  plannerItems: Record<string, PlannerItem>;
  legalAgreements: Record<string, LegalAcceptanceRecord>;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface StoredSocialPostRecord extends SocialPost {
  comments: Record<string, PostComment>;
  likes: Record<
    string,
    { uid: string; displayName: string; photoUrl?: string; createdAtMs: number }
  >;
}

export interface StoredConversationRecord extends SocialConversation {
  messages: Record<string, SocialMessage>;
}

export interface StoredGroupForumRecord extends GroupForum {
  messages: Record<string, GroupForumMessage>;
}

export interface StoredCallRecord extends SocialCallSession {
  candidates: Record<string, SocialCallIceCandidate>;
}

export interface StoredGroupCallRecord extends GroupForumCallSession {
  participants: Record<string, GroupForumCallParticipant>;
  signals: Record<string, GroupForumCallSignal>;
}

export interface StoredCoupleChallengeRecord extends CoupleChallenge {
  entries: Record<string, CoupleChallengeEntry>;
}

export interface DbChangeEvent {
  topic: string;
  action: 'upsert' | 'delete' | 'sync';
  id?: string;
  targetUids?: string[];
  ts: number;
}

const VALID_COLLECTIONS = [
  'authUsers',
  'workspaces',
  'socialProfiles',
  'socialFollows',
  'socialPosts',
  'socialConversations',
  'socialGroupForums',
  'socialCalls',
  'groupForumCalls',
  'coupleChallenges',
  'coupleInvites',
  'coupleNotifications',
  'verifiedBadges',
  'socialReports',
  'adminContent',
] as const;

type CollectionName = (typeof VALID_COLLECTIONS)[number];

const MAX_LOGIN_FAILS = 5;
const LOGIN_LOCKOUT_MS = 30_000;
const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

export function sanitizeDbId(raw: string, prefix = 'id'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9._-]/g, '')
    .replace(/^\.+/, '')
    .slice(0, 120);
  if (cleaned.length > 0 && cleaned !== '.' && cleaned !== '..') return cleaned;
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

export function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function clampNum(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function validDateOrToday(raw: unknown): string {
  if (typeof raw === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(raw)) return raw;
  return new Date().toISOString().slice(0, 10);
}

function validMonthOrNow(raw: unknown): string {
  if (typeof raw === 'string' && /^[0-9]{4}-[0-9]{2}$/.test(raw)) return raw;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function normalizeUsernameInput(raw: string): { ok: true; clean: string; norm: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/^@+/, '');
  if (trimmed.length < 3 || trimmed.length > 30) {
    return { ok: false, error: 'Username must be 3–30 characters.' };
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return { ok: false, error: 'Username may only use letters, numbers, dots, underscores, or hyphens.' };
  }
  return { ok: true, clean: trimmed, norm: trimmed.toLowerCase() };
}

function validatePasswordInput(password: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof password !== 'string' || password.length === 0) {
    return { ok: false, error: 'Please enter a password.' };
  }
  if (password.trim().length === 0) {
    return { ok: false, error: 'Password cannot be only spaces.' };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, error: `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.` };
  }
  return { ok: true, value: password };
}

function hashScryptPassword(password: string, existingSaltHex?: string): { hash: string; salt: string } {
  const salt = existingSaltHex || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyScryptPassword(password: string, storedHash: string, storedSalt: string): boolean {
  if (!storedHash || !storedSalt) return false;
  try {
    const derived = crypto.scryptSync(password, storedSalt, 64);
    const expected = Buffer.from(storedHash, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

const STORED_IMAGE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const MAX_STORED_DATA_URL_CHARS = 400_000;

export function isSafeStoredUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) {
    if (trimmed.length <= MAX_STORED_DATA_URL_CHARS && STORED_IMAGE_DATA_URL_RE.test(trimmed)) {
      return trimmed;
    }
    return '';
  }
  if (trimmed.length > 2000) return '';
  if (trimmed.startsWith('/api/social/media/') && !trimmed.includes('..')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    // Reject invalid URLs
  }
  return '';
}

export function isSafeCookiePhotoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512 || trimmed.startsWith('data:')) return '';
  return isSafeStoredUrl(trimmed);
}

function toPublicAuthUser(rec: LaptopAuthUserRecord): LaptopAuthUserPublic {
  return {
    uid: rec.uid,
    username: rec.username,
    displayName: rec.displayName || rec.username,
    email: rec.email || '',
    phoneNumber: rec.phoneNumber || '',
    photoUrl: rec.photoUrl || '',
    avatarPreset: rec.avatarPreset || 'sky',
    role: rec.role,
    emailVerified: Boolean(rec.emailVerified),
    createdAtMs: rec.createdAtMs,
  };
}

export class LaptopDatabase {
  public readonly dbDir: string;
  private readonly collectionsDir: string;
  private readonly emitter = new EventEmitter();
  private readonly cache = new Map<CollectionName, Record<string, unknown>>();
  private readonly writeQueues = new Map<CollectionName, Promise<void>>();

  constructor(baseDir: string = DEFAULT_LAPTOP_DB_DIR) {
    let targetDir = path.resolve(baseDir);
    let targetCollectionsDir = path.resolve(targetDir, 'collections');
    if (!targetCollectionsDir.startsWith(targetDir + path.sep)) {
      throw new Error('Invalid laptop database directory.');
    }
    try {
      fs.mkdirSync(targetCollectionsDir, { recursive: true });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException)?.code;
      const fallbackDir = path.resolve(process.cwd(), 'laptop-db');
      if ((code === 'EPERM' || code === 'EACCES') && targetDir !== fallbackDir) {
        console.warn(
          `[LaptopDB] Warning: Permission denied (${code}) writing to ${targetDir}. Falling back to writable folder ${fallbackDir}.`
        );
        targetDir = fallbackDir;
        targetCollectionsDir = path.resolve(targetDir, 'collections');
        fs.mkdirSync(targetCollectionsDir, { recursive: true });
      } else {
        throw err;
      }
    }
    this.dbDir = targetDir;
    this.collectionsDir = targetCollectionsDir;
    const metaPath = path.resolve(this.dbDir, 'meta.json');
    if (!fs.existsSync(metaPath)) {
      fs.writeFileSync(
        metaPath,
        JSON.stringify(
          {
            engine: 'BudgetLedger Laptop Storage DB',
            version: 1,
            createdAt: new Date().toISOString(),
          },
          null,
          2
        ),
        'utf8'
      );
    }
    this.emitter.setMaxListeners(200);
  }

  private resolveCollectionPath(name: CollectionName): string {
    const target = path.resolve(this.collectionsDir, `${name}.json`);
    if (!target.startsWith(this.collectionsDir + path.sep)) {
      throw new Error(`Invalid collection path: ${name}`);
    }
    return target;
  }

  private getCollection<T extends Record<string, unknown>>(name: CollectionName): T {
    const existing = this.cache.get(name);
    if (existing) return existing as T;

    const filePath = this.resolveCollectionPath(name);
    let data: Record<string, unknown> = {};
    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
        }
      } catch {
        data = {};
      }
    }
    this.cache.set(name, data);
    return data as T;
  }

  private persistCollection(name: CollectionName): Promise<void> {
    const data = this.getCollection(name);
    const snapshotJson = JSON.stringify(data, null, 2);
    const filePath = this.resolveCollectionPath(name);

    const prev = this.writeQueues.get(name) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        await fs.promises.mkdir(this.collectionsDir, { recursive: true });
        const tmpPath = `${filePath}.${crypto.randomUUID()}.tmp`;
        await fs.promises.writeFile(tmpPath, snapshotJson, 'utf8');
        await fs.promises.rename(tmpPath, filePath);
      });
    this.writeQueues.set(name, next);
    return next;
  }

  public async flush(): Promise<void> {
    await Promise.all(Array.from(this.writeQueues.values()));
  }

  public onChange(listener: (event: DbChangeEvent) => void): () => void {
    this.emitter.on('change', listener);
    return () => {
      this.emitter.off('change', listener);
    };
  }

  private emitChange(topic: string, action: DbChangeEvent['action'], id?: string, targetUids?: string[]): void {
    this.emitter.emit('change', {
      topic,
      action,
      id,
      targetUids,
      ts: Date.now(),
    } satisfies DbChangeEvent);
  }

  public getStorageStats(): {
    dbDir: string;
    collectionsDir: string;
    fileCount: number;
    totalBytes: number;
    counts: Record<string, number>;
  } {
    const counts: Record<string, number> = {};
    for (const col of VALID_COLLECTIONS) {
      const store = this.getCollection(col);
      counts[col] = col === 'socialFollows' ? Object.keys((store.edges as Record<string, unknown>) || {}).length : Object.keys(store).length;
    }

    let fileCount = 0;
    let totalBytes = 0;
    try {
      const files = fs.readdirSync(this.collectionsDir, { withFileTypes: true });
      for (const f of files) {
        if (!f.isFile() || f.name.endsWith('.tmp')) continue;
        const fp = path.resolve(this.collectionsDir, f.name);
        if (!fp.startsWith(this.collectionsDir + path.sep)) continue;
        const st = fs.statSync(fp);
        fileCount += 1;
        totalBytes += st.size;
      }
    } catch {
      // ignore stat errors
    }

    return {
      dbDir: this.dbDir,
      collectionsDir: this.collectionsDir,
      fileCount,
      totalBytes,
      counts,
    };
  }

  public getCollectionTelemetry(): Array<{
    name: CollectionName;
    recordCount: number;
    bytes: number;
    updatedAtMs: number | null;
  }> {
    const out: Array<{
      name: CollectionName;
      recordCount: number;
      bytes: number;
      updatedAtMs: number | null;
    }> = [];

    for (const col of VALID_COLLECTIONS) {
      const store = this.getCollection(col);
      const recordCount =
        col === 'socialFollows'
          ? Object.keys((store.edges as Record<string, unknown>) || {}).length
          : Object.keys(store).length;
      const fp = this.resolveCollectionPath(col);
      let bytes = 0;
      let updatedAtMs: number | null = null;
      try {
        if (fs.existsSync(fp)) {
          const st = fs.statSync(fp);
          bytes = st.size;
          updatedAtMs = Math.round(st.mtimeMs);
        } else if (recordCount > 0) {
          bytes = Buffer.byteLength(JSON.stringify(store), 'utf8');
        }
      } catch {
        // Ignore stat error on transient rename
      }
      out.push({
        name: col,
        recordCount,
        bytes,
        updatedAtMs,
      });
    }

    return out;
  }

  public collectReferencedMediaIds(): Set<string> {
    const ids = new Set<string>();
    const MEDIA_REF_RE = /\/api\/social\/media\/([a-zA-Z0-9._-]+)/g;
    const scanCollections: CollectionName[] = [
      'socialPosts',
      'adminContent',
      'socialProfiles',
      'socialConversations',
      'socialGroupForums',
      'authUsers',
      'coupleChallenges',
    ];

    for (const col of scanCollections) {
      const root = this.getCollection(col);
      const stack: Array<{ val: unknown; depth: number }> = [{ val: root, depth: 0 }];
      while (stack.length > 0) {
        const current = stack.pop();
        if (!current) continue;
        const { val, depth } = current;
        if (typeof val === 'string') {
          if (val.includes('/api/social/media/')) {
            MEDIA_REF_RE.lastIndex = 0;
            let match: RegExpExecArray | null = null;
            while ((match = MEDIA_REF_RE.exec(val)) !== null) {
              if (match[1]) ids.add(match[1]);
            }
          }
          continue;
        }
        if (depth >= 8 || !val || typeof val !== 'object') continue;
        if (Array.isArray(val)) {
          for (let i = 0; i < val.length; i += 1) {
            stack.push({ val: val[i], depth: depth + 1 });
          }
        } else {
          for (const child of Object.values(val as Record<string, unknown>)) {
            stack.push({ val: child, depth: depth + 1 });
          }
        }
      }
    }

    return ids;
  }

  // =========================================================================
  // AUTHENTICATION & ACCOUNTS
  // =========================================================================

  public hasAnyAdminUser(): boolean {
    const users = this.getCollection<Record<string, LaptopAuthUserRecord>>('authUsers');
    return Object.values(users).some((u) => u.role === 'admin');
  }

  public listPublicAccounts(): RememberedServerAccount[] {
    const users = this.getCollection<Record<string, LaptopAuthUserRecord>>('authUsers');
    return Object.values(users)
      .map((u) => ({
        uid: u.uid,
        username: u.username,
        displayName: u.displayName || u.username,
        avatarPreset: u.avatarPreset || 'sky',
        photoUrl: u.photoUrl || '',
        role: u.role,
        lastLoginAtMs: u.updatedAtMs || u.createdAtMs,
      }))
      .sort((a, b) => b.lastLoginAtMs - a.lastLoginAtMs);
  }

  public getAuthUserByUid(uid: string): LaptopAuthUserPublic | null {
    if (!uid) return null;
    const users = this.getCollection<Record<string, LaptopAuthUserRecord>>('authUsers');
    const rec = users[uid];
    return rec ? toPublicAuthUser(rec) : null;
  }

  public async registerUser(input: {
    username: string;
    password: string;
    displayName?: string;
    email?: string;
    asFirstAdmin?: boolean;
  }): Promise<{ ok: true; user: LaptopAuthUserPublic } | { ok: false; error: string; status: number }> {
    const uCheck = normalizeUsernameInput(input.username || '');
    if (!uCheck.ok) {
      return { ok: false, error: uCheck.error, status: 400 };
    }
    const pCheck = validatePasswordInput(input.password);
    if (!pCheck.ok) {
      return { ok: false, error: pCheck.error, status: 400 };
    }

    const users = this.getCollection<Record<string, LaptopAuthUserRecord>>('authUsers');
    if (Object.values(users).some((u) => u.usernameNorm === uCheck.norm)) {
      return {
        ok: false,
        error: `Username "@${uCheck.clean}" is already registered on this laptop database.`,
        status: 409,
      };
    }

    const cleanEmail = clampStr(input.email || '', 254).toLowerCase();
    if (input.asFirstAdmin && this.hasAnyAdminUser()) {
      return {
        ok: false,
        error: 'An administrator account already exists on this server.',
        status: 409,
      };
    }

    const role: AuthUserRole = input.asFirstAdmin ? 'admin' : 'member';

    const uid = `u_${crypto.randomBytes(10).toString('hex')}`;
    const { hash, salt } = hashScryptPassword(pCheck.value);
    const now = Date.now();

    const record: LaptopAuthUserRecord = {
      uid,
      username: uCheck.clean,
      usernameNorm: uCheck.norm,
      displayName: clampStr(input.displayName || uCheck.clean, 120) || uCheck.clean,
      email: cleanEmail,
      phoneNumber: '',
      photoUrl: '',
      avatarPreset: 'sky',
      role,
      emailVerified: Boolean(input.asFirstAdmin),
      passwordSalt: salt,
      passwordHash: hash,
      failedAttempts: 0,
      lockedUntilMs: 0,
      createdAtMs: now,
      updatedAtMs: now,
    };

    users[uid] = record;
    await this.persistCollection('authUsers');
    // Initialize workspace immediately so user starts clean & persisted on disk
    await this.ensureWorkspace(uid);
    return { ok: true, user: toPublicAuthUser(record) };
  }

  public async loginUser(input: {
    username: string;
    password: string;
  }): Promise<
    | { ok: true; user: LaptopAuthUserPublic }
    | { ok: false; error: string; status: number; retryAfterSeconds?: number }
  > {
    const uCheck = normalizeUsernameInput(input.username || '');
    if (!uCheck.ok) {
      return { ok: false, error: uCheck.error, status: 400 };
    }
    if (typeof input.password !== 'string' || !input.password) {
      return { ok: false, error: 'Please enter your password.', status: 400 };
    }

    const users = this.getCollection<Record<string, LaptopAuthUserRecord>>('authUsers');
    const target = Object.values(users).find((u) => u.usernameNorm === uCheck.norm);
    if (!target) {
      return {
        ok: false,
        error: `No account found for "@${uCheck.clean}" in this laptop database.`,
        status: 401,
      };
    }

    const now = Date.now();
    if (target.lockedUntilMs > now) {
      const retryAfterSeconds = Math.max(1, Math.ceil((target.lockedUntilMs - now) / 1000));
      return {
        ok: false,
        error: `Too many failed attempts. Please wait ${retryAfterSeconds}s.`,
        status: 429,
        retryAfterSeconds,
      };
    }

    const matched = verifyScryptPassword(input.password, target.passwordHash, target.passwordSalt);
    if (!matched) {
      const prevFails = target.lockedUntilMs > 0 && target.lockedUntilMs <= now ? 0 : target.failedAttempts || 0;
      const nextFails = prevFails + 1;
      if (nextFails >= MAX_LOGIN_FAILS) {
        target.failedAttempts = 0;
        target.lockedUntilMs = now + LOGIN_LOCKOUT_MS;
        await this.persistCollection('authUsers');
        const retryAfterSeconds = Math.ceil(LOGIN_LOCKOUT_MS / 1000);
        return {
          ok: false,
          error: `Too many failed attempts. Locked for ${retryAfterSeconds}s.`,
          status: 429,
          retryAfterSeconds,
        };
      }
      const remaining = MAX_LOGIN_FAILS - nextFails;
      target.failedAttempts = nextFails;
      target.lockedUntilMs = 0;
      await this.persistCollection('authUsers');
      return {
        ok: false,
        error: `Incorrect password. ${remaining} attempt${remaining === 1 ? '' : 's'} left before cooldown.`,
        status: 401,
      };
    }

    target.failedAttempts = 0;
    target.lockedUntilMs = 0;
    target.updatedAtMs = now;
    await this.persistCollection('authUsers');
    return { ok: true, user: toPublicAuthUser(target) };
  }

  public async changePassword(
    uid: string,
    currentPassword: string,
    newPassword: string
  ): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
    const users = this.getCollection<Record<string, LaptopAuthUserRecord>>('authUsers');
    const target = users[uid];
    if (!target) {
      return { ok: false, error: 'Account not found.', status: 404 };
    }
    if (!verifyScryptPassword(currentPassword || '', target.passwordHash, target.passwordSalt)) {
      return { ok: false, error: 'Current password is incorrect.', status: 401 };
    }
    const pCheck = validatePasswordInput(newPassword);
    if (!pCheck.ok) {
      return { ok: false, error: pCheck.error, status: 400 };
    }
    const { hash, salt } = hashScryptPassword(pCheck.value);
    target.passwordHash = hash;
    target.passwordSalt = salt;
    target.failedAttempts = 0;
    target.lockedUntilMs = 0;
    target.updatedAtMs = Date.now();
    await this.persistCollection('authUsers');
    return { ok: true };
  }

  // =========================================================================
  // WORKSPACE (BUDGETS, TRANSACTIONS, TASKS, GOALS, JOURNAL, TODOS, PLANNER)
  // =========================================================================

  public async ensureWorkspace(
    uid: string,
    defaults?: Partial<LaptopAuthUserPublic>
  ): Promise<StoredWorkspaceRecord> {
    const workspaces = this.getCollection<Record<string, StoredWorkspaceRecord>>('workspaces');
    const existing = workspaces[uid];
    if (existing) {
      let changed = false;
      if (defaults) {
        if (!existing.profile.email && defaults.email) {
          existing.profile.email = clampStr(defaults.email, 254);
          changed = true;
        }
        if ((!existing.profile.displayName || existing.profile.displayName === 'Account') && defaults.displayName) {
          existing.profile.displayName = clampStr(defaults.displayName, 120) || existing.profile.displayName;
          changed = true;
        }
        if (!existing.profile.photoUrl && defaults.photoUrl) {
          const safePhoto = isSafeStoredUrl(defaults.photoUrl);
          if (safePhoto) {
            existing.profile.photoUrl = safePhoto;
            changed = true;
          }
        }
        if (
          (!existing.profile.username || existing.profile.username.startsWith('user_') || existing.profile.username.startsWith('fb_')) &&
          defaults.username
        ) {
          const cleanU = clampStr(defaults.username.toLowerCase().replace(/[^a-z0-9._-]/g, ''), 30);
          if (cleanU) {
            existing.profile.username = cleanU;
            changed = true;
          }
        }
        if (!existing.profile.phoneNumber && defaults.phoneNumber) {
          existing.profile.phoneNumber = clampStr(defaults.phoneNumber, 20);
          changed = true;
        }
      }
      if (changed) {
        existing.updatedAtMs = Date.now();
        await this.persistCollection('workspaces');
      }
      return existing;
    }

    const authUser = this.getCollection<Record<string, LaptopAuthUserRecord>>('authUsers')[uid];
    const now = Date.now();
    const displayName = clampStr(
      defaults?.displayName || authUser?.displayName || defaults?.username || authUser?.username || 'Account',
      120
    ) || 'Account';
    const rawUser = clampStr(
      String(defaults?.username || authUser?.username || '').toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      30
    );
    const fresh: StoredWorkspaceRecord = {
      ownerId: uid,
      profile: {
        displayName,
        username: rawUser || `user_${uid.slice(0, 6)}`,
        email: clampStr(defaults?.email || authUser?.email || '', 254),
        phoneNumber: clampStr(defaults?.phoneNumber || authUser?.phoneNumber || '', 20),
        photoUrl: isSafeStoredUrl(defaults?.photoUrl || authUser?.photoUrl || ''),
        avatarPreset: defaults?.avatarPreset || authUser?.avatarPreset || 'sky',
        lockEnabled: false,
        biometricEnabled: false,
      },
      activeMonth: validMonthOrNow(undefined),
      theme: 'dark',
      budgets: {
        ntdMonthlyBudget: 0,
        phpMonthlyBudget: 0,
        monthlyRemittanceTargetNtd: 0,
        openingPhpVaultBalance: 0,
        openingNtdBalance: 0,
      },
      targetRemittanceRate: 1.82,
      assistantName: 'Devey',
      assistantAutoSpeak: true,
      journalBook: {
        title: 'My Personal Journal',
        author: displayName,
        coverTheme: 'espresso',
        viewMode: '3d',
        lockEnabled: false,
      },
      transactions: {},
      tasks: {},
      goals: {},
      journalEntries: {},
      personalTodos: {},
      plannerItems: {},
      legalAgreements: {},
      createdAtMs: now,
      updatedAtMs: now,
    };
    workspaces[uid] = fresh;
    await this.persistCollection('workspaces');
    return fresh;
  }

  public async getWorkspacePayload(
    uid: string,
    defaults?: Partial<LaptopAuthUserPublic>
  ): Promise<{
    state: AppState;
    profile: UserProfileData;
  }> {
    const ws = await this.ensureWorkspace(uid, defaults);
    const transactions = Object.values(ws.transactions || {}).sort((a, b) =>
      b.date.localeCompare(a.date)
    );
    const tasks = Object.values(ws.tasks || {}).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const goals = Object.values(ws.goals || {}).map((g) => ({
      ...g,
      depositHistory: [...(g.depositHistory || [])].sort((a, b) => b.date.localeCompare(a.date)),
    }));
    const journalEntries = Object.values(ws.journalEntries || {}).sort((a, b) =>
      b.date.localeCompare(a.date)
    );
    const personalTodos = Object.values(ws.personalTodos || {});
    const plannerItems = Object.values(ws.plannerItems || {});

    return {
      profile: ws.profile,
      state: {
        version: 2,
        activeMonth: validMonthOrNow(ws.activeMonth),
        theme: ws.theme || 'dark',
        fx: {
          rate: 1.82,
          updatedAt: new Date().toISOString().slice(0, 10),
          source: 'fallback',
        },
        budgets: { ...ws.budgets },
        transactions,
        tasks,
        goals,
        targetRemittanceRate: ws.targetRemittanceRate || 1.82,
        assistantName: ws.assistantName || 'Devey',
        assistantAutoSpeak: ws.assistantAutoSpeak ?? true,
        journalEntries,
        journalBook: ws.journalBook,
        personalTodos,
        plannerItems,
      },
    };
  }

  public async updateWorkspacePreferences(
    uid: string,
    patch: { theme?: ThemeId; activeMonth?: string }
  ): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    if (patch.theme) ws.theme = patch.theme;
    if (patch.activeMonth && /^[0-9]{4}-[0-9]{2}$/.test(patch.activeMonth)) {
      ws.activeMonth = patch.activeMonth;
    }
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async updateWorkspaceProfile(
    uid: string,
    patch: {
      displayName: string;
      username: string;
      email?: string;
      phoneNumber: string;
      photoUrl: string;
      avatarPreset: string;
    }
  ): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const cleanName = clampStr(patch.displayName || 'Account', 120) || 'Account';
    const cleanUser = clampStr(
      String(patch.username || '').toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      30
    );
    const cleanEmail =
      typeof patch.email === 'string' && patch.email.trim()
        ? clampStr(patch.email.trim(), 254)
        : ws.profile.email;
    const cleanPhone = clampStr(patch.phoneNumber || '', 20);
    const cleanPhoto = isSafeStoredUrl(patch.photoUrl);
    const cleanPreset = clampStr(patch.avatarPreset || 'sky', 30) || 'sky';

    ws.profile = {
      ...ws.profile,
      displayName: cleanName,
      username: cleanUser || ws.profile.username,
      email: cleanEmail,
      phoneNumber: cleanPhone,
      photoUrl: cleanPhoto,
      avatarPreset: cleanPreset,
    };
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');

    const authUsers = this.getCollection<Record<string, LaptopAuthUserRecord>>('authUsers');
    if (authUsers[uid]) {
      authUsers[uid].displayName = cleanName;
      authUsers[uid].phoneNumber = cleanPhone;
      authUsers[uid].photoUrl = cleanPhoto;
      authUsers[uid].avatarPreset = cleanPreset;
      authUsers[uid].updatedAtMs = Date.now();
      await this.persistCollection('authUsers');
    }
  }

  public async updateWorkspaceSecurity(
    uid: string,
    patch: {
      lockEnabled: boolean;
      pinHash?: string;
      pinSalt?: string;
      biometricEnabled: boolean;
      biometricCredentialId?: string;
    }
  ): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    ws.profile = {
      ...ws.profile,
      lockEnabled: Boolean(patch.lockEnabled),
      pinHash: patch.pinHash ? clampStr(patch.pinHash, 128) : undefined,
      pinSalt: patch.pinSalt ? clampStr(patch.pinSalt, 64) : undefined,
      biometricEnabled: Boolean(patch.biometricEnabled),
      biometricCredentialId: patch.biometricCredentialId
        ? clampStr(patch.biometricCredentialId, 512)
        : undefined,
    };
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async updateWorkspaceTargetRate(uid: string, targetRate: number): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    ws.targetRemittanceRate = clampNum(targetRate, 0.5, 10, 1.82);
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async updateWorkspaceBudgets(uid: string, budgets: BudgetLimits): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    ws.budgets = {
      ntdMonthlyBudget: clampNum(budgets.ntdMonthlyBudget, 0, 100_000_000, 0),
      phpMonthlyBudget: clampNum(budgets.phpMonthlyBudget, 0, 100_000_000, 0),
      monthlyRemittanceTargetNtd: clampNum(budgets.monthlyRemittanceTargetNtd, 0, 100_000_000, 0),
      openingPhpVaultBalance: clampNum(budgets.openingPhpVaultBalance, 0, 1_000_000_000, 0),
      openingNtdBalance: clampNum(budgets.openingNtdBalance, 0, 1_000_000_000, 0),
    };
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async updateWorkspaceAssistant(
    uid: string,
    patch: { assistantName: string; assistantAutoSpeak: boolean }
  ): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    ws.assistantName = clampStr(patch.assistantName || 'Devey', 24) || 'Devey';
    ws.assistantAutoSpeak = Boolean(patch.assistantAutoSpeak);
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async updateWorkspaceJournalBook(uid: string, settings: JournalBookSettings): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    ws.journalBook = {
      title: clampStr(settings.title || 'My Personal Journal', 60) || 'My Personal Journal',
      author: clampStr(settings.author || ws.profile.displayName || 'Personal Author', 60),
      coverTheme: settings.coverTheme || 'espresso',
      viewMode: settings.viewMode === '2d' ? '2d' : '3d',
      lockEnabled: Boolean(settings.lockEnabled),
      pinHash: settings.lockEnabled && settings.pinHash ? clampStr(settings.pinHash, 128) : undefined,
      pinSalt: settings.lockEnabled && settings.pinSalt ? clampStr(settings.pinSalt, 64) : undefined,
    };
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async upsertTransaction(uid: string, tx: Transaction): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(tx.id, 'tx');
    const clean: Transaction = {
      id,
      title: clampStr(tx.title || 'Untitled entry', 160) || 'Untitled entry',
      amount: clampNum(tx.amount, 0.01, 1_000_000_000, 1),
      currency: tx.currency === 'PHP' ? 'PHP' : 'NTD',
      type: tx.type === 'income' || tx.type === 'remittance' ? tx.type : 'expense',
      category: clampStr(tx.category || 'Other', 60) || 'Other',
      date: validDateOrToday(tx.date),
    };
    if (tx.note && tx.note.trim()) clean.note = clampStr(tx.note, 500);
    if (typeof tx.convertedPhpAmount === 'number' && Number.isFinite(tx.convertedPhpAmount)) {
      clean.convertedPhpAmount = clampNum(tx.convertedPhpAmount, 0, 1_000_000_000, 0);
    }
    if (typeof tx.lockedRate === 'number' && Number.isFinite(tx.lockedRate) && tx.lockedRate > 0) {
      clean.lockedRate = clampNum(tx.lockedRate, 0.0001, 100, 1.82);
    }
    ws.transactions[id] = clean;
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async deleteTransaction(uid: string, txId: string): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(txId, 'tx');
    delete ws.transactions[id];
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async createTask(uid: string, task: TaskItem): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(task.id, 'task');
    const clean: TaskItem = {
      id,
      title: clampStr(task.title || 'Untitled bill', 160) || 'Untitled bill',
      dueDate: validDateOrToday(task.dueDate),
      currency: task.currency === 'PHP' ? 'PHP' : 'NTD',
      category: clampStr(task.category || 'Other', 60) || 'Other',
      priority: task.priority === 'high' || task.priority === 'low' ? task.priority : 'medium',
      completed: Boolean(task.completed),
    };
    if (typeof task.amount === 'number' && Number.isFinite(task.amount)) {
      clean.amount = clampNum(task.amount, 0, 1_000_000_000, 0);
    }
    if (typeof task.recurring === 'boolean') clean.recurring = task.recurring;
    if (task.note && task.note.trim()) clean.note = clampStr(task.note, 500);
    ws.tasks[id] = clean;
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async toggleTask(uid: string, taskId: string, completed: boolean): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(taskId, 'task');
    if (ws.tasks[id]) {
      ws.tasks[id].completed = Boolean(completed);
      ws.updatedAtMs = Date.now();
      await this.persistCollection('workspaces');
    }
  }

  public async deleteTask(uid: string, taskId: string): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(taskId, 'task');
    delete ws.tasks[id];
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async createGoal(uid: string, goal: SavingsGoal): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(goal.id, 'goal');
    const clean: SavingsGoal = {
      id,
      title: clampStr(goal.title || 'Untitled goal', 160) || 'Untitled goal',
      region: goal.region === 'TW' ? 'TW' : 'PH',
      currency: goal.currency === 'NTD' ? 'NTD' : 'PHP',
      targetAmount: clampNum(goal.targetAmount, 1, 1_000_000_000, 1),
      currentAmount: clampNum(goal.currentAmount, 0, 1_000_000_000, 0),
      targetDate: validDateOrToday(goal.targetDate),
      depositHistory: Array.isArray(goal.depositHistory)
        ? goal.depositHistory.slice(0, 100).map((d) => ({
            id: sanitizeDbId(d.id, 'dep'),
            date: validDateOrToday(d.date),
            amount: clampNum(d.amount, 0.01, 1_000_000_000, 1),
            ...(d.note ? { note: clampStr(d.note, 300) } : {}),
          }))
        : [],
    };
    if (goal.institution) clean.institution = clampStr(goal.institution, 120);
    if (goal.note) clean.note = clampStr(goal.note, 500);
    if (goal.visualType) clean.visualType = goal.visualType;
    if (goal.visualStyle) clean.visualStyle = goal.visualStyle;
    ws.goals[id] = clean;
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async addGoalDeposit(
    uid: string,
    goalId: string,
    nextCurrentAmount: number,
    deposit: GoalDeposit
  ): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const gId = sanitizeDbId(goalId, 'goal');
    const goal = ws.goals[gId];
    if (!goal) return;
    goal.currentAmount = clampNum(nextCurrentAmount, 0, 1_000_000_000, 0);
    const depId = sanitizeDbId(deposit.id, 'dep');
    const cleanDep: GoalDeposit = {
      id: depId,
      date: validDateOrToday(deposit.date),
      amount: clampNum(deposit.amount, 0.01, 1_000_000_000, 1),
      ...(deposit.note ? { note: clampStr(deposit.note, 300) } : {}),
    };
    const prev = goal.depositHistory || [];
    goal.depositHistory = [cleanDep, ...prev.filter((d) => d.id !== depId)];
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async deleteGoalDeposit(
    uid: string,
    goalId: string,
    nextCurrentAmount: number,
    depositId: string
  ): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const gId = sanitizeDbId(goalId, 'goal');
    const dId = sanitizeDbId(depositId, 'dep');
    const goal = ws.goals[gId];
    if (!goal) return;
    goal.currentAmount = clampNum(nextCurrentAmount, 0, 1_000_000_000, 0);
    goal.depositHistory = (goal.depositHistory || []).filter((d) => d.id !== dId);
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async deleteGoal(uid: string, goalId: string): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const gId = sanitizeDbId(goalId, 'goal');
    delete ws.goals[gId];
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async updateGoalVisual(
    uid: string,
    goalId: string,
    visualType: GoalVisualType,
    visualStyle?: GoalVisualStyle
  ): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const gId = sanitizeDbId(goalId, 'goal');
    if (ws.goals[gId]) {
      ws.goals[gId].visualType = visualType;
      if (visualStyle) ws.goals[gId].visualStyle = visualStyle;
      ws.updatedAtMs = Date.now();
      await this.persistCollection('workspaces');
    }
  }

  public async importWorkspace(uid: string, state: AppState): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    if (state.budgets) await this.updateWorkspaceBudgets(uid, state.budgets);
    await this.updateWorkspacePreferences(uid, {
      theme: state.theme,
      activeMonth: validMonthOrNow(state.activeMonth),
    });
    if (typeof state.targetRemittanceRate === 'number') {
      await this.updateWorkspaceTargetRate(uid, state.targetRemittanceRate);
    }
    if (state.assistantName || typeof state.assistantAutoSpeak === 'boolean') {
      await this.updateWorkspaceAssistant(uid, {
        assistantName: state.assistantName || ws.assistantName || 'Devey',
        assistantAutoSpeak:
          typeof state.assistantAutoSpeak === 'boolean'
            ? state.assistantAutoSpeak
            : (ws.assistantAutoSpeak ?? true),
      });
    }
    if (state.journalBook) {
      await this.updateWorkspaceJournalBook(uid, state.journalBook);
    }
    for (const tx of (state.transactions || []).slice(0, 500)) {
      await this.upsertTransaction(uid, tx);
    }
    for (const task of (state.tasks || []).slice(0, 300)) {
      await this.createTask(uid, task);
    }
    for (const goal of (state.goals || []).slice(0, 100)) {
      await this.createGoal(uid, goal);
    }
    for (const entry of (state.journalEntries || []).slice(0, 500)) {
      await this.saveJournalEntry(uid, entry);
    }
    for (const todo of (state.personalTodos || []).slice(0, 500)) {
      await this.createPersonalTodo(uid, todo);
    }
    for (const plan of (state.plannerItems || []).slice(0, 500)) {
      await this.createPlannerItem(uid, plan);
    }
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async saveJournalEntry(uid: string, entry: JournalEntry): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(entry.id, 'jrn');
    const clean: JournalEntry = {
      id,
      date: validDateOrToday(entry.date),
      title: clampStr(entry.title || 'Untitled note', 140) || 'Untitled note',
      content: clampStr(entry.content || '', 4000),
      mood: entry.mood || 'good',
      updatedAt: typeof entry.updatedAt === 'string' && entry.updatedAt ? entry.updatedAt : new Date().toISOString(),
    };
    if (entry.customMood) clean.customMood = clampStr(entry.customMood, 40);
    if (entry.gratitude) clean.gratitude = clampStr(entry.gratitude, 600);
    if (entry.mediaType && entry.mediaType !== 'none') {
      clean.mediaType = entry.mediaType;
      clean.mediaUrl = isSafeStoredUrl(entry.mediaUrl);
      if (Array.isArray(entry.mediaUrls)) {
        clean.mediaUrls = entry.mediaUrls.map(isSafeStoredUrl).filter(Boolean).slice(0, 12);
      }
    }
    const cleanAudio = isSafeStoredUrl(entry.audioUrl);
    if (cleanAudio) {
      clean.audioUrl = cleanAudio;
      if (entry.audioTitle) clean.audioTitle = clampStr(entry.audioTitle, 100);
    }
    ws.journalEntries[id] = clean;
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async deleteJournalEntry(uid: string, entryId: string): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    delete ws.journalEntries[sanitizeDbId(entryId, 'jrn')];
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async createPersonalTodo(uid: string, todo: PersonalTodo): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(todo.id, 'todo');
    ws.personalTodos[id] = {
      id,
      title: clampStr(todo.title || 'Untitled task', 180) || 'Untitled task',
      done: Boolean(todo.done),
      priority: todo.priority === 'high' || todo.priority === 'low' ? todo.priority : 'medium',
      createdAt: todo.createdAt || new Date().toISOString(),
      ...(todo.dueDate ? { dueDate: validDateOrToday(todo.dueDate) } : {}),
      ...(todo.category ? { category: clampStr(todo.category, 40) } : {}),
    };
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async togglePersonalTodo(uid: string, todoId: string, done: boolean): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(todoId, 'todo');
    if (ws.personalTodos[id]) {
      ws.personalTodos[id].done = Boolean(done);
      ws.updatedAtMs = Date.now();
      await this.persistCollection('workspaces');
    }
  }

  public async deletePersonalTodo(uid: string, todoId: string): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    delete ws.personalTodos[sanitizeDbId(todoId, 'todo')];
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async createPlannerItem(uid: string, item: PlannerItem): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(item.id, 'plan');
    ws.plannerItems[id] = {
      id,
      date: validDateOrToday(item.date),
      title: clampStr(item.title || 'Untitled plan', 180) || 'Untitled plan',
      done: Boolean(item.done),
      kind:
        item.kind === 'habit' || item.kind === 'goal' || item.kind === 'note' ? item.kind : 'plan',
      ...(item.startTime ? { startTime: clampStr(item.startTime, 5) } : {}),
      ...(item.note ? { note: clampStr(item.note, 500) } : {}),
    };
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  public async togglePlannerItem(uid: string, planId: string, done: boolean): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    const id = sanitizeDbId(planId, 'plan');
    if (ws.plannerItems[id]) {
      ws.plannerItems[id].done = Boolean(done);
      ws.updatedAtMs = Date.now();
      await this.persistCollection('workspaces');
    }
  }

  public async deletePlannerItem(uid: string, planId: string): Promise<void> {
    const ws = await this.ensureWorkspace(uid);
    delete ws.plannerItems[sanitizeDbId(planId, 'plan')];
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
  }

  // Immutable Legal Agreement (write-once)
  public async getLegalAgreement(uid: string, versionId: string): Promise<LegalAcceptanceRecord | null> {
    const ws = await this.ensureWorkspace(uid);
    const safeVersion = sanitizeDbId(versionId, 'v1').slice(0, 40);
    return ws.legalAgreements?.[safeVersion] ?? null;
  }

  public async createImmutableLegalAgreement(
    uid: string,
    record: LegalAcceptanceRecord
  ): Promise<LegalAcceptanceRecord> {
    const ws = await this.ensureWorkspace(uid);
    const safeVersion = sanitizeDbId(record.version, 'v1').slice(0, 40);
    if (!ws.legalAgreements) ws.legalAgreements = {};
    // Write-once guard: never overwrite an existing locked record
    if (ws.legalAgreements[safeVersion]) {
      return ws.legalAgreements[safeVersion];
    }
    const immutableRecord: LegalAcceptanceRecord = {
      ownerId: uid,
      version: safeVersion,
      agreementHash: clampStr(record.agreementHash, 64),
      termsAccepted: true,
      privacyAccepted: true,
      financialAndAntiBotAccepted: true,
      humanVerified: true,
      humanVerificationHash: clampStr(
        String(record.humanVerificationHash || '').replace(/[^a-zA-Z0-9._:-]/g, ''),
        160
      ),
      humanChallengeKind: record.humanChallengeKind === 'math' ? 'math' : 'code',
      userAgentSummary: clampStr(record.userAgentSummary || 'web', 160),
      locale: clampStr(record.locale || 'en-PH', 32),
      locked: true,
      acceptedAtIso: new Date().toISOString(),
      source: 'laptop-server',
    };
    ws.legalAgreements[safeVersion] = immutableRecord;
    ws.updatedAtMs = Date.now();
    await this.persistCollection('workspaces');
    return immutableRecord;
  }

  // =========================================================================
  // CORRIDOR CIRCLE SOCIAL
  // =========================================================================

  public async ensureSocialProfile(
    uid: string,
    profile: UserProfileData,
    fallbackName?: string
  ): Promise<SocialProfile> {
    const profiles = this.getCollection<Record<string, SocialProfile>>('socialProfiles');
    const now = Date.now();
    const displayName = clampStr(profile.displayName || fallbackName || 'Member', 60) || 'Member';
    const rawUser = clampStr(
      (profile.username || `member_${uid.slice(0, 6)}`).toLowerCase().replace(/[^a-z0-9._-]/g, ''),
      30
    );
    const username = rawUser.length >= 3 ? rawUser : `member_${uid.slice(0, 6)}`;
    const safePhoto = isSafeStoredUrl(profile.photoUrl);

    const existing = profiles[uid];
    if (!existing) {
      const created: SocialProfile = {
        uid,
        ownerId: uid,
        displayName,
        username,
        bio: '',
        photoUrl: safePhoto,
        coverPhotoUrl: '',
        boardStyle: 'banner',
        avatarPreset: profile.avatarPreset || 'sky',
        locationTag: '',
        createdAtMs: now,
        updatedAtMs: now,
      };
      profiles[uid] = created;
      await this.persistCollection('socialProfiles');
      this.emitChange('social:profiles', 'upsert', uid);
      return created;
    }

    const nextPhoto = safePhoto || existing.photoUrl || '';
    if (
      existing.displayName !== displayName ||
      existing.username !== username ||
      (existing.photoUrl || '') !== nextPhoto ||
      (existing.avatarPreset || '') !== (profile.avatarPreset || '')
    ) {
      existing.displayName = displayName;
      existing.username = username;
      existing.photoUrl = nextPhoto;
      existing.avatarPreset = profile.avatarPreset || 'sky';
      existing.updatedAtMs = now;
      await this.persistCollection('socialProfiles');
      this.emitChange('social:profiles', 'upsert', uid);
    }
    return existing;
  }

  public getSocialProfile(uid: string): SocialProfile | null {
    const profiles = this.getCollection<Record<string, SocialProfile>>('socialProfiles');
    return profiles[uid] || null;
  }

  public listSocialProfiles(maxCount = 120): SocialProfile[] {
    const profiles = this.getCollection<Record<string, SocialProfile>>('socialProfiles');
    return Object.values(profiles)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, clampNum(maxCount, 1, 500, 120));
  }

  public async updateSocialProfile(
    uid: string,
    patch: Partial<
      Pick<
        SocialProfile,
        'displayName' | 'username' | 'bio' | 'locationTag' | 'photoUrl' | 'coverPhotoUrl' | 'boardStyle' | 'avatarPreset'
      >
    >
  ): Promise<SocialProfile> {
    const profiles = this.getCollection<Record<string, SocialProfile>>('socialProfiles');
    const existing = profiles[uid];
    if (!existing) {
      throw new Error('Profile not found.');
    }
    if (typeof patch.displayName === 'string') {
      existing.displayName = clampStr(patch.displayName, 60) || existing.displayName;
    }
    if (typeof patch.username === 'string') {
      const clean = clampStr(patch.username.toLowerCase().replace(/[^a-z0-9._-]/g, ''), 30);
      if (clean.length >= 3) existing.username = clean;
    }
    if (typeof patch.bio === 'string') {
      existing.bio = clampStr(patch.bio, 180);
    }
    if (patch.locationTag !== undefined) {
      existing.locationTag =
        patch.locationTag === 'PH' || patch.locationTag === 'TW' || patch.locationTag === 'TW-PH'
          ? patch.locationTag
          : '';
    }
    if (typeof patch.photoUrl === 'string') {
      existing.photoUrl = isSafeStoredUrl(patch.photoUrl);
    }
    if (typeof patch.avatarPreset === 'string' && patch.avatarPreset.trim()) {
      existing.avatarPreset = clampStr(patch.avatarPreset, 30) || existing.avatarPreset;
    }
    if (typeof patch.coverPhotoUrl === 'string') {
      existing.coverPhotoUrl = isSafeStoredUrl(patch.coverPhotoUrl);
    }
    if (patch.boardStyle === 'transparent' || patch.boardStyle === 'banner') {
      existing.boardStyle = patch.boardStyle;
    }
    existing.updatedAtMs = Date.now();
    await this.persistCollection('socialProfiles');
    this.emitChange('social:profiles', 'upsert', uid);
    return existing;
  }

  private getFollowEdgesStore(): { edges: Record<string, Record<string, { createdAtMs: number }>> } {
    const col = this.getCollection<{ edges?: Record<string, Record<string, { createdAtMs: number }>> }>('socialFollows');
    if (!col.edges || typeof col.edges !== 'object') col.edges = {};
    return col as { edges: Record<string, Record<string, { createdAtMs: number }>> };
  }

  public getFollowEdgesForUser(uid: string): {
    following: Array<{ uid: string; createdAtMs: number }>;
    followers: Array<{ uid: string; createdAtMs: number }>;
  } {
    const store = this.getFollowEdgesStore();
    const myOut = store.edges[uid] || {};
    const following = Object.entries(myOut).map(([targetUid, v]) => ({
      uid: targetUid,
      createdAtMs: v.createdAtMs || 0,
    }));
    const followers: Array<{ uid: string; createdAtMs: number }> = [];
    for (const [otherUid, targets] of Object.entries(store.edges)) {
      if (targets && targets[uid]) {
        followers.push({ uid: otherUid, createdAtMs: targets[uid].createdAtMs || 0 });
      }
    }
    return { following, followers };
  }

  public async followUser(myUid: string, targetUid: string): Promise<void> {
    if (!myUid || !targetUid || myUid === targetUid) return;
    const store = this.getFollowEdgesStore();
    if (!store.edges[myUid]) store.edges[myUid] = {};
    store.edges[myUid][targetUid] = { createdAtMs: Date.now() };
    await this.persistCollection('socialFollows');
    this.emitChange('social:follows', 'upsert', targetUid, [myUid, targetUid]);
  }

  public async unfollowUser(myUid: string, targetUid: string): Promise<void> {
    if (!myUid || !targetUid) return;
    const store = this.getFollowEdgesStore();
    if (store.edges[myUid]) {
      delete store.edges[myUid][targetUid];
      await this.persistCollection('socialFollows');
      this.emitChange('social:follows', 'delete', targetUid, [myUid, targetUid]);
    }
  }

  public async declineFriendRequest(myUid: string, requesterUid: string): Promise<void> {
    if (!myUid || !requesterUid) return;
    const store = this.getFollowEdgesStore();
    if (store.edges[requesterUid]) {
      delete store.edges[requesterUid][myUid];
      await this.persistCollection('socialFollows');
      this.emitChange('social:follows', 'delete', requesterUid, [myUid, requesterUid]);
    }
  }

  public listSocialPosts(maxCount = 80, ownerId?: string): SocialPost[] {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    return Object.values(posts)
      .filter((p) => (!ownerId ? true : p.ownerId === ownerId))
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, clampNum(maxCount, 1, 200, 80))
      .map(({ comments: _c, likes: _l, ...rest }) => rest);
  }

  public async createSocialPost(
    uid: string,
    payload: Omit<SocialPost, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>
  ): Promise<SocialPost> {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const id = `post_${crypto.randomBytes(8).toString('hex')}`;
    const now = Date.now();
    const record: StoredSocialPostRecord = {
      id,
      ownerId: uid,
      authorName: clampStr(payload.authorName || 'Member', 60) || 'Member',
      authorUsername: clampStr(payload.authorUsername || 'member', 30) || 'member',
      authorPhotoUrl: isSafeStoredUrl(payload.authorPhotoUrl),
      authorPreset: clampStr(payload.authorPreset || 'sky', 30),
      caption: clampStr(payload.caption || '', 1200),
      mediaType:
        payload.mediaType === 'image' || payload.mediaType === 'video' ? payload.mediaType : 'none',
      mediaUrl: isSafeStoredUrl(payload.mediaUrl),
      mediaUrls: Array.isArray(payload.mediaUrls)
        ? payload.mediaUrls.map(isSafeStoredUrl).filter(Boolean).slice(0, 12)
        : undefined,
      collageLayout: payload.collageLayout,
      audioUrl: isSafeStoredUrl(payload.audioUrl),
      audioTitle: payload.audioTitle ? clampStr(payload.audioTitle, 100) : undefined,
      dispatchTag: payload.dispatchTag,
      postKind: payload.postKind || 'post',
      expiresAtMs: payload.postKind === 'daylife' ? payload.expiresAtMs || now + 24 * 3600 * 1000 : undefined,
      mentionedUids: Array.isArray(payload.mentionedUids)
        ? payload.mentionedUids.slice(0, 15).map((m) => clampStr(m, 80)).filter(Boolean)
        : undefined,
      wallOwnerId: payload.wallOwnerId ? clampStr(payload.wallOwnerId, 80) : undefined,
      wallOwnerName: payload.wallOwnerName ? clampStr(payload.wallOwnerName, 60) : undefined,
      spreadFromId: payload.spreadFromId ? clampStr(payload.spreadFromId, 80) : undefined,
      spreadFromAuthorName: payload.spreadFromAuthorName
        ? clampStr(payload.spreadFromAuthorName, 60)
        : undefined,
      spreadFromAuthorUsername: payload.spreadFromAuthorUsername
        ? clampStr(payload.spreadFromAuthorUsername, 30)
        : undefined,
      createdAtMs: now,
      updatedAtMs: now,
      comments: {},
      likes: {},
    };
    posts[id] = record;
    await this.persistCollection('socialPosts');
    this.emitChange('social:posts', 'upsert', id);
    const { comments: _c, likes: _l, ...pub } = record;
    return pub;
  }

  public async renewDaylifePost(uid: string, postId: string, isAdmin = false): Promise<boolean> {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const post = posts[sanitizeDbId(postId, 'post')];
    if (!post || (post.ownerId !== uid && !isAdmin)) return false;
    post.expiresAtMs = Date.now() + 24 * 3600 * 1000;
    post.updatedAtMs = Date.now();
    await this.persistCollection('socialPosts');
    this.emitChange('social:posts', 'upsert', post.id);
    return true;
  }

  public async updateSocialPost(
    uid: string,
    postId: string,
    patch: { caption?: string; dispatchTag?: SocialPost['dispatchTag'] },
    isAdmin = false
  ): Promise<boolean> {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const post = posts[sanitizeDbId(postId, 'post')];
    if (!post || (post.ownerId !== uid && !isAdmin)) return false;
    if (typeof patch.caption === 'string') post.caption = clampStr(patch.caption, 1200);
    if (patch.dispatchTag !== undefined) post.dispatchTag = patch.dispatchTag;
    post.updatedAtMs = Date.now();
    await this.persistCollection('socialPosts');
    this.emitChange('social:posts', 'upsert', post.id);
    return true;
  }

  public async deleteSocialPost(uid: string, postId: string, isAdmin = false): Promise<boolean> {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const id = sanitizeDbId(postId, 'post');
    const post = posts[id];
    if (!post || (post.ownerId !== uid && !isAdmin)) return false;
    delete posts[id];
    await this.persistCollection('socialPosts');
    this.emitChange('social:posts', 'delete', id);
    return true;
  }

  public getPostInteractions(postId: string): {
    likes: Array<{ uid: string; displayName: string; photoUrl?: string; createdAtMs: number }>;
    comments: PostComment[];
  } {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const post = posts[sanitizeDbId(postId, 'post')];
    if (!post) return { likes: [], comments: [] };
    return {
      likes: Object.values(post.likes || {}),
      comments: Object.values(post.comments || {}).sort((a, b) => a.createdAtMs - b.createdAtMs),
    };
  }

  public getPostActivityForPosts(postIds: string[]): {
    likes: Array<{ id: string; postId: string; actorUid: string; actorName: string; actorPhotoUrl?: string; createdAtMs: number }>;
    comments: Array<{ id: string; postId: string; actorUid: string; actorName: string; actorPhotoUrl?: string; text: string; replyToName?: string; createdAtMs: number }>;
  } {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const likes: Array<{ id: string; postId: string; actorUid: string; actorName: string; actorPhotoUrl?: string; createdAtMs: number }> = [];
    const comments: Array<{ id: string; postId: string; actorUid: string; actorName: string; actorPhotoUrl?: string; text: string; replyToName?: string; createdAtMs: number }> = [];

    for (const pid of postIds.slice(0, 60)) {
      const p = posts[pid];
      if (!p) continue;
      for (const like of Object.values(p.likes || {})) {
        likes.push({
          id: `${pid}_like_${like.uid}`,
          postId: pid,
          actorUid: like.uid,
          actorName: like.displayName,
          actorPhotoUrl: like.photoUrl,
          createdAtMs: like.createdAtMs,
        });
      }
      for (const c of Object.values(p.comments || {})) {
        comments.push({
          id: `${pid}_comment_${c.id}`,
          postId: pid,
          actorUid: c.ownerId,
          actorName: c.authorName,
          actorPhotoUrl: c.authorPhotoUrl,
          text: c.text,
          replyToName: c.replyToName,
          createdAtMs: c.createdAtMs,
        });
      }
    }
    return { likes, comments };
  }

  public async togglePostLike(
    postId: string,
    actor: { uid: string; displayName: string; photoUrl?: string }
  ): Promise<{ liked: boolean }> {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const post = posts[sanitizeDbId(postId, 'post')];
    if (!post) throw new Error('Post not found.');
    if (!post.likes) post.likes = {};
    const wasLiked = Boolean(post.likes[actor.uid]);
    if (wasLiked) {
      delete post.likes[actor.uid];
    } else {
      post.likes[actor.uid] = {
        uid: actor.uid,
        displayName: clampStr(actor.displayName || 'Member', 60) || 'Member',
        photoUrl: isSafeStoredUrl(actor.photoUrl),
        createdAtMs: Date.now(),
      };
    }
    await this.persistCollection('socialPosts');
    this.emitChange(`social:post:${post.id}`, 'upsert', actor.uid);
    this.emitChange('social:posts', 'upsert', post.id);
    return { liked: !wasLiked };
  }

  public async addPostComment(
    postId: string,
    comment: Omit<PostComment, 'id' | 'createdAtMs'>
  ): Promise<PostComment> {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const post = posts[sanitizeDbId(postId, 'post')];
    if (!post) throw new Error('Post not found.');
    if (!post.comments) post.comments = {};
    const id = `cmt_${crypto.randomBytes(6).toString('hex')}`;
    const item: PostComment = {
      id,
      ownerId: comment.ownerId,
      authorName: clampStr(comment.authorName || 'Member', 60) || 'Member',
      authorUsername: clampStr(comment.authorUsername || 'member', 30) || 'member',
      authorPhotoUrl: isSafeStoredUrl(comment.authorPhotoUrl),
      authorPreset: clampStr(comment.authorPreset || 'sky', 30),
      text: clampStr(comment.text || '', 500),
      mentionedUids: comment.mentionedUids?.slice(0, 10),
      replyToName: comment.replyToName ? clampStr(comment.replyToName, 60) : undefined,
      createdAtMs: Date.now(),
    };
    post.comments[id] = item;
    await this.persistCollection('socialPosts');
    this.emitChange(`social:post:${post.id}`, 'upsert', id);
    this.emitChange('social:posts', 'upsert', post.id);
    return item;
  }

  public async deletePostComment(
    uid: string,
    postId: string,
    commentId: string,
    isAdmin = false
  ): Promise<boolean> {
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const post = posts[sanitizeDbId(postId, 'post')];
    if (!post || !post.comments) return false;
    const cId = sanitizeDbId(commentId, 'cmt');
    const c = post.comments[cId];
    if (!c || (c.ownerId !== uid && post.ownerId !== uid && !isAdmin)) return false;
    delete post.comments[cId];
    await this.persistCollection('socialPosts');
    this.emitChange(`social:post:${post.id}`, 'delete', cId);
    return true;
  }

  // ---- Direct Messages ----

  public async openOrCreateConversation(
    me: SocialProfile,
    other: SocialProfile
  ): Promise<SocialConversation> {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const [a, b] = [me, other].sort((x, y) => x.uid.localeCompare(y.uid));
    const convId = sanitizeDbId(`${a.uid}__${b.uid}`, 'conv');
    const now = Date.now();
    if (!convs[convId]) {
      convs[convId] = {
        id: convId,
        participantA: a.uid,
        participantB: b.uid,
        participantAName: a.displayName,
        participantBName: b.displayName,
        participantAPhoto: a.photoUrl || '',
        participantBPhoto: b.photoUrl || '',
        participantAPreset: a.avatarPreset || 'sky',
        participantBPreset: b.avatarPreset || 'sky',
        lastMessage: '',
        lastSenderId: '',
        createdAtMs: now,
        updatedAtMs: now,
        messages: {},
      };
      await this.persistCollection('socialConversations');
      this.emitChange('social:convs', 'upsert', convId, [a.uid, b.uid]);
    }
    const { messages: _m, ...pub } = convs[convId];
    return pub;
  }

  public listMyConversations(uid: string): SocialConversation[] {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    return Object.values(convs)
      .filter((c) => c.participantA === uid || c.participantB === uid)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map(({ messages: _m, ...rest }) => rest);
  }

  public listConversationMessages(uid: string, convId: string): SocialMessage[] {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const conv = convs[sanitizeDbId(convId, 'conv')];
    if (!conv || (conv.participantA !== uid && conv.participantB !== uid)) return [];
    return Object.values(conv.messages || {}).sort((a, b) => a.createdAtMs - b.createdAtMs);
  }

  public async sendChatMessage(
    uid: string,
    convId: string,
    msg: Omit<SocialMessage, 'id' | 'ownerId' | 'createdAtMs'>
  ): Promise<SocialMessage> {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const conv = convs[sanitizeDbId(convId, 'conv')];
    if (!conv || (conv.participantA !== uid && conv.participantB !== uid)) {
      throw new Error('Conversation access denied.');
    }
    if (!conv.messages) conv.messages = {};
    const id = `msg_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    const record: SocialMessage = {
      id,
      ownerId: uid,
      text: clampStr(msg.text || '', 2000),
      mediaType: msg.mediaType || 'none',
      mediaUrl: isSafeStoredUrl(msg.mediaUrl),
      fileName: msg.fileName ? clampStr(msg.fileName, 140) : undefined,
      fileSize: typeof msg.fileSize === 'number' ? clampNum(msg.fileSize, 0, 1024 * 1024 * 1024, 0) : undefined,
      createdAtMs: now,
    };
    conv.messages[id] = record;
    conv.lastMessage =
      record.text ||
      (record.mediaType === 'image'
        ? 'Photo'
        : record.mediaType === 'video'
          ? 'Video'
          : record.mediaType === 'sticker'
            ? 'Sticker'
            : record.fileName || 'Attachment');
    conv.lastSenderId = uid;
    conv.updatedAtMs = now;
    await this.persistCollection('socialConversations');
    const targets = [conv.participantA, conv.participantB];
    this.emitChange(`dm:${conv.id}`, 'upsert', id, targets);
    this.emitChange('social:convs', 'upsert', conv.id, targets);
    return record;
  }

  public async editChatMessage(
    uid: string,
    convId: string,
    msgId: string,
    newText: string
  ): Promise<boolean> {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const conv = convs[sanitizeDbId(convId, 'conv')];
    if (!conv || (conv.participantA !== uid && conv.participantB !== uid)) return false;
    const msg = conv.messages?.[sanitizeDbId(msgId, 'msg')];
    if (!msg || msg.ownerId !== uid) return false;
    msg.text = clampStr(newText, 2000);
    msg.isEdited = true;
    msg.editedAtMs = Date.now();
    if (conv.pinnedMessageId === msg.id) conv.pinnedMessageText = msg.text;
    conv.updatedAtMs = Date.now();
    await this.persistCollection('socialConversations');
    const targets = [conv.participantA, conv.participantB];
    this.emitChange(`dm:${conv.id}`, 'upsert', msg.id, targets);
    this.emitChange('social:convs', 'upsert', conv.id, targets);
    return true;
  }

  public async deleteChatMessage(uid: string, convId: string, msgId: string): Promise<boolean> {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const conv = convs[sanitizeDbId(convId, 'conv')];
    if (!conv || (conv.participantA !== uid && conv.participantB !== uid)) return false;
    const id = sanitizeDbId(msgId, 'msg');
    const msg = conv.messages?.[id];
    if (!msg || msg.ownerId !== uid) return false;
    delete conv.messages[id];
    if (conv.pinnedMessageId === id) {
      conv.pinnedMessageId = undefined;
      conv.pinnedMessageText = undefined;
      conv.pinnedMessageMediaType = undefined;
      conv.pinnedMessageSenderId = undefined;
    }
    conv.updatedAtMs = Date.now();
    await this.persistCollection('socialConversations');
    const targets = [conv.participantA, conv.participantB];
    this.emitChange(`dm:${conv.id}`, 'delete', id, targets);
    this.emitChange('social:convs', 'upsert', conv.id, targets);
    return true;
  }

  public async updateConversationSettings(
    uid: string,
    convId: string,
    patch: {
      chatTheme?: SocialConversation['chatTheme'];
      nicknameA?: string;
      nicknameB?: string;
      ghosted?: boolean;
      pinMessage?: {
        id: string | null;
        text?: string;
        mediaType?: SocialConversation['pinnedMessageMediaType'];
        senderId?: string;
      };
    }
  ): Promise<boolean> {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const conv = convs[sanitizeDbId(convId, 'conv')];
    if (!conv || (conv.participantA !== uid && conv.participantB !== uid)) return false;
    if (patch.chatTheme) conv.chatTheme = patch.chatTheme;
    if (typeof patch.nicknameA === 'string') conv.nicknameA = clampStr(patch.nicknameA, 40);
    if (typeof patch.nicknameB === 'string') conv.nicknameB = clampStr(patch.nicknameB, 40);
    if (typeof patch.ghosted === 'boolean') {
      if (conv.participantA === uid) conv.ghostedByA = patch.ghosted;
      else conv.ghostedByB = patch.ghosted;
    }
    if (patch.pinMessage) {
      if (patch.pinMessage.id) {
        conv.pinnedMessageId = patch.pinMessage.id;
        conv.pinnedMessageText = clampStr(patch.pinMessage.text || '', 240);
        conv.pinnedMessageMediaType = patch.pinMessage.mediaType || 'none';
        conv.pinnedMessageSenderId = patch.pinMessage.senderId;
      } else {
        conv.pinnedMessageId = undefined;
        conv.pinnedMessageText = undefined;
        conv.pinnedMessageMediaType = undefined;
        conv.pinnedMessageSenderId = undefined;
      }
    }
    conv.updatedAtMs = Date.now();
    await this.persistCollection('socialConversations');
    const targets = [conv.participantA, conv.participantB];
    this.emitChange('social:convs', 'upsert', conv.id, targets);
    return true;
  }

  // ---- Group Forums ----

  public listMyGroupForums(uid: string): GroupForum[] {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    return Object.values(forums)
      .filter((f) => Array.isArray(f.memberIds) && f.memberIds.includes(uid))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map(({ messages: _m, ...rest }) => rest);
  }

  public async createGroupForum(
    uid: string,
    input: { name: string; topic?: string; memberIds: string[]; creatorName: string }
  ): Promise<GroupForum> {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const id = `forum_${crypto.randomBytes(8).toString('hex')}`;
    const members = Array.from(new Set([uid, ...(input.memberIds || [])])).slice(0, 50);
    const now = Date.now();
    const record: StoredGroupForumRecord = {
      id,
      ownerId: uid,
      name: clampStr(input.name || 'Group Forum', 80) || 'Group Forum',
      topic: input.topic ? clampStr(input.topic, 160) : '',
      memberIds: members,
      chatTheme: 'default',
      lastMessage: `${input.creatorName || 'Member'} created this forum`,
      lastSenderId: uid,
      lastSenderName: input.creatorName || 'Member',
      createdAtMs: now,
      updatedAtMs: now,
      messages: {},
    };
    forums[id] = record;
    await this.persistCollection('socialGroupForums');
    this.emitChange('social:forums', 'upsert', id, members);
    const { messages: _m, ...pub } = record;
    return pub;
  }

  public listGroupForumMessages(uid: string, forumId: string): GroupForumMessage[] {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const forum = forums[sanitizeDbId(forumId, 'forum')];
    if (!forum || !forum.memberIds.includes(uid)) return [];
    return Object.values(forum.messages || {}).sort((a, b) => a.createdAtMs - b.createdAtMs);
  }

  public async sendGroupForumMessage(
    uid: string,
    forumId: string,
    msg: Omit<GroupForumMessage, 'id' | 'ownerId' | 'createdAtMs'>
  ): Promise<GroupForumMessage> {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const forum = forums[sanitizeDbId(forumId, 'forum')];
    if (!forum || !forum.memberIds.includes(uid)) {
      throw new Error('Group forum access denied.');
    }
    if (!forum.messages) forum.messages = {};
    const id = `fmsg_${crypto.randomBytes(6).toString('hex')}`;
    const now = Date.now();
    const record: GroupForumMessage = {
      id,
      ownerId: uid,
      senderName: clampStr(msg.senderName || 'Member', 60) || 'Member',
      senderPhotoUrl: isSafeStoredUrl(msg.senderPhotoUrl),
      senderPreset: clampStr(msg.senderPreset || 'sky', 30),
      text: clampStr(msg.text || '', 2000),
      mediaType: msg.mediaType || 'none',
      mediaUrl: isSafeStoredUrl(msg.mediaUrl),
      fileName: msg.fileName ? clampStr(msg.fileName, 140) : undefined,
      fileSize: typeof msg.fileSize === 'number' ? clampNum(msg.fileSize, 0, 1024 * 1024 * 1024, 0) : undefined,
      createdAtMs: now,
    };
    forum.messages[id] = record;
    forum.lastMessage = record.text || record.fileName || record.mediaType;
    forum.lastSenderId = uid;
    forum.lastSenderName = record.senderName;
    forum.updatedAtMs = now;
    await this.persistCollection('socialGroupForums');
    this.emitChange(`forum:${forum.id}`, 'upsert', id, forum.memberIds);
    this.emitChange('social:forums', 'upsert', forum.id, forum.memberIds);
    return record;
  }

  public async editGroupForumMessage(
    uid: string,
    forumId: string,
    msgId: string,
    newText: string
  ): Promise<boolean> {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const forum = forums[sanitizeDbId(forumId, 'forum')];
    if (!forum || !forum.memberIds.includes(uid)) return false;
    const msg = forum.messages?.[sanitizeDbId(msgId, 'fmsg')];
    if (!msg || msg.ownerId !== uid) return false;
    msg.text = clampStr(newText, 2000);
    msg.isEdited = true;
    msg.editedAtMs = Date.now();
    if (forum.pinnedMessageId === msg.id) forum.pinnedMessageText = msg.text;
    forum.updatedAtMs = Date.now();
    await this.persistCollection('socialGroupForums');
    this.emitChange(`forum:${forum.id}`, 'upsert', msg.id, forum.memberIds);
    this.emitChange('social:forums', 'upsert', forum.id, forum.memberIds);
    return true;
  }

  public async deleteGroupForumMessage(uid: string, forumId: string, msgId: string): Promise<boolean> {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const forum = forums[sanitizeDbId(forumId, 'forum')];
    if (!forum || !forum.memberIds.includes(uid)) return false;
    const id = sanitizeDbId(msgId, 'fmsg');
    const msg = forum.messages?.[id];
    if (!msg || (msg.ownerId !== uid && forum.ownerId !== uid)) return false;
    delete forum.messages[id];
    if (forum.pinnedMessageId === id) {
      forum.pinnedMessageId = undefined;
      forum.pinnedMessageText = undefined;
      forum.pinnedMessageMediaType = undefined;
      forum.pinnedMessageSenderId = undefined;
    }
    forum.updatedAtMs = Date.now();
    await this.persistCollection('socialGroupForums');
    this.emitChange(`forum:${forum.id}`, 'delete', id, forum.memberIds);
    this.emitChange('social:forums', 'upsert', forum.id, forum.memberIds);
    return true;
  }

  public async updateGroupForum(
    uid: string,
    forumId: string,
    patch: {
      name?: string;
      topic?: string;
      chatTheme?: GroupForum['chatTheme'];
      memberIds?: string[];
      leaveSelf?: boolean;
      pinMessage?: {
        id: string | null;
        text?: string;
        mediaType?: GroupForum['pinnedMessageMediaType'];
        senderId?: string;
      };
    }
  ): Promise<boolean> {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const forum = forums[sanitizeDbId(forumId, 'forum')];
    if (!forum || !forum.memberIds.includes(uid)) return false;
    const prevMembers = [...forum.memberIds];

    if (patch.leaveSelf) {
      forum.memberIds = forum.memberIds.filter((m) => m !== uid);
      if (forum.memberIds.length === 0) {
        delete forums[forum.id];
        await this.persistCollection('socialGroupForums');
        this.emitChange('social:forums', 'delete', forum.id, prevMembers);
        return true;
      }
      if (forum.ownerId === uid) forum.ownerId = forum.memberIds[0];
    } else {
      if (typeof patch.name === 'string') forum.name = clampStr(patch.name, 80) || forum.name;
      if (typeof patch.topic === 'string') forum.topic = clampStr(patch.topic, 160);
      if (patch.chatTheme) forum.chatTheme = patch.chatTheme;
      if (Array.isArray(patch.memberIds)) {
        forum.memberIds = Array.from(new Set([forum.ownerId, ...patch.memberIds])).slice(0, 50);
      }
      if (patch.pinMessage) {
        if (patch.pinMessage.id) {
          forum.pinnedMessageId = patch.pinMessage.id;
          forum.pinnedMessageText = clampStr(patch.pinMessage.text || '', 240);
          forum.pinnedMessageMediaType = patch.pinMessage.mediaType || 'none';
          forum.pinnedMessageSenderId = patch.pinMessage.senderId;
        } else {
          forum.pinnedMessageId = undefined;
          forum.pinnedMessageText = undefined;
          forum.pinnedMessageMediaType = undefined;
          forum.pinnedMessageSenderId = undefined;
        }
      }
    }
    forum.updatedAtMs = Date.now();
    await this.persistCollection('socialGroupForums');
    const notifyUids = Array.from(new Set([...prevMembers, ...forum.memberIds]));
    this.emitChange('social:forums', 'upsert', forum.id, notifyUids);
    return true;
  }

  public async deleteGroupForum(uid: string, forumId: string): Promise<boolean> {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const id = sanitizeDbId(forumId, 'forum');
    const forum = forums[id];
    if (!forum || forum.ownerId !== uid) return false;
    const members = [...forum.memberIds];
    delete forums[id];
    await this.persistCollection('socialGroupForums');
    this.emitChange('social:forums', 'delete', id, members);
    return true;
  }

  // =========================================================================
  // 1:1 & GROUP WEBRTC CALL SIGNALING
  // =========================================================================

  public listIncomingCallsForUser(uid: string): SocialCallSession[] {
    const calls = this.getCollection<Record<string, StoredCallRecord>>('socialCalls');
    return Object.values(calls)
      .filter((c) => c.calleeId === uid && c.status === 'ringing')
      .map(({ candidates: _cand, ...rest }) => rest);
  }

  public getDirectCall(uid: string, convId: string): {
    call: SocialCallSession | null;
    candidates: SocialCallIceCandidate[];
  } {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const conv = convs[sanitizeDbId(convId, 'conv')];
    if (!conv || (conv.participantA !== uid && conv.participantB !== uid)) {
      return { call: null, candidates: [] };
    }
    const calls = this.getCollection<Record<string, StoredCallRecord>>('socialCalls');
    const rec = calls[conv.id];
    if (!rec) return { call: null, candidates: [] };
    const { candidates, ...call } = rec;
    return {
      call,
      candidates: Object.values(candidates || {}).sort((a, b) => a.createdAtMs - b.createdAtMs),
    };
  }

  public async startDirectCall(
    uid: string,
    input: {
      convId: string;
      calleeId: string;
      callerName: string;
      callerPhotoUrl?: string;
      mode: SocialCallSession['mode'];
      offerSdp: string;
    }
  ): Promise<SocialCallSession> {
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const conv = convs[sanitizeDbId(input.convId, 'conv')];
    if (!conv || (conv.participantA !== uid && conv.participantB !== uid)) {
      throw new Error('Conversation not found.');
    }
    const calls = this.getCollection<Record<string, StoredCallRecord>>('socialCalls');
    const now = Date.now();
    const record: StoredCallRecord = {
      id: conv.id,
      convId: conv.id,
      callerId: uid,
      calleeId: input.calleeId,
      callerName: clampStr(input.callerName || 'Member', 60) || 'Member',
      callerPhotoUrl: isSafeStoredUrl(input.callerPhotoUrl),
      mode: input.mode === 'video' ? 'video' : 'audio',
      status: 'ringing',
      offerSdp: String(input.offerSdp || '').slice(0, 64_000),
      callerMicMuted: false,
      calleeMicMuted: false,
      callerCamOff: input.mode !== 'video',
      calleeCamOff: input.mode !== 'video',
      createdAtMs: now,
      updatedAtMs: now,
      candidates: {},
    };
    calls[conv.id] = record;
    conv.activeCallId = conv.id;
    conv.activeCallMode = record.mode;
    conv.activeCallBy = uid;
    conv.activeCallByName = record.callerName;
    conv.activeCallStatus = 'ringing';
    conv.updatedAtMs = now;
    await Promise.all([
      this.persistCollection('socialCalls'),
      this.persistCollection('socialConversations'),
    ]);
    const targets = [conv.participantA, conv.participantB];
    this.emitChange(`call:${conv.id}`, 'upsert', conv.id, targets);
    this.emitChange('social:convs', 'upsert', conv.id, targets);
    const { candidates: _cand, ...pub } = record;
    return pub;
  }

  public async updateDirectCall(
    uid: string,
    convId: string,
    action: 'answer' | 'end' | 'media',
    payload: {
      answerSdp?: string;
      status?: SocialCallSession['status'];
      reason?: string;
      micMuted?: boolean;
      camOff?: boolean;
    }
  ): Promise<boolean> {
    const calls = this.getCollection<Record<string, StoredCallRecord>>('socialCalls');
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const id = sanitizeDbId(convId, 'conv');
    const call = calls[id];
    const conv = convs[id];
    if (!call || (call.callerId !== uid && call.calleeId !== uid)) return false;

    const now = Date.now();
    if (action === 'answer' && payload.answerSdp) {
      call.status = 'active';
      call.answerSdp = String(payload.answerSdp).slice(0, 64_000);
      if (conv) conv.activeCallStatus = 'active';
    } else if (action === 'end') {
      call.status = payload.status || 'ended';
      call.endedBy = uid;
      if (payload.reason) call.endedReason = clampStr(payload.reason, 80);
      if (conv) conv.activeCallStatus = 'idle';
    } else if (action === 'media') {
      const isCaller = call.callerId === uid;
      if (typeof payload.micMuted === 'boolean') {
        if (isCaller) call.callerMicMuted = payload.micMuted;
        else call.calleeMicMuted = payload.micMuted;
      }
      if (typeof payload.camOff === 'boolean') {
        if (isCaller) call.callerCamOff = payload.camOff;
        else call.calleeCamOff = payload.camOff;
      }
    }
    call.updatedAtMs = now;
    if (conv) conv.updatedAtMs = now;
    await Promise.all([
      this.persistCollection('socialCalls'),
      this.persistCollection('socialConversations'),
    ]);
    const targets = [call.callerId, call.calleeId];
    this.emitChange(`call:${id}`, 'upsert', id, targets);
    this.emitChange('social:convs', 'upsert', id, targets);
    return true;
  }

  public async addDirectCallIceCandidate(
    uid: string,
    convId: string,
    cand: { candidate: string; sdpMid?: string; sdpMLineIndex?: number }
  ): Promise<SocialCallIceCandidate | null> {
    const calls = this.getCollection<Record<string, StoredCallRecord>>('socialCalls');
    const id = sanitizeDbId(convId, 'conv');
    const call = calls[id];
    if (!call || (call.callerId !== uid && call.calleeId !== uid)) return null;
    if (!call.candidates) call.candidates = {};
    const cId = `ice_${crypto.randomBytes(6).toString('hex')}`;
    const item: SocialCallIceCandidate = {
      id: cId,
      ownerId: uid,
      candidate: String(cand.candidate || '').slice(0, 2000),
      sdpMid: String(cand.sdpMid || ''),
      sdpMLineIndex: typeof cand.sdpMLineIndex === 'number' ? cand.sdpMLineIndex : 0,
      createdAtMs: Date.now(),
    };
    call.candidates[cId] = item;
    await this.persistCollection('socialCalls');
    this.emitChange(`call:${id}`, 'upsert', cId, [call.callerId, call.calleeId]);
    return item;
  }

  // ---- Group Forum Calls ----

  public getGroupCallState(uid: string, forumId: string): {
    session: GroupForumCallSession | null;
    participants: GroupForumCallParticipant[];
    signals: GroupForumCallSignal[];
  } {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const forum = forums[sanitizeDbId(forumId, 'forum')];
    if (!forum || !forum.memberIds.includes(uid)) {
      return { session: null, participants: [], signals: [] };
    }
    const calls = this.getCollection<Record<string, StoredGroupCallRecord>>('groupForumCalls');
    const rec = calls[forum.id];
    if (!rec) return { session: null, participants: [], signals: [] };
    const { participants, signals, ...session } = rec;
    return {
      session,
      participants: Object.values(participants || {}),
      signals: Object.values(signals || {})
        .filter((s) => s.toUid === uid)
        .sort((a, b) => a.createdAtMs - b.createdAtMs),
    };
  }

  public async joinGroupCall(
    uid: string,
    forumId: string,
    input: {
      displayName: string;
      photoUrl?: string;
      avatarPreset?: string;
      mode: GroupForumCallSession['mode'];
    }
  ): Promise<GroupForumCallSession> {
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const forum = forums[sanitizeDbId(forumId, 'forum')];
    if (!forum || !forum.memberIds.includes(uid)) throw new Error('Forum access denied.');

    const calls = this.getCollection<Record<string, StoredGroupCallRecord>>('groupForumCalls');
    const now = Date.now();
    let rec = calls[forum.id];
    if (!rec || rec.status !== 'active') {
      rec = {
        id: forum.id,
        forumId: forum.id,
        hostId: uid,
        hostName: clampStr(input.displayName || 'Member', 60) || 'Member',
        mode: input.mode === 'video' ? 'video' : 'audio',
        status: 'active',
        createdAtMs: now,
        updatedAtMs: now,
        participants: {},
        signals: {},
      };
      calls[forum.id] = rec;
    }
    rec.participants[uid] = {
      uid,
      displayName: clampStr(input.displayName || 'Member', 60) || 'Member',
      photoUrl: isSafeStoredUrl(input.photoUrl),
      avatarPreset: clampStr(input.avatarPreset || 'sky', 30),
      micMuted: false,
      camOff: rec.mode !== 'video',
      joinedAtMs: now,
      updatedAtMs: now,
    };
    rec.updatedAtMs = now;
    forum.activeCallId = forum.id;
    forum.activeCallMode = rec.mode;
    forum.activeCallBy = rec.hostId;
    forum.activeCallByName = rec.hostName;
    forum.activeCallStatus = 'active';
    forum.updatedAtMs = now;
    await Promise.all([
      this.persistCollection('groupForumCalls'),
      this.persistCollection('socialGroupForums'),
    ]);
    this.emitChange(`groupcall:${forum.id}`, 'upsert', uid, forum.memberIds);
    this.emitChange('social:forums', 'upsert', forum.id, forum.memberIds);
    const { participants: _p, signals: _s, ...session } = rec;
    return session;
  }

  public async updateGroupCallMedia(
    uid: string,
    forumId: string,
    patch: { micMuted?: boolean; camOff?: boolean }
  ): Promise<boolean> {
    const calls = this.getCollection<Record<string, StoredGroupCallRecord>>('groupForumCalls');
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const id = sanitizeDbId(forumId, 'forum');
    const rec = calls[id];
    const forum = forums[id];
    if (!rec || !rec.participants[uid] || !forum) return false;
    if (typeof patch.micMuted === 'boolean') rec.participants[uid].micMuted = patch.micMuted;
    if (typeof patch.camOff === 'boolean') rec.participants[uid].camOff = patch.camOff;
    rec.participants[uid].updatedAtMs = Date.now();
    rec.updatedAtMs = Date.now();
    await this.persistCollection('groupForumCalls');
    this.emitChange(`groupcall:${id}`, 'upsert', uid, forum.memberIds);
    return true;
  }

  public async sendGroupCallSignal(
    uid: string,
    forumId: string,
    signal: Omit<GroupForumCallSignal, 'id' | 'fromUid' | 'createdAtMs'>
  ): Promise<void> {
    const calls = this.getCollection<Record<string, StoredGroupCallRecord>>('groupForumCalls');
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const id = sanitizeDbId(forumId, 'forum');
    const rec = calls[id];
    const forum = forums[id];
    if (!rec || !forum || !forum.memberIds.includes(uid)) return;
    if (!rec.signals) rec.signals = {};
    const sId = `gsig_${crypto.randomBytes(6).toString('hex')}`;
    rec.signals[sId] = {
      id: sId,
      fromUid: uid,
      toUid: clampStr(signal.toUid, 80),
      type: signal.type,
      sdp: signal.sdp ? String(signal.sdp).slice(0, 64_000) : undefined,
      candidate: signal.candidate ? String(signal.candidate).slice(0, 2000) : undefined,
      sdpMid: signal.sdpMid,
      sdpMLineIndex: signal.sdpMLineIndex,
      createdAtMs: Date.now(),
    };
    await this.persistCollection('groupForumCalls');
    this.emitChange(`groupcall:${id}`, 'upsert', sId, [signal.toUid]);
  }

  public async consumeGroupCallSignals(uid: string, forumId: string, signalIds: string[]): Promise<void> {
    const calls = this.getCollection<Record<string, StoredGroupCallRecord>>('groupForumCalls');
    const rec = calls[sanitizeDbId(forumId, 'forum')];
    if (!rec || !rec.signals) return;
    let changed = false;
    for (const sId of signalIds) {
      const s = rec.signals[sId];
      if (s && s.toUid === uid) {
        delete rec.signals[sId];
        changed = true;
      }
    }
    if (changed) await this.persistCollection('groupForumCalls');
  }

  public async leaveGroupCall(uid: string, forumId: string): Promise<void> {
    const calls = this.getCollection<Record<string, StoredGroupCallRecord>>('groupForumCalls');
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const id = sanitizeDbId(forumId, 'forum');
    const rec = calls[id];
    const forum = forums[id];
    if (!rec) return;

    delete rec.participants[uid];
    // Clean up signals involving leaving participant
    for (const [sId, s] of Object.entries(rec.signals || {})) {
      if (s.fromUid === uid || s.toUid === uid) delete rec.signals[sId];
    }

    const remaining = Object.values(rec.participants);
    if (remaining.length === 0) {
      rec.status = 'ended';
      rec.signals = {};
      if (forum) forum.activeCallStatus = 'idle';
    }
    rec.updatedAtMs = Date.now();
    if (forum) forum.updatedAtMs = Date.now();
    await Promise.all([
      this.persistCollection('groupForumCalls'),
      this.persistCollection('socialGroupForums'),
    ]);
    if (forum) {
      this.emitChange(`groupcall:${id}`, 'delete', uid, forum.memberIds);
      this.emitChange('social:forums', 'upsert', id, forum.memberIds);
    }
  }

  // =========================================================================
  // COUPLES 365 CHALLENGE
  // =========================================================================

  public listMyCoupleChallenges(uid: string): CoupleChallenge[] {
    const col = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    return Object.values(col)
      .filter((c) => Array.isArray(c.partnerIds) && c.partnerIds.includes(uid))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .map(({ entries: _e, ...rest }) => rest);
  }

  public listCoupleEntries(uid: string, challengeId: string): CoupleChallengeEntry[] {
    const col = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    const ch = col[sanitizeDbId(challengeId, 'cc')];
    if (!ch || !ch.partnerIds.includes(uid)) return [];
    return Object.values(ch.entries || {}).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }

  public async createCoupleChallenge(
    uid: string,
    input: {
      partnerAName: string;
      partnerAPhoto?: string;
      title: string;
      motto?: string;
      year: number;
      currency: CoupleChallenge['currency'];
      planMode: CoupleChallenge['planMode'];
      fixedDailyAmount?: number;
      targetTotal: number;
      inviteCode: string;
    }
  ): Promise<CoupleChallenge> {
    const challenges = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    const invites = this.getCollection<Record<string, CoupleChallengeInvite>>('coupleInvites');
    const code = clampStr(input.inviteCode || '', 24).toUpperCase() || crypto.randomBytes(4).toString('hex').toUpperCase();
    const id = `cc_${crypto.randomBytes(8).toString('hex')}`;
    const now = Date.now();

    const record: StoredCoupleChallengeRecord = {
      id,
      ownerId: uid,
      partnerIds: [uid],
      partnerAName: clampStr(input.partnerAName || 'Partner A', 60) || 'Partner A',
      partnerAPhoto: isSafeStoredUrl(input.partnerAPhoto),
      title: clampStr(input.title || 'Our 365 Challenge', 80) || 'Our 365 Challenge',
      motto: input.motto ? clampStr(input.motto, 160) : '',
      year: clampNum(input.year, 2020, 2100, new Date().getFullYear()),
      currency: input.currency === 'PHP' ? 'PHP' : 'NTD',
      planMode:
        input.planMode === 'fixed' || input.planMode === 'flexible' ? input.planMode : 'classic',
      fixedDailyAmount:
        input.planMode !== 'classic' &&
        typeof input.fixedDailyAmount === 'number' &&
        input.fixedDailyAmount > 0
          ? clampNum(input.fixedDailyAmount, 1, 1_000_000, 50)
          : undefined,
      targetTotal: clampNum(input.targetTotal, 1, 1_000_000_000, 66795),
      inviteCode: code,
      status: 'waiting',
      createdAtMs: now,
      updatedAtMs: now,
      entries: {},
    };
    challenges[id] = record;
    invites[code] = {
      inviteCode: code,
      ownerId: uid,
      challengeId: id,
      title: record.title,
      partnerAName: record.partnerAName,
      currency: record.currency,
      year: record.year,
      planMode: record.planMode,
      targetTotal: record.targetTotal,
      status: 'open',
      createdAtMs: now,
    };
    await Promise.all([
      this.persistCollection('coupleChallenges'),
      this.persistCollection('coupleInvites'),
    ]);
    this.emitChange('couples', 'upsert', id, [uid]);
    const { entries: _e, ...pub } = record;
    return pub;
  }

  public lookupCoupleInvite(code: string): CoupleChallengeInvite | null {
    const invites = this.getCollection<Record<string, CoupleChallengeInvite>>('coupleInvites');
    return invites[clampStr(code, 24).toUpperCase()] || null;
  }

  public async joinCoupleChallengeByInvite(
    uid: string,
    code: string,
    partnerBName: string,
    partnerBPhoto?: string
  ): Promise<{ ok: true; challengeId: string } | { ok: false; error: string }> {
    const challenges = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    const invites = this.getCollection<Record<string, CoupleChallengeInvite>>('coupleInvites');
    const cleanCode = clampStr(code, 24).toUpperCase();
    const inv = invites[cleanCode];
    if (!inv) return { ok: false, error: 'Invite code not found.' };
    const ch = challenges[inv.challengeId];
    if (!ch) return { ok: false, error: 'Challenge was deleted.' };
    if (ch.partnerIds.includes(uid)) return { ok: true, challengeId: ch.id };
    if (ch.partnerIds.length >= 2) {
      return { ok: false, error: 'This Couples 365 challenge already has two partners.' };
    }

    const now = Date.now();
    ch.partnerIds = [ch.ownerId, uid];
    ch.partnerBId = uid;
    ch.partnerBName = clampStr(partnerBName || 'Partner B', 60) || 'Partner B';
    ch.partnerBPhoto = isSafeStoredUrl(partnerBPhoto);
    ch.status = 'active';
    ch.updatedAtMs = now;
    inv.status = 'claimed';

    await this.pushCoupleNotificationInternal({
      recipientUid: ch.ownerId,
      senderUid: uid,
      senderName: ch.partnerBName,
      challengeId: ch.id,
      challengeTitle: ch.title,
      type: 'joined',
      currency: ch.currency,
      message: `${ch.partnerBName} joined your ${ch.title} challenge!`,
    });

    await Promise.all([
      this.persistCollection('coupleChallenges'),
      this.persistCollection('coupleInvites'),
    ]);
    this.emitChange('couples', 'upsert', ch.id, ch.partnerIds);
    return { ok: true, challengeId: ch.id };
  }

  private async pushCoupleNotificationInternal(
    input: Omit<CoupleNotification, 'id' | 'read' | 'createdAtMs'>
  ): Promise<void> {
    const notifs = this.getCollection<Record<string, CoupleNotification>>('coupleNotifications');
    const id = `cnotif_${crypto.randomBytes(6).toString('hex')}`;
    const item: CoupleNotification = {
      id,
      ...input,
      read: false,
      createdAtMs: Date.now(),
    };
    notifs[id] = item;
    await this.persistCollection('coupleNotifications');
    this.emitChange('coupleNotifs', 'upsert', id, [input.recipientUid]);
  }

  public async logCoupleDeposit(
    uid: string,
    input: {
      challengeId: string;
      ownerName: string;
      dayNumber: number;
      dateIso: string;
      dateLabel: string;
      amount: number;
      currency: CoupleChallenge['currency'];
      note?: string;
    }
  ): Promise<CoupleChallengeEntry> {
    const challenges = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    const ch = challenges[sanitizeDbId(input.challengeId, 'cc')];
    if (!ch || !ch.partnerIds.includes(uid)) {
      throw new Error('Challenge not found or access denied.');
    }
    if (!ch.entries) ch.entries = {};
    const now = Date.now();
    const dayNum = clampNum(input.dayNumber, 1, 366, 1);
    const id = `day_${dayNum}_${uid}`;
    const entry: CoupleChallengeEntry = {
      id,
      challengeId: ch.id,
      ownerId: uid,
      ownerName: clampStr(input.ownerName || 'Partner', 60) || 'Partner',
      dayNumber: dayNum,
      dateIso: validDateOrToday(input.dateIso),
      dateLabel: clampStr(input.dateLabel || `Day ${dayNum}`, 30),
      amount: clampNum(input.amount, 1, 1_000_000_000, 1),
      currency: ch.currency,
      note: input.note ? clampStr(input.note, 280) : undefined,
      createdAtMs: ch.entries[id]?.createdAtMs || now,
      updatedAtMs: now,
    };
    ch.entries[id] = entry;
    ch.lastDepositBy = uid;
    ch.lastDepositByName = entry.ownerName;
    ch.lastDepositDay = dayNum;
    ch.lastDepositAmount = entry.amount;
    ch.lastDepositDateLabel = entry.dateLabel;
    ch.lastDepositAtMs = now;
    ch.updatedAtMs = now;

    const partnerUid = ch.partnerIds.find((p) => p !== uid);
    if (partnerUid) {
      await this.pushCoupleNotificationInternal({
        recipientUid: partnerUid,
        senderUid: uid,
        senderName: entry.ownerName,
        challengeId: ch.id,
        challengeTitle: ch.title,
        type: 'deposit',
        dayNumber: dayNum,
        dateLabel: entry.dateLabel,
        amount: entry.amount,
        currency: ch.currency,
        message: `${entry.ownerName} logged ${ch.currency} ${entry.amount.toLocaleString()} for ${entry.dateLabel}`,
      });
    }

    await this.persistCollection('coupleChallenges');
    this.emitChange('couples', 'upsert', ch.id, ch.partnerIds);
    return entry;
  }

  public async deleteCoupleEntry(uid: string, challengeId: string, entryId: string): Promise<boolean> {
    const challenges = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    const ch = challenges[sanitizeDbId(challengeId, 'cc')];
    if (!ch || !ch.partnerIds.includes(uid) || !ch.entries) return false;
    const entry = ch.entries[entryId];
    if (!entry || entry.ownerId !== uid) return false;
    delete ch.entries[entryId];
    ch.updatedAtMs = Date.now();
    await this.persistCollection('coupleChallenges');
    this.emitChange('couples', 'upsert', ch.id, ch.partnerIds);
    return true;
  }

  public async sendCoupleNudge(
    uid: string,
    input: {
      challengeId: string;
      senderName: string;
      message: string;
      dayNumber?: number;
      dateLabel?: string;
    }
  ): Promise<boolean> {
    const challenges = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    const ch = challenges[sanitizeDbId(input.challengeId, 'cc')];
    if (!ch || !ch.partnerIds.includes(uid)) return false;
    const partnerUid = ch.partnerIds.find((p) => p !== uid);
    if (!partnerUid) return false;

    await this.pushCoupleNotificationInternal({
      recipientUid: partnerUid,
      senderUid: uid,
      senderName: clampStr(input.senderName || 'Partner', 60) || 'Partner',
      challengeId: ch.id,
      challengeTitle: ch.title,
      type: 'nudge',
      dayNumber: input.dayNumber,
      dateLabel: input.dateLabel,
      currency: ch.currency,
      message: clampStr(input.message || 'Sent you a gentle nudge!', 280),
    });
    return true;
  }

  public async deleteCoupleChallenge(uid: string, challengeId: string): Promise<boolean> {
    const challenges = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    const invites = this.getCollection<Record<string, CoupleChallengeInvite>>('coupleInvites');
    const ch = challenges[sanitizeDbId(challengeId, 'cc')];
    if (!ch || ch.ownerId !== uid) return false;
    const partners = [...ch.partnerIds];
    delete challenges[ch.id];
    if (ch.inviteCode && invites[ch.inviteCode]) {
      delete invites[ch.inviteCode];
    }
    await Promise.all([
      this.persistCollection('coupleChallenges'),
      this.persistCollection('coupleInvites'),
    ]);
    this.emitChange('couples', 'delete', ch.id, partners);
    return true;
  }

  public listCoupleNotifications(uid: string): CoupleNotification[] {
    const notifs = this.getCollection<Record<string, CoupleNotification>>('coupleNotifications');
    return Object.values(notifs)
      .filter((n) => n.recipientUid === uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 60);
  }

  public async markCoupleNotificationRead(uid: string, notifId: string): Promise<void> {
    const notifs = this.getCollection<Record<string, CoupleNotification>>('coupleNotifications');
    const n = notifs[sanitizeDbId(notifId, 'cnotif')];
    if (n && n.recipientUid === uid && !n.read) {
      n.read = true;
      await this.persistCollection('coupleNotifications');
      this.emitChange('coupleNotifs', 'upsert', n.id, [uid]);
    }
  }

  public async markAllCoupleNotificationsRead(uid: string): Promise<void> {
    const notifs = this.getCollection<Record<string, CoupleNotification>>('coupleNotifications');
    let changed = false;
    for (const n of Object.values(notifs)) {
      if (n.recipientUid === uid && !n.read) {
        n.read = true;
        changed = true;
      }
    }
    if (changed) {
      await this.persistCollection('coupleNotifications');
      this.emitChange('coupleNotifs', 'sync', undefined, [uid]);
    }
  }

  public async importCoupleArchive(
    uid: string,
    payload: {
      challenges?: Array<{
        challenge: CoupleChallenge;
        entries?: CoupleChallengeEntry[];
      }>;
      notifications?: CoupleNotification[];
    }
  ): Promise<{
    challengesImported: number;
    entriesImported: number;
    notificationsImported: number;
  }> {
    const challenges = this.getCollection<Record<string, StoredCoupleChallengeRecord>>('coupleChallenges');
    const invites = this.getCollection<Record<string, CoupleChallengeInvite>>('coupleInvites');
    const notifs = this.getCollection<Record<string, CoupleNotification>>('coupleNotifications');

    let challengesImported = 0;
    let entriesImported = 0;
    let notificationsImported = 0;
    const touchedUids = new Set<string>([uid]);
    const existingByInvite = new Map<string, StoredCoupleChallengeRecord>();
    for (const c of Object.values(challenges)) {
      if (c.inviteCode) existingByInvite.set(c.inviteCode.toUpperCase(), c);
    }

    for (const item of (payload.challenges || []).slice(0, 40)) {
      const ch = item?.challenge;
      if (!ch || !ch.id || !Array.isArray(ch.partnerIds) || !ch.partnerIds.includes(uid)) {
        continue;
      }

      const id = sanitizeDbId(ch.id, 'cc');
      const code = clampStr(ch.inviteCode || '', 24).toUpperCase();
      const targetRecord = challenges[id] || (code ? existingByInvite.get(code) : undefined);

      if (targetRecord) {
        const alreadyPartner = targetRecord.partnerIds.includes(uid);
        const canJoinViaInvite =
          !alreadyPartner &&
          targetRecord.partnerIds.length < 2 &&
          Boolean(code) &&
          Boolean(targetRecord.inviteCode) &&
          code === targetRecord.inviteCode.toUpperCase();
        if (!alreadyPartner && !canJoinViaInvite) {
          continue;
        }
      }

      const safePartnerIds = Array.from(
        new Set(ch.partnerIds.map((p) => String(p || '').trim()).filter(Boolean))
      ).slice(0, 2);
      if (!safePartnerIds.includes(uid)) continue;

      const partnerBId =
        ch.partnerBId ||
        safePartnerIds.find((p) => p !== ch.ownerId) ||
        undefined;
      const isActive =
        ch.status === 'completed' || ch.status === 'active' || safePartnerIds.length >= 2;
      const resolvedStatus: CoupleChallenge['status'] =
        ch.status === 'completed' ? 'completed' : isActive ? 'active' : 'waiting';

      let record: StoredCoupleChallengeRecord;
      const existedOnServer = Boolean(targetRecord);
      if (targetRecord) {
        record = targetRecord;
        // Merge partner linking only for an open 1-partner challenge joined via matching invite
        if (record.partnerIds.length < 2 && !record.partnerIds.includes(uid)) {
          record.partnerIds = Array.from(new Set([...record.partnerIds, uid])).slice(0, 2);
          record.partnerBId = uid;
        } else if (
          partnerBId &&
          safePartnerIds.includes(partnerBId) &&
          record.partnerIds.includes(uid) &&
          record.partnerIds.length < 2 &&
          !record.partnerIds.includes(partnerBId)
        ) {
          record.partnerIds = Array.from(new Set([...record.partnerIds, partnerBId])).slice(0, 2);
          record.partnerBId = partnerBId;
        }
        for (const p of record.partnerIds) touchedUids.add(p);
        if (ch.partnerBName && !record.partnerBName) {
          record.partnerBName = clampStr(ch.partnerBName, 60);
        }
        if (ch.partnerBPhoto && !record.partnerBPhoto) {
          record.partnerBPhoto = isSafeStoredUrl(ch.partnerBPhoto);
        }
        if (resolvedStatus !== 'waiting' && record.status === 'waiting') {
          record.status = resolvedStatus;
        }
        if ((ch.updatedAtMs || 0) > record.updatedAtMs) {
          record.updatedAtMs = ch.updatedAtMs;
          if (ch.lastDepositBy) record.lastDepositBy = ch.lastDepositBy;
          if (ch.lastDepositByName) record.lastDepositByName = clampStr(ch.lastDepositByName, 60);
          if (typeof ch.lastDepositDay === 'number') record.lastDepositDay = ch.lastDepositDay;
          if (typeof ch.lastDepositAmount === 'number') record.lastDepositAmount = ch.lastDepositAmount;
          if (ch.lastDepositDateLabel) record.lastDepositDateLabel = clampStr(ch.lastDepositDateLabel, 30);
          if (typeof ch.lastDepositAtMs === 'number') record.lastDepositAtMs = ch.lastDepositAtMs;
        }
      } else {
        for (const p of safePartnerIds) touchedUids.add(p);
        const finalCode = code || crypto.randomBytes(4).toString('hex').toUpperCase();
        record = {
          id,
          ownerId: sanitizeDbId(ch.ownerId || uid, 'usr'),
          partnerIds: safePartnerIds,
          partnerBId,
          partnerAName: clampStr(ch.partnerAName || 'Partner A', 60) || 'Partner A',
          partnerBName: ch.partnerBName ? clampStr(ch.partnerBName, 60) : undefined,
          partnerAPhoto: isSafeStoredUrl(ch.partnerAPhoto),
          partnerBPhoto: isSafeStoredUrl(ch.partnerBPhoto),
          title: clampStr(ch.title || 'Our 365 Challenge', 80) || 'Our 365 Challenge',
          motto: ch.motto ? clampStr(ch.motto, 160) : '',
          year: clampNum(ch.year, 2020, 2100, new Date().getFullYear()),
          currency: ch.currency === 'PHP' ? 'PHP' : 'NTD',
          planMode:
            ch.planMode === 'fixed' || ch.planMode === 'flexible' ? ch.planMode : 'classic',
          fixedDailyAmount:
            ch.planMode !== 'classic' &&
            typeof ch.fixedDailyAmount === 'number' &&
            ch.fixedDailyAmount > 0
              ? clampNum(ch.fixedDailyAmount, 1, 1_000_000, 50)
              : undefined,
          targetTotal: clampNum(ch.targetTotal, 1, 100_000_000, 66795),
          inviteCode: finalCode,
          status: resolvedStatus,
          lastDepositBy: ch.lastDepositBy,
          lastDepositByName: ch.lastDepositByName ? clampStr(ch.lastDepositByName, 60) : undefined,
          lastDepositDay: typeof ch.lastDepositDay === 'number' ? ch.lastDepositDay : undefined,
          lastDepositAmount: typeof ch.lastDepositAmount === 'number' ? ch.lastDepositAmount : undefined,
          lastDepositDateLabel: ch.lastDepositDateLabel ? clampStr(ch.lastDepositDateLabel, 30) : undefined,
          lastDepositAtMs: typeof ch.lastDepositAtMs === 'number' ? ch.lastDepositAtMs : undefined,
          createdAtMs: typeof ch.createdAtMs === 'number' ? ch.createdAtMs : Date.now(),
          updatedAtMs: typeof ch.updatedAtMs === 'number' ? ch.updatedAtMs : Date.now(),
          entries: {},
        };
        challenges[record.id] = record;
        existingByInvite.set(finalCode, record);
        invites[finalCode] = {
          inviteCode: finalCode,
          ownerId: record.ownerId,
          challengeId: record.id,
          title: record.title,
          partnerAName: record.partnerAName,
          currency: record.currency,
          year: record.year,
          planMode: record.planMode,
          targetTotal: record.targetTotal,
          status: record.partnerIds.length >= 2 || record.status !== 'waiting' ? 'claimed' : 'open',
          createdAtMs: record.createdAtMs,
        };
        challengesImported++;
      }

      if (!record.entries) record.entries = {};
      for (const rawEntry of (item.entries || []).slice(0, 800)) {
        if (!rawEntry || !rawEntry.ownerId || !record.partnerIds.includes(rawEntry.ownerId)) continue;
        // On already-existing server records, only allow the caller to backfill their own entries
        if (existedOnServer && rawEntry.ownerId !== uid) continue;
        const dayNum = clampNum(rawEntry.dayNumber, 1, 366, 1);
        const eId = sanitizeDbId(rawEntry.id || `day_${dayNum}_${rawEntry.ownerId}`, 'day');
        const existingEntry = record.entries[eId];
        const incomingUpdated =
          typeof rawEntry.updatedAtMs === 'number' ? rawEntry.updatedAtMs : Date.now();
        if (existingEntry && existingEntry.updatedAtMs >= incomingUpdated) {
          continue;
        }
        record.entries[eId] = {
          id: eId,
          challengeId: record.id,
          ownerId: rawEntry.ownerId,
          ownerName: clampStr(rawEntry.ownerName || 'Partner', 60) || 'Partner',
          dayNumber: dayNum,
          dateIso: validDateOrToday(rawEntry.dateIso),
          dateLabel: clampStr(rawEntry.dateLabel || `Day ${dayNum}`, 30),
          amount: clampNum(rawEntry.amount, 0.01, 100_000_000, 1),
          currency: record.currency,
          note: rawEntry.note ? clampStr(rawEntry.note, 280) : undefined,
          createdAtMs:
            typeof rawEntry.createdAtMs === 'number'
              ? rawEntry.createdAtMs
              : existingEntry?.createdAtMs || incomingUpdated,
          updatedAtMs: incomingUpdated,
        };
        entriesImported++;
      }
    }

    for (const rawNotif of (payload.notifications || []).slice(0, 80)) {
      if (!rawNotif || rawNotif.recipientUid !== uid) continue;
      const nId = sanitizeDbId(rawNotif.id || '', 'cnotif');
      if (notifs[nId]) continue;
      notifs[nId] = {
        id: nId,
        recipientUid: uid,
        senderUid: clampStr(rawNotif.senderUid || '', 120),
        senderName: clampStr(rawNotif.senderName || 'Partner', 60) || 'Partner',
        challengeId: sanitizeDbId(rawNotif.challengeId || '', 'cc'),
        challengeTitle: clampStr(rawNotif.challengeTitle || 'Couples 365', 80),
        type:
          rawNotif.type === 'nudge' || rawNotif.type === 'joined' ? rawNotif.type : 'deposit',
        dayNumber: typeof rawNotif.dayNumber === 'number' ? rawNotif.dayNumber : undefined,
        dateLabel: rawNotif.dateLabel ? clampStr(rawNotif.dateLabel, 30) : undefined,
        amount: typeof rawNotif.amount === 'number' ? rawNotif.amount : undefined,
        currency: rawNotif.currency === 'PHP' ? 'PHP' : 'NTD',
        message: clampStr(rawNotif.message || '', 280),
        read: Boolean(rawNotif.read),
        createdAtMs: typeof rawNotif.createdAtMs === 'number' ? rawNotif.createdAtMs : Date.now(),
      };
      notificationsImported++;
    }

    if (challengesImported > 0 || entriesImported > 0 || notificationsImported > 0) {
      await Promise.all([
        this.persistCollection('coupleChallenges'),
        this.persistCollection('coupleInvites'),
        this.persistCollection('coupleNotifications'),
      ]);
      const targets = Array.from(touchedUids);
      if (challengesImported > 0 || entriesImported > 0) {
        this.emitChange('couples', 'sync', undefined, targets);
      }
      if (notificationsImported > 0) {
        this.emitChange('coupleNotifs', 'sync', undefined, [uid]);
      }
    }

    return { challengesImported, entriesImported, notificationsImported };
  }

  // =========================================================================
  // BADGES, REPORTS & ADMIN PROMO / SHOWCASE CONTENT
  // =========================================================================

  public listVerifiedBadges(): VerifiedBadge[] {
    const badges = this.getCollection<Record<string, VerifiedBadge>>('verifiedBadges');
    return Object.values(badges);
  }

  public async setVerifiedBadge(badge: VerifiedBadge): Promise<void> {
    const badges = this.getCollection<Record<string, VerifiedBadge>>('verifiedBadges');
    badges[badge.userId] = badge;
    await this.persistCollection('verifiedBadges');
    this.emitChange('admin:badges', 'upsert', badge.userId);
  }

  public async revokeVerifiedBadge(userId: string): Promise<void> {
    const badges = this.getCollection<Record<string, VerifiedBadge>>('verifiedBadges');
    if (badges[userId]) {
      delete badges[userId];
      await this.persistCollection('verifiedBadges');
      this.emitChange('admin:badges', 'delete', userId);
    }
  }

  public listSocialReports(): SocialReportRecord[] {
    const reports = this.getCollection<Record<string, SocialReportRecord>>('socialReports');
    return Object.values(reports).sort((a, b) => b.createdAtMs - a.createdAtMs);
  }

  public async submitSocialReport(
    reporterUid: string,
    input: {
      targetType: 'post' | 'user';
      targetId: string;
      targetUserId?: string;
      reason: SocialReportRecord['reason'];
      details?: string;
    }
  ): Promise<SocialReportRecord> {
    const reports = this.getCollection<Record<string, SocialReportRecord>>('socialReports');
    const id = `rep_${crypto.randomBytes(6).toString('hex')}`;
    const rec: SocialReportRecord = {
      id,
      reporterId: reporterUid,
      targetType: input.targetType === 'user' ? 'user' : 'post',
      targetId: clampStr(input.targetId, 120),
      targetUserId: input.targetUserId ? clampStr(input.targetUserId, 120) : undefined,
      reason: input.reason || 'other',
      details: input.details ? clampStr(input.details, 500) : '',
      status: 'open',
      createdAtMs: Date.now(),
    };
    reports[id] = rec;
    await this.persistCollection('socialReports');
    this.emitChange('admin:reports', 'upsert', id);
    return rec;
  }

  public async updateSocialReportStatus(
    adminUid: string,
    reportId: string,
    status: SocialReportStatus,
    note?: string
  ): Promise<boolean> {
    const reports = this.getCollection<Record<string, SocialReportRecord>>('socialReports');
    const rec = reports[sanitizeDbId(reportId, 'rep')];
    if (!rec) return false;
    rec.status = status;
    rec.resolvedBy = adminUid;
    rec.resolvedAtMs = Date.now();
    if (note !== undefined) rec.resolutionNote = clampStr(note, 300);
    await this.persistCollection('socialReports');
    this.emitChange('admin:reports', 'upsert', rec.id);
    return true;
  }

  public listAdminContent(options?: { kind?: 'ad' | 'video_showcase'; activeOnly?: boolean }): AdminPromoItem[] {
    const col = this.getCollection<Record<string, AdminPromoItem>>('adminContent');
    return Object.values(col)
      .filter((item) => {
        if (options?.kind && item.kind !== options.kind) return false;
        if (options?.activeOnly && !item.active) return false;
        return true;
      })
      .sort((a, b) => a.sortOrder - b.sortOrder || b.createdAtMs - a.createdAtMs);
  }

  public async upsertAdminContent(
    adminUid: string,
    input: Partial<AdminPromoItem> & { title: string; kind: AdminPromoItem['kind'] }
  ): Promise<AdminPromoItem> {
    const col = this.getCollection<Record<string, AdminPromoItem>>('adminContent');
    const now = Date.now();
    const id = input.id ? sanitizeDbId(input.id, 'promo') : `promo_${crypto.randomBytes(6).toString('hex')}`;
    const existing = col[id];
    const item: AdminPromoItem = {
      id,
      kind: input.kind === 'video_showcase' ? 'video_showcase' : 'ad',
      title: clampStr(input.title || 'Untitled', 120),
      description: input.description !== undefined ? clampStr(input.description, 400) : existing?.description,
      sponsorLabel: input.sponsorLabel !== undefined ? clampStr(input.sponsorLabel, 40) : existing?.sponsorLabel,
      mediaUrl: input.mediaUrl !== undefined ? isSafeStoredUrl(input.mediaUrl) : existing?.mediaUrl,
      thumbnailUrl:
        input.thumbnailUrl !== undefined ? isSafeStoredUrl(input.thumbnailUrl) : existing?.thumbnailUrl,
      linkUrl: input.linkUrl !== undefined ? isSafeStoredUrl(input.linkUrl) : existing?.linkUrl,
      ctaLabel: input.ctaLabel !== undefined ? clampStr(input.ctaLabel, 40) : existing?.ctaLabel,
      durationLabel:
        input.durationLabel !== undefined ? clampStr(input.durationLabel, 24) : existing?.durationLabel,
      accentColor: input.accentColor !== undefined ? clampStr(input.accentColor, 20) : existing?.accentColor,
      placement: input.placement || existing?.placement || 'both',
      active: input.active !== undefined ? Boolean(input.active) : existing?.active ?? true,
      sortOrder: typeof input.sortOrder === 'number' ? input.sortOrder : existing?.sortOrder ?? 10,
      createdBy: existing?.createdBy || adminUid,
      createdAtMs: existing?.createdAtMs || now,
      updatedAtMs: now,
    };
    col[id] = item;
    await this.persistCollection('adminContent');
    this.emitChange('admin:content', 'upsert', id);
    return item;
  }

  public async deleteAdminContent(itemId: string): Promise<boolean> {
    const col = this.getCollection<Record<string, AdminPromoItem>>('adminContent');
    const id = sanitizeDbId(itemId, 'promo');
    if (!col[id]) return false;
    delete col[id];
    await this.persistCollection('adminContent');
    this.emitChange('admin:content', 'delete', id);
    return true;
  }

  // =========================================================================
  // COMMUNITY DATA MIGRATION & PORTABLE BACKUP (FIRESTORE -> LAPTOP DISK)
  // =========================================================================

  public exportCommunityArchive(): {
    version: number;
    exportedAt: string;
    profiles: SocialProfile[];
    follows: Record<string, Record<string, { createdAtMs: number }>>;
    posts: StoredSocialPostRecord[];
    conversations: StoredConversationRecord[];
    groupForums: StoredGroupForumRecord[];
    verifiedBadges: VerifiedBadge[];
    socialReports: SocialReportRecord[];
    adminContent: AdminPromoItem[];
  } {
    const profiles = this.getCollection<Record<string, SocialProfile>>('socialProfiles');
    const follows = this.getFollowEdgesStore();
    const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
    const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
    const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
    const badges = this.getCollection<Record<string, VerifiedBadge>>('verifiedBadges');
    const reports = this.getCollection<Record<string, SocialReportRecord>>('socialReports');
    const promos = this.getCollection<Record<string, AdminPromoItem>>('adminContent');

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      profiles: Object.values(profiles),
      follows: JSON.parse(JSON.stringify(follows.edges || {})),
      posts: Object.values(posts),
      conversations: Object.values(convs),
      groupForums: Object.values(forums),
      verifiedBadges: Object.values(badges),
      socialReports: Object.values(reports),
      adminContent: Object.values(promos),
    };
  }

  public async importCommunityArchive(payload: {
    profiles?: SocialProfile[];
    follows?: Record<string, Record<string, { createdAtMs?: number }>>;
    posts?: StoredSocialPostRecord[];
    conversations?: StoredConversationRecord[];
    groupForums?: StoredGroupForumRecord[];
    verifiedBadges?: VerifiedBadge[];
    socialReports?: SocialReportRecord[];
    adminContent?: AdminPromoItem[];
  }): Promise<{
    profilesImported: number;
    followEdgesImported: number;
    postsImported: number;
    commentsImported: number;
    conversationsImported: number;
    forumsImported: number;
    badgesImported: number;
    reportsImported: number;
    promosImported: number;
  }> {
    const counts = {
      profilesImported: 0,
      followEdgesImported: 0,
      postsImported: 0,
      commentsImported: 0,
      conversationsImported: 0,
      forumsImported: 0,
      badgesImported: 0,
      reportsImported: 0,
      promosImported: 0,
    };

    const dirty = new Set<CollectionName>();

    if (Array.isArray(payload.profiles)) {
      const profiles = this.getCollection<Record<string, SocialProfile>>('socialProfiles');
      for (const raw of payload.profiles) {
        if (!raw || typeof raw.uid !== 'string' || !raw.uid.trim()) continue;
        const uid = sanitizeDbId(raw.uid, 'u');
        if (!profiles[uid]) {
          profiles[uid] = {
            uid,
            ownerId: uid,
            displayName: clampStr(raw.displayName || 'Member', 60) || 'Member',
            username: clampStr(String(raw.username || '').toLowerCase().replace(/[^a-z0-9._-]/g, ''), 30) || `member_${uid.slice(0, 6)}`,
            bio: clampStr(raw.bio || '', 180),
            photoUrl: isSafeStoredUrl(raw.photoUrl),
            coverPhotoUrl: isSafeStoredUrl(raw.coverPhotoUrl),
            boardStyle: raw.boardStyle === 'banner' ? 'banner' : 'transparent',
            avatarPreset: clampStr(raw.avatarPreset || 'sky', 30) || 'sky',
            locationTag:
              raw.locationTag === 'PH' || raw.locationTag === 'TW' || raw.locationTag === 'TW-PH'
                ? raw.locationTag
                : '',
            createdAtMs: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : Date.now(),
            updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : Date.now(),
          };
          counts.profilesImported++;
          dirty.add('socialProfiles');
        } else {
          const incomingPhoto = isSafeStoredUrl(raw.photoUrl);
          const incomingCover = isSafeStoredUrl(raw.coverPhotoUrl);
          let backfilled = false;
          if (!profiles[uid].photoUrl && incomingPhoto) {
            profiles[uid].photoUrl = incomingPhoto;
            backfilled = true;
          }
          if (!profiles[uid].coverPhotoUrl && incomingCover) {
            profiles[uid].coverPhotoUrl = incomingCover;
            backfilled = true;
          }
          if (backfilled) {
            counts.profilesImported++;
            dirty.add('socialProfiles');
          }
        }
      }
    }

    if (payload.follows && typeof payload.follows === 'object') {
      const store = this.getFollowEdgesStore();
      for (const [srcRaw, targets] of Object.entries(payload.follows)) {
        if (!targets || typeof targets !== 'object') continue;
        const src = sanitizeDbId(srcRaw, 'u');
        if (!store.edges[src]) store.edges[src] = {};
        for (const [dstRaw, edge] of Object.entries(targets)) {
          const dst = sanitizeDbId(dstRaw, 'u');
          if (src === dst) continue;
          if (!store.edges[src][dst]) {
            store.edges[src][dst] = {
              createdAtMs: typeof edge?.createdAtMs === 'number' ? edge.createdAtMs : Date.now(),
            };
            counts.followEdgesImported++;
            dirty.add('socialFollows');
          }
        }
      }
    }

    if (Array.isArray(payload.posts)) {
      const posts = this.getCollection<Record<string, StoredSocialPostRecord>>('socialPosts');
      for (const raw of payload.posts) {
        if (!raw || typeof raw.id !== 'string' || typeof raw.ownerId !== 'string') continue;
        const id = sanitizeDbId(raw.id, 'post');
        if (!posts[id]) {
          posts[id] = {
            id,
            ownerId: sanitizeDbId(raw.ownerId, 'u'),
            authorName: clampStr(raw.authorName || 'Member', 60) || 'Member',
            authorUsername: clampStr(raw.authorUsername || 'member', 30) || 'member',
            authorPhotoUrl: isSafeStoredUrl(raw.authorPhotoUrl),
            authorPreset: clampStr(raw.authorPreset || 'sky', 30) || 'sky',
            caption: clampStr(raw.caption || '', 1200),
            mediaType:
              raw.mediaType === 'image' || raw.mediaType === 'video' ? raw.mediaType : 'none',
            mediaUrl: isSafeStoredUrl(raw.mediaUrl),
            mediaUrls: Array.isArray(raw.mediaUrls)
              ? raw.mediaUrls.map(isSafeStoredUrl).filter(Boolean).slice(0, 12)
              : undefined,
            collageLayout: raw.collageLayout,
            audioUrl: isSafeStoredUrl(raw.audioUrl),
            audioTitle: raw.audioTitle ? clampStr(raw.audioTitle, 100) : undefined,
            dispatchTag: raw.dispatchTag,
            postKind: raw.postKind === 'reel' || raw.postKind === 'daylife' ? raw.postKind : 'post',
            expiresAtMs: typeof raw.expiresAtMs === 'number' ? raw.expiresAtMs : undefined,
            mentionedUids: Array.isArray(raw.mentionedUids)
              ? raw.mentionedUids.slice(0, 15).map((m) => clampStr(m, 80)).filter(Boolean)
              : undefined,
            wallOwnerId: raw.wallOwnerId ? clampStr(raw.wallOwnerId, 80) : undefined,
            wallOwnerName: raw.wallOwnerName ? clampStr(raw.wallOwnerName, 60) : undefined,
            spreadFromId: raw.spreadFromId ? clampStr(raw.spreadFromId, 80) : undefined,
            spreadFromAuthorName: raw.spreadFromAuthorName
              ? clampStr(raw.spreadFromAuthorName, 60)
              : undefined,
            spreadFromAuthorUsername: raw.spreadFromAuthorUsername
              ? clampStr(raw.spreadFromAuthorUsername, 30)
              : undefined,
            createdAtMs: typeof raw.createdAtMs === 'number' ? raw.createdAtMs : Date.now(),
            updatedAtMs: typeof raw.updatedAtMs === 'number' ? raw.updatedAtMs : Date.now(),
            comments: {},
            likes: {},
          };
          counts.postsImported++;
          dirty.add('socialPosts');
        } else {
          const existingPost = posts[id];
          const inAuthorPhoto = isSafeStoredUrl(raw.authorPhotoUrl);
          const inMediaUrl = isSafeStoredUrl(raw.mediaUrl);
          const inMediaUrls = Array.isArray(raw.mediaUrls)
            ? raw.mediaUrls.map(isSafeStoredUrl).filter(Boolean).slice(0, 12)
            : undefined;
          let postBackfilled = false;
          if (!existingPost.authorPhotoUrl && inAuthorPhoto) {
            existingPost.authorPhotoUrl = inAuthorPhoto;
            postBackfilled = true;
          }
          if (!existingPost.mediaUrl && inMediaUrl) {
            existingPost.mediaUrl = inMediaUrl;
            postBackfilled = true;
          }
          if ((!existingPost.mediaUrls || existingPost.mediaUrls.length === 0) && inMediaUrls && inMediaUrls.length > 0) {
            existingPost.mediaUrls = inMediaUrls;
            postBackfilled = true;
          }
          if (postBackfilled) {
            counts.postsImported++;
            dirty.add('socialPosts');
          }
        }
        const targetPost = posts[id];
        if (raw.likes && typeof raw.likes === 'object') {
          if (!targetPost.likes) targetPost.likes = {};
          for (const [likerUid, like] of Object.entries(raw.likes)) {
            if (!targetPost.likes[likerUid]) {
              targetPost.likes[likerUid] = {
                uid: likerUid,
                displayName: clampStr(like?.displayName || 'Member', 60) || 'Member',
                photoUrl: isSafeStoredUrl(like?.photoUrl),
                createdAtMs: typeof like?.createdAtMs === 'number' ? like.createdAtMs : Date.now(),
              };
              dirty.add('socialPosts');
            }
          }
        }
        if (raw.comments && typeof raw.comments === 'object') {
          if (!targetPost.comments) targetPost.comments = {};
          for (const [cKey, c] of Object.entries(raw.comments)) {
            const cId = sanitizeDbId(c?.id || cKey, 'cmt');
            if (!targetPost.comments[cId] && c) {
              targetPost.comments[cId] = {
                id: cId,
                ownerId: sanitizeDbId(c.ownerId || 'u', 'u'),
                authorName: clampStr(c.authorName || 'Member', 60) || 'Member',
                authorUsername: clampStr(c.authorUsername || 'member', 30) || 'member',
                authorPhotoUrl: isSafeStoredUrl(c.authorPhotoUrl),
                authorPreset: clampStr(c.authorPreset || 'sky', 30) || 'sky',
                text: clampStr(c.text || '', 500),
                mentionedUids: Array.isArray(c.mentionedUids) ? c.mentionedUids.slice(0, 10) : undefined,
                replyToName: c.replyToName ? clampStr(c.replyToName, 60) : undefined,
                createdAtMs: typeof c.createdAtMs === 'number' ? c.createdAtMs : Date.now(),
              };
              counts.commentsImported++;
              dirty.add('socialPosts');
            }
          }
        }
      }
    }

    if (Array.isArray(payload.conversations)) {
      const convs = this.getCollection<Record<string, StoredConversationRecord>>('socialConversations');
      for (const raw of payload.conversations) {
        if (!raw || typeof raw.id !== 'string' || !raw.participantA || !raw.participantB) continue;
        const id = sanitizeDbId(raw.id, 'conv');
        if (!convs[id]) {
          convs[id] = {
            ...raw,
            id,
            messages: {},
          };
          counts.conversationsImported++;
          dirty.add('socialConversations');
        }
        if (raw.messages && typeof raw.messages === 'object') {
          if (!convs[id].messages) convs[id].messages = {};
          for (const [mKey, msg] of Object.entries(raw.messages)) {
            const mId = sanitizeDbId(msg?.id || mKey, 'msg');
            if (!convs[id].messages[mId] && msg) {
              convs[id].messages[mId] = {
                ...msg,
                id: mId,
                mediaUrl: isSafeStoredUrl(msg.mediaUrl),
                text: clampStr(msg.text || '', 2000),
              };
              dirty.add('socialConversations');
            }
          }
        }
      }
    }

    if (Array.isArray(payload.groupForums)) {
      const forums = this.getCollection<Record<string, StoredGroupForumRecord>>('socialGroupForums');
      for (const raw of payload.groupForums) {
        if (!raw || typeof raw.id !== 'string' || !Array.isArray(raw.memberIds)) continue;
        const id = sanitizeDbId(raw.id, 'forum');
        if (!forums[id]) {
          forums[id] = {
            ...raw,
            id,
            name: clampStr(raw.name || 'Group Forum', 80) || 'Group Forum',
            topic: clampStr(raw.topic || '', 160),
            messages: {},
          };
          counts.forumsImported++;
          dirty.add('socialGroupForums');
        }
        if (raw.messages && typeof raw.messages === 'object') {
          if (!forums[id].messages) forums[id].messages = {};
          for (const [mKey, msg] of Object.entries(raw.messages)) {
            const mId = sanitizeDbId(msg?.id || mKey, 'fmsg');
            if (!forums[id].messages[mId] && msg) {
              forums[id].messages[mId] = {
                ...msg,
                id: mId,
                mediaUrl: isSafeStoredUrl(msg.mediaUrl),
                text: clampStr(msg.text || '', 2000),
              };
              dirty.add('socialGroupForums');
            }
          }
        }
      }
    }

    if (Array.isArray(payload.verifiedBadges)) {
      const badges = this.getCollection<Record<string, VerifiedBadge>>('verifiedBadges');
      for (const b of payload.verifiedBadges) {
        if (!b || typeof b.userId !== 'string') continue;
        const uid = sanitizeDbId(b.userId, 'u');
        if (!badges[uid]) {
          badges[uid] = { ...b, userId: uid };
          counts.badgesImported++;
          dirty.add('verifiedBadges');
        }
      }
    }

    if (Array.isArray(payload.socialReports)) {
      const reports = this.getCollection<Record<string, SocialReportRecord>>('socialReports');
      for (const r of payload.socialReports) {
        if (!r || typeof r.id !== 'string') continue;
        const id = sanitizeDbId(r.id, 'rep');
        if (!reports[id]) {
          reports[id] = { ...r, id };
          counts.reportsImported++;
          dirty.add('socialReports');
        }
      }
    }

    if (Array.isArray(payload.adminContent)) {
      const promos = this.getCollection<Record<string, AdminPromoItem>>('adminContent');
      for (const p of payload.adminContent) {
        if (!p || typeof p.id !== 'string') continue;
        const id = sanitizeDbId(p.id, 'promo');
        if (!promos[id]) {
          promos[id] = {
            ...p,
            id,
            mediaUrl: isSafeStoredUrl(p.mediaUrl),
            thumbnailUrl: isSafeStoredUrl(p.thumbnailUrl),
            linkUrl: isSafeStoredUrl(p.linkUrl),
          };
          counts.promosImported++;
          dirty.add('adminContent');
        }
      }
    }

    await Promise.all(Array.from(dirty).map((colName) => this.persistCollection(colName)));
    if (dirty.has('socialProfiles')) this.emitChange('social:profiles', 'sync');
    if (dirty.has('socialFollows')) this.emitChange('social:follows', 'sync');
    if (dirty.has('socialPosts')) this.emitChange('social:posts', 'sync');
    if (dirty.has('socialConversations')) this.emitChange('social:convs', 'sync');
    if (dirty.has('socialGroupForums')) this.emitChange('social:forums', 'sync');
    if (dirty.has('verifiedBadges')) this.emitChange('admin:badges', 'sync');
    if (dirty.has('socialReports')) this.emitChange('admin:reports', 'sync');
    if (dirty.has('adminContent')) this.emitChange('admin:content', 'sync');

    return counts;
  }

  public async mergeUserCommunityData(
    uid: string,
    payload: {
      profile?: SocialProfile | null;
      following?: Array<{ uid: string; createdAtMs?: number }>;
      followers?: Array<{ uid: string; createdAtMs?: number }>;
      conversations?: StoredConversationRecord[];
      groupForums?: StoredGroupForumRecord[];
    }
  ): Promise<{ merged: boolean }> {
    const cleanUid = sanitizeDbId(uid, 'u');
    const follows: Record<string, Record<string, { createdAtMs?: number }>> = {};
    if (Array.isArray(payload.following) && payload.following.length > 0) {
      follows[cleanUid] = {};
      for (const f of payload.following) {
        if (f?.uid) follows[cleanUid][f.uid] = { createdAtMs: f.createdAtMs };
      }
    }

    const safeConvs = Array.isArray(payload.conversations)
      ? payload.conversations.filter(
          (c) => c && (c.participantA === uid || c.participantB === uid)
        )
      : [];
    const safeForums = Array.isArray(payload.groupForums)
      ? payload.groupForums.filter(
          (f) => f && Array.isArray(f.memberIds) && f.memberIds.includes(uid)
        )
      : [];
    const safeProfile =
      payload.profile && (payload.profile.uid === uid || payload.profile.ownerId === uid)
        ? [{ ...payload.profile, uid, ownerId: uid }]
        : [];

    const result = await this.importCommunityArchive({
      profiles: safeProfile,
      follows,
      conversations: safeConvs,
      groupForums: safeForums,
    });
    const merged =
      result.profilesImported +
        result.followEdgesImported +
        result.conversationsImported +
        result.forumsImported >
      0;
    return { merged };
  }
}

export const laptopDb = new LaptopDatabase(DEFAULT_LAPTOP_DB_DIR);
