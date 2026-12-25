import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  Calculator,
  CheckSquare,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  Sparkles,
  Target,
  Users,
  X,
} from 'lucide-react';
import type {
  AppState,
  BudgetLimits,
  JournalEntry,
  ParsedAiAction,
  PersonalTodo,
  PlannerItem,
  SavingsGoal,
  TabId,
  TaskItem,
  ThemeId,
  Transaction,
  UserProfileData,
} from './types';
import {
  buildGoalWithdrawalNote,
  createEmptyAppState,
  formatCurrency,
  formatMonthLabel,
  getAvailableMonths,
  getGoalEntrySignedAmount,
  ntdToPhp,
  validateBackupPayload,
} from './utils/finance';
import { getThemeMeta, getThemePolarity } from './utils/themes';
import { saveDeviceLockCache, saveRememberedAccount } from './utils/security';
import { OverviewView } from './components/OverviewView';
import { LedgerView } from './components/LedgerView';
import { TasksView } from './components/TasksView';
import { GoalsView } from './components/GoalsView';
import { JournalView } from './components/JournalView';
import { CalculatorView } from './components/CalculatorView';
import { CommunityView } from './components/CommunityView';
import { RemittancesView } from './components/RemittancesView';
import { AuthScreen, type VerifiedLocalAuthResult } from './components/AuthScreen';
import { LockScreen } from './components/LockScreen';
import { ProfileSettingsModal } from './components/ProfileSettingsModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { UserAvatar } from './components/UserAvatar';
import { DeveyAvatar } from './components/DeveyAvatar';
import { AiAssistantModal } from './components/AiAssistantModal';
import { BudgetModal } from './components/BudgetModal';
import { NotificationsModal } from './components/NotificationsModal';
import { PrivacyModal } from './components/PrivacyModal';
import { SupportInfoModal, type SupportInfoTab } from './components/SupportInfoModal';
import { FavoriteBranchModal } from './components/FavoriteBranchModal';
import { WhatsNewPopupModal, type LiveUpdateInfo } from './components/WhatsNewPopupModal';
import { UsernamePasswordSetupModal } from './components/UsernamePasswordSetupModal';
import {
  createDefaultFavoriteBranch,
  loadFavoriteBranch,
  saveFavoriteBranch,
  type FavoriteBranchState,
} from './utils/favoriteBranch';
import {
  APP_RELEASES,
  APP_VERSION,
  compareVersions,
  getUnreadReleases,
  hasUnreadUpdate,
  loadUpdateSettings,
  saveUpdateSettings,
  type UpdateSettings,
} from './utils/appUpdates';
import { BrandLogo } from './components/Logos';
import {
  decryptWithPassphrase,
  encryptWithPassphrase,
  isEncryptedEnvelope,
  isWebCryptoAvailable,
} from './utils/crypto';
import { DEFAULT_TARGET_REMITTANCE_RATE } from './utils/remittance';
import {
  evaluateWorkspaceAlerts,
  getNotificationPermissionState,
  getSentAlertKeys,
  loadNotificationPrefs,
  markAlertKeysSent,
  requestPhoneNotificationPermission,
  saveNotificationPrefs,
  showSystemNotification,
  type AlertItem,
  type NotificationPermissionState,
  type NotificationPrefs,
} from './utils/alerts';
import { auth, googleProvider } from './lib/firebase';
import {
  addGoalDepositAtomic,
  createGoalWithOptionalDeposit,
  createPlannerItemDoc,
  createPersonalTodoDoc,
  createTaskDoc,
  createTransactionDoc,
  deleteGoalDepositAtomic,
  deleteGoalWithDeposits,
  deleteJournalEntryDoc,
  deletePersonalTodoDoc,
  deletePlannerItemDoc,
  deleteTaskDoc,
  deleteTransactionDoc,
  ensureAndLoadUserWorkspace,
  importWorkspaceToFirestore,
  saveJournalEntryDoc,
  togglePersonalTodoDoc,
  togglePlannerItemDoc,
  toggleTaskDoc,
  updateTransactionDoc,
  updateUserAssistantSettings,
  updateUserBudgets,
  updateUserPreferences,
  updateUserProfileDetails,
  updateUserSecuritySettings,
  updateUserTargetRate,
} from './lib/firestoreStore';
import {
  clearActivePhoneSession,
  loadActivePhoneSession,
  loadLocalPhoneWorkspaceEncrypted,
  saveLocalPhoneWorkspaceEncrypted,
} from './lib/localPhoneStore';
import {
  clearActiveLocalSession,
  hasLocalCredentialsForUid,
  loadActiveLocalSession,
  saveActiveLocalSession,
  type LocalAccountPublic,
  type LocalCredentialProvider,
  type LocalSession,
} from './utils/localAuth';
import { getFriendRelation, getOtherParticipant } from './utils/social';
import {
  countUnreadConversations,
  countUnreadGroupForums,
  loadPushedSocialNotifIds,
  loadSocialNotifState,
  markSocialNotifIdsPushed,
  pickNewSocialPopupAlerts,
  type SocialNotificationItem,
} from './utils/socialNotifications';
import {
  subscribeFollowEdges,
  subscribeMyConversations,
  subscribeMyGroupForums,
} from './lib/socialStore';
import {
  detectBackgroundPushSupport,
  sendBackgroundPushTest,
  syncCirclePushSubscription,
  unsubscribeCurrentDevicePush,
  type BackgroundPushStatus,
} from './lib/pushNotifications';
import {
  parseCommunityDeepLinkFromSearch,
  type CommunityDeepLinkSubTab,
} from './utils/push';

const NAV_GROUPS: Array<{
  title?: string;
  items: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }>;
}> = [
  {
    items: [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }],
  },
  {
    title: 'Personal',
    items: [
      { id: 'ledger', label: 'Expense Ledger', icon: ReceiptText },
      { id: 'tasks', label: 'Bills & Tasks', icon: CheckSquare },
      { id: 'goals', label: 'Savings Goals', icon: Target },
      { id: 'journal', label: 'Journal & Planner', icon: BookOpen },
    ],
  },
  {
    title: 'Tools & Social',
    items: [
      { id: 'remittances', label: 'Remittances', icon: ArrowLeftRight },
      { id: 'community', label: 'Community', icon: Users },
      { id: 'calculator', label: 'Bank Calculator', icon: Calculator },
    ],
  },
];

const VIEW_TITLES: Record<TabId, string> = {
  overview: 'Overview & Analytics',
  ledger: 'Expense & Income Ledger',
  remittances: 'Remittance Tracker & FX Alerts',
  tasks: 'Daily Tasks & Bill Reminders',
  goals: 'Savings Goals (PH & TW)',
  journal: 'Journal, To-Do & Planner',
  community: 'Community',
  calculator: 'Bank Interest Yield Calculator',
};

const MOBILE_VIEW_TITLES: Record<TabId, string> = {
  overview: 'Overview',
  ledger: 'Ledger',
  remittances: 'Remittances',
  tasks: 'Bills & Tasks',
  goals: 'Goals',
  journal: 'Journal',
  community: 'Community',
  calculator: 'Calculator',
};

