import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore';
import type {
  AppState,
  BudgetLimits,
  GoalDeposit,
  GoalVisualStyle,
  GoalVisualType,
  JournalBookSettings,
  JournalEntry,
  PersonalTodo,
  PlannerItem,
  SavingsGoal,
  TaskItem,
  ThemeId,
  Transaction,
  UserProfileData,
} from '../types';
import { createEmptyAppState } from '../utils/finance';
import { DEFAULT_TARGET_REMITTANCE_RATE } from '../utils/remittance';
import { normalizeThemeId } from '../utils/themes';
import type { LegalAcceptanceRecord } from '../utils/legalAgreement';
import { db } from './firebase';
import { apiFetch } from './laptopClient';

export interface LoadedWorkspace {
  state: AppState;
  profile: UserProfileData;
}

function validMonthOrNow(raw: unknown): string {
  if (typeof raw === 'string' && /^[0-9]{4}-[0-9]{2}$/.test(raw)) return raw;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function validDateOrToday(raw: unknown): string {
  if (typeof raw === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(raw)) return raw;
  return new Date().toISOString().slice(0, 10);
}

function sanitizeUsername(raw: string | undefined, uid: string): string {
  const cleaned = (raw || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 30);
  if (cleaned.length > 0) return cleaned;
  return `user_${uid.slice(0, 6).toLowerCase()}`;
}

function sanitizePhotoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 350_000) return '';
  if (
    /^https:\/\/.*$/i.test(trimmed) ||
    (trimmed.startsWith('/api/social/media/') && !trimmed.includes('..') && trimmed.length <= 2000) ||
    /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

function timestampToIso(raw: unknown): string {
  if (raw && typeof (raw as Timestamp).toDate === 'function') {
    return (raw as Timestamp).toDate().toISOString();
  }
  if (typeof raw === 'string' && raw) return raw;
  return new Date().toISOString();
}

function hasWorkspaceRecords(state: AppState): boolean {
  return (
    (state.transactions?.length ?? 0) > 0 ||
    (state.tasks?.length ?? 0) > 0 ||
    (state.goals?.length ?? 0) > 0 ||
    (state.journalEntries?.length ?? 0) > 0 ||
    (state.personalTodos?.length ?? 0) > 0 ||
    (state.plannerItems?.length ?? 0) > 0 ||
    (state.budgets?.ntdMonthlyBudget ?? 0) > 0 ||
    (state.budgets?.phpMonthlyBudget ?? 0) > 0 ||
    (state.budgets?.openingNtdBalance ?? 0) > 0 ||
    (state.budgets?.openingPhpVaultBalance ?? 0) > 0
  );
}

const inflightPersonalMigrations = new Map<string, Promise<LoadedWorkspace | null>>();

/**
 * Best-effort, one-time carry-over of an existing Firebase Cloud Firestore personal ledger
 * onto the free Laptop Disk Server (`LAPTOP_DB_DIR`). Never throws on quota/offline errors.
 */
async function pullLegacyFirestoreWorkspaceOnce(
  user: User,
  preferredUsername?: string
): Promise<LoadedWorkspace | null> {
  const uid = user.uid;
  const sentinelKey = `bl_fb_personal_migrated_v1_${uid}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(sentinelKey) === '1') {
      return null;
    }
  } catch {
    // Ignore storage read errors
  }

  const existing = inflightPersonalMigrations.get(uid);
  if (existing) return existing;

  const task = (async (): Promise<LoadedWorkspace | null> => {
    try {
      const snap = await getDoc(doc(db, 'users', uid));
      if (!snap.exists()) {
        try {
          window.localStorage.setItem(sentinelKey, '1');
        } catch {
          // Ignore
        }
        return null;
      }

      const p = snap.data() as Record<string, unknown>;
      const empty = createEmptyAppState();

      const readSub = async (subName: string): Promise<Array<{ id: string } & Record<string, unknown>>> => {
        const q = query(collection(db, 'users', uid, subName), where('ownerId', '==', uid));
        const subSnap = await getDocs(q);
        return subSnap.docs.map(
          (d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as { id: string } & Record<string, unknown>
        );
      };

      const [txRows, taskRows, goalRows, journalRows, todoRows, plannerRows] = await Promise.all([
        readSub('transactions').catch(() => []),
        readSub('tasks').catch(() => []),
        readSub('goals').catch(() => []),
        readSub('journal').catch(() => []),
        readSub('todos').catch(() => []),
        readSub('planner').catch(() => []),
      ]);

      const goals: SavingsGoal[] = await Promise.all(
        goalRows.map(async (g) => {
          let depositHistory: GoalDeposit[] = [];
          try {
            const depSnap = await getDocs(
              query(collection(db, 'users', uid, 'goals', g.id, 'deposits'), where('ownerId', '==', uid))
            );
            depositHistory = depSnap.docs
              .map((d) => {
                const raw = d.data() as Record<string, unknown>;
                return {
                  id: d.id,
                  date: String(raw.date || ''),
                  amount: Number(raw.amount || 0),
                  note: typeof raw.note === 'string' ? raw.note : undefined,
                };
              })
              .sort((a, b) => b.date.localeCompare(a.date));
          } catch {
            // Non-blocking
          }
          return {
            id: g.id,
            title: String(g.title || ''),
            region: g.region === 'TW' ? 'TW' : 'PH',
            currency: g.currency === 'NTD' ? 'NTD' : 'PHP',
            targetAmount: Number(g.targetAmount || 0),
            currentAmount: Number(g.currentAmount || 0),
            targetDate: String(g.targetDate || ''),
            institution: typeof g.institution === 'string' ? g.institution : undefined,
            note: typeof g.note === 'string' ? g.note : undefined,
            visualType: typeof g.visualType === 'string' ? (g.visualType as GoalVisualType) : undefined,
            visualStyle: typeof g.visualStyle === 'string' ? (g.visualStyle as GoalVisualStyle) : undefined,
            depositHistory,
          };
        })
      );

      const transactions: Transaction[] = txRows
        .map((t) => ({
          id: t.id,
          title: String(t.title || ''),
          amount: Number(t.amount || 0),
          currency: t.currency === 'PHP' ? ('PHP' as const) : ('NTD' as const),
          type:
            t.type === 'income' || t.type === 'remittance'
              ? (t.type as 'income' | 'remittance')
              : ('expense' as const),
          category: String(t.category || 'Other'),
          date: String(t.date || ''),
          note: typeof t.note === 'string' ? t.note : undefined,
          convertedPhpAmount:
            typeof t.convertedPhpAmount === 'number' ? t.convertedPhpAmount : undefined,
          lockedRate: typeof t.lockedRate === 'number' ? t.lockedRate : undefined,
        }))
        .sort((a, b) => b.date.localeCompare(a.date));

      const tasks: TaskItem[] = taskRows
        .map((t) => ({
          id: t.id,
          title: String(t.title || ''),
          dueDate: String(t.dueDate || ''),
          amount: typeof t.amount === 'number' ? t.amount : undefined,
          currency: t.currency === 'PHP' ? ('PHP' as const) : ('NTD' as const),
          category: String(t.category || 'Rent & Utilities'),
          priority:
            t.priority === 'low' || t.priority === 'high'
              ? (t.priority as 'low' | 'high')
              : ('medium' as const),
          completed: Boolean(t.completed),
          recurring: typeof t.recurring === 'boolean' ? t.recurring : undefined,
          note: typeof t.note === 'string' ? t.note : undefined,
        }))
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

      const journalEntries: JournalEntry[] = journalRows
        .map((j) => ({
          id: j.id,
          date: String(j.date || ''),
          title: String(j.title || ''),
          content: String(j.content || ''),
          mood: (j.mood as JournalEntry['mood']) || 'calm',
          customMood: typeof j.customMood === 'string' ? j.customMood : undefined,
          gratitude: typeof j.gratitude === 'string' ? j.gratitude : undefined,
          mediaType: (j.mediaType as JournalEntry['mediaType']) || undefined,
          mediaUrl: typeof j.mediaUrl === 'string' ? j.mediaUrl : undefined,
          mediaUrls: Array.isArray(j.mediaUrls) ? (j.mediaUrls as string[]) : undefined,
          audioUrl: typeof j.audioUrl === 'string' ? j.audioUrl : undefined,
          audioTitle: typeof j.audioTitle === 'string' ? j.audioTitle : undefined,
          createdAt: timestampToIso(j.createdAt),
          updatedAt: timestampToIso(j.updatedAt || j.createdAt),
        }))
        .sort((a, b) => b.date.localeCompare(a.date));

      const personalTodos: PersonalTodo[] = todoRows.map((td) => ({
        id: td.id,
        title: String(td.title || ''),
        done: Boolean(td.done),
        priority:
          td.priority === 'low' || td.priority === 'high'
            ? (td.priority as 'low' | 'high')
            : ('medium' as const),
        dueDate: typeof td.dueDate === 'string' ? td.dueDate : undefined,
        category: typeof td.category === 'string' ? td.category : undefined,
        createdAt: timestampToIso(td.createdAt),
      }));

      const plannerItems: PlannerItem[] = plannerRows.map((pl) => ({
        id: pl.id,
        date: String(pl.date || ''),
        title: String(pl.title || ''),
        startTime: typeof pl.startTime === 'string' ? pl.startTime : undefined,
        done: Boolean(pl.done),
        kind:
          pl.kind === 'habit' || pl.kind === 'goal' || pl.kind === 'note'
            ? (pl.kind as PlannerItem['kind'])
            : ('plan' as const),
        note: typeof pl.note === 'string' ? pl.note : undefined,
      }));

      const migratedProfile: UserProfileData = {
        displayName: String(p.displayName || user.displayName || 'Account'),
        username: sanitizeUsername(
          preferredUsername || (typeof p.username === 'string' ? p.username : user.email?.split('@')[0]),
          uid
        ),
        email: String(p.email || user.email || ''),
        phoneNumber: String(p.phoneNumber || user.phoneNumber || ''),
        photoUrl: sanitizePhotoUrl(p.photoUrl) || sanitizePhotoUrl(user.photoURL),
        avatarPreset: typeof p.avatarPreset === 'string' && p.avatarPreset ? p.avatarPreset : 'sky',
        pinHash: typeof p.pinHash === 'string' ? p.pinHash : undefined,
        pinSalt: typeof p.pinSalt === 'string' ? p.pinSalt : undefined,
        lockEnabled: Boolean(p.lockEnabled),
        biometricEnabled: Boolean(p.biometricEnabled),
        biometricCredentialId:
          typeof p.biometricCredentialId === 'string' ? p.biometricCredentialId : undefined,
      };

      const journalBook: JournalBookSettings | undefined =
        p.journalBookTitle ||
        p.journalBookAuthor ||
        p.journalCoverTheme ||
        p.journalViewMode ||
        typeof p.journalLockEnabled === 'boolean'
          ? {
              title: typeof p.journalBookTitle === 'string' ? p.journalBookTitle : 'My Personal Journal',
              author:
                typeof p.journalBookAuthor === 'string'
                  ? p.journalBookAuthor
                  : migratedProfile.displayName,
              coverTheme: (p.journalCoverTheme as JournalBookSettings['coverTheme']) || 'espresso',
              viewMode: p.journalViewMode === '2d' ? '2d' : '3d',
              lockEnabled: Boolean(p.journalLockEnabled),
              pinHash: typeof p.journalPinHash === 'string' ? p.journalPinHash : undefined,
              pinSalt: typeof p.journalPinSalt === 'string' ? p.journalPinSalt : undefined,
            }
          : undefined;

      const migratedState: AppState = {
        version: 2,
        activeMonth: validMonthOrNow(p.activeMonth),
        theme: normalizeThemeId(typeof p.theme === 'string' ? p.theme : undefined),
        fx: empty.fx,
        budgets: {
          ntdMonthlyBudget: Number(p.ntdMonthlyBudget ?? empty.budgets.ntdMonthlyBudget),
          phpMonthlyBudget: Number(p.phpMonthlyBudget ?? empty.budgets.phpMonthlyBudget),
          monthlyRemittanceTargetNtd: Number(
            p.monthlyRemittanceTargetNtd ?? empty.budgets.monthlyRemittanceTargetNtd
          ),
          openingPhpVaultBalance: Number(
            p.openingPhpVaultBalance ?? empty.budgets.openingPhpVaultBalance ?? 0
          ),
          openingNtdBalance: Number(p.openingNtdBalance ?? empty.budgets.openingNtdBalance ?? 0),
        },
        transactions,
        tasks,
        goals,
        targetRemittanceRate:
          typeof p.targetRemittanceRate === 'number'
            ? p.targetRemittanceRate
            : DEFAULT_TARGET_REMITTANCE_RATE,
        assistantName:
          typeof p.assistantName === 'string' &&
          p.assistantName.trim() &&
          p.assistantName.trim() !== 'BudgetLedger AI'
            ? p.assistantName
            : 'Devey',
        assistantAutoSpeak:
          typeof p.assistantAutoSpeak === 'boolean' ? p.assistantAutoSpeak : true,
        journalEntries,
        journalBook,
        personalTodos,
        plannerItems,
      };

      await importWorkspaceToFirestore(uid, migratedState);
      await updateUserProfileDetails(uid, {
        displayName: migratedProfile.displayName,
        username: migratedProfile.username,
        phoneNumber: migratedProfile.phoneNumber,
        photoUrl: migratedProfile.photoUrl,
        avatarPreset: migratedProfile.avatarPreset,
      });
      if (migratedProfile.lockEnabled || migratedProfile.pinHash || migratedProfile.biometricEnabled) {
        await updateUserSecuritySettings(uid, {
          lockEnabled: migratedProfile.lockEnabled,
          pinHash: migratedProfile.pinHash,
          pinSalt: migratedProfile.pinSalt,
          biometricEnabled: migratedProfile.biometricEnabled,
          biometricCredentialId: migratedProfile.biometricCredentialId,
        });
      }

      try {
        window.localStorage.setItem(sentinelKey, '1');
      } catch {
        // Ignore
      }
      return { state: migratedState, profile: migratedProfile };
    } catch {
      // Non-fatal: e.g., Firestore quota reached or offline -> continue smoothly with Laptop Disk Server
      return null;
    } finally {
      inflightPersonalMigrations.delete(uid);
    }
  })();

  inflightPersonalMigrations.set(uid, task);
  return task;
}

export async function ensureAndLoadUserWorkspace(
  user: User,
  preferredUsername?: string
): Promise<LoadedWorkspace> {
  const uid = user.uid;
  const loaded = await apiFetch<LoadedWorkspace>('/api/db/workspace');
  const empty = createEmptyAppState();

  const normalizedState: AppState = {
    ...empty,
    ...(loaded.state || {}),
    version: 2,
    activeMonth: validMonthOrNow(loaded.state?.activeMonth),
    theme: normalizeThemeId(loaded.state?.theme),
    budgets: {
      ...empty.budgets,
      ...(loaded.state?.budgets || {}),
    },
    transactions: Array.isArray(loaded.state?.transactions) ? loaded.state.transactions : [],
    tasks: Array.isArray(loaded.state?.tasks) ? loaded.state.tasks : [],
    goals: Array.isArray(loaded.state?.goals) ? loaded.state.goals : [],
    journalEntries: Array.isArray(loaded.state?.journalEntries) ? loaded.state.journalEntries : [],
    personalTodos: Array.isArray(loaded.state?.personalTodos) ? loaded.state.personalTodos : [],
    plannerItems: Array.isArray(loaded.state?.plannerItems) ? loaded.state.plannerItems : [],
  };

  let safeProfile: UserProfileData = {
    displayName: loaded.profile?.displayName || user.displayName || 'Account',
    username: sanitizeUsername(
      preferredUsername || loaded.profile?.username || user.email?.split('@')[0],
      uid
    ),
    email: loaded.profile?.email || user.email || '',
    phoneNumber: loaded.profile?.phoneNumber || user.phoneNumber || '',
    photoUrl: sanitizePhotoUrl(loaded.profile?.photoUrl) || sanitizePhotoUrl(user.photoURL),
    avatarPreset: loaded.profile?.avatarPreset || 'sky',
    pinHash: loaded.profile?.pinHash,
    pinSalt: loaded.profile?.pinSalt,
    lockEnabled: Boolean(loaded.profile?.lockEnabled),
    biometricEnabled: Boolean(loaded.profile?.biometricEnabled),
    biometricCredentialId: loaded.profile?.biometricCredentialId,
  };

  if (
    preferredUsername ||
    (!loaded.profile?.photoUrl && safeProfile.photoUrl) ||
    (!loaded.profile?.email && safeProfile.email)
  ) {
    void updateUserProfileDetails(uid, {
      displayName: safeProfile.displayName,
      username: safeProfile.username,
      phoneNumber: safeProfile.phoneNumber,
      photoUrl: safeProfile.photoUrl,
      avatarPreset: safeProfile.avatarPreset,
    }).catch(() => undefined);
  }

  if (hasWorkspaceRecords(normalizedState)) {
    try {
      window.localStorage.setItem(`bl_fb_personal_migrated_v1_${uid}`, '1');
    } catch {
      // Ignore
    }
    return { state: normalizedState, profile: safeProfile };
  }

  // First time opening on Laptop Disk Server with empty workspace: check once for existing Firestore data
  const imported = await pullLegacyFirestoreWorkspaceOnce(user, preferredUsername);
  if (imported) {
    safeProfile = imported.profile;
    return { state: imported.state, profile: safeProfile };
  }

  return { state: normalizedState, profile: safeProfile };
}

export async function updateUserPreferences(
  _uid: string,
  patch: { theme?: ThemeId; activeMonth?: string }
) {
  await apiFetch('/api/db/workspace/preferences', {
    method: 'PATCH',
    body: JSON.stringify({
      ...(patch.theme ? { theme: normalizeThemeId(patch.theme) } : {}),
      ...(patch.activeMonth ? { activeMonth: validMonthOrNow(patch.activeMonth) } : {}),
    }),
  });
}

export async function updateUserProfileDetails(
  _uid: string,
  patch: Pick<UserProfileData, 'displayName' | 'username' | 'phoneNumber' | 'photoUrl' | 'avatarPreset'>
) {
  await apiFetch('/api/db/workspace/profile', {
    method: 'PATCH',
    body: JSON.stringify({
      displayName: (patch.displayName || 'Account').trim().slice(0, 120),
      username: sanitizeUsername(patch.username, _uid),
      phoneNumber: (patch.phoneNumber || '').trim().slice(0, 20),
      photoUrl: sanitizePhotoUrl(patch.photoUrl),
      avatarPreset: patch.avatarPreset || 'sky',
    }),
  });
}

export async function updateUserSecuritySettings(
  _uid: string,
  patch: Pick<
    UserProfileData,
    'lockEnabled' | 'pinHash' | 'pinSalt' | 'biometricEnabled' | 'biometricCredentialId'
  >
) {
  await apiFetch('/api/db/workspace/security', {
    method: 'PATCH',
    body: JSON.stringify({
      lockEnabled: Boolean(patch.lockEnabled),
      pinHash: patch.pinHash,
      pinSalt: patch.pinSalt,
      biometricEnabled: Boolean(patch.biometricEnabled),
      biometricCredentialId: patch.biometricCredentialId,
    }),
  });
}

export async function updateUserTargetRate(_uid: string, targetRemittanceRate: number) {
  await apiFetch('/api/db/workspace/target-rate', {
    method: 'PATCH',
    body: JSON.stringify({ targetRemittanceRate }),
  });
}

export async function updateUserBudgets(_uid: string, budgets: BudgetLimits) {
  await apiFetch('/api/db/workspace/budgets', {
    method: 'PATCH',
    body: JSON.stringify({
      ntdMonthlyBudget: Number(budgets.ntdMonthlyBudget || 0),
      phpMonthlyBudget: Number(budgets.phpMonthlyBudget || 0),
      monthlyRemittanceTargetNtd: Number(budgets.monthlyRemittanceTargetNtd || 0),
      openingPhpVaultBalance: Number(budgets.openingPhpVaultBalance ?? 0),
      openingNtdBalance: Number(budgets.openingNtdBalance ?? 0),
    }),
  });
}

export async function createTransactionDoc(_uid: string, tx: Transaction) {
  await apiFetch(`/api/db/workspace/transactions/${encodeURIComponent(tx.id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      ...tx,
      date: validDateOrToday(tx.date),
    }),
  });
}

