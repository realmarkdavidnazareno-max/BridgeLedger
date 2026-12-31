import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellRing,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Flame,
  Heart,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import stickerPokeImg from '../assets/images/couple_nudge_poke_1798647464772.jpg';
import stickerCheerImg from '../assets/images/couple_save_cheer_1798647464655.jpg';
import stickerHugImg from '../assets/images/couple_miss_hug_1798647466636.jpg';
import type {
  CoupleChallenge,
  CoupleChallengeEntry,
  CoupleChallengeInvite,
  CoupleChallengePlanMode,
  CoupleNotification,
  Currency,
} from '../types';
import {
  buildChallengeDays,
  computeChallengeTargetTotal,
  computeCoupleChallengeStats,
  computeMonthUnlockStatuses,
  encodeCoupleStickerMessage,
  findNextUnlockedDay,
  formatShortRelativeTime,
  generateCoupleInviteCode,
  getChallengeAvailabilityState,
  getDaysUntilChallengeStart,
  getDaysUntilIsoDate,
  getLatestUnlockedMonthIndex,
  getRealTodayInfo,
  MONTH_LABELS_SHORT,
  parseCoupleStickerMessage,
  sanitizeInviteCode,
  type ChallengeDaySlot,
  type CoupleStickerId,
} from '../utils/couples365';
import { formatCurrency, ntdToPhp, phpToNtd } from '../utils/finance';
import {
  createCoupleChallenge,
  deleteCoupleChallenge,
  deleteCoupleEntry,
  fetchLaptopCoupleChallengesWithEntries,
  joinCoupleChallengeByInvite,
  loadLocalCoupleChallenges,
  loadLocalCoupleEntries,
  logCoupleDeposit,
  lookupCoupleInvite,
  markAllCoupleNotificationsRead,
  markCoupleNotificationRead,
  saveLocalCoupleChallenges,
  saveLocalCoupleEntries,
  sendCoupleNudge,
  subscribeCoupleChallenges,
  subscribeCoupleEntries,
  syncLegacyCoupleChallengesToLaptop,
} from '../lib/coupleChallengeStore';
import {
  formatCoupleFirestoreError,
  mergeUniqueCoupleChallenges,
} from '../utils/couples365Sync';
import { UserAvatar } from './UserAvatar';

interface Couples365ViewProps {
  uid: string;
  displayName: string;
  photoUrl?: string;
  avatarPreset?: string;
  exchangeRate: number;
  authUser: User | null;
  notifications: CoupleNotification[];
  onToast?: (msg: string, tone?: 'info' | 'error') => void;
}

type ChallengeViewTab = 'calendar' | 'activity' | 'invite';

interface CoupleStickerMeta {
  id: CoupleStickerId;
  label: string;
  shortLabel: string;
  img: string;
  defaultText: string;
  caption: string;
}

const COUPLE_STICKERS: CoupleStickerMeta[] = [
  {
    id: 'poke',
    label: 'Boop! Your turn',
    shortLabel: 'Poke',
    img: stickerPokeImg,
    defaultText: 'Boop! Your turn to save together today!',
    caption: 'sent a cute cheek poke!',
  },
  {
    id: 'cheer',
    label: 'Save Cheer!',
    shortLabel: 'Cheer',
    img: stickerCheerImg,
    defaultText: 'Go us! Let’s keep our saving streak strong!',
    caption: 'cheered you on!',
  },
  {
    id: 'hug',
    label: 'Sending Hug!',
    shortLabel: 'Hug',
    img: stickerHugImg,
    defaultText: 'Missing you! Sending a warm hug for our dream fund.',
    caption: 'sent you a warm hug!',
  },
];

const STICKER_BY_ID: Record<CoupleStickerId, CoupleStickerMeta> = {
  poke: COUPLE_STICKERS[0],
  cheer: COUPLE_STICKERS[1],
  hug: COUPLE_STICKERS[2],
};

const SWEET_NOTE_PRESETS = [
  'For our dream trip',
  'Skipped coffee today',
  'Saved together!',
  'Small step, big goal',
];

const NUDGE_PRESETS = [
  {
    label: 'Your turn!',
    sticker: 'poke' as CoupleStickerId,
    text: 'Hey love, your turn to drop today’s savings!',
  },
  {
    label: 'Keep our streak',
    sticker: 'cheer' as CoupleStickerId,
    text: 'Let’s keep our saving streak alive today!',
  },
  {
    label: 'Save together',
    sticker: 'hug' as CoupleStickerId,
    text: 'Missing you — let’s save a little for our future today.',
  },
];

const BURST_HEARTS = [
  { left: '22%', dx: '-28px', delay: '0ms', size: 'w-5 h-5' },
  { left: '34%', dx: '-14px', delay: '120ms', size: 'w-4 h-4' },
  { left: '50%', dx: '6px', delay: '60ms', size: 'w-6 h-6' },
  { left: '66%', dx: '18px', delay: '160ms', size: 'w-4 h-4' },
  { left: '78%', dx: '30px', delay: '220ms', size: 'w-5 h-5' },
  { left: '42%', dx: '-20px', delay: '280ms', size: 'w-3.5 h-3.5' },
  { left: '58%', dx: '22px', delay: '320ms', size: 'w-4 h-4' },
];