const MOBILE_BOTTOM_NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'ledger', label: 'Ledger', icon: ReceiptText },
  { id: 'remittances', label: 'Remit', icon: ArrowLeftRight },
  { id: 'tasks', label: 'Bills', icon: CheckSquare },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'journal', label: 'Journal', icon: BookOpen },
];

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [phoneSession, setPhoneSession] = useState<{ uid: string; phone: string } | null>(null);
  const [localSession, setLocalSession] = useState<LocalSession | null>(() =>
    loadActiveLocalSession()
  );
  const activeAccountUid = user?.uid ?? localSession?.uid ?? phoneSession?.uid ?? null;
  const [profile, setProfile] = useState<UserProfileData>({
    displayName: '',
    username: '',
    email: '',
    phoneNumber: '',
    photoUrl: '',
    avatarPreset: 'sky',
    lockEnabled: false,
    biometricEnabled: false,
  });
  const [isLocked, setIsLocked] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [credentialRevision, setCredentialRevision] = useState(0);
  const [state, setState] = useState<AppState>(() => createEmptyAppState());
  const [initialDeepLink] = useState(() =>
    typeof window !== 'undefined'
      ? parseCommunityDeepLinkFromSearch(window.location.search)
      : { tab: 'overview' as TabId }
  );
  const [activeTab, setActiveTab] = useState<TabId>(() => initialDeepLink.tab);
  const [communityRoute, setCommunityRoute] = useState<{
    subTab?: CommunityDeepLinkSubTab;
    convId?: string;
    forumId?: string;
    nonce: number;
  } | null>(() =>
    initialDeepLink.tab === 'community' &&
    (initialDeepLink.subTab || initialDeepLink.convId || initialDeepLink.forumId)
      ? {
          subTab: initialDeepLink.subTab,
          convId: initialDeepLink.convId,
          forumId: initialDeepLink.forumId,
          nonce: 1,
        }
      : null
  );
  const [navDirection, setNavDirection] = useState<'next' | 'prev' | 'fade'>('fade');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileModalTab, setProfileModalTab] = useState<'profile' | 'themes' | 'security' | 'settings'>('profile');
  const [notificationsModalOpen, setNotificationsModalOpen] = useState(false);
  const [privacyModalOpen, setPrivacyModalOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportModalTab, setSupportModalTab] = useState<SupportInfoTab>('updates');
  const [favoriteBranchModalOpen, setFavoriteBranchModalOpen] = useState(false);
  const [favoriteBranch, setFavoriteBranch] = useState<FavoriteBranchState>(() =>
    createDefaultFavoriteBranch()
  );
  const [updateSettings, setUpdateSettings] = useState<UpdateSettings>(() => loadUpdateSettings());
  const [whatsNewPopupOpen, setWhatsNewPopupOpen] = useState(false);
  const [liveUpdate, setLiveUpdate] = useState<LiveUpdateInfo | null>(null);
  const [localEncryptionActive, setLocalEncryptionActive] = useState(false);
  const [pendingEncryptedImport, setPendingEncryptedImport] = useState<string | null>(null);
  const [importPassphrase, setImportPassphrase] = useState('');
  const [importPassError, setImportPassError] = useState<string | null>(null);
  const [decryptingImport, setDecryptingImport] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermissionState>(() =>
    getNotificationPermissionState()
  );
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(() => loadNotificationPrefs());
  const [backgroundPushStatus, setBackgroundPushStatus] = useState<BackgroundPushStatus>(() => {
    const support = detectBackgroundPushSupport();
    if (support.iosNeedsInstall) return 'ios-install';
    if (!support.supported) return 'unsupported';
    return 'idle';
  });
  const [bannerNotification, setBannerNotification] = useState<{
    title: string;
    body: string;
    targetTab: TabId;
    tone: AlertItem['tone'];
    openSupportTab?: SupportInfoTab;
    onOpen?: () => void;
  } | null>(null);
  const [drawerDragX, setDrawerDragX] = useState<number | null>(null);
  const [rateRefreshing, setRateRefreshing] = useState(false);
  const [socialUnreadCount, setSocialUnreadCount] = useState(0);
  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'error' } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const loadedWorkspaceUidRef = useRef<string | null>(null);
  const updateNotifiedVersionRef = useRef<string | null>(null);
  const lastAutoFxAttemptRef = useRef<number>(0);
  const fxSourceRef = useRef<AppState['fx']['source']>('fallback');
  const preferredUsernameRef = useRef<string>('');
  const touchSwipeRef = useRef<{ x: number; y: number; time: number; ignored: boolean } | null>(null);
  const edgeSwipeRef = useRef<{
    mode: 'open' | 'close';
    startX: number;
    startY: number;
    startTime: number;
    locked: 'horizontal' | 'vertical' | null;
    lastDx: number;
  } | null>(null);
  const bgNotifRef = useRef({
    corridorEnabled: true,
    notifPermission: 'default' as NotificationPermissionState,
  });

  useEffect(() => {
    bgNotifRef.current = {
      corridorEnabled: notifPrefs.corridorEnabled,
      notifPermission,
    };
  }, [notifPrefs.corridorEnabled, notifPermission]);

  useEffect(() => {
    setFavoriteBranch(loadFavoriteBranch(activeAccountUid ?? 'guest'));
  }, [activeAccountUid]);

  // Keep Community unread badge + phone pop-up notifications live even when outside the Community tab
  useEffect(() => {
    if (!user || (!user.emailVerified && !user.phoneNumber) || isLocked) {
      if (!user) setSocialUnreadCount(0);
      return;
    }
    if (activeTab === 'community') return;

    const myUid = user.uid;
    let incomingRequests = 0;
    let unreadMsgs = 0;
    let unreadForums = 0;
    let edgesReady = false;
    let convsReady = false;
    let forumsReady = false;

    const emitBadge = () => setSocialUnreadCount(incomingRequests + unreadMsgs + unreadForums);

    const dispatchBgPopups = (candidates: SocialNotificationItem[], isInitial: boolean) => {
      if (candidates.length === 0) return;
      const pushedIds = loadPushedSocialNotifIds(myUid);
      const { toNotify, idsToMark } = pickNewSocialPopupAlerts(
        candidates,
        pushedIds,
        isInitial
      );
      if (idsToMark.length > 0) {
        markSocialNotifIdsPushed(myUid, idsToMark);
      }
      if (isInitial || toNotify.length === 0 || !bgNotifRef.current.corridorEnabled) {
        return;
      }
      const first = toNotify[0];
      setBannerNotification({
        title: first.title,
        body: first.body,
        targetTab: 'community',
        tone: first.kind === 'friend_request' ? 'emerald' : 'sky',
      });
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => setBannerNotification(null), 6500);

      if (bgNotifRef.current.notifPermission === 'granted') {
        for (const item of toNotify.slice(0, 3)) {
          void showSystemNotification(item.title, item.body, `cc-${item.id}`);
        }
      }
    };

    const unsubEdges = subscribeFollowEdges(myUid, ({ following, followers }) => {
      let reqCount = 0;
      const reqItems: SocialNotificationItem[] = [];
      followers.forEach((uid) => {
        if (uid !== myUid && getFriendRelation(following, followers, uid) === 'incoming') {
          reqCount += 1;
          reqItems.push({
            id: `freq:${uid}`,
            kind: 'friend_request',
            actorUid: uid,
            actorName: 'New friend request',
            title: 'New Corridor Circle friend request',
            body: 'Someone wants to connect with you in Corridor Circle',
            createdAtMs: Date.now(),
            unread: true,
          });
        }
      });
      incomingRequests = reqCount;
      emitBadge();
      const isInitial = !edgesReady;
      edgesReady = true;
      dispatchBgPopups(reqItems, isInitial);
    });

    const unsubConvs = subscribeMyConversations(myUid, (convs) => {
      const readState = loadSocialNotifState(myUid);
      unreadMsgs = countUnreadConversations(convs, myUid, readState.lastReadByConv);
      emitBadge();
      const msgItems: SocialNotificationItem[] = convs
        .filter(
          (c) =>
            Boolean(c.lastSenderId) &&
            c.lastSenderId !== myUid &&
            c.updatedAtMs > Math.max(readState.lastSeenAtMs, readState.lastReadByConv[c.id] ?? 0)
        )
        .map((c) => {
          const other = getOtherParticipant(c, myUid);
          return {
            id: `msg:${c.id}:${c.updatedAtMs}`,
            kind: 'message',
            actorUid: other.uid,
            actorName: other.displayName,
            actorPhotoUrl: other.photoUrl,
            actorPreset: other.avatarPreset,
            title: `New message from ${other.displayName}`,
            body: c.lastMessage || 'Sent you a message',
            createdAtMs: c.updatedAtMs,
            unread: true,
            convId: c.id,
          };
        });
      const isInitial = !convsReady;
      convsReady = true;
      dispatchBgPopups(msgItems, isInitial);
    });

    const unsubForums = subscribeMyGroupForums(myUid, (forums) => {
      const readState = loadSocialNotifState(myUid);
      unreadForums = countUnreadGroupForums(forums, myUid, readState.lastReadByForum);
      emitBadge();
      const forumItems: SocialNotificationItem[] = forums
        .filter(
          (f) =>
            Boolean(f.lastSenderId) &&
            f.lastSenderId !== myUid &&
            f.updatedAtMs > Math.max(readState.lastSeenAtMs, readState.lastReadByForum[f.id] ?? 0)
        )
        .map((f) => ({
          id: `forum:${f.id}:${f.updatedAtMs}`,
          kind: 'message',
          actorUid: f.lastSenderId || myUid,
          actorName: f.lastSenderName || 'Member',
          title: `${f.lastSenderName || 'Someone'} in ${f.name}`,
          body: f.lastMessage || 'New message in Group Forum',
          createdAtMs: f.updatedAtMs,
          unread: true,
          forumId: f.id,
        }));
      const isInitial = !forumsReady;
      forumsReady = true;
      dispatchBgPopups(forumItems, isInitial);
    });

    return () => {
      unsubEdges();
      unsubConvs();
      unsubForums();
    };
  }, [activeTab, isLocked, user]);

  const handleSaveFavoriteBranch = useCallback(
    (next: FavoriteBranchState) => {
      setFavoriteBranch(next);
      saveFavoriteBranch(activeAccountUid ?? 'guest', next);
      showToast(
        next.rate !== null
          ? `Saved ${next.name}: 1 NTD = ${next.rate.toFixed(4)} PHP`
          : `Updated ${next.name} to live FX estimate`
      );
    },
    [activeAccountUid]
  );

  const navigateToTab = useCallback(
    (nextTab: TabId) => {
      const order = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.id));
      const prevIdx = order.indexOf(activeTab);
      const nextIdx = order.indexOf(nextTab);
      if (nextIdx > prevIdx && prevIdx !== -1) {
        setNavDirection('next');
      } else if (nextIdx < prevIdx && nextIdx !== -1) {
        setNavDirection('prev');
      } else {
        setNavDirection('fade');
      }
      setActiveTab(nextTab);
      setMobileMenuOpen(false);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [activeTab]
  );

  const handleMainTouchStart = useCallback((e: React.TouchEvent<HTMLElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    // Let the left-edge swipe shortcut handle touches starting along the phone's left edge
    if (touch.clientX <= 36) {
      touchSwipeRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const ignored = Boolean(
      target?.closest(
        '[data-swipe-ignore="true"], input, textarea, select, [role="slider"], .recharts-wrapper'
      )
    );
    touchSwipeRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now(), ignored };
  }, []);

  const handleMainTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLElement>) => {
      const start = touchSwipeRef.current;
      touchSwipeRef.current = null;
      if (!start || start.ignored) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - start.x;
      const dy = touch.clientY - start.y;
      const elapsed = Date.now() - start.time;
      if (elapsed > 700 || Math.abs(dx) < 72 || Math.abs(dx) < Math.abs(dy) * 1.65) return;

      const order = MOBILE_BOTTOM_NAV_ITEMS.map((item) => item.id);
      const currentIdx = order.indexOf(activeTab);
      if (currentIdx === -1) {
        if (dx > 0) navigateToTab('overview');
        return;
      }
      if (dx < 0 && currentIdx < order.length - 1) {
        navigateToTab(order[currentIdx + 1]);
      } else if (dx > 0 && currentIdx > 0) {
        navigateToTab(order[currentIdx - 1]);
      }
    },
    [activeTab, navigateToTab]
  );

  // Left-edge swipe gesture opens the shortcut drawer (and swiping left closes it)
  useEffect(() => {
    const anyModalOpen =
      aiModalOpen ||
      budgetModalOpen ||
      profileModalOpen ||
      notificationsModalOpen ||
      privacyModalOpen ||
      supportModalOpen ||
      Boolean(pendingEncryptedImport);
    const drawerWidth = 288;

    const onTouchStart = (e: TouchEvent) => {
      if (
        window.innerWidth >= 1024 ||
        anyModalOpen ||
        !activeAccountUid ||
        isLocked ||
        activeTab === 'community'
      ) {
        return;
      }
      const touch = e.touches[0];
      if (!touch) return;
      if (!mobileMenuOpen && touch.clientX <= 36) {
        edgeSwipeRef.current = {
          mode: 'open',
          startX: touch.clientX,
          startY: touch.clientY,
          startTime: Date.now(),
          locked: null,
          lastDx: 0,
        };
      } else if (mobileMenuOpen) {
        edgeSwipeRef.current = {
          mode: 'close',
          startX: touch.clientX,
          startY: touch.clientY,
          startTime: Date.now(),
          locked: null,
          lastDx: 0,
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      const drag = edgeSwipeRef.current;
      if (!drag) return;
      const touch = e.touches[0];
      if (!touch) return;
      const dx = touch.clientX - drag.startX;
      const dy = touch.clientY - drag.startY;
      if (!drag.locked) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        drag.locked = Math.abs(dx) >= Math.abs(dy) * 1.15 ? 'horizontal' : 'vertical';
      }
      if (drag.locked !== 'horizontal') return;
      drag.lastDx = dx;
      if (drag.mode === 'open') {
        const clamped = Math.max(0, Math.min(drawerWidth, dx));
        setDrawerDragX(clamped);
      } else {
        const clamped = Math.max(-drawerWidth, Math.min(0, dx));
        setDrawerDragX(clamped);
      }
    };

    const onTouchEnd = () => {
      const drag = edgeSwipeRef.current;
      edgeSwipeRef.current = null;
      if (!drag || drag.locked !== 'horizontal') {
        setDrawerDragX(null);
        return;
      }
      const elapsed = Date.now() - drag.startTime;
      setDrawerDragX(null);
      if (drag.mode === 'open') {
        if (drag.lastDx >= 68 || (drag.lastDx >= 36 && elapsed < 260)) {
          setMobileMenuOpen(true);
        }
      } else if (drag.lastDx <= -64 || (drag.lastDx <= -32 && elapsed < 260)) {
        setMobileMenuOpen(false);
      }
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [
    activeAccountUid,
    activeTab,
    aiModalOpen,
    budgetModalOpen,
    isLocked,
    mobileMenuOpen,
    notificationsModalOpen,
    pendingEncryptedImport,
    privacyModalOpen,
    profileModalOpen,
    supportModalOpen,
  ]);

  const showHeadsUpBanner = useCallback(
    (payload: {
      title: string;
      body: string;
      targetTab: TabId;
      tone: AlertItem['tone'];
      openSupportTab?: SupportInfoTab;
      onOpen?: () => void;
    }) => {
      setBannerNotification(payload);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => setBannerNotification(null), 6500);
    },
    []
  );

  const unreadUpdate = useMemo(
    () => hasUnreadUpdate(updateSettings.lastSeenVersion, APP_VERSION),
    [updateSettings.lastSeenVersion]
  );

  const handleUpdateSettingsChange = useCallback((patch: Partial<UpdateSettings>) => {
    setUpdateSettings((prev) => {
      const next = { ...prev, ...patch };
      saveUpdateSettings(next);
      return next;
    });
  }, []);

  const handleMarkUpdatesRead = useCallback(() => {
    handleUpdateSettingsChange({ lastSeenVersion: APP_VERSION });
  }, [handleUpdateSettingsChange]);

  const openSupportModal = useCallback((tab: SupportInfoTab) => {
    setSupportModalTab(tab);
    setSupportModalOpen(true);
    setMobileMenuOpen(false);
  }, []);

  const handleCheckForUpdate = useCallback(async (): Promise<string> => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update();
        if (reg.waiting || reg.installing) {
          return 'A fresh BudgetLedger update is downloading. Close and reopen the app to apply it.';
        }
      }
    }
    return `You are on the latest BudgetLedger version (${APP_VERSION}).`;
  }, []);

  // Automatically check /version.json AND service worker updates so installed apps never need reinstalling
  useEffect(() => {
    let active = true;
    const notifiedLiveVersion = { current: '' };

    const surfaceLiveUpdate = (info: LiveUpdateInfo) => {
      if (!active) return;
      setLiveUpdate(info);
      setWhatsNewPopupOpen(true);
      if (notifPermission === 'granted' && notifiedLiveVersion.current !== info.version) {
        notifiedLiveVersion.current = info.version;
        void showSystemNotification(
          `BudgetLedger Update Ready (v${info.version})`,
          info.summary || 'Tap to update and reload the latest version.',
          `bl-live-update-${info.version}`
        );
      }
    };

    const checkLiveVersion = async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as Partial<LiveUpdateInfo>;
          if (active && typeof data.version === 'string' && compareVersions(data.version, APP_VERSION) > 0) {
            surfaceLiveUpdate({
              version: data.version,
              date: typeof data.date === 'string' ? data.date : undefined,
              title: typeof data.title === 'string' ? data.title : undefined,
              summary: typeof data.summary === 'string' ? data.summary : undefined,
            });
          }
        }
      } catch {
        // Offline or unreachable — skip silently
      }

      if ('serviceWorker' in navigator) {
        try {
          const regs = await navigator.serviceWorker.getRegistrations();
          for (const reg of regs) {
            if (reg.waiting && navigator.serviceWorker.controller) {
              surfaceLiveUpdate({
                version: APP_VERSION,
                title: 'New App Update Ready',
                summary:
                  'A newer build of BudgetLedger has finished downloading. Tap Update & Reload Now to apply it immediately.',
              });
            }
            if (reg.active && !reg.installing && !reg.waiting) {
              void reg.update().catch(() => undefined);
            }
          }
        } catch {
          // Ignore SW errors in restricted preview contexts
        }
      }
    };

    let swCleanup: (() => void) | undefined;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (!reg || !active) return;
          const onUpdateFound = () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                surfaceLiveUpdate({
                  version: APP_VERSION,
                  title: 'New App Update Ready',
                  summary:
                    'A fresh update has downloaded in the background. Tap Update & Reload Now to get the latest features.',
                });
              }
            });
          };
          reg.addEventListener('updatefound', onUpdateFound);
          swCleanup = () => reg.removeEventListener('updatefound', onUpdateFound);
        })
        .catch(() => undefined);
    }

    void checkLiveVersion();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkLiveVersion();
    }, 2 * 60 * 1000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void checkLiveVersion();
    };
    const onFocus = () => void checkLiveVersion();
    const onOnline = () => void checkLiveVersion();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      swCleanup?.();
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [notifPermission]);

  // Automatically pop up What's New & Updates whenever a user opens a new version they haven't seen yet
  useEffect(() => {
    if (!authReady || workspaceLoading || !activeAccountUid || isLocked) return;
    if (!updateSettings.autoNotifyUpdates || !unreadUpdate) return;
    if (updateNotifiedVersionRef.current === APP_VERSION) return;

    const timer = window.setTimeout(() => {
      updateNotifiedVersionRef.current = APP_VERSION;
      const latest = APP_RELEASES[0];
      const title = `What's New in BudgetLedger ${APP_VERSION}`;
      const body = latest?.summary ?? 'Tap to view the latest updates and improvements.';
      setWhatsNewPopupOpen(true);
      if (notifPermission === 'granted') {
        void showSystemNotification(title, body, `bl-update-${APP_VERSION}`);
      }
    }, 550);

    return () => window.clearTimeout(timer);
  }, [
    activeAccountUid,
    authReady,
    isLocked,
    notifPermission,
    unreadUpdate,
    updateSettings.autoNotifyUpdates,
    workspaceLoading,
  ]);

  const activeAlerts = useMemo(
    () => evaluateWorkspaceAlerts(state, notifPrefs),
    [state, notifPrefs]
  );

  // Fire new unsent smart alerts once per day/key after workspace is ready
  useEffect(() => {
    if (!authReady || workspaceLoading || !activeAccountUid || isLocked) return;
    if (activeAlerts.length === 0) return;
    const sent = getSentAlertKeys();
    const unsent = activeAlerts.filter((a) => !sent.has(a.dedupeKey));
    if (unsent.length === 0) return;

    const first = unsent[0];
    showHeadsUpBanner({
      title: first.title,
      body: first.body,
      targetTab: first.targetTab,
      tone: first.tone,
    });
    if (notifPermission === 'granted') {
      for (const alert of unsent.slice(0, 3)) {
        void showSystemNotification(alert.title, alert.body, alert.dedupeKey);
      }
    }
    markAlertKeysSent(unsent.map((a) => a.dedupeKey));
  }, [activeAccountUid, activeAlerts, authReady, isLocked, notifPermission, showHeadsUpBanner, workspaceLoading]);

  // Keep device Web Push subscription synchronized whenever user is verified & notifications are enabled
  useEffect(() => {
    const support = detectBackgroundPushSupport();
    if (support.iosNeedsInstall) {
      setBackgroundPushStatus('ios-install');
      return;
    }
    if (!support.supported) {
      setBackgroundPushStatus('unsupported');
      return;
    }
    if (!user || (!user.emailVerified && !user.phoneNumber) || isLocked) {
      setBackgroundPushStatus('idle');
      return;
    }
    if (notifPermission !== 'granted') {
      setBackgroundPushStatus('idle');
      return;
    }

    let cancelled = false;
    setBackgroundPushStatus('syncing');
    void syncCirclePushSubscription(user, notifPrefs.corridorEnabled).then((res) => {
      if (cancelled) return;
      if (res.ok && res.status === 'synced') {
        setBackgroundPushStatus('active');
      } else if (res.status === 'unsupported') {
        setBackgroundPushStatus('unsupported');
      } else {
        setBackgroundPushStatus('idle');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [user, isLocked, notifPermission, notifPrefs.corridorEnabled]);

  // Navigate directly to a Corridor Circle DM or Group Forum when user taps a Service Worker push notification
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | undefined;
      if (!data || data.type !== 'CORRIDOR_PUSH_OPEN' || typeof data.url !== 'string') return;
      try {
        const parsedUrl = new URL(data.url, window.location.origin);
        const deepLink = parseCommunityDeepLinkFromSearch(parsedUrl.search);
        setActiveTab(deepLink.tab);
        if (deepLink.tab === 'community') {
          setCommunityRoute({
            subTab: deepLink.subTab,
            convId: deepLink.convId,
            forumId: deepLink.forumId,
            nonce: Date.now(),
          });
        }
      } catch {
        setActiveTab('community');
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    };
  }, []);

  const handleRequestNotifications = useCallback(async () => {
    const result = await requestPhoneNotificationPermission();
    setNotifPermission(result);
    if (result === 'granted') {
      let bgActive = false;
      if (user && (user.emailVerified || user.phoneNumber)) {
        const syncRes = await syncCirclePushSubscription(user, notifPrefs.corridorEnabled);
        bgActive = syncRes.ok && syncRes.status === 'synced';
        setBackgroundPushStatus(bgActive ? 'active' : 'idle');
      }
      showHeadsUpBanner({
        title: bgActive ? 'Background Phone Alerts Enabled' : 'Phone Alerts Enabled',
        body: bgActive
          ? 'Corridor Circle messages will pop up on your screen even when you are not using the app.'
          : 'BudgetLedger will pop up FX rate hits, due bills, and budget alerts here.',
        targetTab: 'community',
        tone: 'emerald',
      });
      void showSystemNotification(
        'BudgetLedger Alerts Enabled',
        bgActive
          ? 'You will receive Corridor Circle message pop-ups even when the app is closed.'
          : 'You will now get pop-up reminders for FX rates, bills, budgets, and Corridor Circle.',
        'bl-enabled'
      );
    } else if (result === 'denied') {
      setToast({
        message: 'Notifications blocked in browser settings. In-app banners stay active.',
        tone: 'error',
      });
    }
  }, [notifPrefs.corridorEnabled, showHeadsUpBanner, user]);

  const handleToggleNotifPref = useCallback(
    (key: keyof NotificationPrefs) => {
      let turningCorridorOn = false;
      setNotifPrefs((prev) => {
        const nextVal = !prev[key];
        if (key === 'corridorEnabled' && nextVal) {
          turningCorridorOn = true;
        }
        const next = { ...prev, [key]: nextVal };
        saveNotificationPrefs(next);
        return next;
      });
      if (turningCorridorOn && notifPermission === 'default') {
        void handleRequestNotifications();
      }
    },
    [handleRequestNotifications, notifPermission]
  );

  const handleSendTestNotification = useCallback(async () => {
    const targetRate = state.targetRemittanceRate ?? DEFAULT_TARGET_REMITTANCE_RATE;
    const title = 'BudgetLedger Alert Preview';
    const body = `1 NTD = ${state.fx.rate.toFixed(4)} PHP · Target ${targetRate.toFixed(2)} PHP`;
    showHeadsUpBanner({ title, body, targetTab: 'remittances', tone: 'sky' });
    if (user && (user.emailVerified || user.phoneNumber) && notifPermission === 'granted') {
      const pushTest = await sendBackgroundPushTest(user);
      if (pushTest.ok && pushTest.delivered > 0) {
        setToast({
          message: 'Background Web Push sent to your device!',
          tone: 'info',
        });
        return;
      }
    }
    const osShown = await showSystemNotification(title, body, `bl-test-${Date.now()}`);
    if (!osShown && notifPermission !== 'granted') {
      setNotificationsModalOpen(false);
    }
  }, [notifPermission, showHeadsUpBanner, state.fx.rate, state.targetRemittanceRate, user]);

  const showToast = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    setToast({ message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const persist = useCallback(
    (task: Promise<unknown>, fallbackMsg = 'Could not save changes to your account.') => {
      task.catch(() => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          return;
        }
        showToast(fallbackMsg, 'error');
      });
    },
    [showToast]
  );

  // Notify gently when connectivity returns so users know sync can resume
  useEffect(() => {
    const handleOnline = () => {
      showToast('Back online.');
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, [showToast]);

  const syncRememberedMeta = useCallback(
    (uid: string, provider: 'google' | 'phone' | 'local', prof: UserProfileData) => {
      saveRememberedAccount({
        uid,
        displayName: prof.displayName,
        username: prof.username,
        email: prof.email,
        phoneNumber: prof.phoneNumber,
        photoUrl: prof.photoUrl,
        avatarPreset: prof.avatarPreset,
        hasPin: Boolean(prof.pinHash && prof.pinSalt),
        hasBiometric: Boolean(prof.biometricEnabled && prof.biometricCredentialId),
        provider,
        lastLoginAt: new Date().toISOString(),
      });
      saveDeviceLockCache(uid, {
        lockEnabled: prof.lockEnabled,
        pinHash: prof.pinHash,
        pinSalt: prof.pinSalt,
        biometricEnabled: prof.biometricEnabled,
        biometricCredentialId: prof.biometricCredentialId,
      });
    },
    []
  );

  // Subscribe to Firebase Auth readiness and load private per-user workspace (or restore offline local/phone session)
  useEffect(() => {
    let cancelled = false;

    // Restore active offline username/password session immediately so app works with zero network
    const activeLocal = loadActiveLocalSession();
    if (activeLocal) {
      setAuthReady(true);
      setWorkspaceLoading(true);
      void loadLocalPhoneWorkspaceEncrypted(
        activeLocal.uid,
        '',
        activeLocal.username,
        activeLocal.displayName
      )
        .then(({ workspace: ws, encrypted, loadFailed }) => {
          if (cancelled) return;
          setLocalEncryptionActive(encrypted);
          if (!loadFailed) {
            loadedWorkspaceUidRef.current = activeLocal.uid;
          } else {
            showToast('Could not decrypt cached data on this device. Existing backup was kept intact.', 'error');
          }
          setLocalSession(activeLocal);
          setState((prev) =>
            ws.state.fx.source === 'manual'
              ? ws.state
              : prev.fx.source === 'live' && prev.fx.rate > 0
                ? { ...ws.state, fx: prev.fx }
                : ws.state
          );
          setProfile(ws.profile);
          syncRememberedMeta(activeLocal.uid, activeLocal.linkedProvider ?? 'local', ws.profile);
          const canLock =
            Boolean(ws.profile.pinHash && ws.profile.pinSalt) ||
            Boolean(ws.profile.biometricEnabled && ws.profile.biometricCredentialId);
          setIsLocked(Boolean(ws.profile.lockEnabled && canLock));
        })
        .finally(() => {
          if (!cancelled) setWorkspaceLoading(false);
        });
    }

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (cancelled) return;
      setUser(nextUser);
      setAuthReady(true);
      setWorkspaceError(null);

      if (!nextUser) {
        // Keep an active offline username/password session untouched when Firebase has no session
        if (loadActiveLocalSession()) {
          return;
        }
        const activePhone = loadActivePhoneSession();
        if (activePhone) {
          setWorkspaceLoading(true);
          try {
            const { workspace: ws, encrypted, loadFailed } = await loadLocalPhoneWorkspaceEncrypted(
              activePhone.uid,
              activePhone.phone
            );
            if (cancelled) return;
            setLocalEncryptionActive(encrypted);
            if (!loadFailed) {
              loadedWorkspaceUidRef.current = activePhone.uid;
            }
            setPhoneSession(activePhone);
            setState((prev) =>
              ws.state.fx.source === 'manual'
                ? ws.state
                : prev.fx.source === 'live' && prev.fx.rate > 0
                  ? { ...ws.state, fx: prev.fx }
                  : ws.state
            );
            setProfile(ws.profile);
            syncRememberedMeta(activePhone.uid, 'phone', ws.profile);
            const canLock =
              Boolean(ws.profile.pinHash && ws.profile.pinSalt) ||
              Boolean(ws.profile.biometricEnabled && ws.profile.biometricCredentialId);
            setIsLocked(Boolean(ws.profile.lockEnabled && canLock));
          } finally {
            if (!cancelled) setWorkspaceLoading(false);
          }
        } else {
          loadedWorkspaceUidRef.current = null;
          setLocalEncryptionActive(isWebCryptoAvailable());
          setPhoneSession(null);
          setState((prev) => {
            const empty = createEmptyAppState();
            return prev.fx.source === 'live' && prev.fx.rate > 0
              ? { ...empty, fx: prev.fx }
              : empty;
          });
          setIsLocked(false);
          setWorkspaceLoading(false);
        }
        return;
      }

      loadedWorkspaceUidRef.current = null;
      clearActiveLocalSession();
      setLocalSession(null);
      clearActivePhoneSession();
      setPhoneSession(null);
      setWorkspaceLoading(true);
      try {
        const preferred = preferredUsernameRef.current;
        preferredUsernameRef.current = '';
        const { state: loadedState, profile: loadedProfile } = await ensureAndLoadUserWorkspace(
          nextUser,
          preferred || undefined
        );
        if (cancelled) return;
        loadedWorkspaceUidRef.current = nextUser.uid;
        setState((prev) =>
          loadedState.fx.source === 'manual'
            ? loadedState
            : prev.fx.source === 'live' && prev.fx.rate > 0
              ? { ...loadedState, fx: prev.fx }
              : loadedState
        );
        setProfile(loadedProfile);
        const provider = nextUser.providerData.some((p) => p.providerId === 'phone')
          ? 'phone'
          : 'google';
        syncRememberedMeta(nextUser.uid, provider, loadedProfile);

        // Cache encrypted offline mirror immediately so Google users can open the app offline too
        void saveLocalPhoneWorkspaceEncrypted({
          uid: nextUser.uid,
          phone: loadedProfile.phoneNumber ?? '',
          state: loadedState,
          profile: loadedProfile,
        }).then((encrypted) => {
          if (!cancelled) setLocalEncryptionActive(encrypted);
        });

        const canLock =
          Boolean(loadedProfile.pinHash && loadedProfile.pinSalt) ||
          Boolean(loadedProfile.biometricEnabled && loadedProfile.biometricCredentialId);
        setIsLocked(Boolean(loadedProfile.lockEnabled && canLock));
      } catch {
        // Offline fallback: load cached encrypted local workspace for this Google UID
        try {
          const { workspace: ws, encrypted, loadFailed } = await loadLocalPhoneWorkspaceEncrypted(
            nextUser.uid,
            nextUser.phoneNumber ?? '',
            nextUser.email?.split('@')[0],
            nextUser.displayName ?? undefined
          );
          if (cancelled) return;
          setLocalEncryptionActive(encrypted);
          if (!loadFailed) {
            loadedWorkspaceUidRef.current = nextUser.uid;
          }
          setState(ws.state);
          setProfile(ws.profile);
          setWorkspaceError(null);
          showToast(
            loadFailed
              ? 'Offline cache could not be decrypted. Reconnect to sync your account.'
              : 'Loaded your offline cached workspace.',
            loadFailed ? 'error' : 'info'
          );
        } catch {
          if (!cancelled) {
            setWorkspaceError('Could not load your account workspace from the database.');
          }
        }
      } finally {
        if (!cancelled) setWorkspaceLoading(false);
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [syncRememberedMeta, showToast]);

  // Mirror EVERY active workspace (Google, Phone, or Local) encrypted at rest (AES-256-GCM)
  // ONLY after that exact UID's workspace has finished loading (prevents empty-state overwrites!)
  useEffect(() => {
    const uidToCache = user?.uid ?? localSession?.uid ?? phoneSession?.uid ?? null;
    if (!uidToCache || workspaceLoading || loadedWorkspaceUidRef.current !== uidToCache) return;
    void saveLocalPhoneWorkspaceEncrypted({
      uid: uidToCache,
      phone: phoneSession?.phone ?? profile.phoneNumber ?? '',
      state,
      profile,
    }).then((encrypted) => setLocalEncryptionActive(encrypted));
  }, [user, localSession, phoneSession, workspaceLoading, state, profile]);

  const handleLocalAuthenticated = useCallback(
    ({ uid, username, displayName, email, linkedProvider, isNewAccount }: VerifiedLocalAuthResult) => {
      const nextSession: LocalSession = {
        uid,
        username,
        displayName,
        email: email || '',
        linkedProvider: linkedProvider || 'local',
      };
      clearActivePhoneSession();
      setPhoneSession(null);
      saveActiveLocalSession(nextSession);
      loadedWorkspaceUidRef.current = null;
      setWorkspaceLoading(true);
      void loadLocalPhoneWorkspaceEncrypted(uid, '', username, displayName)
        .then(({ workspace: ws, encrypted, loadFailed }) => {
          setLocalEncryptionActive(encrypted);
          if (!loadFailed) {
            loadedWorkspaceUidRef.current = uid;
          }
          setLocalSession(nextSession);
          setState((prev) =>
            ws.state.fx.source === 'manual'
              ? ws.state
              : prev.fx.source === 'live' && prev.fx.rate > 0
                ? { ...ws.state, fx: prev.fx }
                : ws.state
          );
          setProfile(ws.profile);
          setWorkspaceError(null);
          setActiveTab('overview');
          syncRememberedMeta(uid, nextSession.linkedProvider ?? 'local', ws.profile);
          const canLock =
            Boolean(ws.profile.pinHash && ws.profile.pinSalt) ||
            Boolean(ws.profile.biometricEnabled && ws.profile.biometricCredentialId);
          setIsLocked(Boolean(ws.profile.lockEnabled && canLock));
          showToast(
            loadFailed
              ? 'Could not decrypt saved data on this device. Existing file was kept intact.'
              : isNewAccount
                ? `Welcome, @${username}! Your offline account is ready.`
                : `Signed in as @${username}.`,
            loadFailed ? 'error' : 'info'
          );
        })
        .finally(() => setWorkspaceLoading(false));
    },
    [syncRememberedMeta, showToast]
  );

  const handleGoogleAuthenticated = useCallback((signedInUser: User) => {
    loadedWorkspaceUidRef.current = null;
    clearActiveLocalSession();
    setLocalSession(null);
    clearActivePhoneSession();
    setPhoneSession(null);
    setWorkspaceLoading(true);
    setUser(signedInUser);
  }, []);

  const handleCredentialSetupComplete = useCallback(
    (account: LocalAccountPublic) => {
      setCredentialRevision((r) => r + 1);
      const nextProfile: UserProfileData = {
        ...profile,
        username: account.username,
      };
      setProfile(nextProfile);
      if (user) {
        const provider = user.providerData.some((p) => p.providerId === 'phone') ? 'phone' : 'google';
        syncRememberedMeta(user.uid, provider, nextProfile);
        persist(
          updateUserProfileDetails(user.uid, {
            displayName: nextProfile.displayName,
            username: account.username,
            phoneNumber: nextProfile.phoneNumber,
            photoUrl: nextProfile.photoUrl,
            avatarPreset: nextProfile.avatarPreset,
          })
        );
      } else if (phoneSession) {
        syncRememberedMeta(phoneSession.uid, 'phone', nextProfile);
      }
      if (activeAccountUid && loadedWorkspaceUidRef.current === activeAccountUid) {
        void saveLocalPhoneWorkspaceEncrypted({
          uid: activeAccountUid,
          phone: phoneSession?.phone ?? nextProfile.phoneNumber ?? '',
          state,
          profile: nextProfile,
        }).then((encrypted) => setLocalEncryptionActive(encrypted));
      }
      showToast(`Username @${account.username} & password saved! You can now sign in offline too.`);
    },
    [activeAccountUid, persist, phoneSession, profile, showToast, state, syncRememberedMeta, user]
  );

  // Sync Tailwind v4 dark class + data-theme on <html> + Android status bar theme-color
  const themePolarity = useMemo(() => getThemePolarity(state.theme), [state.theme]);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', state.theme);
    if (themePolarity === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const themeColors: Record<string, string> = {
      dark: '#070C18',
      light: '#F2F6FA',
      emerald: '#05110E',
      ocean: '#070B1B',
      sunset: '#130B14',
      paper: '#F5F0E6',
    };
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', themeColors[state.theme] || '#070C18');
    }
  }, [state.theme, themePolarity]);

  // Live FX rate refresh
  const refreshExchangeRate = useCallback(
    async (force = false, silent = false) => {
      setRateRefreshing(true);
      try {
        const res = await fetch(`/api/rates${force ? '?force=1' : ''}`);
        if (!res.ok) throw new Error('Rate request failed');
        const data = (await res.json()) as {
          rate: number;
          updatedAt: string;
          fetchedAt?: string;
          provider?: string;
          source: 'live' | 'cached' | 'fallback';
        };
        if (typeof data.rate === 'number' && data.rate > 0) {
          setState((prev) => ({
            ...prev,
            fx: {
              rate: data.rate,
              updatedAt: data.updatedAt,
              fetchedAt: data.fetchedAt || new Date().toISOString(),
              provider: data.provider,
              source: data.source,
            },
          }));
          if (!silent) {
            showToast(`Updated FX rate: 1 NTD = ${data.rate.toFixed(4)} PHP (${data.source}).`);
          }
        }
      } catch {
        if (!silent) {
          showToast('Offline — keeping last saved NTD/PHP exchange rate.', 'error');
        }
      } finally {
        setRateRefreshing(false);
      }
    },
    [showToast]
  );

  // Keep fx source ref current for background auto-refresh listeners
  useEffect(() => {
    fxSourceRef.current = state.fx.source;
  }, [state.fx.source]);

  // Automatically fetch latest NTD → PHP rate on mount, every 60s, and when returning online/focused
  useEffect(() => {
    const maybeAutoRefresh = (bypassThrottle = false) => {
      if (fxSourceRef.current === 'manual') return;
      const now = Date.now();
      if (!bypassThrottle && now - lastAutoFxAttemptRef.current < 15_000) return;
      lastAutoFxAttemptRef.current = now;
      void refreshExchangeRate(false, true);
    };

    maybeAutoRefresh(true);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        maybeAutoRefresh(true);
      }
    }, 60 * 1000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') maybeAutoRefresh(false);
    };
    const onFocus = () => maybeAutoRefresh(false);
    const onOnline = () => maybeAutoRefresh(true);

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [refreshExchangeRate]);

  const availableMonths = useMemo(
    () => getAvailableMonths(state.transactions, state.activeMonth),
    [state.transactions, state.activeMonth]
  );

  const pendingTaskCount = useMemo(
    () => state.tasks.filter((t) => !t.completed).length,
    [state.tasks]
  );

  // Transaction Handlers
  const handleAddTransaction = (tx: Omit<Transaction, 'id'>) => {
    const newTx: Transaction = {
      ...tx,
      id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const nextMonth = newTx.date.slice(0, 7) || state.activeMonth;
    setState((prev) => ({
      ...prev,
      activeMonth: nextMonth,
      transactions: [newTx, ...prev.transactions],
    }));
    if (user) {
      persist(createTransactionDoc(user.uid, newTx));
      if (nextMonth !== state.activeMonth) {
        persist(updateUserPreferences(user.uid, { activeMonth: nextMonth }));
      }
    }
    showToast(`Logged ${newTx.title} (${formatCurrency(newTx.amount, newTx.currency)}).`);
  };

  const handleUpdateTransaction = (updated: Transaction) => {
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.map((t) => (t.id === updated.id ? updated : t)),
    }));
    if (user) persist(updateTransactionDoc(user.uid, updated));
    showToast(`Updated "${updated.title}".`);
  };

  const handleDeleteTransaction = (id: string) => {
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
    if (user) persist(deleteTransactionDoc(user.uid, id));
    showToast('Transaction removed.');
  };

  const handleQuickRemittance = (
    ntdAmount: number,
    note: string,
    opts?: { title?: string; lockedRate?: number; convertedPhpAmount?: number }
  ) => {
    const today = new Date().toISOString().slice(0, 10);
    const date = today.startsWith(state.activeMonth) ? today : `${state.activeMonth}-15`;
    const lockedRate = opts?.lockedRate ?? state.fx.rate;
    const convertedPhp = opts?.convertedPhpAmount ?? ntdToPhp(ntdAmount, lockedRate);
    handleAddTransaction({
      title: opts?.title ?? 'Remittance to Philippines Vault',
      amount: ntdAmount,
      currency: 'NTD',
      type: 'remittance',
      category: 'Remittance',
      date,
      lockedRate,
      convertedPhpAmount: convertedPhp,
      note,
    });
  };

  const handleUpdateTargetRate = (rate: number) => {
    setState((prev) => ({ ...prev, targetRemittanceRate: rate }));
    if (user) persist(updateUserTargetRate(user.uid, rate));
    showToast(`Remittance FX alert set to 1 NTD = ${rate.toFixed(4)} PHP.`);
  };

  // Task Handlers
  const handleAddTask = (task: Omit<TaskItem, 'id'>) => {
    const newTask: TaskItem = {
      ...task,
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({ ...prev, tasks: [newTask, ...prev.tasks] }));
    if (user) persist(createTaskDoc(user.uid, newTask));
    showToast(`Added reminder "${newTask.title}".`);
  };

  const handleToggleTask = (id: string) => {
    const target = state.tasks.find((t) => t.id === id);
    const nextCompleted = target ? !target.completed : true;
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, completed: nextCompleted } : t)),
    }));
    if (user) persist(toggleTaskDoc(user.uid, id, nextCompleted));
  };

  const handlePayAndLogTask = (task: TaskItem) => {
    const today = new Date().toISOString().slice(0, 10);
    const date = today.startsWith(state.activeMonth) ? today : `${state.activeMonth}-15`;
    const newTx: Transaction | null =
      typeof task.amount === 'number' && task.amount > 0
        ? {
            id: `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            title: task.title,
            amount: task.amount,
            currency: task.currency,
            type: 'expense',
            category: task.category,
            date,
            note: 'Logged from bill reminder',
          }
        : null;

    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === task.id ? { ...t, completed: true } : t)),
      transactions: newTx ? [newTx, ...prev.transactions] : prev.transactions,
    }));
    if (user) {
      persist(toggleTaskDoc(user.uid, task.id, true));
      if (newTx) persist(createTransactionDoc(user.uid, newTx));
    }
    showToast(
      task.amount
        ? `Marked "${task.title}" paid & logged ${formatCurrency(task.amount, task.currency)}.`
        : `Marked "${task.title}" completed.`
    );
  };

  const handleDeleteTask = (id: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }));
    if (user) persist(deleteTaskDoc(user.uid, id));
    showToast('Reminder deleted.');
  };

  // Goal Handlers
  const handleAddGoal = (goal: Omit<SavingsGoal, 'id'>) => {
    const newGoal: SavingsGoal = {
      ...goal,
      id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({ ...prev, goals: [newGoal, ...prev.goals] }));
    if (user) persist(createGoalWithOptionalDeposit(user.uid, newGoal));
    showToast(`Created goal "${newGoal.title}".`);
  };

  const handleDepositGoal = (
    goalId: string,
    amount: number,
    date: string = new Date().toISOString().slice(0, 10),
    note?: string
  ) => {
    const targetGoal = state.goals.find((g) => g.id === goalId);
    if (!targetGoal) return;
    const deposit = {
      id: `dep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date,
      amount,
      note: note || 'Deposit added',
    };
    const nextCurrentAmount = targetGoal.currentAmount + amount;

    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => {
        if (g.id !== goalId) return g;
        const existingHistory = Array.isArray(g.depositHistory) ? g.depositHistory : [];
        return {
          ...g,
          currentAmount: nextCurrentAmount,
          depositHistory: [deposit, ...existingHistory],
        };
      }),
    }));
    if (user) persist(addGoalDepositAtomic(user.uid, goalId, nextCurrentAmount, deposit));
    showToast(`Added ${formatCurrency(amount, targetGoal.currency)} to "${targetGoal.title}".`);
  };

  const handleWithdrawGoal = (
    goalId: string,
    amount: number,
    date: string = new Date().toISOString().slice(0, 10),
    note?: string
  ) => {
    const targetGoal = state.goals.find((g) => g.id === goalId);
    if (!targetGoal) return;
    const withdrawAmt = Math.min(Math.abs(amount), targetGoal.currentAmount);
    if (!Number.isFinite(withdrawAmt) || withdrawAmt <= 0) return;

    const deposit = {
      id: `dep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date,
      amount: withdrawAmt,
      note: buildGoalWithdrawalNote(note),
    };
    const nextCurrentAmount = Math.max(0, targetGoal.currentAmount - withdrawAmt);

    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) => {
        if (g.id !== goalId) return g;
        const existingHistory = Array.isArray(g.depositHistory) ? g.depositHistory : [];
        return {
          ...g,
          currentAmount: nextCurrentAmount,
          depositHistory: [deposit, ...existingHistory],
        };
      }),
    }));
    if (user) persist(addGoalDepositAtomic(user.uid, goalId, nextCurrentAmount, deposit));
    showToast(`Withdrew ${formatCurrency(withdrawAmt, targetGoal.currency)} from "${targetGoal.title}".`);
  };

  const handleDeleteGoalDeposit = (goalId: string, depositId: string) => {
    const targetGoal = state.goals.find((g) => g.id === goalId);
    const existingHistory = targetGoal && Array.isArray(targetGoal.depositHistory)
      ? targetGoal.depositHistory
      : [];
    const removed = existingHistory.find((d) => d.id === depositId);
    if (!targetGoal || !removed) return;
    // Subtract signed amount: deleting a deposit decreases balance, deleting a withdrawal restores it
    const nextCurrentAmount = Math.max(0, targetGoal.currentAmount - getGoalEntrySignedAmount(removed));

    setState((prev) => ({
      ...prev,
      goals: prev.goals.map((g) =>
        g.id !== goalId
          ? g
          : {
              ...g,
              currentAmount: nextCurrentAmount,
              depositHistory: (g.depositHistory ?? []).filter((d) => d.id !== depositId),
            }
      ),
    }));
    if (user) persist(deleteGoalDepositAtomic(user.uid, goalId, nextCurrentAmount, depositId));
    showToast('Removed entry from goal history.');
  };

  const handleDeleteGoal = (goalId: string) => {
    const targetGoal = state.goals.find((g) => g.id === goalId);
    const depIds = (targetGoal?.depositHistory ?? []).map((d) => d.id);
    setState((prev) => ({
      ...prev,
      goals: prev.goals.filter((g) => g.id !== goalId),
    }));
    if (user) persist(deleteGoalWithDeposits(user.uid, goalId, depIds));
    showToast('Goal deleted.');
  };

  // AI Action Application
  const handleApplyAiAction = (action: ParsedAiAction) => {
    const today = new Date().toISOString().slice(0, 10);
    const defaultDate = today.startsWith(state.activeMonth) ? today : `${state.activeMonth}-15`;

    if (action.actionType === 'add_task') {
      handleAddTask({
        title: action.title,
        dueDate: action.dueDate || defaultDate,
        amount: action.amount,
        currency: action.currency,
        category: action.category || 'Rent & Utilities',
        priority: action.priority || 'medium',
        completed: false,
        note: action.note,
      });
      return;
    }

    if (action.actionType === 'add_goal_deposit' && action.amount) {
      const targetGoal =
        state.goals.find((g) => g.id === action.goalId) ??
        state.goals.find((g) => g.currency === action.currency);
      if (targetGoal) {
        handleDepositGoal(targetGoal.id, action.amount);
        return;
      }
    }

    if (action.amount && action.amount > 0) {
      const type = action.txType || 'expense';
      handleAddTransaction({
        title: action.title,
        amount: action.amount,
        currency: type === 'remittance' ? 'NTD' : action.currency,
        type,
        category: type === 'remittance' ? 'Remittance' : action.category || 'Other',
        date: action.date || defaultDate,
        note: action.note,
        ...(type === 'remittance'
          ? {
              lockedRate: state.fx.rate,
              convertedPhpAmount: ntdToPhp(action.amount, state.fx.rate),
            }
          : {}),
      });
    }
  };

  // Budget & Manual FX Save
  const handleSaveBudgets = (nextBudgets: BudgetLimits) => {
    setState((prev) => ({ ...prev, budgets: nextBudgets }));
    if (user) persist(updateUserBudgets(user.uid, nextBudgets));
    showToast('Updated monthly budget caps and opening balances.');
  };

  const handleSaveManualRate = (val: number) => {
    if (!Number.isFinite(val) || val <= 0.1 || val > 20) {
      showToast('Enter a valid NTD to PHP rate (e.g. 1.82).', 'error');
      return;
    }
    setState((prev) => ({
      ...prev,
      fx: {
        rate: Number(val.toFixed(4)),
        updatedAt: new Date().toISOString(),
        source: 'manual',
      },
    }));
    showToast(`Pinned custom FX rate: 1 NTD = ${val.toFixed(4)} PHP.`);
  };

  const handleUseAutoLiveRate = () => {
    setState((prev) => ({
      ...prev,
      fx: {
        ...prev.fx,
        source: 'cached',
      },
    }));
    fxSourceRef.current = 'cached';
    lastAutoFxAttemptRef.current = Date.now();
    void refreshExchangeRate(true, false);
  };

  const handleUpdateAssistantSettings = (patch: {
    assistantName: string;
    assistantAutoSpeak: boolean;
  }) => {
    const cleanName = patch.assistantName.trim().slice(0, 24) || 'Devey';
    setState((prev) => ({
      ...prev,
      assistantName: cleanName,
      assistantAutoSpeak: patch.assistantAutoSpeak,
    }));
    if (user) {
      persist(
        updateUserAssistantSettings(user.uid, {
          assistantName: cleanName,
          assistantAutoSpeak: patch.assistantAutoSpeak,
        })
      );
    }
    showToast(`Assistant updated: ${cleanName}.`);
  };

  // Journal, Personal To-Do & Planner handlers
  const handleSaveJournalEntry = (entry: JournalEntry, isNew: boolean) => {
    setState((prev) => {
      const existing = prev.journalEntries ?? [];
      const next = isNew
        ? [entry, ...existing]
        : existing.map((item) => (item.id === entry.id ? entry : item));
      return { ...prev, journalEntries: next };
    });
    if (user) persist(saveJournalEntryDoc(user.uid, entry, isNew));
    showToast(isNew ? 'Reflection saved.' : 'Reflection updated.');
  };

  const handleDeleteJournalEntry = (id: string) => {
    setState((prev) => ({
      ...prev,
      journalEntries: (prev.journalEntries ?? []).filter((e) => e.id !== id),
    }));
    if (user) persist(deleteJournalEntryDoc(user.uid, id));
    showToast('Reflection deleted.');
  };

  const handleAddPersonalTodo = (todo: Omit<PersonalTodo, 'id' | 'createdAt'>) => {
    const newTodo: PersonalTodo = {
      ...todo,
      id: `todo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      personalTodos: [newTodo, ...(prev.personalTodos ?? [])],
    }));
    if (user) persist(createPersonalTodoDoc(user.uid, newTodo));
  };

  const handleTogglePersonalTodo = (id: string) => {
    let nextDone = false;
    setState((prev) => ({
      ...prev,
      personalTodos: (prev.personalTodos ?? []).map((t) => {
        if (t.id === id) {
          nextDone = !t.done;
          return { ...t, done: nextDone };
        }
        return t;
      }),
    }));
    if (user) persist(togglePersonalTodoDoc(user.uid, id, nextDone));
  };

  const handleDeletePersonalTodo = (id: string) => {
    setState((prev) => ({
      ...prev,
      personalTodos: (prev.personalTodos ?? []).filter((t) => t.id !== id),
    }));
    if (user) persist(deletePersonalTodoDoc(user.uid, id));
  };

  const handleAddPlannerItem = (item: Omit<PlannerItem, 'id'>) => {
    const newItem: PlannerItem = {
      ...item,
      id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    setState((prev) => ({
      ...prev,
      plannerItems: [...(prev.plannerItems ?? []), newItem],
    }));
    if (user) persist(createPlannerItemDoc(user.uid, newItem));
  };

  const handleTogglePlannerItem = (id: string) => {
    let nextDone = false;
    setState((prev) => ({
      ...prev,
      plannerItems: (prev.plannerItems ?? []).map((p) => {
        if (p.id === id) {
          nextDone = !p.done;
          return { ...p, done: nextDone };
        }
        return p;
      }),
    }));
    if (user) persist(togglePlannerItemDoc(user.uid, id, nextDone));
  };

  const handleDeletePlannerItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      plannerItems: (prev.plannerItems ?? []).filter((p) => p.id !== id),
    }));
    if (user) persist(deletePlannerItemDoc(user.uid, id));
  };

  // Backup Export / Import (supports standard JSON + AES-256-GCM encrypted backups)
  const applyRestoredBackup = (parsed: unknown, label = 'Backup restored and synced to your account.') => {
    const validated = validateBackupPayload(parsed);
    if (!validated.ok) {
      showToast(validated.error, 'error');
      return false;
    }
    setState(validated.state);
    if (user) persist(importWorkspaceToFirestore(user.uid, validated.state));
    showToast(label);
    return true;
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `budgetledger-backup-${state.activeMonth}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported JSON backup file.');
  };

  const handleExportEncryptedBackup = async (passphrase: string) => {
    const envelope = await encryptWithPassphrase(JSON.stringify(state), passphrase);
    const blob = new Blob([JSON.stringify(envelope, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `budgetledger-backup-${state.activeMonth}.blenc.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported AES-256 encrypted backup file.');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const rawText = String(reader.result);
        if (isEncryptedEnvelope(rawText)) {
          setPendingEncryptedImport(rawText);
          setImportPassphrase('');
          setImportPassError(null);
          return;
        }
        const parsed = JSON.parse(rawText);
        applyRestoredBackup(parsed);
      } catch {
        showToast('Could not read JSON backup file.', 'error');
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleDecryptAndImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingEncryptedImport) return;
    setImportPassError(null);
    setDecryptingImport(true);
    try {
      const plaintext = await decryptWithPassphrase(pendingEncryptedImport, importPassphrase);
      const parsed = JSON.parse(plaintext);
      if (applyRestoredBackup(parsed, 'Encrypted backup unlocked and restored.')) {
        setPendingEncryptedImport(null);
        setImportPassphrase('');
      }
    } catch (err) {
      setImportPassError(err instanceof Error ? err.message : 'Wrong passphrase or corrupted file.');
    } finally {
      setDecryptingImport(false);
    }
  };

  const handleSelectTheme = (nextTheme: ThemeId) => {
    setState((prev) => ({ ...prev, theme: nextTheme }));
    if (user) persist(updateUserPreferences(user.uid, { theme: nextTheme }));
    showToast(`Switched theme to ${getThemeMeta(nextTheme).name}.`);
  };

  const handleSaveProfile = (
    patch: Pick<UserProfileData, 'displayName' | 'username' | 'phoneNumber' | 'photoUrl' | 'avatarPreset'>
  ) => {
    const nextProfile: UserProfileData = { ...profile, ...patch };
    setProfile(nextProfile);
    if (user) {
      persist(updateUserProfileDetails(user.uid, patch));
      const provider = user.providerData.some((p) => p.providerId === 'phone') ? 'phone' : 'google';
      syncRememberedMeta(user.uid, provider, nextProfile);
    } else if (localSession) {
      syncRememberedMeta(localSession.uid, 'local', nextProfile);
    } else if (phoneSession) {
      syncRememberedMeta(phoneSession.uid, 'phone', nextProfile);
    }
    showToast('Profile saved.');
  };

  const handleSaveSecurity = (
    patch: Pick<UserProfileData, 'lockEnabled' | 'pinHash' | 'pinSalt' | 'biometricEnabled' | 'biometricCredentialId'>
  ) => {
    const nextProfile: UserProfileData = { ...profile, ...patch };
    setProfile(nextProfile);
    if (user) {
      persist(updateUserSecuritySettings(user.uid, patch));
      const provider = user.providerData.some((p) => p.providerId === 'phone') ? 'phone' : 'google';
      syncRememberedMeta(user.uid, provider, nextProfile);
    } else if (localSession) {
      syncRememberedMeta(localSession.uid, 'local', nextProfile);
    } else if (phoneSession) {
      syncRememberedMeta(phoneSession.uid, 'phone', nextProfile);
    }
    showToast('Security settings updated.');
  };

  const openProfileModal = (tab: 'profile' | 'themes' | 'security' | 'settings' = 'settings') => {
    setProfileModalTab(tab);
    setProfileModalOpen(true);
    setMobileMenuOpen(false);
  };

  const handleSignOut = async () => {
    try {
      loadedWorkspaceUidRef.current = null;
      clearActiveLocalSession();
      clearActivePhoneSession();
      setLocalSession(null);
      setPhoneSession(null);
      if (user) {
        await unsubscribeCurrentDevicePush(user);
        await signOut(auth);
      } else {
        setState(createEmptyAppState());
        setProfile({
          displayName: '',
          username: '',
          email: '',
          phoneNumber: '',
          photoUrl: '',
          avatarPreset: 'sky',
          lockEnabled: false,
          biometricEnabled: false,
        });
      }
      setActiveTab('overview');
      setMobileMenuOpen(false);
      setProfileModalOpen(false);
      setIsLocked(false);
    } catch {
      showToast('Failed to sign out. Please try again.', 'error');
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      {/* Brand Wordmark + Custom Logo */}
      <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo className="w-8 h-8 shrink-0 shadow-sm rounded-[10px]" />
          <div className="leading-tight min-w-0">
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap block">
              BudgetLedger
            </span>
            <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 tracking-wide whitespace-nowrap block">
              TW NTD · PH PHP
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Workspace Nav */}
      <nav aria-label="Workspace sections" className="flex-1 p-3 space-y-4 overflow-y-auto">
        {NAV_GROUPS.map((group, groupIndex) => (
          <div key={group.title ?? `top-${groupIndex}`} className="space-y-1">
            {group.title && (
              <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400 dark:text-slate-500">
                {group.title}
              </p>
            )}
            {group.items.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateToTab(id)}
                  aria-current={active ? 'page' : undefined}
                  className={`bl-nav-item w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-sky-500/18 dark:text-sky-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/8'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                        active ? 'scale-110' : ''
                      }`}
                    />
                    <span className="truncate">{label}</span>
                  </span>
                  {id === 'tasks' && pendingTaskCount > 0 && (
                    <span className="text-xs font-mono-num opacity-75">{pendingTaskCount}</span>
                  )}
                  {id === 'community' && socialUnreadCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold font-mono-num flex items-center justify-center leading-none">
                      {socialUnreadCount > 9 ? '9+' : socialUnreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Minimal Sidebar Footer: Profile & Settings (FX, Install, Theme, Backups, Privacy, Help & Updates live inside Settings) */}
      {activeAccountUid && (
        <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => openProfileModal('settings')}
              aria-label="Open profile and settings"
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-xl p-1.5 -m-1.5 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <UserAvatar
                photoUrl={profile.photoUrl}
                displayName={profile.displayName || user?.displayName || profile.username || ''}
                email={profile.email || user?.email || profile.phoneNumber || ''}
                avatarPreset={profile.avatarPreset}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                  {profile.username ? `@${profile.username}` : profile.displayName || 'Account'}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {unreadUpdate && updateSettings.showUpdateBadge
                    ? 'Settings · Update available'
                    : profile.email ||
                      profile.phoneNumber ||
                      user?.email ||
                      (localSession ? 'Offline account' : '')}
                </p>
              </div>
              <Settings className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            <div className="flex items-center gap-0.5 shrink-0">
              {profile.lockEnabled && (profile.pinHash || profile.biometricEnabled) && (
                <button
                  type="button"
                  onClick={() => setIsLocked(true)}
                  aria-label="Lock workspace"
                  title="Lock workspace"
                  className="p-2 rounded-lg text-slate-500 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                title="Sign out"
                className="p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // Auth Readiness Gate
  if (!authReady || workspaceLoading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <BrandLogo className="w-11 h-11 shadow-md animate-pulse" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          {!authReady ? 'Checking session...' : 'Loading your private ledger...'}
        </p>
      </div>
    );
  }

  // Login Phase Gate
  if (!user && !localSession && !phoneSession) {
    return (
      <AuthScreen
        onLocalAuthenticated={handleLocalAuthenticated}
        onGoogleAuthenticated={handleGoogleAuthenticated}
      />
    );
  }

  // Returning User PIN / Biometric Lock Gate
  const hasValidLock =
    Boolean(profile.pinHash && profile.pinSalt) ||
    Boolean(profile.biometricEnabled && profile.biometricCredentialId);
  if (isLocked && hasValidLock) {
    return (
      <LockScreen
        profile={profile}
        onUnlock={() => setIsLocked(false)}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  if (workspaceError) {
    return (
      <div className="min-h-screen bg-[#0B1120] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4 text-center">
          <p className="text-sm font-semibold text-white">{workspaceError}</p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 text-xs font-medium"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Standalone Community Phase (hides BudgetLedger top bar, sidebar, drawer, and mobile bottom nav)
  if (activeTab === 'community') {
    return (
      <div className="min-h-screen bl-app-bg text-slate-900 dark:text-slate-100 overflow-x-clip">
        <CommunityView
          user={user}
          profile={profile}
          corridorNotificationsEnabled={notifPrefs.corridorEnabled}
          notifPermission={notifPermission}
          initialRoute={communityRoute}
          onRequestNotifications={() => void handleRequestNotifications()}
          onCorridorHeadsUp={(payload) =>
            showHeadsUpBanner({
              title: payload.title,
              body: payload.body,
              tone: payload.tone,
              targetTab: 'community',
              onOpen: payload.onOpen,
            })
          }
          onExit={() => navigateToTab('overview')}
          onUnreadChange={setSocialUnreadCount}
          onToast={(msg) => showToast(msg)}
          onRequestGoogleSignIn={() => {
            void signInWithPopup(auth, googleProvider)
              .then((cred) => handleGoogleAuthenticated(cred.user))
              .catch(() => showToast('Google sign-in was cancelled or blocked.', 'error'));
          }}
        />

        <OfflineIndicator />

        {bannerNotification && (
          <div
            role="alert"
            className="bl-banner-enter fixed top-[calc(0.75rem+env(safe-area-inset-top))] inset-x-3 sm:left-auto sm:right-5 sm:w-96 z-50 rounded-2xl border border-slate-700 bg-[#0F172A] text-white shadow-2xl p-3 flex items-start gap-3"
          >
            <button
              type="button"
              onClick={() => {
                const dest = bannerNotification.targetTab;
                const supportTab = bannerNotification.openSupportTab;
                const onOpen = bannerNotification.onOpen;
                setBannerNotification(null);
                if (onOpen) {
                  onOpen();
                } else if (supportTab) {
                  navigateToTab('overview');
                  openSupportModal(supportTab);
                } else {
                  navigateToTab(dest);
                }
              }}
              className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
            >
              <BrandLogo className="w-9 h-9 rounded-xl shrink-0 shadow-sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-white truncate">
                    {bannerNotification.title}
                  </p>
                  <span className="text-[10px] font-medium text-slate-400 shrink-0">now</span>
                </div>
                <p className="text-[11px] text-slate-200 mt-0.5 leading-snug line-clamp-2">
                  {bannerNotification.body}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setBannerNotification(null)}
              aria-label="Dismiss notification banner"
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {toast && (
          <div
            role="status"
            aria-live="polite"
            className={`bl-toast-enter fixed ${
              typeof navigator !== 'undefined' && !navigator.onLine
                ? 'bottom-[calc(7.5rem+env(safe-area-inset-bottom))] lg:bottom-14'
                : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5'
            } right-4 left-4 sm:left-auto lg:right-5 z-50 sm:max-w-sm rounded-xl border px-4 py-3 text-xs font-medium shadow-lg ${
              toast.tone === 'error'
                ? 'border-rose-500/40 bg-rose-950 text-rose-100'
                : 'border-slate-700 bg-slate-900 text-slate-100'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bl-app-bg text-slate-900 dark:text-slate-100 flex overflow-x-clip">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r bl-sidebar-bg sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Sidebar (supports left-edge swipe shortcut + smooth open/close) */}
      <div
        aria-hidden={!mobileMenuOpen && drawerDragX === null}
        inert={(!mobileMenuOpen && drawerDragX === null) || undefined}
        className={`fixed inset-0 z-40 lg:hidden flex ${
          mobileMenuOpen || drawerDragX !== null ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <div
          className={`bl-drawer-backdrop fixed inset-0 bg-slate-950/60 backdrop-blur-xs ${
            mobileMenuOpen ? 'opacity-100' : 'opacity-0'
          }`}
          style={
            drawerDragX !== null
              ? {
                  transition: 'none',
                  opacity: mobileMenuOpen
                    ? Math.max(0, 1 + drawerDragX / 288)
                    : Math.min(1, drawerDragX / 288),
                }
              : undefined
          }
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          data-open={mobileMenuOpen ? 'true' : 'false'}
          className={`bl-drawer-panel relative z-10 w-72 max-w-[82vw] bl-sidebar-bg border-r h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${
            mobileMenuOpen || drawerDragX !== null ? 'shadow-2xl' : 'shadow-none'
          }`}
          style={
            drawerDragX !== null
              ? {
                  transition: 'none',
                  transform: mobileMenuOpen
                    ? `translate3d(${drawerDragX}px, 0, 0)`
                    : `translate3d(calc(-100% + ${drawerDragX}px), 0, 0)`,
                }
              : undefined
          }
        >
          {sidebarContent}
        </aside>
      </div>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract (single-row, concise, safe-area aware for installed PWA) */}
        <header className="sticky top-0 z-20 border-b bl-header-bg backdrop-blur-xl pt-[env(safe-area-inset-top)]">
          <div className="h-14 sm:h-16 px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-1.5 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 shrink-0 cursor-pointer"
              >
                <Menu className="w-5 h-5" />
              </button>
              <h1 className="text-[17px] sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap truncate">
                <span className="sm:hidden">{MOBILE_VIEW_TITLES[activeTab]}</span>
                <span className="hidden sm:inline">{VIEW_TITLES[activeTab]}</span>
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => navigateToTab('community')}
                aria-label={`Open Community${socialUnreadCount > 0 ? ` (${socialUnreadCount} unread)` : ''}`}
                title="Open Community"
                className="relative w-9 h-9 sm:w-auto sm:h-auto sm:p-2 rounded-full sm:rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <Users className="w-4 h-4" />
                {socialUnreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold font-mono-num flex items-center justify-center leading-none ring-2 ring-white dark:ring-slate-900"
                  >
                    {socialUnreadCount > 9 ? '9+' : socialUnreadCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setNotificationsModalOpen(true)}
                aria-label="Notifications and alerts"
                className="relative w-9 h-9 sm:w-auto sm:h-auto sm:p-2 rounded-full sm:rounded-xl bl-card-inset text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {activeAlerts.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-900"
                  />
                )}
              </button>

              <select
                aria-label="Active month filter"
                value={state.activeMonth}
                onChange={(e) => {
                  const nextMonth = e.target.value;
                  setState((prev) => ({ ...prev, activeMonth: nextMonth }));
                  if (user) persist(updateUserPreferences(user.uid, { activeMonth: nextMonth }));
                }}
                className="hidden sm:block px-3 py-2 text-sm font-medium rounded-xl bl-card-inset text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              >
                {availableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    {formatMonthLabel(ym)}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setAiModalOpen(true)}
                aria-label={
                  state.assistantName?.trim() && state.assistantName.trim() !== 'BudgetLedger AI'
                    ? state.assistantName.trim()
                    : 'Devey'
                }
                className="inline-flex items-center justify-center sm:gap-1.5 w-9 h-9 sm:w-auto sm:h-auto p-0.5 sm:pl-2 sm:pr-3.5 sm:py-1.5 rounded-full sm:rounded-xl bl-accent-btn text-white text-sm font-semibold active:scale-95 transition-transform whitespace-nowrap shrink-0 cursor-pointer max-w-[160px] ring-2 ring-sky-400/30 sm:ring-0"
              >
                <DeveyAvatar size="xs" mood="idle" />
                <span className="hidden sm:inline truncate">
                  {state.assistantName?.trim() && state.assistantName.trim() !== 'BudgetLedger AI'
                    ? state.assistantName.trim()
                    : 'Devey'}
                </span>
              </button>
            </div>
          </div>

          {/* Slim mobile-only period strip so top title row stays airy and unclipped */}
          {activeTab !== 'calculator' && (
            <div className="sm:hidden px-4 py-1.5 border-t border-slate-200/60 dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400 font-medium">Active period</span>
              <select
                aria-label="Active month filter (mobile)"
                value={state.activeMonth}
                onChange={(e) => {
                  const nextMonth = e.target.value;
                  setState((prev) => ({ ...prev, activeMonth: nextMonth }));
                  if (user) persist(updateUserPreferences(user.uid, { activeMonth: nextMonth }));
                }}
                className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer text-right pr-1"
              >
                {availableMonths.map((ym) => (
                  <option
                    key={ym}
                    value={ym}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {formatMonthLabel(ym)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </header>

        {/* Active View Viewport (supports horizontal swipe between tabs on mobile) */}
        <main
          onTouchStart={handleMainTouchStart}
          onTouchEnd={handleMainTouchEnd}
          className="flex-1 p-3.5 sm:p-6 lg:p-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-8 max-w-[1360px] w-full mx-auto"
        >
          <div
            key={activeTab}
            className={
              navDirection === 'next'
                ? 'bl-page-enter-next'
                : navDirection === 'prev'
                  ? 'bl-page-enter-prev'
                  : 'bl-page-enter'
            }
          >
            {activeTab === 'overview' && (
              <OverviewView
                state={state}
                favoriteBranch={favoriteBranch}
                rateRefreshing={rateRefreshing}
                pendingTaskCount={pendingTaskCount}
                onRefreshRate={() => void refreshExchangeRate(true, false)}
                onUseAutoLiveRate={handleUseAutoLiveRate}
                onOpenFavoriteBranch={() => setFavoriteBranchModalOpen(true)}
                onOpenSettings={() => openProfileModal('settings')}
                onNavigate={navigateToTab}
                onOpenBudgetModal={() => setBudgetModalOpen(true)}
                onQuickRemittance={handleQuickRemittance}
                onPayAndLogTask={handlePayAndLogTask}
              />
            )}

          {activeTab === 'ledger' && (
            <LedgerView
              transactions={state.transactions}
              activeMonth={state.activeMonth}
              exchangeRate={state.fx.rate}
              onAddTransaction={handleAddTransaction}
              onUpdateTransaction={handleUpdateTransaction}
              onDeleteTransaction={handleDeleteTransaction}
              onOpenBudgetModal={() => setBudgetModalOpen(true)}
            />
          )}

          {activeTab === 'remittances' && (
            <RemittancesView
              transactions={state.transactions}
              liveRate={state.fx.rate}
              targetRate={state.targetRemittanceRate ?? DEFAULT_TARGET_REMITTANCE_RATE}
              activeMonth={state.activeMonth}
              theme={themePolarity}
              favoriteBranch={favoriteBranch}
              onOpenFavoriteBranch={() => setFavoriteBranchModalOpen(true)}
              notificationsEnabled={notifPermission === 'granted'}
              onOpenNotifications={() => setNotificationsModalOpen(true)}
              onUpdateTargetRate={handleUpdateTargetRate}
              onLogRemittance={handleAddTransaction}
              onDeleteTransaction={handleDeleteTransaction}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksView
              tasks={state.tasks}
              activeMonth={state.activeMonth}
              onAddTask={handleAddTask}
              onToggleTask={handleToggleTask}
              onPayAndLogTask={handlePayAndLogTask}
              onDeleteTask={handleDeleteTask}
            />
          )}

          {activeTab === 'goals' && (
            <GoalsView
              goals={state.goals}
              exchangeRate={state.fx.rate}
              theme={themePolarity}
              onAddGoal={handleAddGoal}
              onDepositGoal={handleDepositGoal}
              onWithdrawGoal={handleWithdrawGoal}
              onDeleteDeposit={handleDeleteGoalDeposit}
              onDeleteGoal={handleDeleteGoal}
            />
          )}

          {activeTab === 'journal' && (
            <JournalView
              journalEntries={state.journalEntries ?? []}
              personalTodos={state.personalTodos ?? []}
              plannerItems={state.plannerItems ?? []}
              bills={state.tasks}
              onSaveJournalEntry={handleSaveJournalEntry}
              onDeleteJournalEntry={handleDeleteJournalEntry}
              onAddTodo={handleAddPersonalTodo}
              onToggleTodo={handleTogglePersonalTodo}
              onDeleteTodo={handleDeletePersonalTodo}
              onAddPlannerItem={handleAddPlannerItem}
              onTogglePlannerItem={handleTogglePlannerItem}
              onDeletePlannerItem={handleDeletePlannerItem}
            />
          )}

            {activeTab === 'calculator' && (
              <CalculatorView exchangeRate={state.fx.rate} theme={themePolarity} />
            )}
          </div>
        </main>
      </div>

      {/* Modals */}
      <AiAssistantModal
        open={aiModalOpen}
        state={state}
        assistantName={
          state.assistantName?.trim() && state.assistantName.trim() !== 'BudgetLedger AI'
            ? state.assistantName.trim()
            : 'Devey'
        }
        autoSpeak={state.assistantAutoSpeak ?? true}
        onUpdateAssistantSettings={handleUpdateAssistantSettings}
        onClose={() => setAiModalOpen(false)}
        onApplyAction={handleApplyAiAction}
      />

      <BudgetModal
        open={budgetModalOpen}
        budgets={state.budgets}
        onClose={() => setBudgetModalOpen(false)}
        onSave={handleSaveBudgets}
      />

      <NotificationsModal
        open={notificationsModalOpen}
        permission={notifPermission}
        prefs={notifPrefs}
        alerts={activeAlerts}
        backgroundPushStatus={backgroundPushStatus}
        onClose={() => setNotificationsModalOpen(false)}
        onRequestPermission={() => void handleRequestNotifications()}
        onTogglePref={handleToggleNotifPref}
        onSendTestNotification={() => void handleSendTestNotification()}
        onOpenAlertTarget={(tab) => {
          setNotificationsModalOpen(false);
          navigateToTab(tab);
        }}
      />

      <PrivacyModal
        open={privacyModalOpen}
        onClose={() => setPrivacyModalOpen(false)}
        canExportEncrypted={Boolean(activeAccountUid)}
        onExportEncrypted={handleExportEncryptedBackup}
        localEncryptionActive={localEncryptionActive}
      />

      <SupportInfoModal
        open={supportModalOpen}
        initialTab={supportModalTab}
        onClose={() => setSupportModalOpen(false)}
        updateSettings={updateSettings}
        onChangeUpdateSettings={handleUpdateSettingsChange}
        onMarkUpdatesRead={handleMarkUpdatesRead}
        onOpenPrivacy={() => setPrivacyModalOpen(true)}
        onCheckForUpdate={handleCheckForUpdate}
      />

      {(() => {
        const currentProvider: LocalCredentialProvider = user
          ? user.providerData.some((p) => p.providerId === 'phone')
            ? 'phone'
            : 'google'
          : phoneSession
            ? 'phone'
            : localSession?.linkedProvider ?? 'local';
        const needsCredentialSetup =
          credentialRevision >= 0 &&
          Boolean(user || phoneSession) &&
          Boolean(activeAccountUid) &&
          !workspaceLoading &&
          !isLocked &&
          !hasLocalCredentialsForUid(activeAccountUid);

        return (
          <>
            <UsernamePasswordSetupModal
              open={needsCredentialSetup}
              uid={activeAccountUid || ''}
              provider={currentProvider}
              profile={profile}
              appVersion={APP_VERSION}
              onComplete={handleCredentialSetupComplete}
              onSignOut={() => void handleSignOut()}
            />

            <WhatsNewPopupModal
              open={whatsNewPopupOpen && !isLocked && !needsCredentialSetup && Boolean(activeAccountUid)}
              releases={getUnreadReleases(updateSettings.lastSeenVersion, APP_RELEASES)}
              liveUpdate={liveUpdate}
        onDismiss={() => {
          setWhatsNewPopupOpen(false);
          if (!liveUpdate) {
            handleMarkUpdatesRead();
          }
        }}
        onViewAll={() => {
          setWhatsNewPopupOpen(false);
          handleMarkUpdatesRead();
          setSupportModalTab('updates');
          setSupportModalOpen(true);
        }}
        onReloadForUpdate={() => {
          void (async () => {
            try {
              if ('serviceWorker' in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((r) => r.update()));
                for (const reg of regs) {
                  reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
                }
              }
              if ('caches' in window) {
                const keys = await caches.keys();
                await Promise.all(keys.map((k) => caches.delete(k)));
              }
            } catch {
              // Reload anyway
            }
            window.location.reload();
          })();
        }}
            />
          </>
        );
      })()}

      {pendingEncryptedImport && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
          onClick={() => setPendingEncryptedImport(null)}
        >
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Unlock encrypted backup"
            onSubmit={(e) => void handleDecryptAndImport(e)}
            onClick={(e) => e.stopPropagation()}
            className="bl-popover-enter w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] p-5 shadow-2xl space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Unlock Encrypted Backup
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter the passphrase you used when exporting this AES-256 encrypted backup.
              </p>
            </div>
            <input
              type="password"
              aria-label="Encrypted backup passphrase"
              placeholder="Enter passphrase"
              value={importPassphrase}
              onChange={(e) => setImportPassphrase(e.target.value)}
              autoFocus
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
            {importPassError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                {importPassError}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingEncryptedImport(null)}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={decryptingImport || !importPassphrase}
                className="bl-accent-btn px-4 py-2 rounded-lg text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {decryptingImport ? 'Decrypting...' : 'Restore Backup'}
              </button>
            </div>
          </form>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportJson}
        className="hidden"
      />

      {activeAccountUid && (
        <ProfileSettingsModal
          open={profileModalOpen}
          initialTab={profileModalTab}
          uid={activeAccountUid}
          profile={profile}
          currentTheme={state.theme}
          onClose={() => setProfileModalOpen(false)}
          onSelectTheme={handleSelectTheme}
          onSaveProfile={handleSaveProfile}
          onSaveSecurity={handleSaveSecurity}
          onLockNow={() => setIsLocked(true)}
          onOpenBudgetModal={() => setBudgetModalOpen(true)}
          onOpenSupportInfo={openSupportModal}
          onOpenPrivacy={() => setPrivacyModalOpen(true)}
          localEncryptionActive={localEncryptionActive}
          localAccountUid={
            activeAccountUid && hasLocalCredentialsForUid(activeAccountUid)
              ? activeAccountUid
              : null
          }
          fx={state.fx}
          rateRefreshing={rateRefreshing}
          onRefreshRate={() => void refreshExchangeRate(true, false)}
          onSaveManualRate={handleSaveManualRate}
          appVersion={APP_VERSION}
          hasUnreadUpdate={unreadUpdate && updateSettings.showUpdateBadge}
          onExportJson={handleExportJson}
          onTriggerImport={() => fileInputRef.current?.click()}
          onSignOut={() => void handleSignOut()}
        />
      )}

      <FavoriteBranchModal
        open={favoriteBranchModalOpen}
        branch={favoriteBranch}
        liveRate={state.fx.rate}
        onClose={() => setFavoriteBranchModalOpen(false)}
        onSave={handleSaveFavoriteBranch}
      />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t bl-bottom-nav backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="relative grid grid-cols-6 h-16 px-1">
          {/* Smooth sliding top active indicator bar */}
          {MOBILE_BOTTOM_NAV_ITEMS.some((i) => i.id === activeTab) && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1 left-1 h-0.5 rounded-full bg-sky-500 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                width: 'calc((100% - 0.5rem) / 6)',
                transform: `translate3d(${
                  MOBILE_BOTTOM_NAV_ITEMS.findIndex((i) => i.id === activeTab) * 100
                }%, 0, 0) scaleX(0.5)`,
              }}
            />
          )}
          {MOBILE_BOTTOM_NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            const showCount = id === 'tasks' && pendingTaskCount > 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateToTab(id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-semibold transition-all duration-200 active:scale-90 cursor-pointer ${
                  active
                    ? 'text-sky-600 dark:text-sky-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <span
                  className={`relative flex items-center justify-center w-9 h-7 rounded-xl transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    active ? 'bg-sky-500/14 scale-105' : 'scale-100'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                  {showCount && (
                    <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold font-mono-num flex items-center justify-center leading-none">
                      {pendingTaskCount > 9 ? '9+' : pendingTaskCount}
                    </span>
                  )}
                </span>
                <span className="leading-none truncate max-w-full px-0.5">{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Phone Heads-Up Top Notification Pop-Up Banner */}
      {bannerNotification && (
        <div
          role="alert"
          className="bl-banner-enter fixed top-[calc(0.75rem+env(safe-area-inset-top))] inset-x-3 sm:left-auto sm:right-5 sm:w-96 z-50 rounded-2xl border border-slate-700 bg-[#0F172A] text-white shadow-2xl p-3 flex items-start gap-3"
        >
          <button
            type="button"
            onClick={() => {
              const dest = bannerNotification.targetTab;
              const supportTab = bannerNotification.openSupportTab;
              const onOpen = bannerNotification.onOpen;
              setBannerNotification(null);
              if (onOpen) {
                onOpen();
              } else if (supportTab) {
                openSupportModal(supportTab);
              } else {
                navigateToTab(dest);
              }
            }}
            className="flex items-start gap-3 flex-1 min-w-0 text-left cursor-pointer"
          >
            <BrandLogo className="w-9 h-9 rounded-xl shrink-0 shadow-sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white truncate">
                  {bannerNotification.title}
                </p>
                <span className="text-[10px] font-medium text-slate-400 shrink-0">now</span>
              </div>
              <p className="text-[11px] text-slate-200 mt-0.5 leading-snug line-clamp-2">
                {bannerNotification.body}
              </p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setBannerNotification(null)}
            aria-label="Dismiss notification banner"
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Non-blocking Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`bl-toast-enter fixed ${
            typeof navigator !== 'undefined' && !navigator.onLine
              ? 'bottom-[calc(7.5rem+env(safe-area-inset-bottom))] lg:bottom-14'
              : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5'
          } right-4 left-4 sm:left-auto lg:right-5 z-50 sm:max-w-sm rounded-xl border px-4 py-3 text-xs font-medium shadow-lg ${
            toast.tone === 'error'
              ? 'border-rose-500/40 bg-rose-950 text-rose-100'
              : 'border-slate-700 bg-slate-900 text-slate-100'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