export async function updateTransactionDoc(uid: string, tx: Transaction) {
  await createTransactionDoc(uid, tx);
}

export async function deleteTransactionDoc(_uid: string, txId: string) {
  await apiFetch(`/api/db/workspace/transactions/${encodeURIComponent(txId)}`, {
    method: 'DELETE',
  });
}

export async function createTaskDoc(_uid: string, task: TaskItem) {
  await apiFetch('/api/db/workspace/tasks', {
    method: 'POST',
    body: JSON.stringify({
      ...task,
      dueDate: validDateOrToday(task.dueDate),
    }),
  });
}

export async function toggleTaskDoc(_uid: string, taskId: string, completed: boolean) {
  await apiFetch(`/api/db/workspace/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ completed: Boolean(completed) }),
  });
}

export async function deleteTaskDoc(_uid: string, taskId: string) {
  await apiFetch(`/api/db/workspace/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
  });
}

export async function createGoalWithOptionalDeposit(_uid: string, goal: SavingsGoal) {
  await apiFetch('/api/db/workspace/goals', {
    method: 'POST',
    body: JSON.stringify({
      ...goal,
      targetDate: validDateOrToday(goal.targetDate),
    }),
  });
}

export async function addGoalDepositAtomic(
  _uid: string,
  goalId: string,
  nextCurrentAmount: number,
  deposit: GoalDeposit
) {
  await apiFetch(`/api/db/workspace/goals/${encodeURIComponent(goalId)}/deposits`, {
    method: 'POST',
    body: JSON.stringify({
      nextCurrentAmount,
      deposit: {
        ...deposit,
        date: validDateOrToday(deposit.date),
      },
    }),
  });
}