export const Couples365View: React.FC<Couples365ViewProps> = ({
  uid,
  displayName,
  photoUrl,
  avatarPreset,
  exchangeRate,
  authUser,
  notifications,
  onToast,
}) => {
  const isCloudSynced = Boolean(authUser && authUser.uid);
  const todayInfo = useMemo(() => getRealTodayInfo(), []);
  const currentYear = todayInfo.year;

  const [challenges, setChallenges] = useState<CoupleChallenge[]>([]);
  const [selectedChallengeId, setSelectedChallengeId] = useState<string | null>(null);
  const [entries, setEntries] = useState<CoupleChallengeEntry[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [syncingLegacy, setSyncingLegacy] = useState(false);
  const [fallbackEntriesMap, setFallbackEntriesMap] = useState<
    Record<string, CoupleChallengeEntry[]>
  >({});
  const recoveryRanForUidRef = useRef<string | null>(null);

  // Setup / Join modal or empty-state view
  const [setupMode, setSetupMode] = useState<'create' | 'join'>('create');
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [newTitle, setNewTitle] = useState('Our 365 Dream Fund');
  const [newMotto, setNewMotto] = useState('Every day saved together brings us closer.');
  const [newYear, setNewYear] = useState<number>(currentYear);
  const [newCurrency, setNewCurrency] = useState<Currency>('NTD');
  const [newPlanMode, setNewPlanMode] = useState<CoupleChallengePlanMode>('classic');
  const [newFixedAmt, setNewFixedAmt] = useState<string>('50');
  const [creating, setCreating] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);

  // Join flow
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [foundInvite, setFoundInvite] = useState<CoupleChallengeInvite | null>(null);
  const [joining, setJoining] = useState(false);

  // Active challenge view state
  const [subTab, setSubTab] = useState<ChallengeViewTab>('calendar');
  const [selectedMonth, setSelectedMonth] = useState<number>(0);
  const [monthModalOpen, setMonthModalOpen] = useState(false);
  const [activeDayModal, setActiveDayModal] = useState<ChallengeDaySlot | null>(null);
  const [depositAmountInput, setDepositAmountInput] = useState('');
  const [depositNoteInput, setDepositNoteInput] = useState('');
  const [savingDeposit, setSavingDeposit] = useState(false);

  // Animated Sticker Nudge modal + burst overlay
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [nudgeSticker, setNudgeSticker] = useState<CoupleStickerId>('poke');
  const [nudgeMessage, setNudgeMessage] = useState('');
  const [sendingNudge, setSendingNudge] = useState(false);
  const [burstOverlay, setBurstOverlay] = useState<{
    key: number;
    stickerId: CoupleStickerId;
    headline: string;
    subtitle?: string;
  } | null>(null);
  const burstTimerRef = useRef<number | null>(null);

  // Delete inline confirm
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const initializedMonthForRef = useRef<string | null>(null);
  const seenNotifIdsRef = useRef<Set<string> | null>(null);

  const triggerStickerBurst = useCallback(
    (stickerId: CoupleStickerId, headline: string, subtitle?: string) => {
      if (burstTimerRef.current) {
        window.clearTimeout(burstTimerRef.current);
      }
      setBurstOverlay({
        key: Date.now(),
        stickerId,
        headline,
        subtitle,
      });
      burstTimerRef.current = window.setTimeout(() => {
        setBurstOverlay(null);
        burstTimerRef.current = null;
      }, 2200);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (burstTimerRef.current) {
        window.clearTimeout(burstTimerRef.current);
      }
    };
  }, []);

  // Automatically replay burst when a brand-new unread sticker nudge arrives from partner
  useEffect(() => {
    if (seenNotifIdsRef.current === null) {
      seenNotifIdsRef.current = new Set(notifications.map((n) => n.id));
      return;
    }
    const seen = seenNotifIdsRef.current;
    for (const n of notifications) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (!n.read && n.senderUid !== uid && n.type === 'nudge') {
        const parsed = parseCoupleStickerMessage(n.message || '');
        const stickerId = parsed.stickerId || 'poke';
        const meta = STICKER_BY_ID[stickerId];
        triggerStickerBurst(
          stickerId,
          `${n.senderName} ${meta.caption}`,
          parsed.cleanText
        );
        break;
      }
    }
  }, [notifications, uid, triggerStickerBurst]);

  // Subscribe or load challenges (with automatic cache & legacy laptop/local recovery)
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    setCloudError(null);

    if (!isCloudSynced) {
      const local = loadLocalCoupleChallenges(uid);
      setChallenges(local);
      setSelectedChallengeId((prev) => prev || local[0]?.id || null);
      setLoadingList(false);
      return;
    }

    setLoadingList(true);
    const unsub = subscribeCoupleChallenges(
      uid,
      (items) => {
        if (cancelled) return;
        setCloudError(null);
        if (items.length > 0) {
          saveLocalCoupleChallenges(uid, items);
        }
        setChallenges(items);
        setSelectedChallengeId((prev) => {
          if (prev && items.some((c) => c.id === prev)) return prev;
          return items[0]?.id || null;
        });
        setLoadingList(false);

        if (recoveryRanForUidRef.current !== uid) {
          recoveryRanForUidRef.current = uid;
          void syncLegacyCoupleChallengesToLaptop({
            myUid: uid,
            myName: displayName?.trim() || 'You',
            myPhoto: photoUrl,
            existingLaptop: items,
          })
            .then((res) => {
              if (cancelled) return;
              if (Object.keys(res.fallbackEntriesByChallenge).length > 0) {
                setFallbackEntriesMap((prev) => ({
                  ...res.fallbackEntriesByChallenge,
                  ...prev,
                }));
              }
              if (res.importedCount > 0 || res.entriesImported > 0) {
                onToast?.(
                  res.importedCount > 0
                    ? `Imported ${res.importedCount} Couples 365 ${
                        res.importedCount === 1 ? 'challenge' : 'challenges'
                      } onto your Laptop Server!`
                    : `Synced ${res.entriesImported} previous Couples 365 deposits onto your Laptop Server!`
                );
              } else if (res.fallbackChallenges.length > 0) {
                const partnerFallback = res.fallbackChallenges.filter(
                  (c) => c.ownerId !== uid
                );
                if (partnerFallback.length > 0) {
                  setChallenges((prev) => mergeUniqueCoupleChallenges(prev, partnerFallback));
                }
              }
            })
            .catch(() => {
              // Non-fatal recovery check
            });
        }
      },
      (err) => {
        if (cancelled) return;
        const formatted = formatCoupleFirestoreError(err);
        setCloudError(formatted.userMessage);
        setLoadingList(false);

        const local = loadLocalCoupleChallenges(uid);
        void fetchLaptopCoupleChallengesWithEntries()
          .then((laptopItems) => {
            if (cancelled) return;
            const entryMap: Record<string, CoupleChallengeEntry[]> = {};
            const laptopChallenges: CoupleChallenge[] = [];
            for (const row of laptopItems) {
              laptopChallenges.push(row.challenge);
              entryMap[row.challenge.id] = row.entries;
            }
            if (Object.keys(entryMap).length > 0) {
              setFallbackEntriesMap((prev) => ({ ...entryMap, ...prev }));
            }
            const merged = mergeUniqueCoupleChallenges(local, laptopChallenges);
            if (merged.length > 0) {
              setChallenges(merged);
              setSelectedChallengeId((prev) => prev || merged[0]?.id || null);
            }
          })
          .catch(() => {
            if (cancelled) return;
            if (local.length > 0) {
              setChallenges(local);
              setSelectedChallengeId((prev) => prev || local[0]?.id || null);
            }
          });
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [uid, isCloudSynced, displayName, photoUrl, onToast]);

  const activeChallenge = useMemo(
    () => challenges.find((c) => c.id === selectedChallengeId) || challenges[0] || null,
    [challenges, selectedChallengeId]
  );

  // Subscribe or load entries for the active challenge
  useEffect(() => {
    if (!activeChallenge) {
      setEntries([]);
      return;
    }
    if (!isCloudSynced) {
      setEntries(loadLocalCoupleEntries(uid, activeChallenge.id));
      return;
    }
    if (fallbackEntriesMap[activeChallenge.id] && cloudError) {
      setEntries(fallbackEntriesMap[activeChallenge.id]);
      setLoadingEntries(false);
      return;
    }
    setLoadingEntries(true);
    const unsub = subscribeCoupleEntries(
      activeChallenge.id,
      (items) => {
        if (items.length > 0) {
          saveLocalCoupleEntries(uid, activeChallenge.id, items);
        }
        setEntries(items);
        setLoadingEntries(false);
      },
      () => {
        const cached =
          fallbackEntriesMap[activeChallenge.id] ?? loadLocalCoupleEntries(uid, activeChallenge.id);
        setEntries(cached);
        setLoadingEntries(false);
      }
    );
    return () => unsub();
  }, [activeChallenge?.id, isCloudSynced, uid, cloudError, fallbackEntriesMap]);

  const allDays = useMemo(() => {
    if (!activeChallenge) return [];
    return buildChallengeDays(
      activeChallenge.year,
      activeChallenge.planMode,
      activeChallenge.fixedDailyAmount
    );
  }, [activeChallenge]);

  const entriesByDay = useMemo(() => {
    const map = new Map<
      number,
      { mine?: CoupleChallengeEntry; partner?: CoupleChallengeEntry }
    >();
    for (const entry of entries) {
      const bucket = map.get(entry.dayNumber) || {};
      if (entry.ownerId === uid) bucket.mine = entry;
      else bucket.partner = entry;
      map.set(entry.dayNumber, bucket);
    }
    return map;
  }, [entries, uid]);

  const stats = useMemo(() => {
    if (!activeChallenge) return null;
    return computeCoupleChallengeStats(activeChallenge, entries, uid);
  }, [activeChallenge, entries, uid]);

  const completedDayNumbers = useMemo(
    () => stats?.completedDayNumbers || new Set<number>(),
    [stats]
  );

  // Accurate real-world date availability
  const challengeAvailability = activeChallenge
    ? getChallengeAvailabilityState(activeChallenge.year)
    : 'active';
  const isUpcomingChallenge = challengeAvailability === 'upcoming';
  const daysUntilChallengeStart = activeChallenge
    ? getDaysUntilChallengeStart(activeChallenge.year)
    : 0;

  // Sequential monthly locks: ONLY January (index 0) is open at start; Feb–Dec unlock once previous month is complete
  const monthUnlockStatuses = useMemo(
    () => computeMonthUnlockStatuses(allDays, completedDayNumbers),
    [allDays, completedDayNumbers]
  );

  const latestUnlockedMonthIndex = useMemo(
    () => getLatestUnlockedMonthIndex(monthUnlockStatuses),
    [monthUnlockStatuses]
  );

  const unlockedCount = useMemo(
    () => monthUnlockStatuses.filter((m) => m.unlocked).length,
    [monthUnlockStatuses]
  );

  const nextDayToLog = useMemo(
    () =>
      findNextUnlockedDay(
        allDays,
        completedDayNumbers,
        monthUnlockStatuses,
        todayInfo.dateIso
      ),
    [allDays, completedDayNumbers, monthUnlockStatuses, todayInfo.dateIso]
  );

  // Default selected month to highest unlocked chapter when switching challenges
  useEffect(() => {
    if (!activeChallenge) return;
    if (loadingEntries && isCloudSynced) return;
    if (initializedMonthForRef.current === activeChallenge.id) return;
    setSelectedMonth(latestUnlockedMonthIndex);
    initializedMonthForRef.current = activeChallenge.id;
  }, [activeChallenge?.id, latestUnlockedMonthIndex, loadingEntries, isCloudSynced]);

  const selectedMonthInfo = monthUnlockStatuses[selectedMonth] || monthUnlockStatuses[0];

  const monthDays = useMemo(
    () => allDays.filter((d) => d.monthIndex === selectedMonth),
    [allDays, selectedMonth]
  );

  const selectedMonthSavedTotal = useMemo(() => {
    let total = 0;
    for (const d of monthDays) {
      const b = entriesByDay.get(d.dayNumber);
      if (b?.mine) total += b.mine.amount;
      if (b?.partner) total += b.partner.amount;
    }
    return total;
  }, [monthDays, entriesByDay]);

  const myName = displayName?.trim() || 'You';
  const isOwner = activeChallenge ? activeChallenge.ownerId === uid : false;
  const partnerName = activeChallenge
    ? isOwner
      ? activeChallenge.partnerBName || 'Partner'
      : activeChallenge.partnerAName || 'Partner'
    : 'Partner';
  const partnerPhoto = activeChallenge
    ? isOwner
      ? activeChallenge.partnerBPhoto
      : activeChallenge.partnerAPhoto
    : undefined;
  const hasPartnerJoined = Boolean(
    activeChallenge && activeChallenge.partnerIds.length >= 2
  );

  const challengeNotifications = useMemo(() => {
    if (!activeChallenge) return notifications;
    return notifications.filter((n) => n.challengeId === activeChallenge.id);
  }, [notifications, activeChallenge]);

  const unreadChallengeNotifCount = useMemo(
    () => challengeNotifications.filter((n) => !n.read).length,
    [challengeNotifications]
  );

  const previewTargetTotal = useMemo(
    () =>
      computeChallengeTargetTotal(
        newYear,
        newPlanMode,
        newPlanMode === 'classic' ? undefined : Number(newFixedAmt) || 50
      ),
    [newYear, newPlanMode, newFixedAmt]
  );

  const openNudgeModal = (stickerId: CoupleStickerId = 'poke') => {
    setNudgeSticker(stickerId);
    const meta = STICKER_BY_ID[stickerId];
    setNudgeMessage(
      isUpcomingChallenge && activeChallenge
        ? `${meta.defaultText} (${activeChallenge.year} starts Jan 1 — ${daysUntilChallengeStart}d left!)`
        : nextDayToLog
          ? `${meta.defaultText} Ready for ${nextDayToLog.dateLabel}?`
          : meta.defaultText
    );
    setNudgeOpen(true);
  };

  const openDayLogger = (day: ChallengeDaySlot) => {
    const mStatus = monthUnlockStatuses[day.monthIndex];
    if (mStatus && !mStatus.unlocked) {
      setSelectedMonth(day.monthIndex);
      setMonthModalOpen(true);
      onToast?.(
        `Complete ${mStatus.prevMonthFull} first (${mStatus.remainingToUnlock} ${
          mStatus.remainingToUnlock === 1 ? 'day' : 'days'
        } left) to unlock ${mStatus.monthFull}.`
      );
      return;
    }

    // Strict real-world date check: block future dates (e.g., 2027 isn't here yet on Dec 30, 2026)
    if (day.dateIso > todayInfo.dateIso && activeChallenge) {
      const daysLeft = getDaysUntilIsoDate(day.dateIso);
      onToast?.(
        `Not available yet — opens ${day.dateLabel}, ${activeChallenge.year} (${
          daysLeft === 1 ? '1 day left' : `${daysLeft} days left`
        }).`
      );
      return;
    }

    setActiveDayModal(day);
    const existingMine = entriesByDay.get(day.dayNumber)?.mine;
    setDepositAmountInput(
      existingMine ? String(existingMine.amount) : String(day.suggestedAmount)
    );
    setDepositNoteInput(existingMine?.note || '');
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onToast?.(`Invite code ${code} copied!`);
    } catch {
      onToast?.(`Invite code: ${code}`);
    }
  };

  const handleShareInvite = async (challenge: CoupleChallenge) => {
    const text = `Join my Couples 365 Savings Challenge "${challenge.title}" (${challenge.year}, ${challenge.currency}) on BudgetLedger! Use invite code: ${challenge.inviteCode}`;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'Couples 365 Savings Challenge', text });
        return;
      }
      await navigator.clipboard.writeText(text);
      onToast?.('Invite message copied! Send it to your partner.');
    } catch {
      // Cancelled share or clipboard unavailable
    }
  };

  const handleCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) {
      setSetupError('Please give your challenge a name.');
      return;
    }
    const fixedAmt =
      newPlanMode === 'classic' ? undefined : Math.max(1, Number(newFixedAmt) || 50);

    setSetupError(null);
    setCreating(true);
    try {
      if (isCloudSynced) {
        const created = await createCoupleChallenge({
          myUid: uid,
          myName,
          myPhoto: photoUrl,
          title,
          motto: newMotto.trim() || undefined,
          year: newYear,
          currency: newCurrency,
          planMode: newPlanMode,
          fixedDailyAmount: fixedAmt,
        });
        initializedMonthForRef.current = null;
        setSelectedChallengeId(created.id);
        setSelectedMonth(0);
      } else {
        const now = Date.now();
        const created: CoupleChallenge = {
          id: `local_c365_${now.toString(36)}`,
          ownerId: uid,
          partnerIds: [uid],
          partnerAName: myName,
          partnerAPhoto: photoUrl,
          title,
          motto: newMotto.trim() || undefined,
          year: newYear,
          currency: newCurrency,
          planMode: newPlanMode,
          fixedDailyAmount: fixedAmt,
          targetTotal: computeChallengeTargetTotal(newYear, newPlanMode, fixedAmt),
          inviteCode: generateCoupleInviteCode(6),
          status: 'waiting',
          createdAtMs: now,
          updatedAtMs: now,
        };
        const next = [created, ...challenges];
        setChallenges(next);
        initializedMonthForRef.current = null;
        setSelectedChallengeId(created.id);
        setSelectedMonth(0);
        saveLocalCoupleChallenges(uid, next);
      }
      setShowSetupModal(false);
      const startCountdown = getDaysUntilChallengeStart(newYear);
      onToast?.(
        startCountdown > 0
          ? `${newYear} challenge ready! Opens Jan 1, ${newYear} (${startCountdown}d left).`
          : 'Couples 365 Challenge created! January is open.'
      );
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Could not create challenge.');
    } finally {
      setCreating(false);
    }
  };

  const handleLookupInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeInviteCode(inviteCodeInput);
    if (cleaned.length < 6) {
      setSetupError('Enter the 6-character invite code from your partner.');
      return;
    }
    if (!isCloudSynced) {
      setSetupError('Sign in with Google to join your partner across devices.');
      return;
    }
    setSetupError(null);
    setLookingUp(true);
    setFoundInvite(null);
    try {
      const invite = await lookupCoupleInvite(cleaned);
      if (!invite) {
        setSetupError('Invite code not found. Double-check the letters and numbers.');
      } else if (invite.ownerId === uid) {
        setSetupError('That is your own invite code. Share it with your partner to join.');
      } else if (invite.status !== 'open') {
        setSetupError('This invite code has already been claimed.');
      } else {
        setFoundInvite(invite);
      }
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Could not check invite code.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleJoinFoundInvite = async () => {
    if (!foundInvite || !isCloudSynced) return;
    setJoining(true);
    setSetupError(null);
    try {
      await joinCoupleChallengeByInvite({
        invite: foundInvite,
        myUid: uid,
        myName,
        myPhoto: photoUrl,
        authUser,
      });
      initializedMonthForRef.current = null;
      setSelectedChallengeId(foundInvite.challengeId);
      setFoundInvite(null);
      setInviteCodeInput('');
      setShowSetupModal(false);
      onToast?.(`Joined "${foundInvite.title}" with ${foundInvite.partnerAName}!`);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Could not join challenge.');
    } finally {
      setJoining(false);
    }
  };

  const handleSaveDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChallenge || !activeDayModal) return;
    if (activeDayModal.dateIso > todayInfo.dateIso) {
      const daysLeft = getDaysUntilIsoDate(activeDayModal.dateIso);
      onToast?.(
        `Opens ${activeDayModal.dateLabel}, ${activeChallenge.year} (${daysLeft}d left).`,
        'error'
      );
      return;
    }
    const amt = Number(depositAmountInput);
    if (!Number.isFinite(amt) || amt <= 0) {
      onToast?.('Enter a positive amount to save.', 'error');
      return;
    }
    const existingMine = entriesByDay.get(activeDayModal.dayNumber)?.mine;
    const monthIdxBefore = activeDayModal.monthIndex;
    const monthInfoBefore = monthUnlockStatuses[monthIdxBefore];
    const completesMonthNow =
      !existingMine &&
      monthInfoBefore &&
      !monthInfoBefore.completed &&
      monthInfoBefore.doneCount + 1 >= monthInfoBefore.totalDays;

    setSavingDeposit(true);
    try {
      if (isCloudSynced) {
        await logCoupleDeposit({
          challenge: activeChallenge,
          myUid: uid,
          myName,
          dayNumber: activeDayModal.dayNumber,
          dateIso: activeDayModal.dateIso,
          dateLabel: activeDayModal.dateLabel,
          amount: amt,
          note: depositNoteInput.trim() || undefined,
          isUpdate: Boolean(existingMine),
          authUser,
        });
      } else {
        const entryId = `${String(activeDayModal.dayNumber).padStart(3, '0')}_${uid}`;
        const now = Date.now();
        const nextEntry: CoupleChallengeEntry = {
          id: entryId,
          challengeId: activeChallenge.id,
          ownerId: uid,
          ownerName: myName,
          dayNumber: activeDayModal.dayNumber,
          dateIso: activeDayModal.dateIso,
          dateLabel: activeDayModal.dateLabel,
          amount: Math.round(amt * 100) / 100,
          currency: activeChallenge.currency,
          note: depositNoteInput.trim() || undefined,
          createdAtMs: existingMine?.createdAtMs || now,
          updatedAtMs: now,
        };
        const nextEntries = [
          nextEntry,
          ...entries.filter((item) => item.id !== entryId),
        ];
        setEntries(nextEntries);
        saveLocalCoupleEntries(uid, activeChallenge.id, nextEntries);
      }

      const amtText = formatCurrency(amt, activeChallenge.currency);
      triggerStickerBurst(
        'cheer',
        `Saved ${amtText}!`,
        completesMonthNow && monthIdxBefore < 11
          ? `${monthUnlockStatuses[monthIdxBefore + 1]?.monthFull} is now unlocked!`
          : hasPartnerJoined && isCloudSynced
            ? `${partnerName} was notified!`
            : `${activeDayModal.dateLabel} logged`
      );
      setActiveDayModal(null);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not save deposit.', 'error');
    } finally {
      setSavingDeposit(false);
    }
  };

  const handleRemoveMyDeposit = async () => {
    if (!activeChallenge || !activeDayModal) return;
    const existingMine = entriesByDay.get(activeDayModal.dayNumber)?.mine;
    if (!existingMine) return;
    setSavingDeposit(true);
    try {
      if (isCloudSynced) {
        await deleteCoupleEntry(activeChallenge.id, existingMine.id);
      } else {
        const next = entries.filter((e) => e.id !== existingMine.id);
        setEntries(next);
        saveLocalCoupleEntries(uid, activeChallenge.id, next);
      }
      onToast?.(`Removed entry for ${activeDayModal.dateLabel}.`);
      setActiveDayModal(null);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not remove entry.', 'error');
    } finally {
      setSavingDeposit(false);
    }
  };

  const handleSendNudge = async (
    customDay?: ChallengeDaySlot,
    messageOverride?: string,
    stickerOverride?: CoupleStickerId
  ) => {
    if (!activeChallenge || !hasPartnerJoined) return;
    const chosenSticker = stickerOverride ?? nudgeSticker;
    const stickerMeta = STICKER_BY_ID[chosenSticker];
    const rawText = (messageOverride ?? nudgeMessage).trim() || stickerMeta.defaultText;

    if (!isCloudSynced) {
      triggerStickerBurst(chosenSticker, `${stickerMeta.label}`, rawText);
      onToast?.('Sign in with Google to send live sticker nudges to your partner.', 'error');
      return;
    }

    setSendingNudge(true);
    try {
      const targetDay = customDay || nextDayToLog || allDays[0];
      const encoded = encodeCoupleStickerMessage(chosenSticker, rawText);
      await sendCoupleNudge({
        challenge: activeChallenge,
        myUid: uid,
        myName,
        dayNumber: targetDay?.dayNumber,
        dateLabel: targetDay?.dateLabel,
        suggestedAmount: targetDay?.suggestedAmount,
        customMessage: encoded,
        authUser,
      });
      setNudgeOpen(false);
      setNudgeMessage('');
      triggerStickerBurst(
        chosenSticker,
        `Sent to ${partnerName}!`,
        rawText
      );
      onToast?.(`${stickerMeta.shortLabel} sticker sent to ${partnerName}!`);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not send nudge.', 'error');
    } finally {
      setSendingNudge(false);
    }
  };

  const handleStickerTileClick = (sticker: CoupleStickerMeta) => {
    if (hasPartnerJoined) {
      openNudgeModal(sticker.id);
    } else {
      triggerStickerBurst(
        sticker.id,
        sticker.label,
        'Invite your partner to send stickers live!'
      );
    }
  };

  const handleDeleteActiveChallenge = async () => {
    if (!activeChallenge) return;
    try {
      if (isCloudSynced) {
        await deleteCoupleChallenge(activeChallenge);
      } else {
        const next = challenges.filter((c) => c.id !== activeChallenge.id);
        setChallenges(next);
        saveLocalCoupleChallenges(uid, next);
      }
      initializedMonthForRef.current = null;
      setConfirmDeleteId(null);
      setSelectedChallengeId(null);
      onToast?.('Challenge removed.');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not remove challenge.', 'error');
    }
  };

  const handleCheckLegacyRecovery = async () => {
    if (!isCloudSynced || syncingLegacy) return;
    setSyncingLegacy(true);
    try {
      const res = await syncLegacyCoupleChallengesToLaptop({
        myUid: uid,
        myName,
        myPhoto: photoUrl,
        existingLaptop: challenges,
        force: true,
      });
      if (Object.keys(res.fallbackEntriesByChallenge).length > 0) {
        setFallbackEntriesMap((prev) => ({
          ...res.fallbackEntriesByChallenge,
          ...prev,
        }));
      }
      if (res.importedCount > 0 || res.entriesImported > 0) {
        onToast?.(
          res.importedCount > 0
            ? `Restored ${res.importedCount} Couples 365 ${
                res.importedCount === 1 ? 'challenge' : 'challenges'
              } onto your Laptop Server!`
            : `Synced ${res.entriesImported} saved Couples 365 entries onto your Laptop Server!`
        );
      } else if (res.fallbackChallenges.length > 0) {
        setChallenges((prev) => mergeUniqueCoupleChallenges(prev, res.fallbackChallenges));
        onToast?.('Loaded existing cached Couples 365 challenges.');
      } else {
        onToast?.(
          'No older Couples 365 challenges were found in browser cache or Firebase legacy storage.'
        );
      }
    } catch (err) {
      onToast?.(
        err instanceof Error ? err.message : 'Could not check previous Couples 365 data.',
        'error'
      );
    } finally {
      setSyncingLegacy(false);
    }
  };

  const formatFxEquivalent = (amount: number, currency: Currency) => {
    if (!exchangeRate || exchangeRate <= 0) return '';
    return currency === 'NTD'
      ? `≈ ${formatCurrency(ntdToPhp(amount, exchangeRate), 'PHP')}`
      : `≈ ${formatCurrency(phpToNtd(amount, exchangeRate), 'NTD')}`;
  };

  // Compact SVG progress ring geometry
  const ringRadius = 29;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringProgressPct = stats ? Math.min(100, Math.max(0, stats.progressPct)) : 0;
  const ringDashOffset = ringCircumference * (1 - ringProgressPct / 100);

  const renderSetupForm = (compact?: boolean) => (
    <div className={compact ? 'space-y-3.5' : 'max-w-xl mx-auto space-y-4'}>
      <div
        role="tablist"
        aria-label="Create or join couple challenge"
        className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100/90 dark:bg-white/6 border border-slate-200/70 dark:border-white/10"
      >
        <button
          type="button"
          role="tab"
          aria-selected={setupMode === 'create'}
          onClick={() => {
            setSetupMode('create');
            setSetupError(null);
          }}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            setupMode === 'create'
              ? 'bg-gradient-to-r from-sky-500 to-rose-500 text-white shadow-sm'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Plus className="w-3.5 h-3.5" />
          Start New
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={setupMode === 'join'}
          onClick={() => {
            setSetupMode('join');
            setSetupError(null);
          }}
          className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            setupMode === 'join'
              ? 'bg-gradient-to-r from-rose-500 to-sky-500 text-white shadow-sm'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <UserPlus className="w-3.5 h-3.5" />
          Join with Code
        </button>
      </div>

      {setupError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
        >
          {setupError}
        </div>
      )}

      {setupMode === 'create' ? (
        <form onSubmit={handleCreateChallenge} className="space-y-3.5">
          <div className="space-y-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Challenge Name
              </label>
              <input
                type="text"
                maxLength={80}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Taiwan–PH Dream Trip 2027"
                className="w-full px-3 py-2 text-sm font-medium rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-400/60"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Couple Motto (optional)
              </label>
              <input
                type="text"
                maxLength={160}
                value={newMotto}
                onChange={(e) => setNewMotto(e.target.value)}
                placeholder="Little savings, big future together"
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-400/60"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Year
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {[currentYear, currentYear + 1].map((yr) => {
                  const daysLeft = getDaysUntilChallengeStart(yr);
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => setNewYear(yr)}
                      className={`py-1.5 px-1 rounded-xl border transition-all cursor-pointer text-center ${
                        newYear === yr
                          ? 'border-sky-400/70 bg-sky-500/15 text-sky-700 dark:text-sky-200 shadow-xs'
                          : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5'
                      }`}
                    >
                      <span className="block text-xs font-bold font-mono-num leading-tight">
                        {yr}
                      </span>
                      <span className="block text-[9px] font-semibold opacity-80 leading-tight mt-0.5">
                        {daysLeft > 0 ? `Starts in ${daysLeft}d` : 'Active now'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Currency
              </label>
              <div className="grid grid-cols-2 gap-1.5 h-[44px]">
                {(['NTD', 'PHP'] as Currency[]).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => setNewCurrency(cur)}
                    className={`rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      newCurrency === cur
                        ? 'border-rose-400/70 bg-rose-500/15 text-rose-700 dark:text-rose-200 shadow-xs'
                        : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-white/5'
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Daily Saving Plan
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'classic', title: '1 → 365', desc: 'Day # amount' },
                  { id: 'fixed', title: 'Fixed', desc: 'Same daily' },
                  { id: 'flexible', title: 'Flexible', desc: 'Any amount' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNewPlanMode(opt.id)}
                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                    newPlanMode === opt.id
                      ? 'border-rose-400/70 bg-gradient-to-br from-rose-500/14 to-sky-500/8 ring-1 ring-rose-400/35'
                      : 'border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <p className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight">
                    {opt.title}
                  </p>
                  <p className="text-[9.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">
                    {opt.desc}
                  </p>
                </button>
              ))}
            </div>

            {newPlanMode !== 'classic' && (
              <div className="pt-1 flex items-center gap-2">
                <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                  {newPlanMode === 'fixed' ? 'Amount per day:' : 'Daily goal:'}
                </span>
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  value={newFixedAmt}
                  onChange={(e) => setNewFixedAmt(e.target.value)}
                  className="w-24 px-2.5 py-1 text-sm font-mono-num rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-white"
                />
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  {newCurrency}
                </span>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-gradient-to-r from-sky-500/12 via-fuchsia-500/10 to-rose-500/12 border border-rose-300/35 dark:border-white/12 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div>
              <p className="text-[9.5px] font-bold uppercase tracking-widest text-rose-600 dark:text-rose-300">
                Full Year Goal ({newYear})
              </p>
              <p className="text-lg font-bold font-mono-num text-slate-900 dark:text-white">
                {formatCurrency(previewTargetTotal, newCurrency)}
              </p>
            </div>
            <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-300">
              {formatFxEquivalent(previewTargetTotal, newCurrency)}
            </span>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-rose-500 hover:brightness-110 text-white text-sm font-bold shadow-md flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60"
          >
            {creating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Heart className="w-4 h-4 fill-white/30" />
            )}
            <span>{creating ? 'Creating…' : 'Start Couples 365 Vault'}</span>
          </button>
        </form>
      ) : (
        <div className="space-y-3.5">
          <form onSubmit={handleLookupInvite} className="space-y-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                Partner Invite Code
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={12}
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(sanitizeInviteCode(e.target.value))}
                  placeholder="BL365X"
                  className="flex-1 px-3 py-2.5 text-center text-base font-bold font-mono-num tracking-[0.24em] uppercase rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-400/70"
                />
                <button
                  type="submit"
                  disabled={lookingUp}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-bold cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {lookingUp ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Find'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                Ask your partner to tap <strong>Start New</strong> first, then share their 6-character code from <strong>Partner &amp; Code</strong>.
              </p>
            </div>
          </form>

          {foundInvite && (
            <div className="rounded-xl border border-rose-400/40 bg-gradient-to-br from-rose-500/12 via-fuchsia-500/6 to-sky-500/12 p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-rose-500">
                    Challenge Found
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                    {foundInvite.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    By <strong>{foundInvite.partnerAName}</strong> · {foundInvite.year} ·{' '}
                    {formatCurrency(foundInvite.targetTotal, foundInvite.currency)}
                  </p>
                </div>
                <div className="w-9 h-9 rounded-xl bg-rose-500/15 flex items-center justify-center shrink-0">
                  <Heart className="w-4 h-4 text-rose-500 fill-rose-500/30" />
                </div>
              </div>

              <button
                type="button"
                disabled={joining}
                onClick={() => void handleJoinFoundInvite()}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-sky-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm"
              >
                {joining ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{joining ? 'Connecting…' : 'Join Partner Vault'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {!isCloudSynced && (
        <p className="text-[11px] text-amber-600 dark:text-amber-400 text-center">
          Offline account active. Sign in with Google to sync live and notify your partner across devices.
        </p>
      )}
    </div>
  );

  // Shared sticker burst overlay rendered via portal so it floats above everything
  const stickerBurstPortal =
    burstOverlay &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        key={burstOverlay.key}
        className="fixed inset-0 z-[80] pointer-events-none flex items-center justify-center p-4"
        role="status"
        aria-live="polite"
      >
        <div className="relative flex flex-col items-center">
          {/* Rising floating hearts */}
          <div className="absolute -inset-x-12 -top-8 bottom-0 overflow-visible pointer-events-none">
            {BURST_HEARTS.map((h, idx) => (
              <Heart
                key={idx}
                className={`bl-heart-rise absolute bottom-8 text-rose-500 fill-rose-400 drop-shadow-sm ${h.size}`}
                style={
                  {
                    left: h.left,
                    animationDelay: h.delay,
                    ['--heart-dx' as string]: h.dx,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          <div className="bl-sticker-burst flex flex-col items-center text-center bg-white/95 dark:bg-[#18162c]/95 backdrop-blur-md rounded-3xl px-6 py-4 border border-rose-300/60 dark:border-rose-400/35 shadow-2xl shadow-rose-500/25 max-w-[280px]">
            <img
              src={STICKER_BY_ID[burstOverlay.stickerId].img}
              alt={STICKER_BY_ID[burstOverlay.stickerId].label}
              className="w-28 h-28 sm:w-32 sm:h-32 object-cover rounded-2xl shadow-md ring-2 ring-rose-300/50"
            />
            <p className="mt-3 text-sm font-bold text-slate-900 dark:text-white leading-tight">
              {burstOverlay.headline}
            </p>
            {burstOverlay.subtitle && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-300 line-clamp-2">
                {burstOverlay.subtitle}
              </p>
            )}
          </div>
        </div>
      </div>,
      document.body
    );

  if (loadingList) {
    return (
      <div className="min-h-[60vh] lg:min-h-0 lg:rounded-3xl border-y lg:border border-rose-500/15 bg-gradient-to-br from-rose-500/5 via-transparent to-sky-500/5 p-10 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
        <div className="w-11 h-11 rounded-2xl bg-rose-500/12 flex items-center justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-rose-500" />
        </div>
        <p className="text-xs font-medium">Opening your Couples 365 Vault…</p>
      </div>
    );
  }

  // ===================== COMPACT FULL-SCREEN EMPTY STATE =====================
  if (!activeChallenge) {
    return (
      <>
        <div className="w-full lg:max-w-2xl lg:mx-auto min-h-[calc(100dvh-7.5rem)] lg:min-h-0">
          <div className="relative overflow-hidden rounded-none lg:rounded-[1.75rem] border-x-0 lg:border-x border-y border-rose-400/25 bg-gradient-to-br from-rose-50 via-white to-sky-50 dark:from-[#1f122b] dark:via-[#121830] dark:to-[#0c1a2e] shadow-none lg:shadow-xl p-4 sm:p-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 -right-20 w-56 h-56 rounded-full bg-rose-500/16 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-24 -left-20 w-56 h-56 rounded-full bg-sky-500/15 blur-3xl"
            />

            <div className="relative space-y-4">
              <div className="text-center space-y-2">
                <div className="flex items-center justify-center gap-2">
                  {COUPLE_STICKERS.map((st, idx) => (
                    <img
                      key={st.id}
                      src={st.img}
                      alt={st.label}
                      className="bl-sticker-float w-12 h-12 sm:w-14 sm:h-14 object-cover rounded-2xl shadow-md ring-2 ring-white dark:ring-white/15"
                      style={{ animationDelay: `${idx * 0.35}s` }}
                    />
                  ))}
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-rose-500 dark:text-rose-300">
                    Today: {todayInfo.label} · 12 Chapters
                  </p>
                  <h2 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
                    Couples 365 Vault
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md mx-auto mt-0.5 leading-relaxed">
                    <strong>January</strong> starts open; complete each month together to unlock the next. Send cute animated boy &amp; girl sticker nudges anytime!
                  </p>
                </div>
              </div>

              {cloudError && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold">Laptop server connection issue</p>
                    <p className="leading-relaxed">{cloudError}</p>
                  </div>
                </div>
              )}

              {renderSetupForm(false)}

              {isCloudSynced && (
                <div className="pt-1 flex items-center justify-center">
                  <button
                    type="button"
                    disabled={syncingLegacy}
                    onClick={() => void handleCheckLegacyRecovery()}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 hover:text-rose-500 dark:hover:text-rose-300 cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {syncingLegacy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {syncingLegacy
                        ? 'Checking older backups & Firebase…'
                        : 'Missing an older challenge? Import from device or old Firebase data'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        {stickerBurstPortal}
      </>
    );
  }

  const monthProgressPct =
    selectedMonthInfo && selectedMonthInfo.totalDays > 0
      ? Math.round((selectedMonthInfo.doneCount / selectedMonthInfo.totalDays) * 100)
      : 0;
  const prevMonthStatus =
    selectedMonthInfo && selectedMonthInfo.prevMonthIndex !== null
      ? monthUnlockStatuses[selectedMonthInfo.prevMonthIndex]
      : null;
  const prevMonthPct =
    prevMonthStatus && prevMonthStatus.totalDays > 0
      ? Math.round((prevMonthStatus.doneCount / prevMonthStatus.totalDays) * 100)
      : 0;

  return (
    <div className="w-full min-h-[calc(100dvh-7.5rem)] lg:min-h-0 flex flex-col lg:space-y-3">
      {cloudError && (
        <div
          role="alert"
          className="mx-3 mt-2 lg:mx-0 lg:mt-0 rounded-2xl border border-amber-500/40 bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <p className="leading-relaxed">{cloudError}</p>
        </div>
      )}
      {/* ===================== COMPACT FULL-SCREEN HERO CARD ===================== */}
      <section className="relative overflow-hidden rounded-none lg:rounded-[1.75rem] border-x-0 lg:border-x border-t-0 lg:border-t border-b border-rose-300/35 dark:border-white/12 bg-gradient-to-br from-rose-50 via-white to-sky-50 dark:from-[#20122c] dark:via-[#121a33] dark:to-[#0a1a2e] shadow-none lg:shadow-lg px-3 py-2.5 sm:px-4 sm:py-3">
        {/* Soft Ambient Aurora Orbs */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -left-14 w-52 h-52 rounded-full bg-sky-500/14 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-14 w-52 h-52 rounded-full bg-rose-500/16 blur-3xl"
        />

        <div className="relative space-y-2.5">
          {/* Row 1: Meta Chapter / Challenge Switcher + Real Date Pill + New/Join */}
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0">
              {challenges.length > 1 ? (
                challenges.map((ch) => {
                  const active = ch.id === activeChallenge.id;
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => {
                        initializedMonthForRef.current = null;
                        setSelectedChallengeId(ch.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold whitespace-nowrap transition-all cursor-pointer shrink-0 border ${
                        active
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-transparent shadow-xs'
                          : 'border-slate-200/80 dark:border-white/10 bg-white/60 dark:bg-white/5 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {ch.title} · {ch.year}
                    </button>
                  );
                })
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-[0.14em] text-rose-600 dark:text-rose-300 whitespace-nowrap">
                  <Sparkles className="w-3 h-3 shrink-0" />
                  Ch. {latestUnlockedMonthIndex + 1} · {monthUnlockStatuses[latestUnlockedMonthIndex]?.monthShort} · {activeChallenge.year}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border whitespace-nowrap ${
                  isUpcomingChallenge
                    ? 'border-amber-400/50 bg-amber-500/12 text-amber-700 dark:text-amber-300'
                    : 'border-emerald-400/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <Clock className="w-2.5 h-2.5 shrink-0" />
                {isUpcomingChallenge
                  ? `Starts Jan 1, ${activeChallenge.year} (${daysUntilChallengeStart}d)`
                  : `Today: ${todayInfo.label}`}
              </span>

              <button
                type="button"
                onClick={() => {
                  setSetupError(null);
                  setShowSetupModal(true);
                }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-rose-400/35 bg-rose-500/10 hover:bg-rose-500/20 text-[10px] font-bold text-rose-600 dark:text-rose-300 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Plus className="w-3 h-3" />
                New
              </button>
            </div>
          </div>

          {/* Row 2: Challenge Title + Couple Quote + Non-Overlapping Partner Capsule */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <h2 className="text-base sm:text-xl font-display font-bold tracking-tight text-slate-900 dark:text-white leading-snug break-words">
                {activeChallenge.title}
              </h2>
              <p className="text-[11px] sm:text-xs italic text-slate-600 dark:text-slate-300 mt-0.5 leading-snug break-words">
                “{activeChallenge.motto?.trim() || 'Every day saved together brings us closer.'}”
              </p>
            </div>

            {/* Clean side-by-side avatars with zero overlap */}
            <div className="flex items-center gap-1.5 shrink-0 px-2 py-1.5 rounded-2xl bg-white/85 dark:bg-white/8 border border-slate-200/80 dark:border-white/12 shadow-xs">
              <div className="ring-2 ring-sky-400 rounded-full shrink-0">
                <UserAvatar
                  photoUrl={photoUrl}
                  displayName={myName}
                  email=""
                  avatarPreset={avatarPreset}
                  size="xs"
                />
              </div>
              <Heart className="w-3 h-3 text-rose-500 fill-rose-500 shrink-0" />
              {hasPartnerJoined ? (
                <div className="ring-2 ring-rose-400 rounded-full shrink-0">
                  <UserAvatar
                    photoUrl={partnerPhoto}
                    displayName={partnerName}
                    email=""
                    size="xs"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleCopyInviteCode(activeChallenge.inviteCode)}
                  title="Copy invite code"
                  className="w-6 h-6 rounded-full border border-dashed border-rose-400 bg-rose-500/12 text-rose-500 flex items-center justify-center cursor-pointer shrink-0"
                >
                  <UserPlus className="w-3 h-3" />
                </button>
              )}
              <div className="hidden sm:block pl-0.5 min-w-0 leading-tight">
                <p className="text-[10.5px] font-bold text-slate-900 dark:text-white truncate max-w-[115px]">
                  You &amp; {hasPartnerJoined ? partnerName : 'Partner'}
                </p>
                <p className="text-[9.5px] font-medium text-emerald-600 dark:text-emerald-300">
                  {hasPartnerJoined ? 'Live alerts' : activeChallenge.inviteCode}
                </p>
              </div>
            </div>
          </div>

          {/* Row 3: Compact Ring + Balance + Split Bar */}
          {stats && (
            <div className="flex items-center gap-3 pt-0.5">
              {/* Small SVG Progress Ring */}
              <div className="relative w-16 h-16 sm:w-[70px] sm:h-[70px] shrink-0">
                <svg viewBox="0 0 72 72" className="w-full h-full -rotate-90">
                  <defs>
                    <linearGradient id="c365RingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#0ea5e9" />
                      <stop offset="50%" stopColor="#a855f7" />
                      <stop offset="100%" stopColor="#f43f5e" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="36"
                    cy="36"
                    r={ringRadius}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="6"
                    className="text-slate-200/80 dark:text-white/10"
                  />
                  <circle
                    cx="36"
                    cy="36"
                    r={ringRadius}
                    fill="none"
                    stroke="url(#c365RingGrad)"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringDashOffset}
                    className="transition-all duration-700 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-xs sm:text-sm font-bold font-mono-num text-slate-900 dark:text-white leading-none">
                    {ringProgressPct.toFixed(0)}%
                  </span>
                  <span className="text-[8.5px] font-semibold text-slate-500 dark:text-slate-400 mt-0.5 leading-none">
                    {stats.completedDayNumbers.size}/{stats.totalDays}d
                  </span>
                </div>
              </div>

              {/* Balance + dual bar */}
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Saved
                    </span>
                    <span className="text-lg sm:text-2xl font-bold font-mono-num tracking-tight text-slate-900 dark:text-white leading-tight">
                      {formatCurrency(stats.combinedSaved, activeChallenge.currency)}
                    </span>
                    <span className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400">
                      / {formatCurrency(activeChallenge.targetTotal, activeChallenge.currency)}
                    </span>
                  </div>
                  <span className="sm:hidden text-[10px] font-semibold text-emerald-600 dark:text-emerald-300">
                    {hasPartnerJoined ? `with ${partnerName}` : 'Waiting for partner'}
                  </span>
                </div>

                {/* Compact Dual-Color Bar */}
                <div className="h-2 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden flex">
                  <div
                    className="h-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-500"
                    style={{
                      width: `${stats.combinedSaved > 0 ? stats.mySharePct : 50}%`,
                    }}
                  />
                  <div
                    className="h-full bg-gradient-to-r from-rose-500 to-pink-400 transition-all duration-500"
                    style={{
                      width: `${stats.combinedSaved > 0 ? stats.partnerSharePct : 50}%`,
                    }}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
                  <span className="text-sky-600 dark:text-sky-300 font-mono-num truncate">
                    You {formatCurrency(stats.mySaved, activeChallenge.currency)}
                  </span>
                  <span className="text-rose-600 dark:text-rose-300 font-mono-num truncate">
                    {hasPartnerJoined ? partnerName : 'Partner'}{' '}
                    {formatCurrency(stats.partnerSaved, activeChallenge.currency)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Row 3: Slim 3-Stat Strip + Action Buttons */}
          {stats && (
            <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
              <div className="flex items-center gap-1.5 text-[10px] font-bold">
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/75 dark:bg-white/6 border border-slate-200/70 dark:border-white/10 text-amber-600 dark:text-amber-300 font-mono-num">
                  <Flame className="w-3 h-3" />
                  {stats.streakDays}d
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/75 dark:bg-white/6 border border-slate-200/70 dark:border-white/10 text-rose-600 dark:text-rose-300 font-mono-num">
                  <Heart className="w-3 h-3 fill-rose-500/30" />
                  {stats.bothSavedDays} both
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/75 dark:bg-white/6 border border-slate-200/70 dark:border-white/10 text-emerald-600 dark:text-emerald-300 font-mono-num">
                  <Unlock className="w-3 h-3" />
                  {unlockedCount}/12 mo
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {isUpcomingChallenge ? (
                  <button
                    type="button"
                    onClick={() =>
                      onToast?.(
                        `Not available yet — ${activeChallenge.year} challenge starts Jan 1, ${activeChallenge.year} (${daysUntilChallengeStart} ${
                          daysUntilChallengeStart === 1 ? 'day' : 'days'
                        } left).`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/50 text-amber-700 dark:text-amber-200 text-[11px] font-bold cursor-pointer"
                  >
                    <Clock className="w-3 h-3" />
                    Opens Jan 1 ({daysUntilChallengeStart}d)
                  </button>
                ) : nextDayToLog ? (
                  <button
                    type="button"
                    onClick={() => openDayLogger(nextDayToLog)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-sky-500 via-indigo-500 to-rose-500 hover:brightness-110 text-white text-[11px] font-bold shadow-sm cursor-pointer transition-all active:scale-[0.98]"
                  >
                    <Plus className="w-3 h-3" />
                    Log {nextDayToLog.dateLabel}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                    <CheckCircle2 className="w-3 h-3" />
                    Up to date
                  </span>
                )}

                {hasPartnerJoined ? (
                  <button
                    type="button"
                    onClick={() => openNudgeModal('poke')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-400/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-200 text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    <BellRing className="w-3 h-3" />
                    Nudge
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleCopyInviteCode(activeChallenge.inviteCode)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-rose-400/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-200 text-[11px] font-bold font-mono-num cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    {activeChallenge.inviteCode}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Row 4: Cute Animated Boy & Girl Couple Sticker Quick-Send Strip */}
          <div className="flex items-center gap-2 pt-1.5 border-t border-slate-200/60 dark:border-white/10">
            <div className="shrink-0 leading-tight pr-0.5">
              <p className="text-[9.5px] font-bold uppercase tracking-wider text-rose-500 dark:text-rose-300">
                Stickers
              </p>
              <p className="text-[9px] text-slate-500 dark:text-slate-400">
                {hasPartnerJoined ? 'Tap to send' : 'Tap to try'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto no-scrollbar py-0.5">
              {COUPLE_STICKERS.map((sticker, idx) => (
                <button
                  key={sticker.id}
                  type="button"
                  onClick={() => handleStickerTileClick(sticker)}
                  className="bl-sticker-poke group flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-xl bg-white/85 dark:bg-white/7 border border-rose-200/80 dark:border-white/12 hover:border-rose-400/70 shadow-xs cursor-pointer shrink-0 transition-colors"
                >
                  <img
                    src={sticker.img}
                    alt={sticker.label}
                    className="bl-sticker-float w-8 h-8 object-cover rounded-lg shadow-xs"
                    style={{ animationDelay: `${idx * 0.4}s` }}
                  />
                  <span className="text-[10.5px] font-bold text-slate-700 dark:text-slate-100 whitespace-nowrap">
                    {sticker.shortLabel}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ===================== MAIN WORKSPACE (FULL-BLEED ON PHONE & TABLET) ===================== */}
      <div className="flex-1 px-2.5 py-2.5 sm:px-3 sm:py-3 lg:px-0 lg:py-0 space-y-2.5 sm:space-y-3">
        {/* Sub-Tabs */}
        <div
          role="tablist"
          aria-label="Couples 365 sections"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100/90 dark:bg-white/6 border border-slate-200/70 dark:border-white/10"
        >
          {(
            [
              { id: 'calendar', label: '12 Months', icon: Calendar },
              {
                id: 'activity',
                label: 'Activity',
                icon: Bell,
                badge: unreadChallengeNotifCount,
              },
              { id: 'invite', label: 'Partner', icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(tab.id)}
                className={`relative flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-white dark:bg-[#1a223d] text-slate-900 dark:text-white shadow-xs ring-1 ring-slate-200/80 dark:ring-white/12'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-rose-500' : ''}`} />
                <span className="truncate">{tab.label}</span>
                {'badge' in tab && tab.badge > 0 && (
                  <span className="min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ===================== TAB 1: COMPACT 12-MONTH GRID ===================== */}
        {subTab === 'calendar' && (
          <div className="space-y-2.5">
            {isUpcomingChallenge && (
              <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 px-3 py-2 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
                <Clock className="w-4 h-4 shrink-0 text-amber-500" />
                <p className="leading-snug">
                  <strong>{activeChallenge.year} hasn’t started yet</strong> (today is{' '}
                  <strong>{todayInfo.label}</strong>). Logging unlocks automatically on{' '}
                  <strong>Jan 1, {activeChallenge.year}</strong> in{' '}
                  <strong>
                    {daysUntilChallengeStart}{' '}
                    {daysUntilChallengeStart === 1 ? 'day' : 'days'}
                  </strong>
                  . You can still send cute sticker nudges!
                </p>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 px-0.5">
              <p className="text-[11px] font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-rose-500" />
                Tap any month to open popup
              </p>
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                {isUpcomingChallenge
                  ? `Starts Jan 1, ${activeChallenge.year}`
                  : 'Finish month to unlock next'}
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {monthUnlockStatuses.map((m) => {
                const mPct = m.totalDays > 0 ? Math.round((m.doneCount / m.totalDays) * 100) : 0;
                const isSeqUnlocked = m.unlocked;
                const isFutureLocked =
                  isUpcomingChallenge ||
                  `${activeChallenge.year}-${String(m.monthIndex + 1).padStart(2, '0')}-01` >
                    todayInfo.dateIso;
                const isOpenNow = isSeqUnlocked && !isFutureLocked;

                return (
                  <button
                    key={m.monthIndex}
                    type="button"
                    onClick={() => {
                      setSelectedMonth(m.monthIndex);
                      setMonthModalOpen(true);
                    }}
                    className={`relative overflow-hidden rounded-2xl border p-2.5 text-left transition-all cursor-pointer active:scale-[0.97] ${
                      m.completed
                        ? 'border-emerald-400/60 bg-gradient-to-br from-emerald-500/14 via-white to-teal-500/10 dark:from-emerald-500/16 dark:via-[#141f35] dark:to-teal-500/10'
                        : isOpenNow
                          ? 'border-rose-400/60 bg-gradient-to-br from-rose-500/10 via-white to-sky-500/10 dark:from-rose-500/14 dark:via-[#161c36] dark:to-sky-500/12 shadow-xs'
                          : isSeqUnlocked && isFutureLocked
                            ? 'border-amber-400/45 bg-gradient-to-br from-amber-500/10 via-white to-orange-500/5 dark:from-amber-500/12 dark:via-[#15182e] dark:to-[#121629]'
                            : 'border-slate-200/80 dark:border-white/8 bg-slate-100/70 dark:bg-slate-900/50 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold font-mono-num text-slate-400 dark:text-slate-500">
                        {String(m.monthIndex + 1).padStart(2, '0')}
                      </span>
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center ${
                          m.completed
                            ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                            : isOpenNow
                              ? 'bg-rose-500/18 text-rose-600 dark:text-rose-300'
                              : isSeqUnlocked && isFutureLocked
                                ? 'bg-amber-500/18 text-amber-600 dark:text-amber-300'
                                : 'bg-slate-200/90 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {m.completed ? (
                          <Check className="w-3 h-3" />
                        ) : isOpenNow ? (
                          <Unlock className="w-2.5 h-2.5" />
                        ) : isSeqUnlocked && isFutureLocked ? (
                          <Clock className="w-2.5 h-2.5" />
                        ) : (
                          <Lock className="w-2.5 h-2.5" />
                        )}
                      </span>
                    </div>

                    <p className="text-sm font-bold text-slate-900 dark:text-white mt-1.5 leading-tight">
                      {m.monthShort}
                    </p>
                    <p className="text-[10px] font-mono-num text-slate-500 dark:text-slate-400 mt-0.5 leading-tight truncate">
                      {m.completed
                        ? 'Done!'
                        : isOpenNow
                          ? `${m.doneCount}/${m.totalDays} days`
                          : isSeqUnlocked && isFutureLocked
                            ? `In ${getDaysUntilIsoDate(
                                `${activeChallenge.year}-${String(m.monthIndex + 1).padStart(2, '0')}-01`
                              )}d`
                            : 'Locked'}
                    </p>

                    <div className="mt-2 h-1 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          m.completed
                            ? 'bg-emerald-500'
                            : 'bg-gradient-to-r from-sky-500 to-rose-500'
                        }`}
                        style={{ width: `${mPct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* ===================== TAB 2: ACTIVITY & STICKER FEED ===================== */}
        {subTab === 'activity' && (
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-[#111932]/80 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Deposits &amp; Sticker Nudges
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Real-time couple alerts and animated stickers
                </p>
              </div>
              {unreadChallengeNotifCount > 0 && isCloudSynced && (
                <button
                  type="button"
                  onClick={() => void markAllCoupleNotificationsRead(challengeNotifications)}
                  className="text-[11px] font-bold text-rose-500 hover:text-rose-400 cursor-pointer"
                >
                  Mark all read
                </button>
              )}
            </div>

            {challengeNotifications.length === 0 ? (
              <div className="py-8 text-center space-y-2">
                <img
                  src={stickerCheerImg}
                  alt="Save Cheer"
                  className="bl-sticker-float w-16 h-16 object-cover rounded-2xl mx-auto shadow-md"
                />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  No couple activity yet
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Send a cute sticker nudge or log a deposit to light up your shared feed!
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {challengeNotifications.map((n) => {
                  const isMine = n.senderUid === uid;
                  const parsed = parseCoupleStickerMessage(n.message || '');
                  const stickerMeta = parsed.stickerId
                    ? STICKER_BY_ID[parsed.stickerId]
                    : null;

                  return (
                    <div
                      key={n.id}
                      onClick={() => {
                        if (!n.read && isCloudSynced) {
                          void markCoupleNotificationRead(n.id);
                        }
                        if (stickerMeta) {
                          triggerStickerBurst(
                            stickerMeta.id,
                            `${n.senderName} ${stickerMeta.caption}`,
                            parsed.cleanText
                          );
                        }
                      }}
                      className={`rounded-xl border p-2.5 flex items-start gap-2.5 transition-colors cursor-pointer ${
                        !n.read
                          ? 'border-rose-400/45 bg-rose-500/8'
                          : 'border-slate-200/70 dark:border-white/8 bg-slate-50/60 dark:bg-white/[0.02]'
                      }`}
                    >
                      {stickerMeta ? (
                        <img
                          src={stickerMeta.img}
                          alt={stickerMeta.label}
                          className="w-11 h-11 rounded-xl object-cover shrink-0 ring-1 ring-rose-300/60 shadow-xs"
                        />
                      ) : (
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            n.type === 'deposit'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : n.type === 'nudge'
                                ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                                : 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                          }`}
                        >
                          {n.type === 'deposit' ? (
                            <Heart className="w-4 h-4 fill-emerald-500/30" />
                          ) : n.type === 'nudge' ? (
                            <BellRing className="w-4 h-4" />
                          ) : (
                            <Users className="w-4 h-4" />
                          )}
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {isMine ? 'You' : n.senderName}
                            {n.dateLabel ? ` · ${n.dateLabel}` : ''}
                            {stickerMeta ? ` · ${stickerMeta.shortLabel}` : ''}
                          </p>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {formatShortRelativeTime(n.createdAtMs)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                          {parsed.cleanText}
                        </p>
                        {stickerMeta && (
                          <p className="text-[9.5px] font-semibold text-rose-500 dark:text-rose-300 mt-0.5">
                            Tap to replay sticker animation
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===================== TAB 3: PARTNER & INVITE CODE ===================== */}
        {subTab === 'invite' && (
          <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-[#111932]/80 p-3.5 sm:p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Couple Connection
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Link both phones for real-time deposits &amp; sticker nudges
                </p>
              </div>
              <Link2 className="w-4 h-4 text-rose-500" />
            </div>

            <div className="rounded-2xl border border-rose-400/35 bg-gradient-to-br from-rose-500/10 via-fuchsia-500/5 to-sky-500/10 p-4 text-center space-y-2.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-rose-600 dark:text-rose-300">
                Your Unique Invite Code
              </p>
              <p className="text-2xl sm:text-3xl font-bold font-mono-num tracking-[0.28em] text-slate-900 dark:text-white">
                {activeChallenge.inviteCode}
              </p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCopyInviteCode(activeChallenge.inviteCode)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-bold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy Code
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareInvite(activeChallenge)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-400/40 bg-rose-500/12 text-rose-700 dark:text-rose-200 text-xs font-bold cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  Share
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {hasPartnerJoined
                  ? `Connected with ${partnerName}`
                  : 'Waiting for partner to enter your code'}
              </p>
              {confirmDeleteId === activeChallenge.id ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteActiveChallenge()}
                    className="px-2.5 py-1 rounded-lg bg-rose-500 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(activeChallenge.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ===================== PORTALED MONTH POPUP MODAL (z-[60]) ===================== */}
      {monthModalOpen &&
        selectedMonthInfo &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
            onClick={() => setMonthModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`${selectedMonthInfo.monthFull} ${activeChallenge.year}`}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto rounded-3xl border border-rose-300/35 dark:border-white/15 bg-white dark:bg-[#121830] shadow-2xl p-4 sm:p-5 space-y-3.5"
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-rose-500 dark:text-rose-300">
                      Chapter {selectedMonthInfo.monthIndex + 1} of 12
                    </span>
                    {selectedMonthInfo.unlocked ? (
                      isUpcomingChallenge ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[9.5px] font-bold">
                          <Clock className="w-2.5 h-2.5" />
                          Starts Jan 1, {activeChallenge.year} ({daysUntilChallengeStart}d)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-bold">
                          <Unlock className="w-2.5 h-2.5" />
                          Unlocked
                        </span>
                      )
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 dark:bg-white/10 text-slate-600 dark:text-slate-300 text-[9.5px] font-bold">
                        <Lock className="w-2.5 h-2.5" />
                        Locked
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedMonthInfo.monthFull} {activeChallenge.year}
                  </h3>
                  <p className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                    {selectedMonthInfo.doneCount}/{selectedMonthInfo.totalDays} days · Saved{' '}
                    {formatCurrency(selectedMonthSavedTotal, activeChallenge.currency)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setMonthModalOpen(false)}
                  className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 dark:text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Month Progress */}
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    selectedMonthInfo.completed
                      ? 'bg-emerald-500'
                      : 'bg-gradient-to-r from-sky-500 to-rose-500'
                  }`}
                  style={{ width: `${monthProgressPct}%` }}
                />
              </div>

              {/* Locked vs Unlocked Content */}
              {!selectedMonthInfo.unlocked ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-white/[0.03] p-5 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-slate-200/80 dark:bg-white/10 text-slate-500 dark:text-slate-300 flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                      {selectedMonthInfo.monthFull} is Locked
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                      Finish every day of <strong>{selectedMonthInfo.prevMonthFull}</strong> (
                      {selectedMonthInfo.remainingToUnlock}{' '}
                      {selectedMonthInfo.remainingToUnlock === 1 ? 'day' : 'days'} left,{' '}
                      {prevMonthPct}% done) to unlock {selectedMonthInfo.monthFull}.
                    </p>
                  </div>
                  {selectedMonthInfo.prevMonthIndex !== null && (
                    <button
                      type="button"
                      onClick={() => setSelectedMonth(selectedMonthInfo.prevMonthIndex!)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-sky-500 to-rose-500 text-white text-xs font-bold cursor-pointer"
                    >
                      Go to {selectedMonthInfo.prevMonthFull}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-5 sm:grid-cols-7 gap-1.5 sm:gap-2">
                  {monthDays.map((day) => {
                    const b = entriesByDay.get(day.dayNumber);
                    const mineDone = Boolean(b?.mine);
                    const partnerDone = Boolean(b?.partner);
                    const bothDone = mineDone && partnerDone;
                    const isFutureDate = day.dateIso > todayInfo.dateIso;

                    return (
                      <button
                        key={day.dayNumber}
                        type="button"
                        onClick={() => openDayLogger(day)}
                        className={`relative rounded-xl border p-1.5 sm:p-2 text-center transition-all cursor-pointer active:scale-95 ${
                          bothDone
                            ? 'border-fuchsia-400/70 bg-gradient-to-br from-sky-500/18 via-fuchsia-500/14 to-rose-500/18'
                            : mineDone
                              ? 'border-sky-400/70 bg-sky-500/14'
                              : partnerDone
                                ? 'border-rose-400/70 bg-rose-500/14'
                                : isFutureDate
                                  ? 'border-amber-300/40 bg-amber-500/[0.06] opacity-75 hover:opacity-100'
                                  : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] hover:border-rose-400/60'
                        }`}
                      >
                        <p className="text-[11px] font-bold text-slate-900 dark:text-white leading-tight">
                          {day.dayOfMonth}
                        </p>
                        <p className="text-[9px] font-mono-num text-slate-500 dark:text-slate-400 leading-tight mt-0.5 truncate">
                          {activeChallenge.currency === 'NTD' ? 'NT$' : '₱'}
                          {day.suggestedAmount}
                        </p>
                        <div className="flex items-center justify-center gap-1 mt-1 h-2.5">
                          {isFutureDate && !mineDone && !partnerDone ? (
                            <Clock className="w-2.5 h-2.5 text-amber-500" />
                          ) : (
                            <>
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  mineDone
                                    ? 'bg-sky-500'
                                    : 'bg-slate-200 dark:bg-white/15'
                                }`}
                              />
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  partnerDone
                                    ? 'bg-rose-500'
                                    : 'bg-slate-200 dark:bg-white/15'
                                }`}
                              />
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Quick Month Switch Footer */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/10">
                <button
                  type="button"
                  disabled={selectedMonth === 0}
                  onClick={() => setSelectedMonth((m) => Math.max(0, m - 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                >
                  ← Prev
                </button>
                <span className="text-[10px] font-semibold text-slate-400">
                  {MONTH_LABELS_SHORT[selectedMonth]} {activeChallenge.year}
                </span>
                <button
                  type="button"
                  disabled={selectedMonth === 11}
                  onClick={() => setSelectedMonth((m) => Math.min(11, m + 1))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-600 dark:text-slate-300 disabled:opacity-40 cursor-pointer"
                >
                  Next →
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* ===================== PORTALED DEPOSIT MODAL (z-[70]) ===================== */}
      {activeDayModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3"
            onClick={() => setActiveDayModal(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl border border-rose-300/35 dark:border-white/15 bg-white dark:bg-[#141b33] shadow-2xl p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-rose-500">
                    Day {activeDayModal.dayNumber} of {stats?.totalDays || 365}
                  </p>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    {activeDayModal.dateLabel}, {activeChallenge.year}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveDayModal(null)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleSaveDeposit} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Your Amount ({activeChallenge.currency})
                  </label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={depositAmountInput}
                    onChange={(e) => setDepositAmountInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-lg font-bold font-mono-num rounded-2xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-400/70"
                    autoFocus
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[activeDayModal.suggestedAmount, 50, 100, 500].map((val, idx) => (
                      <button
                        key={`${val}-${idx}`}
                        type="button"
                        onClick={() => setDepositAmountInput(String(val))}
                        className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/8 hover:bg-rose-500/15 text-[11px] font-bold font-mono-num text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        {formatCurrency(val, activeChallenge.currency)}
                        {idx === 0 ? ' · day' : ''}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Sweet Note (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={140}
                    value={depositNoteInput}
                    onChange={(e) => setDepositNoteInput(e.target.value)}
                    placeholder="e.g., Skipped milk tea today for us!"
                    className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-400/60"
                  />
                  <div className="flex flex-wrap gap-1 mt-1.5">
                    {SWEET_NOTE_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDepositNoteInput(preset)}
                        className="px-2 py-0.5 rounded-md bg-rose-500/8 text-[10px] font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingDeposit}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-rose-500 hover:brightness-110 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
                >
                  {savingDeposit ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Bell className="w-4 h-4" />
                  )}
                  <span>
                    {entriesByDay.get(activeDayModal.dayNumber)?.mine
                      ? 'Update & Notify Partner'
                      : 'Save & Notify Partner'}
                  </span>
                </button>

                <div className="flex items-center justify-between gap-2 pt-1">
                  {hasPartnerJoined ? (
                    <button
                      type="button"
                      onClick={() => {
                        const target = activeDayModal;
                        setActiveDayModal(null);
                        void handleSendNudge(
                          target,
                          `Hey love! Ready to log ${target.dateLabel}?`,
                          'poke'
                        );
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      Poke {partnerName}
                    </button>
                  ) : (
                    <span />
                  )}

                  {entriesByDay.get(activeDayModal.dayNumber)?.mine && (
                    <button
                      type="button"
                      disabled={savingDeposit}
                      onClick={() => void handleRemoveMyDeposit()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Remove
                    </button>
                  )}
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* ===================== PORTALED ANIMATED STICKER NUDGE MODAL (z-[70]) ===================== */}
      {nudgeOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3"
            onClick={() => setNudgeOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Send sticker nudge to ${partnerName}`}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl border border-rose-300/40 dark:border-white/15 bg-white dark:bg-[#141b33] shadow-2xl p-4 sm:p-5 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Heart className="w-4 h-4 text-rose-500 fill-rose-500/30" />
                    Nudge {partnerName}
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Pick a cute animated couple sticker to send live!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setNudgeOpen(false)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 3 Animated Boy & Girl Sticker Picker Cards */}
              <div className="grid grid-cols-3 gap-2">
                {COUPLE_STICKERS.map((sticker, idx) => {
                  const selected = nudgeSticker === sticker.id;
                  return (
                    <button
                      key={sticker.id}
                      type="button"
                      onClick={() => {
                        setNudgeSticker(sticker.id);
                        setNudgeMessage(sticker.defaultText);
                      }}
                      className={`bl-sticker-poke rounded-2xl border p-1.5 text-center transition-all cursor-pointer ${
                        selected
                          ? 'border-rose-500 bg-rose-500/12 ring-2 ring-rose-400/40 shadow-sm'
                          : 'border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] hover:border-rose-300'
                      }`}
                    >
                      <img
                        src={sticker.img}
                        alt={sticker.label}
                        className="bl-sticker-float w-full aspect-square object-cover rounded-xl"
                        style={{ animationDelay: `${idx * 0.3}s` }}
                      />
                      <span className="block text-[10px] font-bold text-slate-800 dark:text-slate-100 mt-1 leading-tight">
                        {sticker.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap gap-1.5">
                {NUDGE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setNudgeSticker(preset.sticker);
                      setNudgeMessage(preset.text);
                    }}
                    className="px-2.5 py-1 rounded-full border border-rose-300/60 bg-rose-500/10 text-[10.5px] font-bold text-rose-600 dark:text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                maxLength={180}
                value={nudgeMessage}
                onChange={(e) => setNudgeMessage(e.target.value)}
                placeholder={STICKER_BY_ID[nudgeSticker].defaultText}
                className="w-full px-3 py-2 text-xs rounded-2xl border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-400/60 resize-none"
              />

              <button
                type="button"
                disabled={sendingNudge}
                onClick={() => void handleSendNudge()}
                className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-rose-500 via-pink-500 to-teal-500 hover:brightness-110 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-rose-500/20 cursor-pointer disabled:opacity-60"
              >
                {sendingNudge ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>
                  {sendingNudge
                    ? 'Sending Sticker…'
                    : `Send ${STICKER_BY_ID[nudgeSticker].shortLabel} Sticker`}
                </span>
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* ===================== PORTALED NEW / JOIN MODAL (z-[70]) ===================== */}
      {showSetupModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-3"
            onClick={() => setShowSetupModal(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-3xl border border-rose-300/35 dark:border-white/15 bg-white dark:bg-[#141b33] shadow-2xl p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  New or Join Challenge
                </h3>
                <button
                  type="button"
                  onClick={() => setShowSetupModal(false)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 text-slate-500 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {renderSetupForm(true)}
            </div>
          </div>,
          document.body
        )}

      {stickerBurstPortal}
    </div>
  );
};
