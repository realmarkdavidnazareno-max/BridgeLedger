import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AppState,
  BudgetLimits,
  GoalDeposit,
  JournalEntry,
  JournalMood,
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
import { isSafeAvatarUrl } from '../utils/security';
import { normalizeThemeId } from '../utils/themes';
import { db, handleFirestoreError, OperationType } from './firebase';

function sanitizeId(raw: string, prefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 120);
  if (cleaned.length > 0) return cleaned;
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function validDateOrToday(raw: string | undefined): string {
  if (raw && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(raw)) return raw;
  return new Date().toISOString().slice(0, 10);
}

function validMonthOrNow(raw: string | undefined): string {
  if (raw && /^[0-9]{4}-[0-9]{2}$/.test(raw)) return raw;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function clampNum(val: number | undefined, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function buildTxPayload(uid: string, tx: Transaction, includeCreatedAt: boolean) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: clampStr(tx.title || 'Untitled entry', 160) || 'Untitled entry',
    amount: clampNum(tx.amount, 0.01, 1_000_000_000, 1),
    currency: tx.currency === 'PHP' ? 'PHP' : 'NTD',
    type: tx.type === 'income' || tx.type === 'remittance' ? tx.type : 'expense',
    category: clampStr(tx.category || 'Other', 60) || 'Other',
    date: validDateOrToday(tx.date),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  if (tx.note && tx.note.trim()) payload.note = clampStr(tx.note, 500);
  if (typeof tx.convertedPhpAmount === 'number' && Number.isFinite(tx.convertedPhpAmount) && tx.convertedPhpAmount >= 0) {
    payload.convertedPhpAmount = clampNum(tx.convertedPhpAmount, 0, 1_000_000_000, 0);
  }
  if (typeof tx.lockedRate === 'number' && Number.isFinite(tx.lockedRate) && tx.lockedRate > 0) {
    payload.lockedRate = clampNum(tx.lockedRate, 0.0001, 100, 1.82);
  }
  return payload;
}

function buildTaskPayload(uid: string, task: TaskItem, includeCreatedAt: boolean) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: clampStr(task.title || 'Untitled bill', 160) || 'Untitled bill',
    dueDate: validDateOrToday(task.dueDate),
    currency: task.currency === 'PHP' ? 'PHP' : 'NTD',
    category: clampStr(task.category || 'Other', 60) || 'Other',
    priority: task.priority === 'high' || task.priority === 'low' ? task.priority : 'medium',
    completed: Boolean(task.completed),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  if (typeof task.amount === 'number' && Number.isFinite(task.amount) && task.amount >= 0) {
    payload.amount = clampNum(task.amount, 0, 1_000_000_000, 0);
  }
  if (typeof task.recurring === 'boolean') payload.recurring = task.recurring;
  if (task.note && task.note.trim()) payload.note = clampStr(task.note, 500);
  return payload;
}

function buildGoalPayload(uid: string, goal: SavingsGoal, includeCreatedAt: boolean) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: clampStr(goal.title || 'Untitled goal', 160) || 'Untitled goal',
    region: goal.region === 'TW' ? 'TW' : 'PH',
    currency: goal.currency === 'NTD' ? 'NTD' : 'PHP',
    targetAmount: clampNum(goal.targetAmount, 1, 1_000_000_000, 1),
    currentAmount: clampNum(goal.currentAmount, 0, 1_000_000_000, 0),
    targetDate: validDateOrToday(goal.targetDate),
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  if (goal.institution && goal.institution.trim()) payload.institution = clampStr(goal.institution, 120);
  if (goal.note && goal.note.trim()) payload.note = clampStr(goal.note, 500);
  return payload;
}

function buildDepositPayload(uid: string, dep: GoalDeposit) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    date: validDateOrToday(dep.date),
    amount: clampNum(dep.amount, 0.01, 1_000_000_000, 1),
    createdAt: serverTimestamp(),
  };
  if (dep.note && dep.note.trim()) payload.note = clampStr(dep.note, 300);
  return payload;
}

const VALID_MOODS: JournalMood[] = ['great', 'good', 'calm', 'stressed', 'grateful'];

function buildJournalPayload(uid: string, entry: JournalEntry, includeCreatedAt: boolean) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    date: validDateOrToday(entry.date),
    title: clampStr(entry.title || 'Untitled note', 140) || 'Untitled note',
    content: clampStr(entry.content || '', 4000),
    mood: VALID_MOODS.includes(entry.mood) ? entry.mood : 'good',
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  if (entry.gratitude && entry.gratitude.trim()) {
    payload.gratitude = clampStr(entry.gratitude, 600);
  }
  return payload;
}

