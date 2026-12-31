import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Film,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Menu,
  MonitorPlay,
  Palette,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  fetchStorageInfo,
  logoutServerAccount,
  syncFirebaseSession,
  type LaptopStorageInfo,
} from '../lib/laptopClient';
import { auth, googleProvider } from '../lib/firebase';
import {
  adminDeleteSocialPost,
  deleteSocialReport,
  grantCustomBadge,
  isAdminSessionUser,
  revokeGreenBadge,
  subscribeAdminPromoItems,
  subscribeSocialReports,
  subscribeVerifiedBadges,
  updateSocialReportStatus,
  type CustomBadgeInput,
} from '../lib/adminStore';
import { listSocialProfiles, subscribeSocialPosts } from '../lib/socialStore';
import type {
  AdminPromoItem,
  SocialPost,
  SocialProfile,
  SocialReportRecord,
  SocialReportStatus,
  VerifiedBadge,
} from '../types';
import { formatRelativeSocialTime } from '../utils/social';
import { resolveBadgeLabel } from '../utils/badges';
import {
  computeSecurityScore,
  type SecurityPostureResponse,
} from '../utils/securityScore';
import { verifyFirebaseStorageRulesLive } from '../lib/storageUpload';
import {
  exportLaptopCommunityBackup,
  importLaptopCommunityBackup,
  pullFirestoreCommunityForAdmin,
  type CommunityArchivePayload,
  type CommunityImportCounts,
} from '../lib/communityMigration';
import { AdminAnalyticsView } from './AdminAnalyticsView';
import { AdminCodeAnalyticsView } from './AdminCodeAnalyticsView';
import { AdminLiveAppView } from './AdminLiveAppView';
import { AdminPromoManager } from './AdminPromoManager';
import { AdminSecurityDashboard } from './AdminSecurityDashboard';
import { AdminServerSystemView } from './AdminServerSystemView';
import { AdminStorageObservabilityView } from './AdminStorageObservabilityView';
import { BadgeCustomizerModal } from './BadgeCustomizerModal';
import { UserAvatar } from './UserAvatar';
import { VerifiedBadge as VerifiedBadgeIcon } from './VerifiedBadge';
import { formatStorageBytes } from '../utils/storageObservability';

type AdminSection =
  | 'overview'
  | 'analytics'
  | 'live'
  | 'videos'
  | 'ads'
  | 'members'
  | 'reports'
  | 'security'
  | 'server'
  | 'storage'
  | 'code';

type SecurityMode = 'checking' | 'setup-required' | 'configured' | 'env';

interface ToastState {
  message: string;
  tone: 'success' | 'error' | 'info';
}

const REASON_LABELS: Record<string, string> = {
  harassment: 'Harassment / Abuse',
  spam: 'Spam / Scam',
  inappropriate: 'Inappropriate Content',
  impersonation: 'Impersonation',
  other: 'Safety Concern',
};

const SECTION_META: Record<AdminSection, { group: string; label: string }> = {
  overview: { group: 'Workspace', label: 'Overview' },
  analytics: { group: 'Workspace', label: 'Analytics' },
  live: { group: 'Workspace', label: 'Live App' },
  videos: { group: 'Content', label: 'Video Showcase' },
  ads: { group: 'Content', label: 'Advertisements' },
  members: { group: 'Community', label: 'Members & Badges' },
  reports: { group: 'Community', label: 'Moderation Queue' },
  security: { group: 'System', label: 'Security' },
  server: { group: 'System', label: 'Server System' },
  storage: { group: 'System', label: 'Storage Observability' },
  code: { group: 'System', label: 'Code Analytics' },
};

