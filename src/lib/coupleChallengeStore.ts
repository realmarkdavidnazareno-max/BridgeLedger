import type { User } from 'firebase/auth';
import {
  collection,
  getDocs,
  limit,
  query,
  Timestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { apiFetch, getFirebaseBearerToken, subscribeDbTopic } from './laptopClient';
import type {
  CoupleChallenge,
  CoupleChallengeEntry,
  CoupleChallengeInvite,
  CoupleChallengePlanMode,
  CoupleNotification,
  Currency,
} from '../types';
import {
  computeChallengeTargetTotal,
  generateCoupleInviteCode,
  sanitizeInviteCode,
} from '../utils/couples365';
import {
  pickLaptopImportableCoupleChallenges,
  sanitizeCouplePhotoForFirestore,
} from '../utils/couples365Sync';
import { formatCurrency } from '../utils/finance';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (
    val &&
    typeof val === 'object' &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function sanitizeShortPhoto(raw?: string): string | undefined {
  return sanitizeCouplePhotoForFirestore(raw);
}

async function fireCouplePushBestEffort(
  user: User | null,
  payload: { recipientUid: string; title: string; body: string; challengeId: string }
): Promise<void> {
  if (!user) return;
  try {
    const token = await getFirebaseBearerToken();
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    await fetch('/api/push/notify-couple', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking
  }
}

export function subscribeCoupleChallenges(
  myUid: string,
  onData: (items: CoupleChallenge[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  if (!myUid) {
    onData([]);
    return () => {};
  }
  let cancelled = false;
  let inFlight = false;

  const refresh = async () => {
    if (cancelled || inFlight) return;
    inFlight = true;
    try {
      const res = await apiFetch<{ challenges?: CoupleChallenge[] }>('/api/db/couples/challenges');
      if (cancelled) return;
      const items = (Array.isArray(res.challenges) ? res.challenges : []).sort(
        (a, b) => b.updatedAtMs - a.updatedAtMs
      );
      onData(items);
    } catch (err) {
      if (!cancelled) onError?.(err);
    } finally {
      inFlight = false;
    }
  };

  void refresh();
  const unsub = subscribeDbTopic(['couples'], () => void refresh(), {
    onReconnect: () => void refresh(),
    fallbackPollMs: 12_000,
  });

  return () => {
    cancelled = true;
    unsub();
  };
}

export function subscribeCoupleEntries(
  challengeId: string,
  onData: (items: CoupleChallengeEntry[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  if (!challengeId) {
    onData([]);
    return () => {};
  }
  let cancelled = false;
  let inFlight = false;

  const refresh = async () => {
    if (cancelled || inFlight) return;
    inFlight = true;
    try {
      const res = await apiFetch<{ entries?: CoupleChallengeEntry[] }>(
        `/api/db/couples/challenges/${encodeURIComponent(challengeId)}/entries`
      );
      if (cancelled) return;
      const items = (Array.isArray(res.entries) ? res.entries : []).sort(
        (a, b) => a.dayNumber - b.dayNumber || b.updatedAtMs - a.updatedAtMs
      );
      onData(items);
    } catch (err) {
      if (!cancelled) onError?.(err);
    } finally {
      inFlight = false;
    }
  };

  void refresh();
  const unsub = subscribeDbTopic(['couples'], () => void refresh(), {
    onReconnect: () => void refresh(),
    fallbackPollMs: 12_000,
  });

  return () => {
    cancelled = true;
    unsub();
  };
}

export function subscribeCoupleNotifications(
  myUid: string,
  onData: (items: CoupleNotification[]) => void
): Unsubscribe {
  if (!myUid) {
    onData([]);
    return () => {};
  }
  let cancelled = false;
  let inFlight = false;

  const refresh = async () => {
    if (cancelled || inFlight) return;
    inFlight = true;
    try {
      const res = await apiFetch<{ notifications?: CoupleNotification[] }>(
        '/api/db/couples/notifications'
      );
      if (cancelled) return;
      const items = (Array.isArray(res.notifications) ? res.notifications : [])
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 40);
      onData(items);
    } catch {
      // Non-fatal polling fallback
    } finally {
      inFlight = false;
    }
  };

  void refresh();
  const unsub = subscribeDbTopic(['coupleNotifs'], () => void refresh(), {
    onReconnect: () => void refresh(),
    fallbackPollMs: 12_000,
  });

  return () => {
    cancelled = true;
    unsub();
  };
}

export async function createCoupleChallenge(params: {
  myUid: string;
  myName: string;
  myPhoto?: string;
  title: string;
  motto?: string;
  year: number;
  currency: Currency;
  planMode: CoupleChallengePlanMode;
  fixedDailyAmount?: number;
}): Promise<CoupleChallenge> {
  const inviteCode = generateCoupleInviteCode(6);
  const targetTotal = computeChallengeTargetTotal(
    params.year,
    params.planMode,
    params.fixedDailyAmount
  );
  const safeName = (params.myName || 'Partner 1').trim().slice(0, 80);
  const safePhoto = sanitizeShortPhoto(params.myPhoto);
  const safeTitle = (params.title || 'Our 365 Challenge').trim().slice(0, 80);
  const safeMotto = params.motto?.trim().slice(0, 160);
  const fixedAmt =
    params.planMode !== 'classic' && params.fixedDailyAmount && params.fixedDailyAmount > 0
      ? Math.round(params.fixedDailyAmount)
      : undefined;

  const res = await apiFetch<{ challenge: CoupleChallenge }>('/api/db/couples/challenges', {
    method: 'POST',
    body: JSON.stringify({
      partnerAName: safeName,
      partnerAPhoto: safePhoto,
      title: safeTitle,
      motto: safeMotto,
      year: params.year,
      currency: params.currency,
      planMode: params.planMode,
      fixedDailyAmount: fixedAmt,
      targetTotal,
      inviteCode,
    }),
  });
  return res.challenge;
}

export async function lookupCoupleInvite(rawCode: string): Promise<CoupleChallengeInvite | null> {
  const code = sanitizeInviteCode(rawCode);
  if (code.length < 6) return null;
  const res = await apiFetch<{ invite: CoupleChallengeInvite | null }>(
    `/api/db/couples/invites/${encodeURIComponent(code)}`
  );
  return res.invite || null;
}

export async function joinCoupleChallengeByInvite(params: {
  invite: CoupleChallengeInvite;
  myUid: string;
  myName: string;
  myPhoto?: string;
  authUser: User | null;
}): Promise<void> {
  const { invite, myUid, authUser } = params;
  if (invite.ownerId === myUid) {
    throw new Error('This is your own challenge invite code. Share it with your partner!');
  }
  const safeName = (params.myName || 'Partner 2').trim().slice(0, 80);
  const safePhoto = sanitizeShortPhoto(params.myPhoto);

  await apiFetch(`/api/db/couples/invites/${encodeURIComponent(invite.inviteCode)}/join`, {
    method: 'POST',
    body: JSON.stringify({
      partnerBName: safeName,
      partnerBPhoto: safePhoto,
    }),
  });

  const message = `${safeName} joined "${invite.title}"! Let's save together all 365 days!`;
  void fireCouplePushBestEffort(authUser, {
    recipientUid: invite.ownerId,
    title: 'Partner Joined Couples 365!',
    body: message,
    challengeId: invite.challengeId,
  });
}

export async function logCoupleDeposit(params: {
  challenge: CoupleChallenge;
  myUid: string;
  myName: string;
  dayNumber: number;
  dateIso: string;
  dateLabel: string;
  amount: number;
  note?: string;
  isUpdate?: boolean;
  authUser: User | null;
}): Promise<void> {
  const { challenge, myUid, dayNumber, dateIso, dateLabel, authUser } = params;
  const amount = Math.round(params.amount * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Enter a positive deposit amount.');
  }
  const safeName = (params.myName || 'Partner').trim().slice(0, 80);
  const safeNote = params.note?.trim().slice(0, 200);

  await apiFetch(`/api/db/couples/challenges/${encodeURIComponent(challenge.id)}/entries`, {
    method: 'POST',
    body: JSON.stringify({
      ownerName: safeName,
      dayNumber,
      dateIso,
      dateLabel: dateLabel.slice(0, 30),
      amount,
      currency: challenge.currency,
      note: safeNote,
    }),
  });

  const partnerUid = challenge.partnerIds.find((uid) => uid !== myUid) || null;
  if (partnerUid) {
    const amtText = formatCurrency(amount, challenge.currency);
    void fireCouplePushBestEffort(authUser, {
      recipientUid: partnerUid,
      title: `${safeName} saved ${amtText}!`,
      body: `Logged ${dateLabel} (Day ${dayNumber}) in "${challenge.title}"${safeNote ? ` · ${safeNote}` : ''}`,
      challengeId: challenge.id,
    });
  }
}

export async function deleteCoupleEntry(challengeId: string, entryId: string): Promise<void> {
  await apiFetch(
    `/api/db/couples/challenges/${encodeURIComponent(challengeId)}/entries/${encodeURIComponent(entryId)}`,
    { method: 'DELETE' }
  );
}

export async function sendCoupleNudge(params: {
  challenge: CoupleChallenge;
  myUid: string;
  myName: string;
  dayNumber?: number;
  dateLabel?: string;
  suggestedAmount?: number;
  customMessage?: string;
  authUser: User | null;
}): Promise<void> {
  const partnerUid = params.challenge.partnerIds.find((uid) => uid !== params.myUid);
  if (!partnerUid) {
    throw new Error('Wait for your partner to join before sending a nudge.');
  }
  const safeName = (params.myName || 'Partner').trim().slice(0, 80);
  const amtText =
    params.suggestedAmount && params.suggestedAmount > 0
      ? formatCurrency(params.suggestedAmount, params.challenge.currency)
      : '';
  const defaultMsg = params.dateLabel
    ? `${safeName} sent a sweet reminder for ${params.dateLabel}${amtText ? ` (${amtText})` : ''}!`
    : `${safeName} sent a love nudge for "${params.challenge.title}"!`;
  const message = (params.customMessage?.trim() || defaultMsg).slice(0, 240);

  await apiFetch(`/api/db/couples/challenges/${encodeURIComponent(params.challenge.id)}/nudge`, {
    method: 'POST',
    body: JSON.stringify({
      senderName: safeName,
      message,
      dayNumber: params.dayNumber,
      dateLabel: params.dateLabel,
    }),
  });

  void fireCouplePushBestEffort(params.authUser, {
    recipientUid: partnerUid,
    title: `Nudge from ${safeName}`,
    body: message,
    challengeId: params.challenge.id,
  });
}

export async function markCoupleNotificationRead(notifId: string): Promise<void> {
  if (!notifId) return;
  await apiFetch(`/api/db/couples/notifications/${encodeURIComponent(notifId)}/read`, {
    method: 'POST',
  });
}

export async function markAllCoupleNotificationsRead(notifs: CoupleNotification[]): Promise<void> {
  if (!notifs.some((n) => !n.read && n.id)) return;
  await apiFetch('/api/db/couples/notifications/read-all', { method: 'POST' });
}

export async function deleteCoupleChallenge(challenge: CoupleChallenge): Promise<void> {
  await apiFetch(`/api/db/couples/challenges/${encodeURIComponent(challenge.id)}`, {
    method: 'DELETE',
  });
}

// ---- Local Offline Fallback (for browser-only offline accounts) ----
const LOCAL_CHALLENGES_KEY = 'bl_couples365_challenges_v1';
const LOCAL_ENTRIES_KEY = 'bl_couples365_entries_v1';

export function loadLocalCoupleChallenges(uid: string): CoupleChallenge[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_CHALLENGES_KEY}_${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalCoupleChallenges(uid: string, items: CoupleChallenge[]): void {
  try {
    localStorage.setItem(`${LOCAL_CHALLENGES_KEY}_${uid}`, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalCoupleEntries(uid: string, challengeId: string): CoupleChallengeEntry[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_ENTRIES_KEY}_${uid}_${challengeId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalCoupleEntries(
  uid: string,
  challengeId: string,
  items: CoupleChallengeEntry[]
): void {
  try {
    localStorage.setItem(`${LOCAL_ENTRIES_KEY}_${uid}_${challengeId}`, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchLaptopCoupleChallengesWithEntries(): Promise<
  Array<{ challenge: CoupleChallenge; entries: CoupleChallengeEntry[] }>
> {
  try {
    const res = await apiFetch<{ challenges?: CoupleChallenge[] }>('/api/db/couples/challenges');
    const list = Array.isArray(res.challenges) ? res.challenges : [];
    if (list.length === 0) return [];
    return await Promise.all(
      list.map(async (challenge) => {
        try {
          const entryRes = await apiFetch<{ entries?: CoupleChallengeEntry[] }>(
            `/api/db/couples/challenges/${encodeURIComponent(challenge.id)}/entries`
          );
          return {
            challenge,
            entries: Array.isArray(entryRes.entries) ? entryRes.entries : [],
          };
        } catch {
          return { challenge, entries: [] };
        }
      })
    );
  } catch {
    return [];
  }
}

/**
 * Best-effort, one-time migration of existing Firestore & browser-cached Couples 365
 * challenges, entries, and notifications into the Laptop Disk Server.
 * Preserves shared partner links (`partnerBId`, `status: 'active'`) and entries from both partners.
 */
export async function syncLegacyCoupleChallengesToLaptop(params: {
  myUid: string;
  myName: string;
  myPhoto?: string;
  existingLaptop: CoupleChallenge[];
  force?: boolean;
}): Promise<{
  importedCount: number;
  entriesImported: number;
  fallbackChallenges: CoupleChallenge[];
  fallbackEntriesByChallenge: Record<string, CoupleChallengeEntry[]>;
}> {
  const { myUid, myName, myPhoto, existingLaptop, force } = params;
  const sentinelKey = `bl_fb_c365_to_laptop_v1_${myUid}`;
  let alreadySynced = false;
  if (!force && typeof window !== 'undefined') {
    try {
      alreadySynced = window.localStorage.getItem(sentinelKey) === '1';
    } catch {
      alreadySynced = false;
    }
  }

  const localChallenges = loadLocalCoupleChallenges(myUid);
  const localCandidates: Array<{ challenge: CoupleChallenge; entries: CoupleChallengeEntry[] }> =
    localChallenges.map((challenge) => ({
      challenge,
      entries: loadLocalCoupleEntries(myUid, challenge.id),
    }));

  const fallbackChallenges: CoupleChallenge[] = [];
  const fallbackEntriesByChallenge: Record<string, CoupleChallengeEntry[]> = {};
  for (const item of localCandidates) {
    if (!item.challenge?.id) continue;
    fallbackChallenges.push(item.challenge);
    fallbackEntriesByChallenge[item.challenge.id] = item.entries;
  }

  if (alreadySynced) {
    return {
      importedCount: 0,
      entriesImported: 0,
      fallbackChallenges,
      fallbackEntriesByChallenge,
    };
  }

  // Pull any existing Firestore Couples 365 challenges + notifications (best-effort)
  const firestoreCandidates: Array<{
    challenge: CoupleChallenge;
    entries: CoupleChallengeEntry[];
  }> = [];
  const firestoreNotifs: CoupleNotification[] = [];
  let firestoreSucceeded = false;

  try {
    const chSnap = await getDocs(
      query(collection(db, 'coupleChallenges'), where('partnerIds', 'array-contains', myUid), limit(30))
    );
    firestoreSucceeded = true;
    await Promise.all(
      chSnap.docs.map(async (d) => {
        const data = d.data();
        const ch: CoupleChallenge = {
          id: d.id,
          ownerId: String(data.ownerId || ''),
          partnerIds: Array.isArray(data.partnerIds) ? data.partnerIds.map(String) : [],
          partnerBId: data.partnerBId ? String(data.partnerBId) : undefined,
          partnerAName: String(data.partnerAName || 'Partner 1'),
          partnerBName: data.partnerBName ? String(data.partnerBName) : undefined,
          partnerAPhoto: data.partnerAPhoto ? String(data.partnerAPhoto) : undefined,
          partnerBPhoto: data.partnerBPhoto ? String(data.partnerBPhoto) : undefined,
          title: String(data.title || 'Our 365 Challenge'),
          motto: data.motto ? String(data.motto) : undefined,
          year: Number(data.year || new Date().getFullYear()),
          currency: data.currency === 'PHP' ? 'PHP' : 'NTD',
          planMode:
            data.planMode === 'fixed' || data.planMode === 'flexible' ? data.planMode : 'classic',
          fixedDailyAmount:
            typeof data.fixedDailyAmount === 'number' ? data.fixedDailyAmount : undefined,
          targetTotal: Number(data.targetTotal || 0),
          inviteCode: String(data.inviteCode || ''),
          status:
            data.status === 'active' || data.status === 'completed' ? data.status : 'waiting',
          lastDepositBy: data.lastDepositBy ? String(data.lastDepositBy) : undefined,
          lastDepositByName: data.lastDepositByName ? String(data.lastDepositByName) : undefined,
          lastDepositDay: typeof data.lastDepositDay === 'number' ? data.lastDepositDay : undefined,
          lastDepositAmount:
            typeof data.lastDepositAmount === 'number' ? data.lastDepositAmount : undefined,
          lastDepositDateLabel: data.lastDepositDateLabel
            ? String(data.lastDepositDateLabel)
            : undefined,
          lastDepositAtMs:
            typeof data.lastDepositAtMs === 'number' ? data.lastDepositAtMs : undefined,
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };

        let entries: CoupleChallengeEntry[] = [];
        try {
          const eSnap = await getDocs(collection(db, 'coupleChallenges', d.id, 'entries'));
          entries = eSnap.docs.map((ed) => {
            const edata = ed.data();
            return {
              id: ed.id,
              challengeId: d.id,
              ownerId: String(edata.ownerId || ''),
              ownerName: String(edata.ownerName || 'Partner'),
              dayNumber: Number(edata.dayNumber || 1),
              dateIso: String(edata.dateIso || ''),
              dateLabel: String(edata.dateLabel || ''),
              amount: Number(edata.amount || 0),
              currency: edata.currency === 'PHP' ? 'PHP' : 'NTD',
              note: edata.note ? String(edata.note) : undefined,
              createdAtMs: toMillis(edata.createdAt),
              updatedAtMs: toMillis(edata.updatedAt),
            };
          });
        } catch {
          // Ignore entry subcollection failure
        }

        firestoreCandidates.push({ challenge: ch, entries });
      })
    );

    const nSnap = await getDocs(
      query(collection(db, 'coupleNotifications'), where('recipientUid', '==', myUid), limit(60))
    ).catch(() => null);
    if (nSnap) {
      for (const nd of nSnap.docs) {
        const data = nd.data();
        firestoreNotifs.push({
          id: nd.id,
          recipientUid: String(data.recipientUid || myUid),
          senderUid: String(data.senderUid || ''),
          senderName: String(data.senderName || 'Partner'),
          challengeId: String(data.challengeId || ''),
          challengeTitle: String(data.challengeTitle || 'Couples 365'),
          type:
            data.type === 'nudge' || data.type === 'joined' ? data.type : 'deposit',
          dayNumber: typeof data.dayNumber === 'number' ? data.dayNumber : undefined,
          dateLabel: data.dateLabel ? String(data.dateLabel) : undefined,
          amount: typeof data.amount === 'number' ? data.amount : undefined,
          currency: data.currency === 'PHP' ? 'PHP' : 'NTD',
          message: String(data.message || ''),
          read: Boolean(data.read),
          createdAtMs: toMillis(data.createdAt),
        });
      }
    }
  } catch {
    // Non-fatal: Firestore quota/offline -> continue with local candidates
  }

  const allCandidates = [...firestoreCandidates, ...localCandidates];
  const toImport = pickLaptopImportableCoupleChallenges({
    myUid,
    myName,
    myPhoto,
    existingLaptop,
    candidates: allCandidates,
  });

  let importedCount = 0;
  let entriesImported = 0;

  if (toImport.length > 0 || firestoreNotifs.length > 0) {
    const res = await apiFetch<{
      ok: boolean;
      counts: {
        challengesImported: number;
        entriesImported: number;
        notificationsImported: number;
      };
    }>('/api/db/couples/import', {
      method: 'POST',
      body: JSON.stringify({
        challenges: toImport,
        notifications: firestoreNotifs,
      }),
    });
    importedCount = res.counts?.challengesImported ?? 0;
    entriesImported = res.counts?.entriesImported ?? 0;
  }

  if (firestoreSucceeded && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(sentinelKey, '1');
    } catch {
      // Ignore storage errors
    }
  }

  return {
    importedCount,
    entriesImported,
    fallbackChallenges,
    fallbackEntriesByChallenge,
  };
}

export async function fetchPartnerRecentCount(_myUid: string): Promise<number> {
  return 0;
}