export async function deleteGoalDepositAtomic(
  _uid: string,
  goalId: string,
  nextCurrentAmount: number,
  depositId: string
) {
  await apiFetch(
    `/api/db/workspace/goals/${encodeURIComponent(goalId)}/deposits/${encodeURIComponent(depositId)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({ nextCurrentAmount }),
    }
  );
}

export async function deleteGoalWithDeposits(_uid: string, goalId: string, _depositIds: string[]) {
  await apiFetch(`/api/db/workspace/goals/${encodeURIComponent(goalId)}`, {
    method: 'DELETE',
  });
}

export async function updateGoalVisualType(
  _uid: string,
  goalId: string,
  visualType: GoalVisualType,
  visualStyle?: GoalVisualStyle
) {
  await apiFetch(`/api/db/workspace/goals/${encodeURIComponent(goalId)}/visual`, {
    method: 'PATCH',
    body: JSON.stringify({ visualType, visualStyle }),
  });
}

export async function importWorkspaceToFirestore(_uid: string, state: AppState) {
  await apiFetch('/api/db/workspace/import', {
    method: 'POST',
    body: JSON.stringify(state),
  });
}

export async function updateUserAssistantSettings(
  _uid: string,
  patch: { assistantName: string; assistantAutoSpeak: boolean }
) {
  await apiFetch('/api/db/workspace/assistant', {
    method: 'PATCH',
    body: JSON.stringify({
      assistantName: (patch.assistantName || 'Devey').trim().slice(0, 24),
      assistantAutoSpeak: Boolean(patch.assistantAutoSpeak),
    }),
  });
}

export async function updateUserJournalBookSettings(
  _uid: string,
  settings: JournalBookSettings
) {
  await apiFetch('/api/db/workspace/journal-book', {
    method: 'PATCH',
    body: JSON.stringify(settings),
  });
}

export async function saveJournalEntryDoc(_uid: string, entry: JournalEntry, _isNew: boolean) {
  await apiFetch(`/api/db/workspace/journal/${encodeURIComponent(entry.id)}`, {
    method: 'PUT',
    body: JSON.stringify({
      ...entry,
      date: validDateOrToday(entry.date),
    }),
  });
}

export async function deleteJournalEntryDoc(_uid: string, entryId: string) {
  await apiFetch(`/api/db/workspace/journal/${encodeURIComponent(entryId)}`, {
    method: 'DELETE',
  });
}

export async function createPersonalTodoDoc(_uid: string, todo: PersonalTodo) {
  await apiFetch('/api/db/workspace/todos', {
    method: 'POST',
    body: JSON.stringify(todo),
  });
}

export async function togglePersonalTodoDoc(_uid: string, todoId: string, done: boolean) {
  await apiFetch(`/api/db/workspace/todos/${encodeURIComponent(todoId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ done: Boolean(done) }),
  });
}