export const StandaloneAdminApp: React.FC = () => {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [storageInfo, setStorageInfo] = useState<LaptopStorageInfo | null>(null);

  // Second-layer server-verified Admin Username & Password lock (token kept in JS memory ONLY)
  const [secMode, setSecMode] = useState<SecurityMode>('checking');
  const [secToken, setSecToken] = useState<string | null>(null);
  const [secUsername, setSecUsername] = useState('');
  const [secActiveUser, setSecActiveUser] = useState<string>('');
  const [secPassword, setSecPassword] = useState('');
  const [secConfirmPassword, setSecConfirmPassword] = useState('');
  const [secShowPassword, setSecShowPassword] = useState(false);
  const [secBusy, setSecBusy] = useState(false);
  const [secError, setSecError] = useState<string | null>(null);
  const [secLockedOut, setSecLockedOut] = useState(0);
  const [secUpdatedAtMs, setSecUpdatedAtMs] = useState<number | null>(null);

  // Change username/password state inside Security tab
  const [chgCurrentPass, setChgCurrentPass] = useState('');
  const [chgNewUser, setChgNewUser] = useState('');
  const [chgNewPass, setChgNewPass] = useState('');
  const [chgBusy, setChgBusy] = useState(false);
  const [chgMsg, setChgMsg] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);

  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showDockedPreview, setShowDockedPreview] = useState(false);

  const [reports, setReports] = useState<SocialReportRecord[]>([]);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | SocialReportStatus>('open');
  const [reportQuery, setReportQuery] = useState('');

  const [profiles, setProfiles] = useState<SocialProfile[]>([]);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [promoItems, setPromoItems] = useState<AdminPromoItem[]>([]);
  const [badges, setBadges] = useState<Map<string, VerifiedBadge>>(() => new Map());
  const [memberQuery, setMemberQuery] = useState('');
  const [memberFilter, setMemberFilter] = useState<'all' | 'badged' | 'standard'>('all');

  const [busyId, setBusyId] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [storageStatus, setStorageStatus] = useState<'checking' | 'persistent' | 'ephemeral'>(
    'checking'
  );
  const [storageRulesLiveStatus, setStorageRulesLiveStatus] = useState<
    'checking' | 'verified' | 'unpublished' | 'error'
  >('checking');
  const [toast, setToast] = useState<ToastState | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [posture, setPosture] = useState<SecurityPostureResponse | null>(null);
  const [postureLoading, setPostureLoading] = useState(false);
  const [postureError, setPostureError] = useState<string | null>(null);
  const [postureTick, setPostureTick] = useState(0);
  const [customizingMember, setCustomizingMember] = useState<SocialProfile | null>(null);
  const [migrateBusy, setMigrateBusy] = useState<'firestore' | 'export' | 'restore' | null>(null);
  const [migrationSummary, setMigrationSummary] = useState<CommunityImportCounts | null>(null);

  const showToast = (message: string, tone: ToastState['tone'] = 'info') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3400);
  };

  useEffect(() => {
    document.title = 'BudgetLedger Admin Console';
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      void (async () => {
        if (nextUser) {
          await syncFirebaseSession(nextUser).catch(() => undefined);
        } else {
          await syncFirebaseSession(null).catch(() => undefined);
        }
        setUser(nextUser);
        setAuthReady(true);
      })();
    });
    return () => unsub();
  }, []);

  const authorized = useMemo(() => isAdminSessionUser(user), [user]);

  // Check second-layer server security status when admin session is verified
  useEffect(() => {
    if (!authorized || !user) {
      setSecToken(null);
      return;
    }
    let cancelled = false;
    setSecMode('checking');
    void fetch('/api/admin/security/status', {
      cache: 'no-store',
      credentials: 'include',
      headers: {
        ...(secToken ? { Authorization: `Bearer ${secToken}` } : {}),
      },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            mode?: SecurityMode;
            unlocked?: boolean;
            username?: string;
            lockedOutSeconds?: number;
            updatedAtMs?: number | null;
          } | null
        ) => {
          if (cancelled || !data) return;
          setSecMode(data.mode || 'setup-required');
          setSecLockedOut(data.lockedOutSeconds || 0);
          setSecUpdatedAtMs(data.updatedAtMs ?? null);
          if (data.unlocked && data.username) {
            setSecActiveUser(data.username);
          }
        }
      )
      .catch(() => {
        if (!cancelled) setSecMode('setup-required');
      });
    return () => {
      cancelled = true;
    };
  }, [authorized, user]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (secLockedOut <= 0) return;
    const timer = window.setInterval(() => {
      setSecLockedOut((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secLockedOut]);

  const unlocked = authorized && Boolean(secToken);

  useEffect(() => {
    if (!unlocked) return;
    setReportsLoading(true);
    setReportsError(null);

    const unsubReports = subscribeSocialReports(
      (next) => {
        setReports(next);
        setReportsLoading(false);
      },
      (err) => {
        setReportsError(err.message || 'Could not load reports right now.');
        setReportsLoading(false);
      }
    );

    const unsubBadges = subscribeVerifiedBadges(setBadges);
    const unsubPosts = subscribeSocialPosts(setPosts);
    const unsubPromos = subscribeAdminPromoItems(setPromoItems);

    void listSocialProfiles(150)
      .then((list) => setProfiles(list))
      .catch(() => setProfiles([]));

    setStorageStatus('checking');
    void fetch('/api/social/storage-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { persistent?: boolean } | null) => {
        setStorageStatus(data?.persistent ? 'persistent' : 'ephemeral');
      })
      .catch(() => setStorageStatus('ephemeral'));

    return () => {
      unsubReports();
      unsubBadges();
      unsubPosts();
      unsubPromos();
    };
  }, [unlocked, refreshTick]);

  // Fetch live server security posture whenever console is unlocked or refreshed
  useEffect(() => {
    if (!unlocked || !user || !secToken) {
      setPosture(null);
      return;
    }
    let cancelled = false;
    setPostureLoading(true);
    setPostureError(null);
    setStorageRulesLiveStatus('checking');
    void verifyFirebaseStorageRulesLive().then((result) => {
      if (!cancelled) setStorageRulesLiveStatus(result);
    });
    void fetchStorageInfo()
      .then((info) => {
        if (!cancelled) setStorageInfo(info);
      })
      .catch(() => {});
    void fetch('/api/admin/security/posture', {
      cache: 'no-store',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${secToken}`,
      },
    })
      .then(async (res) => {
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'Could not load live security metrics.');
        }
        return (await res.json()) as SecurityPostureResponse;
      })
      .then((data) => {
        if (!cancelled) setPosture(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setPostureError(
            err instanceof Error ? err.message : 'Could not load live security metrics.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setPostureLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [unlocked, user, secToken, refreshTick, postureTick]);

  const profileMap = useMemo(() => {
    const map = new Map<string, SocialProfile>();
    for (const p of profiles) map.set(p.uid, p);
    return map;
  }, [profiles]);

  const postMap = useMemo(() => {
    const map = new Map<string, SocialPost>();
    for (const post of posts) map.set(post.id, post);
    return map;
  }, [posts]);

  const openCount = useMemo(() => reports.filter((r) => r.status === 'open').length, [reports]);
  const resolvedCount = useMemo(
    () => reports.filter((r) => r.status === 'resolved' || r.status === 'dismissed').length,
    [reports]
  );
  const activeAdCount = useMemo(
    () => promoItems.filter((i) => i.kind === 'ad' && i.active).length,
    [promoItems]
  );
  const totalAdCount = useMemo(
    () => promoItems.filter((i) => i.kind === 'ad').length,
    [promoItems]
  );
  const showcaseVideoCount = useMemo(
    () => promoItems.filter((i) => i.kind === 'video_showcase').length,
    [promoItems]
  );
  const communityVideos = useMemo(
    () => posts.filter((p) => p.mediaType === 'video'),
    [posts]
  );
  const serverDiskVideos = useMemo(
    () => communityVideos.filter((p) => p.mediaUrl.startsWith('/api/social/media/')),
    [communityVideos]
  );
  const serverVideoCount = serverDiskVideos.length;
  const cloudVideoCount = 0;

  const securityScore = useMemo(
    () =>
      computeSecurityScore({
        posture,
        cloudVideoCount,
        serverVideoCount,
        openReportCount: openCount,
        storageStatus,
        storageRulesLiveStatus,
        adminGoogleVerified: authorized,
        consoleUnlocked: unlocked,
      }),
    [
      posture,
      cloudVideoCount,
      serverVideoCount,
      openCount,
      storageStatus,
      storageRulesLiveStatus,
      authorized,
      unlocked,
    ]
  );

  const filteredReports = useMemo(() => {
    const q = reportQuery.trim().toLowerCase();
    return reports.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      const reporter = profileMap.get(r.reporterId);
      const targetUser = r.targetUserId ? profileMap.get(r.targetUserId) : undefined;
      return (
        (REASON_LABELS[r.reason] || r.reason).toLowerCase().includes(q) ||
        (r.details || '').toLowerCase().includes(q) ||
        (reporter?.displayName || '').toLowerCase().includes(q) ||
        (targetUser?.displayName || '').toLowerCase().includes(q)
      );
    });
  }, [reports, statusFilter, reportQuery, profileMap]);

  const filteredProfiles = useMemo(() => {
    const q = memberQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      const hasBadge = badges.has(p.uid);
      if (memberFilter === 'badged' && !hasBadge) return false;
      if (memberFilter === 'standard' && hasBadge) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.username.toLowerCase().includes(q) ||
        p.uid.toLowerCase().includes(q) ||
        (p.locationTag || '').toLowerCase().includes(q)
      );
    });
  }, [profiles, badges, memberFilter, memberQuery]);

  const recentReports = useMemo(() => reports.slice(0, 5), [reports]);
  const recentPosts = useMemo(() => posts.slice(0, 6), [posts]);

  const navigate = (next: AdminSection) => {
    setSection(next);
    setMobileNavOpen(false);
  };

  const handleGoogleAdminSignIn = async () => {
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await syncFirebaseSession(cred.user).catch(() => undefined);
      setUser(cred.user);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in popup was closed before completing.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup blocked by browser. Allow popups for this site and try again.');
      } else {
        setAuthError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not authenticate with Google.'
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLockConsole = async () => {
    setSecToken(null);
    setSecPassword('');
    setSecConfirmPassword('');
    setSecError(null);
    setShowDockedPreview(false);
    if (user) {
      await fetch('/api/admin/security/logout', {
        method: 'POST',
        credentials: 'include',
      }).catch(() => {});
    }
  };

  const handleSignOut = async () => {
    await handleLockConsole();
    await signOut(auth).catch(() => {});
    await logoutServerAccount().catch(() => {});
    setUser(null);
  };

  const handleSecuritySetupOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (secBusy || secLockedOut > 0 || !user) return;
    setSecError(null);

    if (secMode === 'setup-required') {
      if (secUsername.trim().length < 3) {
        setSecError('Username must be at least 3 characters.');
        return;
      }
      if (secPassword.length < 8) {
        setSecError('Password must be at least 8 characters.');
        return;
      }
      if (secPassword !== secConfirmPassword) {
        setSecError('Passwords do not match.');
        return;
      }
    }

    setSecBusy(true);
    try {
      const endpoint =
        secMode === 'setup-required' ? '/api/admin/security/setup' : '/api/admin/security/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: secUsername.trim(),
          password: secPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        error?: string;
        lockedOutSeconds?: number;
        mode?: SecurityMode;
      };
      if (!res.ok || !data.token) {
        if (data.lockedOutSeconds) setSecLockedOut(data.lockedOutSeconds);
        setSecError(data.error || 'Could not unlock Admin Console.');
        return;
      }
      setSecToken(data.token);
      setSecActiveUser(data.username || secUsername.trim());
      setSecMode(data.mode || (secMode === 'setup-required' ? 'configured' : secMode));
      setSecPassword('');
      setSecConfirmPassword('');
      setSecError(null);
      if (secMode === 'setup-required') {
        setSecUpdatedAtMs(Date.now());
      }
    } catch {
      setSecError('Network error while verifying credentials.');
    } finally {
      setSecBusy(false);
    }
  };

  const handleUpdateCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secToken || !user || chgBusy) return;
    setChgMsg(null);
    setChgBusy(true);
    try {
      const res = await fetch('/api/admin/security/update', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secToken}`,
        },
        body: JSON.stringify({
          currentPassword: chgCurrentPass,
          newUsername: chgNewUser.trim() || undefined,
          newPassword: chgNewPass || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        token?: string;
        username?: string;
        error?: string;
      };
      if (!res.ok || !data.token) {
        setChgMsg({ text: data.error || 'Could not update credentials.', tone: 'error' });
        return;
      }
      setSecToken(data.token);
      setSecActiveUser(data.username || secActiveUser);
      setSecUpdatedAtMs(Date.now());
      setChgCurrentPass('');
      setChgNewUser('');
      setChgNewPass('');
      setChgMsg({ text: 'Admin username and password updated.', tone: 'success' });
      showToast('Admin security credentials updated.', 'success');
    } catch {
      setChgMsg({ text: 'Network error while updating credentials.', tone: 'error' });
    } finally {
      setChgBusy(false);
    }
  };

  const handleSaveCustomBadge = async (target: SocialProfile, config: CustomBadgeInput) => {
    if (!user || busyId) return;
    setBusyId(`badge:${target.uid}`);
    try {
      await grantCustomBadge(target.uid, user.uid, config);
      const label = resolveBadgeLabel({
        badgeType: config.badgeType,
        customLabel: config.customLabel,
      });
      showToast(`Assigned "${label}" badge to ${target.displayName}.`, 'success');
      setCustomizingMember(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleMigrateFromFirestore = async () => {
    if (!user || migrateBusy) return;
    setMigrateBusy('firestore');
    try {
      const counts = await pullFirestoreCommunityForAdmin();
      setMigrationSummary(counts);
      setRefreshTick((t) => t + 1);
      setPostureTick((t) => t + 1);
      const total =
        counts.profilesImported +
        counts.postsImported +
        counts.commentsImported +
        counts.badgesImported +
        counts.promosImported +
        counts.reportsImported;
      showToast(
        total > 0
          ? `Imported ${counts.profilesImported} profiles, ${counts.postsImported} posts, and ${counts.commentsImported} comments from Firebase to Laptop Disk.`
          : 'Laptop Disk already has all existing Firebase Community records.',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not import Firestore Community data.',
        'error'
      );
    } finally {
      setMigrateBusy(null);
    }
  };

  const handleDownloadCommunityBackup = async () => {
    if (!user || migrateBusy) return;
    setMigrateBusy('export');
    try {
      const archive = await exportLaptopCommunityBackup();
      const json = JSON.stringify(archive, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `budgetledger-community-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(
        `Downloaded Community backup (${archive.profiles?.length ?? 0} profiles, ${archive.posts?.length ?? 0} posts).`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not export Community backup.',
        'error'
      );
    } finally {
      setMigrateBusy(null);
    }
  };

  const handleRestoreCommunityBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || migrateBusy) return;
    setMigrateBusy('restore');
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as CommunityArchivePayload;
      const counts = await importLaptopCommunityBackup(parsed);
      setMigrationSummary(counts);
      setRefreshTick((t) => t + 1);
      setPostureTick((t) => t + 1);
      showToast(
        `Restored ${counts.profilesImported} profiles, ${counts.postsImported} posts, ${counts.conversationsImported} chats into Laptop Disk.`,
        'success'
      );
    } catch {
      showToast('Invalid Community backup JSON file.', 'error');
    } finally {
      setMigrateBusy(null);
    }
  };

  const handleRemoveBadge = async (target: SocialProfile) => {
    if (!user || busyId) return;
    setBusyId(`badge:${target.uid}`);
    try {
      await revokeGreenBadge(target.uid);
      showToast(`Removed badge from ${target.displayName}.`, 'info');
      setCustomizingMember(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove badge.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReportStatus = async (report: SocialReportRecord, status: SocialReportStatus) => {
    if (!user || busyId) return;
    setBusyId(`report:${report.id}`);
    try {
      await updateSocialReportStatus(report.id, status, user.uid, resolutionNotes[report.id]);
      showToast(`Report marked as ${status}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update report.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveReportedPost = async (report: SocialReportRecord) => {
    if (!user || busyId || report.targetType !== 'post') return;
    setBusyId(`delpost:${report.id}`);
    try {
      await adminDeleteSocialPost(report.targetId);
      await updateSocialReportStatus(
        report.id,
        'resolved',
        user.uid,
        resolutionNotes[report.id] || 'Removed reported post'
      );
      showToast('Reported post removed and report resolved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete post.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteReport = async (reportId: string) => {
    if (busyId) return;
    setBusyId(`delrep:${reportId}`);
    try {
      await deleteSocialReport(reportId);
      showToast('Report record deleted.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete report.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  // ---- Auth Gates (Matte Graphite Enterprise Portal) ----
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#09090B] text-zinc-300 flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
          <span>Loading console…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900/70 p-7 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-zinc-100 text-zinc-950 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-zinc-50">
                BudgetLedger Admin Sign In
              </span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed pt-1">
              Sign in with your verified administrator Google account, then enter your console password.
            </p>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-zinc-500 border-y border-zinc-800/90 py-2.5">
            <span className="font-medium text-zinc-100">1. Google account</span>
            <ChevronRight className="w-3 h-3" />
            <span>2. Console password</span>
          </div>

          {authError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {authError}
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleGoogleAdminSignIn()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              {authBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>{authBusy ? 'Connecting with Google…' : 'Sign in with Google'}</span>
            </button>
            <a
              href="/"
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-zinc-400 hover:text-zinc-200 text-xs font-medium transition-colors"
            >
              <span>Return to BudgetLedger</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900/70 p-7 space-y-5">
          <div className="w-10 h-10 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-base font-semibold text-zinc-50">Access restricted</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Signed in as <span className="text-zinc-200">{user.email || user.uid}</span>. Only the verified administrator Google account can open this console.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Switch account</span>
            </button>
            <a
              href="/"
              className="inline-flex items-center justify-center px-3.5 py-2 rounded-lg border border-zinc-800 text-zinc-300 hover:bg-zinc-800 text-xs font-medium"
            >
              Back to app
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (!unlocked) {
    const isSetup = secMode === 'setup-required';
    return (
      <div className="min-h-screen bg-[#09090B] text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900/70 p-7 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-zinc-100 text-zinc-950 flex items-center justify-center shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-zinc-50">
                {secMode === 'checking'
                  ? 'Verifying lock…'
                  : isSetup
                    ? 'Configure console login'
                    : 'Unlock Admin Console'}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">{user.email || user.displayName}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-zinc-500 border-y border-zinc-800/90 py-2.5">
            <span className="text-emerald-400 font-medium">1. Admin account verified</span>
            <ChevronRight className="w-3 h-3" />
            <span className="font-medium text-zinc-100">2. Console password</span>
          </div>

          {secMode === 'checking' ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Checking security configuration…</span>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSecuritySetupOrLogin(e)} className="space-y-3.5">
              {isSetup && (
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Create your private administrator username and password (8+ characters). Stored as a salted encrypted hash.
                </p>
              )}

              <div className="space-y-1">
                <label htmlFor="admin-sec-user" className="text-xs font-medium text-zinc-300">
                  Username
                </label>
                <input
                  id="admin-sec-user"
                  type="text"
                  required
                  autoComplete="username"
                  value={secUsername}
                  onChange={(e) => setSecUsername(e.target.value)}
                  placeholder="Enter username"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="admin-sec-pass" className="text-xs font-medium text-zinc-300">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="admin-sec-pass"
                    type={secShowPassword ? 'text' : 'password'}
                    required
                    autoComplete={isSetup ? 'new-password' : 'current-password'}
                    value={secPassword}
                    onChange={(e) => setSecPassword(e.target.value)}
                    placeholder={isSetup ? 'Minimum 8 characters' : 'Enter password'}
                    className="w-full pl-3 pr-10 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                  <button
                    type="button"
                    onClick={() => setSecShowPassword((v) => !v)}
                    aria-label={secShowPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-500 hover:text-zinc-200 cursor-pointer"
                  >
                    {secShowPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {isSetup && (
                <div className="space-y-1">
                  <label htmlFor="admin-sec-confirm" className="text-xs font-medium text-zinc-300">
                    Confirm password
                  </label>
                  <input
                    id="admin-sec-confirm"
                    type={secShowPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={secConfirmPassword}
                    onChange={(e) => setSecConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              )}

              {secError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {secError}
                </div>
              )}

              {secLockedOut > 0 && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200 tabular-nums">
                  Too many attempts. Try again in {secLockedOut}s.
                </div>
              )}

              <button
                type="submit"
                disabled={secBusy || secLockedOut > 0}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50"
              >
                {secBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                <span>{isSetup ? 'Save & unlock console' : 'Unlock console'}</span>
              </button>

              <div className="flex items-center justify-between pt-2 text-[11px] text-zinc-500">
                <a href="/" className="hover:text-zinc-300">
                  Back to app
                </a>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="hover:text-rose-400 cursor-pointer"
                >
                  Sign out
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  // ---- Sidebar Navigation Definition ----
  const navGroups: Array<{
    title: string;
    items: Array<{
      id: AdminSection;
      label: string;
      icon: React.FC<{ className?: string }>;
      count?: number;
      badgeText?: string;
      badgeTone?: 'emerald' | 'amber' | 'rose';
      alert?: boolean;
    }>;
  }> = [
    {
      title: 'Workspace',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'analytics', label: 'Analytics', icon: BarChart3 },
        { id: 'live', label: 'Live App', icon: MonitorPlay },
      ],
    },
    {
      title: 'Content',
      items: [
        { id: 'videos', label: 'Video Showcase', icon: Film, count: showcaseVideoCount },
        { id: 'ads', label: 'Advertisements', icon: Megaphone, count: totalAdCount },
      ],
    },
    {
      title: 'Community',
      items: [
        { id: 'members', label: 'Members & Badges', icon: Users, count: profiles.length },
        {
          id: 'reports',
          label: 'Moderation Queue',
          icon: AlertTriangle,
          count: openCount > 0 ? openCount : undefined,
          alert: openCount > 0,
        },
      ],
    },
    {
      title: 'System',
      items: [
        {
          id: 'security',
          label: 'Security',
          icon: KeyRound,
          badgeText: posture ? `${securityScore.overallPercent}%` : undefined,
          badgeTone: posture ? securityScore.tone : undefined,
        },
        {
          id: 'server',
          label: 'Server System',
          icon: Server,
          badgeText: '$0',
          badgeTone: 'emerald',
        },
        {
          id: 'storage',
          label: 'Storage Observability',
          icon: HardDrive,
          badgeText: storageInfo ? formatStorageBytes(storageInfo.totalBytes) : undefined,
        },
        {
          id: 'code',
          label: 'Code Analytics',
          icon: Code2,
        },
      ],
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-zinc-800/90 shrink-0">
        <button
          type="button"
          onClick={() => navigate('overview')}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <div className="w-7 h-7 rounded-lg bg-zinc-100 text-zinc-950 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-zinc-50 whitespace-nowrap">
            BudgetLedger
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Grouped Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            <p className="px-2.5 pb-1 text-[11px] font-medium text-zinc-500">{group.title}</p>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-zinc-800/90 text-zinc-50'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-zinc-100' : 'text-zinc-500'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badgeText ? (
                    <span
                      className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${
                        item.badgeTone === 'emerald'
                          ? 'text-emerald-400'
                          : item.badgeTone === 'amber'
                            ? 'text-amber-400'
                            : item.badgeTone === 'rose'
                              ? 'text-rose-400'
                              : 'text-zinc-400'
                      }`}
                    >
                      {item.badgeText}
                    </span>
                  ) : (
                    typeof item.count === 'number' && (
                      <span
                        className={`text-xs font-mono tabular-nums shrink-0 ${
                          item.alert ? 'text-rose-400 font-semibold' : 'text-zinc-500'
                        }`}
                      >
                        {item.count}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Signed-in Administrator Footer */}
      <div className="p-3 border-t border-zinc-800/90 space-y-2.5 shrink-0">
        <div className="px-2 py-1 min-w-0">
          <p className="text-xs font-medium text-zinc-200 truncate">
            {secActiveUser || 'Administrator'}
          </p>
          <p className="text-[11px] text-zinc-500 truncate">{user.email}</p>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => void handleLockConsole()}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-400 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  const activeMeta = SECTION_META[section];

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 border-r border-zinc-800/90 bg-[#0C0D10] sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-[264px] max-w-[85vw] h-full bg-[#0C0D10] border-r border-zinc-800 z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Contextual Breadcrumb + Minimal Controls) */}
        <header className="sticky top-0 z-30 h-14 border-b border-zinc-800/90 bg-[#09090B]/90 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 rounded-lg border border-zinc-800 text-zinc-300 hover:bg-zinc-800 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0 whitespace-nowrap">
              <span className="text-zinc-500 hidden sm:inline">{activeMeta.group}</span>
              <span className="text-zinc-700 hidden sm:inline">/</span>
              <span className="font-semibold text-zinc-100 truncate">{activeMeta.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {section !== 'live' && (
              <button
                type="button"
                onClick={() => setShowDockedPreview((v) => !v)}
                className={`hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  showDockedPreview
                    ? 'border-zinc-500 bg-zinc-800 text-zinc-50'
                    : 'border-zinc-800 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-900'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{showDockedPreview ? 'Hide preview' : 'Live preview'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              title="Refresh data"
              aria-label="Refresh console data"
              className="p-1.5 rounded-lg border border-zinc-800 text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Open app</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </a>
          </div>
        </header>

        {/* Workspace Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6">
          <div
            className={
              showDockedPreview && section !== 'live'
                ? 'grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px] gap-6 items-start'
                : 'max-w-[1280px] w-full mx-auto'
            }
          >
            <div className="min-w-0 space-y-6">
              {/* OVERVIEW DASHBOARD */}
              {section === 'overview' && (
                <section className="space-y-6">
                  <div className="space-y-1">
                    <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
                      Administrator Overview
                    </h1>
                    <p className="text-xs text-zinc-400">
                      Manage community moderation, custom member badges, private showcase videos, and live app inspection.
                    </p>
                  </div>

                  {/* Single-Elevation Hairline-Divided KPI Strip */}
                  <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800/90">
                    <button
                      type="button"
                      onClick={() => navigate('members')}
                      className="p-5 text-left hover:bg-zinc-900/80 transition-colors cursor-pointer space-y-1"
                    >
                      <p className="text-xs text-zinc-400">Members</p>
                      <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
                        {profiles.length}
                      </p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        {badges.size} with custom badges
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate('reports')}
                      className="p-5 text-left hover:bg-zinc-900/80 transition-colors cursor-pointer space-y-1 lg:border-l-0 border-l border-zinc-800/90"
                    >
                      <p className="text-xs text-zinc-400">Open reports</p>
                      <p
                        className={`text-2xl font-semibold font-mono tabular-nums ${
                          openCount > 0 ? 'text-rose-400' : 'text-zinc-50'
                        }`}
                      >
                        {openCount}
                      </p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        {resolvedCount} resolved or dismissed
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate('videos')}
                      className="p-5 text-left hover:bg-zinc-900/80 transition-colors cursor-pointer space-y-1"
                    >
                      <p className="text-xs text-zinc-400">Showcase videos</p>
                      <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
                        {showcaseVideoCount}
                      </p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        {communityVideos.length} app video posts
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate('ads')}
                      className="p-5 text-left hover:bg-zinc-900/80 transition-colors cursor-pointer space-y-1 lg:border-l-0 border-l border-zinc-800/90"
                    >
                      <p className="text-xs text-zinc-400">Active ads</p>
                      <p className="text-2xl font-semibold font-mono tabular-nums text-zinc-50">
                        {activeAdCount}
                      </p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        {totalAdCount} total campaigns
                      </p>
                    </button>
                  </div>

                  {/* 2-Column Operational Workspace with Embedded Compact Cellphone */}
                  <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_286px] gap-6 items-start">
                    {/* Left Column: Security Posture, Queues & Quick Actions */}
                    <div className="min-w-0 space-y-6">
                      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
                        <div className="px-4 py-3 border-b border-zinc-800/90 flex items-center justify-between gap-2">
                          <h2 className="text-sm font-semibold text-zinc-100">
                            Recent moderation queue
                          </h2>
                          <button
                            type="button"
                            onClick={() => navigate('reports')}
                            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-400 hover:text-zinc-100 cursor-pointer"
                          >
                            <span>View all</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse min-w-[460px]">
                            <thead>
                              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-500">
                                <th className="py-2.5 px-4">Reason</th>
                                <th className="py-2.5 px-4">Type</th>
                                <th className="py-2.5 px-4">Status</th>
                                <th className="py-2.5 px-4 text-right">Submitted</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-800/60 text-xs">
                              {reportsLoading ? (
                                <tr>
                                  <td colSpan={4} className="py-8 text-center text-zinc-500">
                                    Loading reports…
                                  </td>
                                </tr>
                              ) : recentReports.length === 0 ? (
                                <tr>
                                  <td colSpan={4} className="py-8 text-center text-zinc-500">
                                    No reports submitted. Queue is clear.
                                  </td>
                                </tr>
                              ) : (
                                recentReports.map((r) => (
                                  <tr
                                    key={r.id}
                                    onClick={() => navigate('reports')}
                                    className="hover:bg-zinc-800/40 cursor-pointer transition-colors"
                                  >
                                    <td className="py-2.5 px-4 font-medium text-zinc-200">
                                      {REASON_LABELS[r.reason] || r.reason}
                                    </td>
                                    <td className="py-2.5 px-4 text-zinc-400 capitalize">
                                      {r.targetType}
                                    </td>
                                    <td className="py-2.5 px-4 capitalize">
                                      <span
                                        className={
                                          r.status === 'open'
                                            ? 'text-rose-400 font-medium'
                                            : r.status === 'resolved'
                                              ? 'text-emerald-400'
                                              : 'text-zinc-400'
                                        }
                                      >
                                        {r.status}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-4 text-right text-zinc-400 font-mono tabular-nums whitespace-nowrap">
                                      {formatRelativeSocialTime(r.createdAtMs)}
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>

                      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
                        <div className="px-4 py-3 border-b border-zinc-800/90 flex items-center justify-between gap-2">
                          <h2 className="text-sm font-semibold text-zinc-100">
                            Recent community posts
                          </h2>
                          <span className="text-xs font-mono tabular-nums text-zinc-500">
                            {posts.length} total
                          </span>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse min-w-[460px]">
                            <thead>
                              <tr className="border-b border-zinc-800/80 text-[11px] font-medium text-zinc-500">
                                <th className="py-2.5 px-4">Author</th>
                                <th className="py-2.5 px-4">Content</th>
                                <th className="py-2.5 px-4">Media</th>
                                <th className="py-2.5 px-4 text-right">Posted</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-800/60 text-xs">
                              {recentPosts.length === 0 ? (
                                <tr>
                                  <td colSpan={4} className="py-8 text-center text-zinc-500">
                                    No community posts yet.
                                  </td>
                                </tr>
                              ) : (
                                recentPosts.map((post) => (
                                  <tr key={post.id} className="hover:bg-zinc-800/35">
                                    <td className="py-2.5 px-4 font-medium text-zinc-200 whitespace-nowrap">
                                      {post.authorName}
                                    </td>
                                    <td className="py-2.5 px-4 text-zinc-400 max-w-[220px] truncate">
                                      {post.caption || 'Media attachment'}
                                    </td>
                                    <td className="py-2.5 px-4 text-zinc-400 capitalize whitespace-nowrap">
                                      {post.mediaType === 'none' ? 'Text' : post.mediaType}
                                    </td>
                                    <td className="py-2.5 px-4 text-right text-zinc-400 font-mono tabular-nums whitespace-nowrap">
                                      {formatRelativeSocialTime(post.createdAtMs)}
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                      {/* Security Posture + System Config Side-by-Side */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
                        <button
                          type="button"
                          onClick={() => navigate('security')}
                          className="w-full rounded-xl border border-zinc-800/90 bg-zinc-900/40 hover:bg-zinc-900/75 transition-colors p-4 text-left cursor-pointer flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <ShieldCheck
                                className={`w-4 h-4 shrink-0 ${
                                  !posture
                                    ? 'text-zinc-500'
                                    : securityScore.tone === 'emerald'
                                      ? 'text-emerald-400'
                                      : securityScore.tone === 'amber'
                                        ? 'text-amber-400'
                                        : 'text-rose-400'
                                }`}
                              />
                              <h2 className="text-sm font-semibold text-zinc-100 truncate">
                                Security posture
                              </h2>
                            </div>
                            <span
                              className={`text-lg font-semibold font-mono tabular-nums shrink-0 ${
                                !posture
                                  ? 'text-zinc-500'
                                  : securityScore.tone === 'emerald'
                                    ? 'text-emerald-400'
                                    : securityScore.tone === 'amber'
                                      ? 'text-amber-400'
                                      : 'text-rose-400'
                              }`}
                            >
                              {posture ? `${securityScore.overallPercent}%` : '—'}
                            </span>
                          </div>

                          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-700 ease-out ${
                                securityScore.tone === 'emerald'
                                  ? 'bg-emerald-500'
                                  : securityScore.tone === 'amber'
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              }`}
                              style={{ width: posture ? `${securityScore.overallPercent}%` : '0%' }}
                            />
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-zinc-400">
                            <span className="tabular-nums">
                              {posture
                                ? `${securityScore.passedCount} passed · ${securityScore.partialCount + securityScore.actionCount} to review`
                                : 'Scanning live security checks…'}
                            </span>
                            <span className="inline-flex items-center gap-1 font-medium text-zinc-200">
                              Details <ArrowRight className="w-3 h-3" />
                            </span>
                          </div>
                        </button>

                        <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden flex flex-col justify-between">
                          <div>
                            <div className="px-4 py-2.5 border-b border-zinc-800/90 flex items-center justify-between gap-2">
                              <h2 className="text-sm font-semibold text-zinc-100">
                                System configuration
                              </h2>
                              <button
                                type="button"
                                onClick={() => navigate('storage')}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:text-emerald-300 cursor-pointer whitespace-nowrap"
                              >
                                <span>Storage analytics</span>
                                <ArrowRight className="w-3 h-3" />
                              </button>
                            </div>
                            <dl className="divide-y divide-zinc-800/70 text-xs">
                              <div className="px-4 py-2 flex items-center justify-between gap-3">
                                <dt className="text-zinc-400">Admin identity</dt>
                                <dd className="text-emerald-400 font-medium">Verified Google</dd>
                              </div>
                              <div className="px-4 py-2 flex items-center justify-between gap-3">
                                <dt className="text-zinc-400">Password lock</dt>
                                <dd className="text-zinc-200 font-medium">
                                  {secMode === 'env' ? 'Environment secret' : 'Encrypted hash'}
                                </dd>
                              </div>
                              <div className="px-4 py-2 flex items-center justify-between gap-3">
                                <dt className="text-zinc-400">Personal &amp; Couples 365</dt>
                                <dd className="text-emerald-400 font-medium">Laptop Disk Server</dd>
                              </div>
                              <div className="px-4 py-2 flex items-center justify-between gap-3">
                                <dt className="text-zinc-400">Community &amp; media</dt>
                                <dd className="text-emerald-400 font-medium">Laptop Disk Server</dd>
                              </div>
                            </dl>
                          </div>
                        </div>
                      </div>

                      {/* Quick Actions Compact 2x2 Grid */}
                      <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-hidden">
                        <div className="px-4 py-3 border-b border-zinc-800/90">
                          <h2 className="text-sm font-semibold text-zinc-100">Quick actions</h2>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-zinc-800/70">
                          {(
                            [
                              {
                                label: 'Open Live App studio',
                                desc: 'Full phone, tablet & desktop views',
                                target: 'live' as AdminSection,
                                icon: MonitorPlay,
                              },
                              {
                                label: 'Manage Video Showcase',
                                desc: 'Private console video clips',
                                target: 'videos' as AdminSection,
                                icon: Film,
                              },
                              {
                                label: 'Customize member badges',
                                desc: 'Assign glowing tansan emblems',
                                target: 'members' as AdminSection,
                                icon: BadgeCheck,
                              },
                              {
                                label: 'Manage advertisements',
                                desc: 'Control active banners',
                                target: 'ads' as AdminSection,
                                icon: Megaphone,
                              },
                            ] as const
                          ).map((action, idx) => {
                            const Icon = action.icon;
                            return (
                              <button
                                key={action.target}
                                type="button"
                                onClick={() => navigate(action.target)}
                                className={`px-4 py-3 flex items-center justify-between gap-3 hover:bg-zinc-800/45 transition-colors text-left cursor-pointer ${
                                  idx >= 2 ? 'sm:border-t sm:border-zinc-800/70' : ''
                                } ${idx % 2 === 1 ? 'sm:border-l sm:border-zinc-800/70' : ''}`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <Icon className="w-4 h-4 text-zinc-400 shrink-0" />
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium text-zinc-100 truncate">
                                      {action.label}
                                    </p>
                                    <p className="text-[11px] text-zinc-500 truncate">
                                      {action.desc}
                                    </p>
                                  </div>
                                </div>
                                <ChevronRight className="w-3.5 h-3.5 text-zinc-600 shrink-0" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Right Column: Compact Scaled Cellphone Directly in Overview */}
                    <div className="w-full max-w-[286px] mx-auto xl:mx-0 xl:sticky xl:top-20">
                      <AdminLiveAppView
                        variant="overview"
                        onExpand={() => navigate('live')}
                      />
                    </div>
                  </div>
                </section>
              )}

              {/* APP & COMMUNITY ANALYTICS */}
              {section === 'analytics' && secToken && (
                <AdminAnalyticsView
                  user={user}
                  secToken={secToken}
                  profiles={profiles}
                  posts={posts}
                  reports={reports}
                  badges={badges}
                  refreshTick={refreshTick}
                />
              )}

              {/* LIVE APP & PREVIEW STUDIO */}
              {section === 'live' && <AdminLiveAppView />}

              {/* VIDEO SHOWCASE (CONSOLE ONLY) */}
              {section === 'videos' && (
                <AdminPromoManager
                  items={promoItems}
                  adminUid={user.uid}
                  communityVideos={communityVideos}
                  lockedKind="video_showcase"
                  onToast={showToast}
                />
              )}

              {/* ADVERTISEMENTS */}
              {section === 'ads' && (
                <AdminPromoManager
                  items={promoItems}
                  adminUid={user.uid}
                  lockedKind="ad"
                  onToast={showToast}
                />
              )}

              {/* MEMBERS & CUSTOM BADGES TABLE */}
              {section === 'members' && (
                <section className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
                        Members &amp; Badges
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Assign or customize glowing tansan badges including Cinnamoroll, Anime, Sakura, Royal Crown, and Green Verified.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-900">
                        {(
                          [
                            { id: 'all', label: `All (${profiles.length})` },
                            { id: 'badged', label: `Badged (${badges.size})` },
                            {
                              id: 'standard',
                              label: `Standard (${Math.max(0, profiles.length - badges.size)})`,
                            },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setMemberFilter(opt.id)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                              memberFilter === opt.id
                                ? 'bg-zinc-800 text-zinc-50'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={memberQuery}
                          onChange={(e) => setMemberQuery(e.target.value)}
                          placeholder="Search members…"
                          className="w-48 pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[640px]">
                      <thead>
                        <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400">
                          <th className="py-2.5 px-4">Member</th>
                          <th className="py-2.5 px-4">Location</th>
                          <th className="py-2.5 px-4">Badge</th>
                          <th className="py-2.5 px-4">UID</th>
                          <th className="py-2.5 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/70 text-xs">
                        {filteredProfiles.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-12 text-center text-zinc-500">
                              No matching members found.
                            </td>
                          </tr>
                        ) : (
                          filteredProfiles.map((member) => {
                            const memberBadge = badges.get(member.uid);
                            const isSelf = member.uid === user.uid;
                            const busy = busyId === `badge:${member.uid}`;
                            return (
                              <tr
                                key={member.uid}
                                className="hover:bg-zinc-800/35 transition-colors"
                              >
                                <td className="py-2.5 px-4">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <UserAvatar
                                      photoUrl={member.photoUrl}
                                      displayName={member.displayName}
                                      avatarPreset={member.avatarPreset}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <p className="font-medium text-zinc-100 flex items-center gap-1.5">
                                        <span className="truncate max-w-[160px]">
                                          {member.displayName}
                                        </span>
                                        {isSelf && (
                                          <span className="text-[10.5px] font-normal text-zinc-500">
                                            (you)
                                          </span>
                                        )}
                                      </p>
                                      <p className="text-[11px] text-zinc-500 truncate">
                                        @{member.username || member.uid.slice(0, 8)}
                                      </p>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 px-4 text-zinc-400 whitespace-nowrap">
                                  {member.locationTag || '—'}
                                </td>
                                <td className="py-2.5 px-4 whitespace-nowrap">
                                  {memberBadge ? (
                                    <div className="inline-flex items-center gap-2">
                                      <VerifiedBadgeIcon badge={memberBadge} size="xs" />
                                      <span className="text-zinc-300">
                                        {resolveBadgeLabel(memberBadge)}
                                      </span>
                                    </div>
                                  ) : (
                                    <span className="text-zinc-500">None</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-zinc-500 whitespace-nowrap">
                                  {member.uid.slice(0, 10)}…
                                </td>
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setCustomizingMember(member)}
                                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors disabled:opacity-50 ${
                                      memberBadge
                                        ? 'border border-zinc-700 hover:bg-zinc-800 text-zinc-200'
                                        : 'bg-zinc-100 hover:bg-white text-zinc-950 font-semibold'
                                    }`}
                                  >
                                    {busy ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Palette className="w-3 h-3" />
                                    )}
                                    <span>{memberBadge ? 'Edit badge' : 'Assign badge'}</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* MODERATION QUEUE / REPORTS */}
              {section === 'reports' && (
                <section className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-zinc-800/90">
                    <div className="space-y-1">
                      <h2 className="text-lg font-semibold tracking-tight text-zinc-50">
                        Moderation Queue
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Inspect submitted community reports, remove violating posts, and record resolution notes.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-800 bg-zinc-900">
                        {(['open', 'resolved', 'dismissed', 'all'] as const).map((s) => (
                          <button
                            key={s}
                            type="button"
                            onClick={() => setStatusFilter(s)}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize cursor-pointer whitespace-nowrap ${
                              statusFilter === s
                                ? 'bg-zinc-800 text-zinc-50'
                                : 'text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {s}
                          </button>
                        ))}
                      </div>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={reportQuery}
                          onChange={(e) => setReportQuery(e.target.value)}
                          placeholder="Search reports…"
                          className="w-44 pl-8 pr-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
                        />
                      </div>
                    </div>
                  </div>

                  {reportsLoading ? (
                    <div className="py-16 flex items-center justify-center gap-2 text-xs text-zinc-400">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Loading moderation queue…</span>
                    </div>
                  ) : reportsError ? (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                      {reportsError}
                    </div>
                  ) : filteredReports.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-zinc-800 py-14 text-center space-y-1.5">
                      <CheckCircle2 className="w-6 h-6 text-zinc-600 mx-auto" />
                      <p className="text-sm font-medium text-zinc-200">
                        No {statusFilter === 'all' ? '' : statusFilter} reports
                      </p>
                      <p className="text-xs text-zinc-500">
                        New community reports appear here automatically.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-zinc-800/90 bg-zinc-900/40 divide-y divide-zinc-800/80">
                      {filteredReports.map((report) => {
                        const reporter = profileMap.get(report.reporterId);
                        const reportedUser = report.targetUserId
                          ? profileMap.get(report.targetUserId)
                          : undefined;
                        const reportedPost =
                          report.targetType === 'post' ? postMap.get(report.targetId) : undefined;
                        const isBusy = busyId?.endsWith(report.id);

                        return (
                          <article key={report.id} className="p-4 sm:p-5 space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span
                                    className={`font-medium capitalize ${
                                      report.status === 'open'
                                        ? 'text-rose-400'
                                        : report.status === 'resolved'
                                          ? 'text-emerald-400'
                                          : 'text-zinc-400'
                                    }`}
                                  >
                                    {report.status}
                                  </span>
                                  <span aria-hidden="true" className="text-zinc-700">·</span>
                                  <span className="font-semibold text-zinc-100">
                                    {REASON_LABELS[report.reason] || report.reason}
                                  </span>
                                  <span aria-hidden="true" className="text-zinc-700">·</span>
                                  <span className="text-zinc-400 capitalize">{report.targetType}</span>
                                  <span aria-hidden="true" className="text-zinc-700">·</span>
                                  <span className="text-zinc-500 font-mono tabular-nums">
                                    {formatRelativeSocialTime(report.createdAtMs)}
                                  </span>
                                </div>
                                <p className="text-xs text-zinc-400">
                                  Reported by{' '}
                                  <span className="text-zinc-200 font-medium">
                                    {reporter
                                      ? `${reporter.displayName} (@${reporter.username})`
                                      : report.reporterId.slice(0, 10)}
                                  </span>
                                  {reportedUser && (
                                    <>
                                      {' '}against{' '}
                                      <span className="text-zinc-200 font-medium">
                                        {reportedUser.displayName} (@{reportedUser.username})
                                      </span>
                                    </>
                                  )}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={Boolean(isBusy)}
                                onClick={() => void handleDeleteReport(report.id)}
                                aria-label="Delete report record"
                                className="p-1.5 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {report.details && (
                              <p className="text-xs text-zinc-300 bg-zinc-950/70 rounded-lg px-3.5 py-2.5 border border-zinc-800/80">
                                “{report.details}”
                              </p>
                            )}

                            {reportedPost && (
                              <div className="rounded-lg bg-zinc-950/50 border border-zinc-800/80 px-3.5 py-2.5 text-xs space-y-0.5">
                                <p className="font-medium text-zinc-200">
                                  Post by {reportedPost.authorName}
                                </p>
                                <p className="text-zinc-400 line-clamp-2">
                                  {reportedPost.caption || `(${reportedPost.mediaType} attachment)`}
                                </p>
                              </div>
                            )}

                            {report.resolutionNote && report.status !== 'open' && (
                              <p className="text-xs text-emerald-400">
                                Resolution note: {report.resolutionNote}
                              </p>
                            )}

                            {report.status === 'open' && (
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  maxLength={400}
                                  placeholder="Optional resolution note…"
                                  value={resolutionNotes[report.id] || ''}
                                  onChange={(e) =>
                                    setResolutionNotes((prev) => ({
                                      ...prev,
                                      [report.id]: e.target.value,
                                    }))
                                  }
                                  className="flex-1 px-3 py-1.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                                />
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {report.targetType === 'post' && reportedPost && (
                                    <button
                                      type="button"
                                      disabled={Boolean(isBusy)}
                                      onClick={() => void handleRemoveReportedPost(report)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3 h-3" /> Delete post
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={Boolean(isBusy)}
                                    onClick={() => void handleReportStatus(report, 'resolved')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3 h-3" /> Resolve
                                  </button>
                                  <button
                                    type="button"
                                    disabled={Boolean(isBusy)}
                                    onClick={() => void handleReportStatus(report, 'dismissed')}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-zinc-700 hover:bg-zinc-800 text-zinc-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                                  >
                                    <XCircle className="w-3 h-3" /> Dismiss
                                  </button>
                                </div>
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* SECURITY PERCENT DASHBOARD */}
              {section === 'security' && (
                <AdminSecurityDashboard
                  score={securityScore}
                  posture={posture}
                  postureLoading={postureLoading}
                  postureError={postureError}
                  onRefreshPosture={() => setPostureTick((t) => t + 1)}
                  onNavigateSection={(target) => navigate(target)}
                  onLockConsole={() => void handleLockConsole()}
                  secActiveUser={secActiveUser}
                  secMode={secMode}
                  secUpdatedAtMs={secUpdatedAtMs}
                  chgCurrentPass={chgCurrentPass}
                  chgNewUser={chgNewUser}
                  chgNewPass={chgNewPass}
                  chgBusy={chgBusy}
                  chgMsg={chgMsg}
                  onChgCurrentPass={setChgCurrentPass}
                  onChgNewUser={setChgNewUser}
                  onChgNewPass={setChgNewPass}
                  onUpdateCredentials={(e) => void handleUpdateCredentials(e)}
                />
              )}

              {/* STORAGE OBSERVABILITY & ANALYTICS */}
              {section === 'storage' && secToken && (
                <AdminStorageObservabilityView
                  secToken={secToken}
                  refreshTick={refreshTick}
                  storageInfo={storageInfo}
                  storageStatus={storageStatus}
                  storageRulesLiveStatus={storageRulesLiveStatus}
                  serverVideoCount={serverVideoCount}
                  profileCount={profiles.length}
                  migrateBusy={migrateBusy}
                  migrationSummary={migrationSummary}
                  onMigrateFromFirestore={() => void handleMigrateFromFirestore()}
                  onDownloadCommunityBackup={() => void handleDownloadCommunityBackup()}
                  onRestoreCommunityBackup={(e) => void handleRestoreCommunityBackup(e)}
                  onToast={showToast}
                />
              )}

              {/* SERVER SYSTEM & FREE HOSTING */}
              {section === 'server' && secToken && (
                <AdminServerSystemView
                  secToken={secToken}
                  refreshTick={refreshTick}
                  onToast={showToast}
                />
              )}

              {/* SOURCE CODE EXPLORER & ANALYTICS */}
              {section === 'code' && secToken && (
                <AdminCodeAnalyticsView
                  secToken={secToken}
                  refreshTick={refreshTick}
                  onToast={showToast}
                />
              )}
            </div>

            {/* Optional Docked Side-by-Side Live App Preview */}
            {showDockedPreview && section !== 'live' && (
              <aside className="hidden xl:block sticky top-20">
                <AdminLiveAppView compact />
              </aside>
            )}
          </div>
        </main>
      </div>

      {customizingMember && (
        <BadgeCustomizerModal
          member={customizingMember}
          existingBadge={badges.get(customizingMember.uid)}
          saving={busyId === `badge:${customizingMember.uid}`}
          onClose={() => setCustomizingMember(null)}
          onSave={(config) => handleSaveCustomBadge(customizingMember, config)}
          onRemove={
            badges.has(customizingMember.uid)
              ? () => handleRemoveBadge(customizingMember)
              : undefined
          }
        />
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg text-xs font-medium shadow-2xl border ${
            toast.tone === 'error'
              ? 'bg-rose-950 border-rose-500/40 text-rose-200'
              : toast.tone === 'success'
                ? 'bg-emerald-950 border-emerald-500/40 text-emerald-200'
                : 'bg-zinc-900 border-zinc-700 text-zinc-100'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};

export default StandaloneAdminApp;
