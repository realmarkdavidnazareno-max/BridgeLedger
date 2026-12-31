export type SecurityCheckStatus = 'pass' | 'partial' | 'action';

export type SecurityCategoryId =
  | 'identity'
  | 'admin'
  | 'api'
  | 'data'
  | 'transport';

export interface SecurityPostureResponse {
  checkedAtMs: number;
  environment: 'production' | 'development';
  mode: 'env' | 'configured' | 'setup-required';
  usingEnvCreds: boolean;
  hasPasswordConfigured: boolean;
  hasPersistentSessionSecret: boolean;
  isHttps: boolean;
  hstsActive: boolean;
  securityHeadersActive: number;
  securityHeadersTotal: number;
  headers: Array<{ id: string; label: string; active: boolean }>;
  googleAdminLockActive: boolean;
  uidBoundSessionsActive: boolean;
  sameOriginGuardActive: boolean;
  bruteForceGlobalLockActive: boolean;
  rateLimitsActive: boolean;
  adminRouteRateLimitActive?: boolean;
  weakPasswordBlockerActive?: boolean;
  xPoweredByDisabled?: boolean;
  adminNoCacheCorpActive?: boolean;
  aiRateLimitBuckets: number;
  maxFailsPerIp: number;
  maxFailsGlobal: number;
  lockoutSeconds: number;
  tokenTtlHours: number;
  recentGlobalFailures: number;
  globalLockedOutSeconds: number;
  mediaPathConfinementActive: boolean;
  firestoreRulesPresent: boolean;
  firestoreRulesDefaultDeny: boolean;
  storageRulesPresent: boolean;
  storageRulesDefaultDeny: boolean;
  storagePersistentDisk: boolean;
  credentialUpdatedAtMs: number | null;
}

export interface SecurityCheckItem {
  id: string;
  category: SecurityCategoryId;
  title: string;
  detail: string;
  status: SecurityCheckStatus;
  weight: number;
  earned: number;
  actionTarget?: 'storage' | 'reports' | 'credentials';
  actionLabel?: string;
}

export interface SecurityCategoryScore {
  id: SecurityCategoryId;
  label: string;
  description: string;
  percent: number;
  passed: number;
  total: number;
}

export interface SecurityScoreSummary {
  overallPercent: number;
  gradeLabel: 'Strong' | 'Good' | 'Moderate' | 'At risk';
  tone: 'emerald' | 'amber' | 'rose';
  passedCount: number;
  partialCount: number;
  actionCount: number;
  totalWeight: number;
  earnedWeight: number;
  categories: SecurityCategoryScore[];
  checks: SecurityCheckItem[];
}

export interface SecurityScoreContext {
  posture: SecurityPostureResponse | null;
  cloudVideoCount: number;
  serverVideoCount: number;
  openReportCount: number;
  storageStatus: 'checking' | 'persistent' | 'ephemeral';
  storageRulesLiveStatus?: 'checking' | 'verified' | 'unpublished' | 'error';
  adminGoogleVerified: boolean;
  consoleUnlocked: boolean;
}

const CATEGORY_META: Array<{
  id: SecurityCategoryId;
  label: string;
  description: string;
}> = [
  {
    id: 'identity',
    label: 'Identity & Access',
    description: 'Two-layer sign-in, password strength, and signing secret',
  },
  {
    id: 'admin',
    label: 'Admin Console',
    description: 'Session binding, flood limits, origin checks, and lockouts',
  },
  {
    id: 'api',
    label: 'API & Abuse Guards',
    description: 'Rate limits on AI routes and safe file delivery',
  },
  {
    id: 'data',
    label: 'Data & Storage Rules',
    description: 'Default-deny database rules and permanent cloud media',
  },
  {
    id: 'transport',
    label: 'Browser & Transport',
    description: 'HTTPS strictness, COOP/CSP headers, and hidden server fingerprint',
  },
];