export async function deletePersonalTodoDoc(_uid: string, todoId: string) {
  await apiFetch(`/api/db/workspace/todos/${encodeURIComponent(todoId)}`, {
    method: 'DELETE',
  });
}

export async function createPlannerItemDoc(_uid: string, item: PlannerItem) {
  await apiFetch('/api/db/workspace/planner', {
    method: 'POST',
    body: JSON.stringify({
      ...item,
      date: validDateOrToday(item.date),
    }),
  });
}

export async function togglePlannerItemDoc(_uid: string, planId: string, done: boolean) {
  await apiFetch(`/api/db/workspace/planner/${encodeURIComponent(planId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ done: Boolean(done) }),
  });
}

export async function deletePlannerItemDoc(_uid: string, planId: string) {
  await apiFetch(`/api/db/workspace/planner/${encodeURIComponent(planId)}`, {
    method: 'DELETE',
  });
}

export async function loadLegalAgreementDoc(
  uid: string,
  versionId: string
): Promise<LegalAcceptanceRecord | null> {
  const res = await apiFetch<{ record?: LegalAcceptanceRecord | null }>(
    `/api/db/legal/${encodeURIComponent(versionId)}`
  );
  if (res.record) return res.record;

  // One-time best-effort pull of existing Firestore legal acceptance onto Laptop Disk
  const sentinelKey = `bl_fb_legal_migrated_v1_${uid}_${versionId}`;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem(sentinelKey) === '1') {
      return null;
    }
  } catch {
    // Ignore
  }

  try {
    const snap = await getDoc(doc(db, 'users', uid, 'legalAgreements', versionId));
    try {
      window.localStorage.setItem(sentinelKey, '1');
    } catch {
      // Ignore
    }
    if (!snap.exists()) return null;
    const raw = snap.data() as Record<string, unknown>;
    const legacyRecord: LegalAcceptanceRecord = {
      ownerId: String(raw.ownerId || uid),
      version: String(raw.version || versionId),
      agreementHash: String(raw.agreementHash || ''),
      termsAccepted: true,
      privacyAccepted: true,
      financialAndAntiBotAccepted: true,
      humanVerified: true,
      humanVerificationHash: String(raw.humanVerificationHash || ''),
      humanChallengeKind: raw.humanChallengeKind === 'math' ? 'math' : 'code',
      userAgentSummary: String(raw.userAgentSummary || ''),
      locale: String(raw.locale || 'en-US'),
      locked: true,
      acceptedAtIso: timestampToIso(raw.acceptedAt),
      source: 'laptop-server',
    };
    return await createImmutableLegalAgreementDoc(uid, legacyRecord);
  } catch {
    return null;
  }
}

export async function createImmutableLegalAgreementDoc(
  _uid: string,
  record: LegalAcceptanceRecord
): Promise<LegalAcceptanceRecord> {
  const res = await apiFetch<{ record: LegalAcceptanceRecord }>(
    `/api/db/legal/${encodeURIComponent(record.version)}`,
    {
      method: 'POST',
      body: JSON.stringify(record),
    }
  );
  return res.record;
}