function buildTodoPayload(uid: string, todo: PersonalTodo, includeCreatedAt: boolean) {
  const payload: Record<string, unknown> = {
    ownerId: uid,
    title: clampStr(todo.title || 'Untitled task', 180) || 'Untitled task',
    done: Boolean(todo.done),
    priority: todo.priority === 'high' || todo.priority === 'low' ? todo.priority : 'medium',
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  if (todo.dueDate && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(todo.dueDate)) {
    payload.dueDate = todo.dueDate;
  }
  if (todo.category && todo.category.trim()) {
    payload.category = clampStr(todo.category, 40);
  }
  return payload;
}

function buildPlannerPayload(uid: string, item: PlannerItem, includeCreatedAt: boolean) {
  const kind =
    item.kind === 'habit' || item.kind === 'goal' || item.kind === 'note' ? item.kind : 'plan';
  const payload: Record<string, unknown> = {
    ownerId: uid,
    date: validDateOrToday(item.date),
    title: clampStr(item.title || 'Untitled plan', 180) || 'Untitled plan',
    done: Boolean(item.done),
    kind,
    updatedAt: serverTimestamp(),
  };
  if (includeCreatedAt) payload.createdAt = serverTimestamp();
  if (item.startTime && item.startTime.trim()) {
    payload.startTime = clampStr(item.startTime, 5);
  }
  if (item.note && item.note.trim()) {
    payload.note = clampStr(item.note, 500);
  }
  return payload;
}

export interface LoadedWorkspace {
  state: AppState;
  profile: UserProfileData;
}

function buildDefaultUsername(user: User, preferred?: string): string {
  const seed = (preferred || user.email?.split('@')[0] || user.displayName || user.phoneNumber || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 30);
  if (seed.length >= 3) return seed;
  return `user_${user.uid.slice(0, 6).toLowerCase()}`;
}

/**
 * Ensures the signed-in user has a profile document in Firestore.
 * First-time accounts start completely fresh: zero balance, zero plans, zero goals.
 */
export async function ensureAndLoadUserWorkspace(
  user: User,
  preferredUsername?: string
): Promise<LoadedWorkspace> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  const empty = createEmptyAppState();

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const safeGooglePhoto = isSafeAvatarUrl(user.photoURL) ? user.photoURL : '';
      const defaultUsername = buildDefaultUsername(user, preferredUsername);
      const displayName = clampStr(
        user.displayName ?? (preferredUsername || user.email?.split('@')[0] || user.phoneNumber || 'Account'),
        120
      );
      const freshProfile = {
        ownerId: uid,
        email: clampStr(user.email ?? '', 254),
        displayName,
        username: defaultUsername,
        phoneNumber: clampStr(user.phoneNumber ?? '', 20),
        photoUrl: safeGooglePhoto,
        avatarPreset: 'sky',
        lockEnabled: false,
        biometricEnabled: false,
        theme: empty.theme,
        activeMonth: empty.activeMonth,
        targetRemittanceRate: DEFAULT_TARGET_REMITTANCE_RATE,
        ntdMonthlyBudget: 0,
        phpMonthlyBudget: 0,
        monthlyRemittanceTargetNtd: 0,
        openingPhpVaultBalance: 0,
        openingNtdBalance: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, freshProfile);
      return {
        state: empty,
        profile: {
          displayName,
          username: defaultUsername,
          email: freshProfile.email,
          phoneNumber: freshProfile.phoneNumber,
          photoUrl: safeGooglePhoto,
          avatarPreset: 'sky',
          lockEnabled: false,
          biometricEnabled: false,
        },
      };
    }

    const profileData = snap.data();

    // Load scoped subcollections in parallel (bounded for quota efficiency)
    const txPath = `users/${uid}/transactions`;
    const taskPath = `users/${uid}/tasks`;
    const goalPath = `users/${uid}/goals`;
    const journalPath = `users/${uid}/journal`;
    const todosPath = `users/${uid}/todos`;
    const plannerPath = `users/${uid}/planner`;

    const [txSnap, taskSnap, goalSnap, journalSnap, todosSnap, plannerSnap] = await Promise.all([
      getDocs(query(collection(db, txPath), where('ownerId', '==', uid), limit(300))),
      getDocs(query(collection(db, taskPath), where('ownerId', '==', uid), limit(200))),
      getDocs(query(collection(db, goalPath), where('ownerId', '==', uid), limit(100))),
      getDocs(query(collection(db, journalPath), where('ownerId', '==', uid), limit(200))).catch(() => null),
      getDocs(query(collection(db, todosPath), where('ownerId', '==', uid), limit(200))).catch(() => null),
      getDocs(query(collection(db, plannerPath), where('ownerId', '==', uid), limit(300))).catch(() => null),
    ]);

    const transactions: Transaction[] = txSnap.docs
      .map((d) => {
        const data = d.data();
        const tx: Transaction = {
          id: d.id,
          title: String(data.title ?? ''),
          amount: Number(data.amount ?? 0),
          currency: data.currency === 'PHP' ? 'PHP' : 'NTD',
          type:
            data.type === 'income' || data.type === 'remittance'
              ? data.type
              : 'expense',
          category: String(data.category ?? 'Other'),
          date: validDateOrToday(typeof data.date === 'string' ? data.date : undefined),
        };
        if (typeof data.note === 'string') tx.note = data.note;
        if (typeof data.convertedPhpAmount === 'number') tx.convertedPhpAmount = data.convertedPhpAmount;
        if (typeof data.lockedRate === 'number') tx.lockedRate = data.lockedRate;
        return tx;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const tasks: TaskItem[] = taskSnap.docs
      .map((d) => {
        const data = d.data();
        const task: TaskItem = {
          id: d.id,
          title: String(data.title ?? ''),
          dueDate: validDateOrToday(typeof data.dueDate === 'string' ? data.dueDate : undefined),
          currency: data.currency === 'PHP' ? 'PHP' : 'NTD',
          category: String(data.category ?? 'Other'),
          priority:
            data.priority === 'high' || data.priority === 'low'
              ? data.priority
              : 'medium',
          completed: Boolean(data.completed),
        };
        if (typeof data.amount === 'number') task.amount = data.amount;
        if (typeof data.recurring === 'boolean') task.recurring = data.recurring;
        if (typeof data.note === 'string') task.note = data.note;
        return task;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

    const goals: SavingsGoal[] = await Promise.all(
      goalSnap.docs.map(async (gDoc) => {
        const data = gDoc.data();
        const depPath = `users/${uid}/goals/${gDoc.id}/deposits`;
        const depSnap = await getDocs(
          query(collection(db, depPath), where('ownerId', '==', uid), limit(100))
        );
        const depositHistory: GoalDeposit[] = depSnap.docs
          .map((dd) => {
            const dData = dd.data();
            const entry: GoalDeposit = {
              id: dd.id,
              date: validDateOrToday(typeof dData.date === 'string' ? dData.date : undefined),
              amount: Number(dData.amount ?? 0),
            };
            if (typeof dData.note === 'string') entry.note = dData.note;
            return entry;
          })
          .sort((a, b) => b.date.localeCompare(a.date));

        const goal: SavingsGoal = {
          id: gDoc.id,
          title: String(data.title ?? ''),
          region: data.region === 'TW' ? 'TW' : 'PH',
          currency: data.currency === 'NTD' ? 'NTD' : 'PHP',
          targetAmount: Number(data.targetAmount ?? 1),
          currentAmount: Number(data.currentAmount ?? 0),
          targetDate: validDateOrToday(typeof data.targetDate === 'string' ? data.targetDate : undefined),
          depositHistory,
        };
        if (typeof data.institution === 'string') goal.institution = data.institution;
        if (typeof data.note === 'string') goal.note = data.note;
        return goal;
      })
    );

    const loadedProfile: UserProfileData = {
      displayName: String(profileData.displayName ?? user.displayName ?? 'Account'),
      username:
        typeof profileData.username === 'string' && profileData.username
          ? profileData.username
          : buildDefaultUsername(user),
      email: String(profileData.email ?? user.email ?? ''),
      phoneNumber: String(profileData.phoneNumber ?? user.phoneNumber ?? ''),
      photoUrl: isSafeAvatarUrl(profileData.photoUrl)
        ? profileData.photoUrl
        : isSafeAvatarUrl(user.photoURL)
          ? user.photoURL
          : '',
      avatarPreset: typeof profileData.avatarPreset === 'string' ? profileData.avatarPreset : 'sky',
      pinHash: typeof profileData.pinHash === 'string' ? profileData.pinHash : undefined,
      pinSalt: typeof profileData.pinSalt === 'string' ? profileData.pinSalt : undefined,
      lockEnabled: Boolean(profileData.lockEnabled),
      biometricEnabled: Boolean(profileData.biometricEnabled),
      biometricCredentialId:
        typeof profileData.biometricCredentialId === 'string'
          ? profileData.biometricCredentialId
          : undefined,
    };

    const journalEntries: JournalEntry[] = (journalSnap?.docs ?? [])
      .map((d) => {
        const data = d.data();
        const mood: JournalMood = VALID_MOODS.includes(data.mood as JournalMood)
          ? (data.mood as JournalMood)
          : 'good';
        const entry: JournalEntry = {
          id: d.id,
          date: validDateOrToday(typeof data.date === 'string' ? data.date : undefined),
          title: String(data.title ?? ''),
          content: String(data.content ?? ''),
          mood,
          updatedAt:
            typeof data.updatedAt?.toDate === 'function'
              ? data.updatedAt.toDate().toISOString()
              : new Date().toISOString(),
        };
        if (typeof data.gratitude === 'string') entry.gratitude = data.gratitude;
        return entry;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const personalTodos: PersonalTodo[] = (todosSnap?.docs ?? []).map((d) => {
      const data = d.data();
      const todo: PersonalTodo = {
        id: d.id,
        title: String(data.title ?? ''),
        done: Boolean(data.done),
        priority: data.priority === 'high' || data.priority === 'low' ? data.priority : 'medium',
        createdAt:
          typeof data.createdAt?.toDate === 'function'
            ? data.createdAt.toDate().toISOString()
            : new Date().toISOString(),
      };
      if (typeof data.dueDate === 'string') todo.dueDate = data.dueDate;
      if (typeof data.category === 'string') todo.category = data.category;
      return todo;
    });

    const plannerItems: PlannerItem[] = (plannerSnap?.docs ?? []).map((d) => {
      const data = d.data();
      const kind =
        data.kind === 'habit' || data.kind === 'goal' || data.kind === 'note' ? data.kind : 'plan';
      const item: PlannerItem = {
        id: d.id,
        date: validDateOrToday(typeof data.date === 'string' ? data.date : undefined),
        title: String(data.title ?? ''),
        done: Boolean(data.done),
        kind,
      };
      if (typeof data.startTime === 'string') item.startTime = data.startTime;
      if (typeof data.note === 'string') item.note = data.note;
      return item;
    });

    return {
      state: {
        version: 2,
        activeMonth: validMonthOrNow(
          typeof profileData.activeMonth === 'string' ? profileData.activeMonth : undefined
        ),
        theme: normalizeThemeId(profileData.theme),
        fx: empty.fx,
        budgets: {
          ntdMonthlyBudget: clampNum(profileData.ntdMonthlyBudget, 0, 100_000_000, 0),
          phpMonthlyBudget: clampNum(profileData.phpMonthlyBudget, 0, 100_000_000, 0),
          monthlyRemittanceTargetNtd: clampNum(profileData.monthlyRemittanceTargetNtd, 0, 100_000_000, 0),
          openingPhpVaultBalance: clampNum(profileData.openingPhpVaultBalance, 0, 1_000_000_000, 0),
          openingNtdBalance: clampNum(profileData.openingNtdBalance, 0, 1_000_000_000, 0),
        },
        transactions,
        tasks,
        goals,
        targetRemittanceRate: clampNum(
          profileData.targetRemittanceRate,
          0.5,
          10,
          DEFAULT_TARGET_REMITTANCE_RATE
        ),
        assistantName:
          typeof profileData.assistantName === 'string' &&
          profileData.assistantName.trim() &&
          profileData.assistantName.trim() !== 'BudgetLedger AI'
            ? profileData.assistantName.trim().slice(0, 24)
            : 'Devey',
        assistantAutoSpeak:
          typeof profileData.assistantAutoSpeak === 'boolean'
            ? profileData.assistantAutoSpeak
            : true,
        journalEntries,
        personalTodos,
        plannerItems,
      },
      profile: loadedProfile,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }
}

export async function updateUserPreferences(
  uid: string,
  patch: { theme?: ThemeId; activeMonth?: string }
) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserProfileDetails(
  uid: string,
  patch: {
    displayName: string;
    username: string;
    phoneNumber: string;
    photoUrl: string;
    avatarPreset: string;
  }
) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampStr(patch.displayName || 'Account', 120),
      username: clampStr(patch.username.toLowerCase().replace(/[^a-z0-9._-]/g, ''), 30),
      phoneNumber: clampStr(patch.phoneNumber, 20),
      photoUrl: isSafeAvatarUrl(patch.photoUrl) ? patch.photoUrl : '',
      avatarPreset: clampStr(patch.avatarPreset || 'sky', 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserSecuritySettings(
  uid: string,
  patch: {
    lockEnabled: boolean;
    pinHash?: string;
    pinSalt?: string;
    biometricEnabled: boolean;
    biometricCredentialId?: string;
  }
) {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = {
      lockEnabled: Boolean(patch.lockEnabled),
      pinHash: patch.pinHash ? clampStr(patch.pinHash, 128) : '',
      pinSalt: patch.pinSalt ? clampStr(patch.pinSalt, 64) : '',
      biometricEnabled: Boolean(patch.biometricEnabled),
      biometricCredentialId: patch.biometricCredentialId ? clampStr(patch.biometricCredentialId, 512) : '',
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserTargetRate(uid: string, targetRemittanceRate: number) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      targetRemittanceRate: clampNum(targetRemittanceRate, 0.5, 10, DEFAULT_TARGET_REMITTANCE_RATE),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateUserBudgets(uid: string, budgets: BudgetLimits) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ntdMonthlyBudget: clampNum(budgets.ntdMonthlyBudget, 0, 100_000_000, 0),
      phpMonthlyBudget: clampNum(budgets.phpMonthlyBudget, 0, 100_000_000, 0),
      monthlyRemittanceTargetNtd: clampNum(budgets.monthlyRemittanceTargetNtd, 0, 100_000_000, 0),
      openingPhpVaultBalance: clampNum(budgets.openingPhpVaultBalance, 0, 1_000_000_000, 0),
      openingNtdBalance: clampNum(budgets.openingNtdBalance, 0, 1_000_000_000, 0),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createTransactionDoc(uid: string, tx: Transaction) {
  const id = sanitizeId(tx.id, 'tx');
  const path = `users/${uid}/transactions/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'transactions', id), buildTxPayload(uid, tx, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTransactionDoc(uid: string, tx: Transaction) {
  const id = sanitizeId(tx.id, 'tx');
  const path = `users/${uid}/transactions/${id}`;
  try {
    const payload = buildTxPayload(uid, tx, false);
    delete payload.ownerId;
    await updateDoc(doc(db, 'users', uid, 'transactions', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransactionDoc(uid: string, txId: string) {
  const id = sanitizeId(txId, 'tx');
  const path = `users/${uid}/transactions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createTaskDoc(uid: string, task: TaskItem) {
  const id = sanitizeId(task.id, 'task');
  const path = `users/${uid}/tasks/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'tasks', id), buildTaskPayload(uid, task, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleTaskDoc(uid: string, taskId: string, completed: boolean) {
  const id = sanitizeId(taskId, 'task');
  const path = `users/${uid}/tasks/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', id), {
      completed,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTaskDoc(uid: string, taskId: string) {
  const id = sanitizeId(taskId, 'task');
  const path = `users/${uid}/tasks/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createGoalWithOptionalDeposit(uid: string, goal: SavingsGoal) {
  const goalId = sanitizeId(goal.id, 'goal');
  const path = `users/${uid}/goals/${goalId}`;
  try {
    const batch = writeBatch(db);
    const goalRef = doc(db, 'users', uid, 'goals', goalId);
    batch.set(goalRef, buildGoalPayload(uid, goal, true));

    const firstDep = goal.depositHistory?.[0];
    if (firstDep && firstDep.amount > 0) {
      const depId = sanitizeId(firstDep.id, 'dep');
      const depRef = doc(db, 'users', uid, 'goals', goalId, 'deposits', depId);
      batch.set(depRef, buildDepositPayload(uid, firstDep));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function addGoalDepositAtomic(
  uid: string,
  goalId: string,
  nextCurrentAmount: number,
  deposit: GoalDeposit
) {
  const gId = sanitizeId(goalId, 'goal');
  const dId = sanitizeId(deposit.id, 'dep');
  const path = `users/${uid}/goals/${gId}/deposits/${dId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'goals', gId), {
      currentAmount: clampNum(nextCurrentAmount, 0, 1_000_000_000, 0),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'goals', gId, 'deposits', dId), buildDepositPayload(uid, deposit));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteGoalDepositAtomic(
  uid: string,
  goalId: string,
  nextCurrentAmount: number,
  depositId: string
) {
  const gId = sanitizeId(goalId, 'goal');
  const dId = sanitizeId(depositId, 'dep');
  const path = `users/${uid}/goals/${gId}/deposits/${dId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'goals', gId), {
      currentAmount: clampNum(nextCurrentAmount, 0, 1_000_000_000, 0),
      updatedAt: serverTimestamp(),
    });
    batch.delete(doc(db, 'users', uid, 'goals', gId, 'deposits', dId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteGoalWithDeposits(uid: string, goalId: string, depositIds: string[]) {
  const gId = sanitizeId(goalId, 'goal');
  const path = `users/${uid}/goals/${gId}`;
  try {
    const batch = writeBatch(db);
    for (const rawId of depositIds) {
      batch.delete(doc(db, 'users', uid, 'goals', gId, 'deposits', sanitizeId(rawId, 'dep')));
    }
    batch.delete(doc(db, 'users', uid, 'goals', gId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importWorkspaceToFirestore(uid: string, state: AppState) {
  const path = `users/${uid}`;
  try {
    await updateUserBudgets(uid, state.budgets);
    await updateUserPreferences(uid, {
      theme: state.theme,
      activeMonth: validMonthOrNow(state.activeMonth),
    });
    if (typeof state.targetRemittanceRate === 'number') {
      await updateUserTargetRate(uid, state.targetRemittanceRate);
    }

    const batch = writeBatch(db);
    for (const tx of state.transactions.slice(0, 120)) {
      const id = sanitizeId(tx.id, 'tx');
      batch.set(doc(db, 'users', uid, 'transactions', id), buildTxPayload(uid, tx, true));
    }
    for (const task of state.tasks.slice(0, 100)) {
      const id = sanitizeId(task.id, 'task');
      batch.set(doc(db, 'users', uid, 'tasks', id), buildTaskPayload(uid, task, true));
    }
    for (const goal of state.goals.slice(0, 40)) {
      const gId = sanitizeId(goal.id, 'goal');
      batch.set(doc(db, 'users', uid, 'goals', gId), buildGoalPayload(uid, goal, true));
      for (const dep of (goal.depositHistory ?? []).slice(0, 25)) {
        const dId = sanitizeId(dep.id, 'dep');
        batch.set(doc(db, 'users', uid, 'goals', gId, 'deposits', dId), buildDepositPayload(uid, dep));
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserAssistantSettings(
  uid: string,
  patch: { assistantName: string; assistantAutoSpeak: boolean }
) {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      assistantName: clampStr(patch.assistantName || 'Devey', 24) || 'Devey',
      assistantAutoSpeak: Boolean(patch.assistantAutoSpeak),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveJournalEntryDoc(uid: string, entry: JournalEntry, isNew: boolean) {
  const id = sanitizeId(entry.id, 'jrn');
  const path = `users/${uid}/journal/${id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'users', uid, 'journal', id), buildJournalPayload(uid, entry, true));
    } else {
      const payload = buildJournalPayload(uid, entry, false);
      delete payload.ownerId;
      await updateDoc(doc(db, 'users', uid, 'journal', id), payload);
    }
  } catch (error) {
    handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteJournalEntryDoc(uid: string, entryId: string) {
  const id = sanitizeId(entryId, 'jrn');
  const path = `users/${uid}/journal/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'journal', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createPersonalTodoDoc(uid: string, todo: PersonalTodo) {
  const id = sanitizeId(todo.id, 'todo');
  const path = `users/${uid}/todos/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'todos', id), buildTodoPayload(uid, todo, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function togglePersonalTodoDoc(uid: string, todoId: string, done: boolean) {
  const id = sanitizeId(todoId, 'todo');
  const path = `users/${uid}/todos/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'todos', id), {
      done,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePersonalTodoDoc(uid: string, todoId: string) {
  const id = sanitizeId(todoId, 'todo');
  const path = `users/${uid}/todos/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'todos', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createPlannerItemDoc(uid: string, item: PlannerItem) {
  const id = sanitizeId(item.id, 'plan');
  const path = `users/${uid}/planner/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'planner', id), buildPlannerPayload(uid, item, true));
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function togglePlannerItemDoc(uid: string, planId: string, done: boolean) {
  const id = sanitizeId(planId, 'plan');
  const path = `users/${uid}/planner/${id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'planner', id), {
      done,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePlannerItemDoc(uid: string, planId: string) {
  const id = sanitizeId(planId, 'plan');
  const path = `users/${uid}/planner/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'planner', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