export function computeSecurityScore(ctx: SecurityScoreContext): SecurityScoreSummary {
  const { posture } = ctx;
  const checks: SecurityCheckItem[] = [];

  const pushCheck = (item: Omit<SecurityCheckItem, 'earned'>) => {
    const earned =
      item.status === 'pass'
        ? item.weight
        : item.status === 'partial'
          ? item.weight * 0.5
          : 0;
    checks.push({ ...item, earned });
  };

  // 1. Identity & Access (28 pts)
  pushCheck({
    id: 'google-admin-lock',
    category: 'identity',
    title: 'Administrator account lock',
    detail:
      ctx.adminGoogleVerified && (!posture || posture.googleAdminLockActive)
        ? 'Verified administrator session checked on server cookie and console password.'
        : 'Server administrator session verification is required.',
    status: ctx.adminGoogleVerified && posture?.googleAdminLockActive ? 'pass' : 'action',
    weight: 12,
  });

  pushCheck({
    id: 'second-layer-password',
    category: 'identity',
    title: 'Second-layer console password',
    detail: posture?.usingEnvCreds
      ? 'Credentials managed cleanly via server environment secrets.'
      : posture?.hasPasswordConfigured
        ? 'Separate username and salted encrypted password hash configured.'
        : 'No console password configured yet.',
    status: posture?.hasPasswordConfigured ? 'pass' : 'action',
    weight: 10,
    actionTarget: posture?.usingEnvCreds ? undefined : 'credentials',
    actionLabel: posture?.usingEnvCreds ? undefined : 'Update',
  });

  pushCheck({
    id: 'weak-password-blocker',
    category: 'identity',
    title: 'Weak password protection',
    detail: posture?.weakPasswordBlockerActive
      ? 'Blocks common passwords, repeated characters, and username matches during setup and edits.'
      : 'Weak-password check status unavailable.',
    status: posture?.weakPasswordBlockerActive ? 'pass' : 'action',
    weight: 4,
  });

  pushCheck({
    id: 'credential-hygiene',
    category: 'identity',
    title: 'Persistent session signing secret',
    detail: posture?.hasPersistentSessionSecret
      ? 'Dedicated signing secret configured in server environment.'
      : 'Using secure random boot secret (sessions reset on restart). Add ADMIN_SESSION_SECRET in Settings → Secrets.',
    status: posture?.hasPersistentSessionSecret ? 'pass' : 'partial',
    weight: 2,
  });

  // 2. Admin Console (24 pts)
  pushCheck({
    id: 'uid-bound-session',
    category: 'admin',
    title: 'Account-bound memory sessions',
    detail:
      ctx.consoleUnlocked && posture?.uidBoundSessionsActive
        ? `Session tokens stay in memory only, expire after ${posture.tokenTtlHours}h, and match your account UID.`
        : 'Console password session must be unlocked to verify active token binding.',
    status: ctx.consoleUnlocked && posture?.uidBoundSessionsActive ? 'pass' : 'action',
    weight: 7,
  });

  pushCheck({
    id: 'same-origin-guard',
    category: 'admin',
    title: 'Cross-origin request guard',
    detail: posture?.sameOriginGuardActive
      ? 'State-changing admin requests reject mismatched browser origins.'
      : 'Origin validation status unavailable.',
    status: posture?.sameOriginGuardActive ? 'pass' : 'action',
    weight: 6,
  });

  pushCheck({
    id: 'brute-force-lockout',
    category: 'admin',
    title: 'Per-visitor & global lockout',
    detail: posture?.bruteForceGlobalLockActive
      ? `Locks for ${posture.lockoutSeconds}s after ${posture.maxFailsPerIp} IP fails or ${posture.maxFailsGlobal} global fails (including password edits).`
      : 'Brute-force lockout status unavailable.',
    status: posture?.bruteForceGlobalLockActive
      ? posture.globalLockedOutSeconds > 0
        ? 'partial'
        : 'pass'
      : 'action',
    weight: 6,
  });

  pushCheck({
    id: 'admin-flood-isolation',
    category: 'admin',
    title: 'Admin route flood limit & privacy headers',
    detail:
      posture?.adminRouteRateLimitActive && posture?.adminNoCacheCorpActive
        ? 'All /api/admin endpoints cap bursts (60/min/IP) and enforce no-store, no-cache, and same-origin resource headers.'
        : 'Admin flood protection status unavailable.',
    status:
      posture?.adminRouteRateLimitActive && posture?.adminNoCacheCorpActive
        ? 'pass'
        : 'action',
    weight: 5,
  });

  // 3. API & Abuse Guards (18 pts)
  pushCheck({
    id: 'ai-rate-limits',
    category: 'api',
    title: 'AI & voice route rate limits',
    detail: posture?.rateLimitsActive
      ? 'Sliding-window caps protect assistant (30/min), TTS (40/min), and transcription (20/min).'
      : 'Rate-limit status unavailable.',
    status: posture?.rateLimitsActive ? 'pass' : 'action',
    weight: 8,
  });

  pushCheck({
    id: 'media-path-guard',
    category: 'api',
    title: 'Safe media file delivery',
    detail: posture?.mediaPathConfinementActive
      ? 'Downloads enforce filename allowlists, directory confinement, and nosniff headers.'
      : 'Media confinement status unavailable.',
    status: posture?.mediaPathConfinementActive ? 'pass' : 'action',
    weight: 6,
  });

  pushCheck({
    id: 'moderation-health',
    category: 'api',
    title: 'Open moderation queue',
    detail:
      ctx.openReportCount === 0
        ? 'Zero unresolved community safety reports.'
        : `${ctx.openReportCount} open report${ctx.openReportCount === 1 ? '' : 's'} waiting for review.`,
    status: ctx.openReportCount === 0 ? 'pass' : ctx.openReportCount <= 3 ? 'partial' : 'action',
    weight: 4,
    actionTarget: ctx.openReportCount > 0 ? 'reports' : undefined,
    actionLabel: ctx.openReportCount > 0 ? 'Review' : undefined,
  });

  // 4. Data & Storage Rules (18 pts)
  pushCheck({
    id: 'firestore-rules',
    category: 'data',
    title: 'Database isolation & access checks',
    detail:
      posture?.firestoreRulesPresent && posture.firestoreRulesDefaultDeny
        ? 'Laptop Database Server enforces owner-scoped workspaces, HttpOnly cookies, and admin role guards.'
        : 'Server database isolation rules unavailable.',
    status:
      posture?.firestoreRulesPresent && posture.firestoreRulesDefaultDeny
        ? 'pass'
        : 'action',
    weight: 10,
  });

  const liveVerified =
    ctx.storageRulesLiveStatus === 'verified' || ctx.storageStatus === 'persistent';

  pushCheck({
    id: 'storage-rules',
    category: 'data',
    title: 'Laptop disk media storage guards',
    detail: liveVerified
      ? `Laptop Disk Media Storage active (${ctx.serverVideoCount + ctx.cloudVideoCount} video${ctx.serverVideoCount + ctx.cloudVideoCount === 1 ? '' : 's'}, path confinement enforced).`
      : 'Checking Laptop Disk Media Storage status…',
    status: liveVerified ? 'pass' : 'partial',
    weight: 5,
    actionTarget: liveVerified ? undefined : 'storage',
    actionLabel: liveVerified ? undefined : 'Inspect',
  });

  pushCheck({
    id: 'video-persistence',
    category: 'data',
    title: 'Permanent disk video storage coverage',
    detail:
      ctx.storageStatus === 'persistent'
        ? `All ${ctx.serverVideoCount} video${ctx.serverVideoCount === 1 ? '' : 's'} persist directly inside your laptop database media folder.`
        : 'Disk storage persistence check pending.',
    status: ctx.storageStatus === 'persistent' ? 'pass' : 'partial',
    weight: 3,
    actionTarget: ctx.storageStatus === 'persistent' ? undefined : 'storage',
    actionLabel: ctx.storageStatus === 'persistent' ? undefined : 'Inspect',
  });

  // 5. Browser & Transport (12 pts)
  pushCheck({
    id: 'security-headers',
    category: 'transport',
    title: 'Browser security headers',
    detail: posture
      ? `${posture.securityHeadersActive} of ${posture.securityHeadersTotal} hardening headers active (CSP, COOP, nosniff, referrer, permissions, cross-domain${posture.hstsActive ? ', HSTS' : ''}).`
      : 'Header telemetry unavailable.',
    status: !posture
      ? 'action'
      : posture.securityHeadersActive >= posture.securityHeadersTotal
        ? 'pass'
        : posture.securityHeadersActive >= 6
          ? 'partial'
          : 'action',
    weight: 5,
  });

  pushCheck({
    id: 'https-transport',
    category: 'transport',
    title: 'HTTPS & HSTS enforcement',
    detail: posture?.hstsActive
      ? posture.isHttps
        ? 'Encrypted HTTPS with HSTS and upgrade-insecure-requests enabled.'
        : 'HSTS and upgrade-insecure-requests active in production mode.'
      : 'Local plain HTTP development connection detected. HTTPS and HSTS activate automatically on live URLs.',
    status: posture?.hstsActive ? 'pass' : 'partial',
    weight: 4,
  });

  pushCheck({
    id: 'server-fingerprint-hidden',
    category: 'transport',
    title: 'Server fingerprint hidden',
    detail: posture?.xPoweredByDisabled
      ? 'X-Powered-By header is disabled to hide backend framework details.'
      : 'Framework header check unavailable.',
    status: posture?.xPoweredByDisabled ? 'pass' : 'action',
    weight: 3,
  });

  const totalWeight = checks.reduce((sum, c) => sum + c.weight, 0);
  const earnedWeight = checks.reduce((sum, c) => sum + c.earned, 0);
  const overallPercent =
    totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;

  const passedCount = checks.filter((c) => c.status === 'pass').length;
  const partialCount = checks.filter((c) => c.status === 'partial').length;
  const actionCount = checks.filter((c) => c.status === 'action').length;

  const categories: SecurityCategoryScore[] = CATEGORY_META.map((meta) => {
    const items = checks.filter((c) => c.category === meta.id);
    const catTotal = items.reduce((s, c) => s + c.weight, 0);
    const catEarned = items.reduce((s, c) => s + c.earned, 0);
    const percent = catTotal > 0 ? Math.round((catEarned / catTotal) * 100) : 0;
    return {
      id: meta.id,
      label: meta.label,
      description: meta.description,
      percent,
      passed: items.filter((c) => c.status === 'pass').length,
      total: items.length,
    };
  });

  const gradeLabel: SecurityScoreSummary['gradeLabel'] =
    overallPercent >= 90
      ? 'Strong'
      : overallPercent >= 75
        ? 'Good'
        : overallPercent >= 55
          ? 'Moderate'
          : 'At risk';

  const tone: SecurityScoreSummary['tone'] =
    overallPercent >= 85 ? 'emerald' : overallPercent >= 65 ? 'amber' : 'rose';

  return {
    overallPercent,
    gradeLabel,
    tone,
    passedCount,
    partialCount,
    actionCount,
    totalWeight,
    earnedWeight,
    categories,
    checks,
  };
}
