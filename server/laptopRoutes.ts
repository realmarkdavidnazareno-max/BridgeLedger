import crypto from 'node:crypto';
import fs from 'node:fs';
import type express from 'express';
import {
  ADMIN_CONSOLE_EMAIL,
  clampStr,
  isSafeCookiePhotoUrl,
  isSafeStoredUrl,
  laptopDb,
  sanitizeDbId,
  type DbChangeEvent,
  type LaptopAuthUserPublic,
} from './laptopDb.ts';
import { verifyFirebaseIdToken } from './firebaseAuth.ts';

const SESSION_COOKIE_NAME = 'bl_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// Signing secret kept only in env or in-memory (never persisted to a plaintext key file)
const SESSION_SIGNING_SECRET =
  (process.env.LAPTOP_AUTH_SECRET || process.env.ADMIN_SESSION_SECRET || '').trim() ||
  crypto.randomBytes(32).toString('hex');

interface EmbeddedSessionClaims {
  email?: string;
  emailVerified?: boolean;
  displayName?: string;
  username?: string;
  photoUrl?: string;
  phoneNumber?: string;
  role?: 'admin' | 'member';
  createdAtMs?: number;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function signSessionToken(uid: string, claims?: EmbeddedSessionClaims): string {
  const now = Date.now();
  const exp = now + SESSION_TTL_MS;
  const payloadObj: Record<string, unknown> = {
    uid,
    iat: now,
    exp,
    n: crypto.randomBytes(8).toString('hex'),
  };
  if (claims && typeof claims === 'object') {
    payloadObj.c = {
      email: typeof claims.email === 'string' ? clampStr(claims.email, 254).toLowerCase() : '',
      emailVerified: Boolean(claims.emailVerified),
      displayName: typeof claims.displayName === 'string' ? clampStr(claims.displayName, 120) : '',
      username: typeof claims.username === 'string' ? clampStr(claims.username, 30) : '',
      photoUrl: isSafeCookiePhotoUrl(claims.photoUrl),
      phoneNumber: typeof claims.phoneNumber === 'string' ? clampStr(claims.phoneNumber, 32) : '',
      role: claims.role === 'admin' ? 'admin' : 'member',
      createdAtMs: typeof claims.createdAtMs === 'number' ? claims.createdAtMs : now,
    };
  }
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined
): { uid: string; exp: number; claims?: EmbeddedSessionClaims } | null {
  if (!token) return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payloadB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_SECRET)
    .update(payloadB64)
    .digest('base64url');
  if (sigB64.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sigB64), Buffer.from(expectedSig))) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
      c?: EmbeddedSessionClaims;
    };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return { uid: parsed.uid, exp: parsed.exp, claims: parsed.c };
  } catch {
    return null;
  }
}

function isRequestHttps(req: express.Request): boolean {
  const fwd = req.headers['x-forwarded-proto'];
  if (typeof fwd === 'string') {
    const first = fwd.split(',')[0].trim().toLowerCase();
    if (first === 'https') return true;
  }
  return Boolean(req.secure);
}

export function setSessionCookie(
  req: express.Request,
  res: express.Response,
  uid: string,
  user?: Partial<LaptopAuthUserPublic>
): void {
  const token = signSessionToken(
    uid,
    user
      ? {
          email: user.email,
          emailVerified: user.emailVerified,
          displayName: user.displayName,
          username: user.username,
          photoUrl: user.photoUrl,
          phoneNumber: user.phoneNumber,
          role: user.role,
          createdAtMs: user.createdAtMs,
        }
      : undefined
  );
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const https = isRequestHttps(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
    https ? 'SameSite=None' : 'SameSite=Lax',
    ...(https ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(req: express.Request, res: express.Response): void {
  const https = isRequestHttps(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    https ? 'SameSite=None' : 'SameSite=Lax',
    ...(https ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export function getAuthenticatedSessionUser(req: express.Request): LaptopAuthUserPublic | null {
  const cookies = parseCookies(req.headers.cookie);
  const session = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
  if (!session) return null;

  const localUser = laptopDb.getAuthUserByUid(session.uid);
  if (localUser) return localUser;

  const claims = session.claims;
  if (claims && (claims.emailVerified || claims.phoneNumber)) {
    const uid = sanitizeDbId(session.uid, 'fb');
    const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
    const emailVerified = Boolean(claims.emailVerified);
    const isAdmin = email === ADMIN_CONSOLE_EMAIL && emailVerified;
    return {
      uid,
      username: claims.username || `member_${uid.slice(0, 6).toLowerCase()}`,
      displayName: claims.displayName || (email ? email.split('@')[0] : 'Member'),
      email,
      phoneNumber: claims.phoneNumber || '',
      photoUrl: isSafeCookiePhotoUrl(claims.photoUrl),
      avatarPreset: 'sky',
      role: isAdmin ? 'admin' : 'member',
      emailVerified,
      createdAtMs: typeof claims.createdAtMs === 'number' ? claims.createdAtMs : Date.now(),
    };
  }

  return null;
}

function extractFirebaseJwtFromRequest(req: express.Request): string | null {
  const xFb = req.headers['x-firebase-auth'];
  if (typeof xFb === 'string' && xFb.trim().split('.').length === 3) {
    return xFb.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const candidate = authHeader.slice(7).trim();
    // Firebase ID tokens have 3 dot-separated RS256 JWT parts (admin console 2-part HMAC tokens are ignored here)
    if (candidate.split('.').length === 3) {
      return candidate;
    }
  }
  return null;
}

export async function resolveAuthenticatedSessionUser(
  req: express.Request
): Promise<LaptopAuthUserPublic | null> {
  const jwt = extractFirebaseJwtFromRequest(req);
  if (jwt) {
    const verified = await verifyFirebaseIdToken(jwt);
    if (verified) return verified;
  }
  return getAuthenticatedSessionUser(req);
}

export function isAuthorizedAdminUser(user: LaptopAuthUserPublic | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return Boolean(user.emailVerified && user.email.toLowerCase() === ADMIN_CONSOLE_EMAIL);
}

export function isSameOriginBrowserRequest(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin || typeof origin !== 'string') return true;
  const hostHeader =
    (typeof req.headers['x-forwarded-host'] === 'string' &&
      req.headers['x-forwarded-host'].split(',')[0].trim()) ||
    (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
  if (!hostHeader) return true;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === hostHeader.toLowerCase();
  } catch {
    return false;
  }
}

export function mountLaptopRoutes(app: express.Express): void {
  const csrfAndNoCache = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE'
    ) {
      if (!isSameOriginBrowserRequest(req)) {
        res.status(403).json({ error: 'Cross-origin mutation blocked.' });
        return;
      }
    }
    next();
  };

  app.use('/api/auth', csrfAndNoCache);
  app.use('/api/db', csrfAndNoCache);

  const requireUser = async (
    req: express.Request,
    res: express.Response
  ): Promise<LaptopAuthUserPublic | null> => {
    const user = await resolveAuthenticatedSessionUser(req);
    if (!user) {
      res.status(401).json({ error: 'Please sign in to access your workspace database.' });
      return null;
    }
    return user;
  };

  const requireAdmin = async (
    req: express.Request,
    res: express.Response
  ): Promise<LaptopAuthUserPublic | null> => {
    const user = await requireUser(req, res);
    if (!user) return null;
    if (!isAuthorizedAdminUser(user)) {
      res.status(403).json({ error: 'Administrator privileges required.' });
      return null;
    }
    return user;
  };

  // =========================================================================
  // AUTH ROUTES (/api/auth/*)
  // =========================================================================

  app.get('/api/auth/storage-info', async (_req, res) => {
    const stats = laptopDb.getStorageStats();
    let diskFreeBytes: number | null = null;
    let diskTotalBytes: number | null = null;
    try {
      const sfs = await fs.promises.statfs(stats.dbDir);
      diskFreeBytes = Number(sfs.bavail) * Number(sfs.bsize);
      diskTotalBytes = Number(sfs.blocks) * Number(sfs.bsize);
    } catch {
      // Ignore statfs error
    }
    res.json({
      engine: 'laptop-disk',
      persistent: true,
      hybridMode: false,
      authEngine: 'firebase-google-free',
      personalEngine: 'laptop-disk',
      communityEngine: 'laptop-disk',
      dbDir: stats.dbDir,
      fileCount: stats.fileCount,
      totalBytes: stats.totalBytes,
      diskFreeBytes,
      diskTotalBytes,
      hasAdmin: laptopDb.hasAnyAdminUser(),
      accountCount: stats.counts.authUsers || 0,
    });
  });

  app.get('/api/auth/accounts', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({
      accounts: laptopDb.listPublicAccounts(),
      hasAdmin: laptopDb.hasAnyAdminUser(),
    });
  });

  app.get('/api/auth/me', async (req, res) => {
    const user = await resolveAuthenticatedSessionUser(req);
    res.json({
      user,
      hasAdmin: laptopDb.hasAnyAdminUser(),
    });
  });

  app.post('/api/auth/firebase-session', async (req, res) => {
    const bodyToken =
      typeof (req.body as { idToken?: unknown })?.idToken === 'string'
        ? String((req.body as { idToken?: unknown }).idToken)
        : undefined;
    const token = bodyToken || extractFirebaseJwtFromRequest(req);
    const verified = await verifyFirebaseIdToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired Firebase sign-in token.' });
      return;
    }
    setSessionCookie(req, res, verified.uid, verified);
    res.json({ user: verified });
  });

  app.post('/api/auth/register', async (req, res) => {
    const body = (req.body || {}) as {
      username?: string;
      password?: string;
      displayName?: string;
    };
    const result = await laptopDb.registerUser({
      username: String(body.username || ''),
      password: String(body.password || ''),
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      asFirstAdmin: false,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setSessionCookie(req, res, result.user.uid);
    res.status(201).json({ user: result.user });
  });

  app.post('/api/auth/claim-admin', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const body = (req.body || {}) as {
      username?: string;
      password?: string;
      displayName?: string;
    };
    const result = await laptopDb.registerUser({
      username: String(body.username || ''),
      password: String(body.password || ''),
      displayName: typeof body.displayName === 'string' ? body.displayName : 'Administrator',
      asFirstAdmin: true,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    setSessionCookie(req, res, result.user.uid);
    res.status(201).json({ user: result.user });
  });

  app.post('/api/auth/login', async (req, res) => {
    const body = (req.body || {}) as { username?: string; password?: string };
    const result = await laptopDb.loginUser({
      username: String(body.username || ''),
      password: String(body.password || ''),
    });
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        ...(result.retryAfterSeconds ? { retryAfterSeconds: result.retryAfterSeconds } : {}),
      });
      return;
    }
    setSessionCookie(req, res, result.user.uid);
    res.json({ user: result.user });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-password', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const body = (req.body || {}) as { currentPassword?: string; newPassword?: string };
    const result = await laptopDb.changePassword(
      user.uid,
      String(body.currentPassword || ''),
      String(body.newPassword || '')
    );
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true });
  });

  // =========================================================================
  // REAL-TIME SSE STREAM (/api/db/stream)
  // =========================================================================

  app.get('/api/db/stream', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (eventName: string, data: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('ready', { uid: user.uid, ts: Date.now() });

    const unsubscribe = laptopDb.onChange((ev: DbChangeEvent) => {
      if (Array.isArray(ev.targetUids) && !ev.targetUids.includes(user.uid)) {
        return;
      }
      sendEvent('change', { topic: ev.topic, action: ev.action, id: ev.id, ts: ev.ts });
    });

    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25_000);
    keepAlive.unref?.();

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // =========================================================================
  // PERSONAL WORKSPACE (/api/db/workspace/*)
  // =========================================================================

  app.get('/api/db/workspace', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const data = await laptopDb.getWorkspacePayload(user.uid, user);
    res.json(data);
  });

  app.patch('/api/db/workspace/preferences', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateWorkspacePreferences(user.uid, req.body || {});
    res.json({ ok: true });
  });

  app.patch('/api/db/workspace/profile', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateWorkspaceProfile(user.uid, req.body || {});
    res.json({ ok: true });
  });

  app.patch('/api/db/workspace/security', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateWorkspaceSecurity(user.uid, req.body || {});
    res.json({ ok: true });
  });

  app.patch('/api/db/workspace/target-rate', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateWorkspaceTargetRate(user.uid, Number(req.body?.targetRemittanceRate));
    res.json({ ok: true });
  });

  app.patch('/api/db/workspace/budgets', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateWorkspaceBudgets(user.uid, req.body || {});
    res.json({ ok: true });
  });

  app.patch('/api/db/workspace/assistant', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateWorkspaceAssistant(user.uid, req.body || {});
    res.json({ ok: true });
  });

  app.patch('/api/db/workspace/journal-book', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateWorkspaceJournalBook(user.uid, req.body || {});
    res.json({ ok: true });
  });

  app.post('/api/db/workspace/import', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.importWorkspace(user.uid, req.body || {});
    res.json({ ok: true });
  });

  app.put('/api/db/workspace/transactions/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.upsertTransaction(user.uid, { ...(req.body || {}), id: req.params.id });
    res.json({ ok: true });
  });

  app.delete('/api/db/workspace/transactions/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.deleteTransaction(user.uid, req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/db/workspace/tasks', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.createTask(user.uid, req.body || {});
    res.status(201).json({ ok: true });
  });

  app.patch('/api/db/workspace/tasks/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.toggleTask(user.uid, req.params.id, Boolean(req.body?.completed));
    res.json({ ok: true });
  });

  app.delete('/api/db/workspace/tasks/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.deleteTask(user.uid, req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/db/workspace/goals', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.createGoal(user.uid, req.body || {});
    res.status(201).json({ ok: true });
  });

  app.post('/api/db/workspace/goals/:id/deposits', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.addGoalDeposit(
      user.uid,
      req.params.id,
      Number(req.body?.nextCurrentAmount),
      req.body?.deposit || {}
    );
    res.status(201).json({ ok: true });
  });

  app.delete('/api/db/workspace/goals/:id/deposits/:depId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.deleteGoalDeposit(
      user.uid,
      req.params.id,
      Number(req.body?.nextCurrentAmount ?? req.query?.nextCurrentAmount),
      req.params.depId
    );
    res.json({ ok: true });
  });

  app.patch('/api/db/workspace/goals/:id/visual', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateGoalVisual(
      user.uid,
      req.params.id,
      req.body?.visualType,
      req.body?.visualStyle
    );
    res.json({ ok: true });
  });

  app.delete('/api/db/workspace/goals/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.deleteGoal(user.uid, req.params.id);
    res.json({ ok: true });
  });

  app.put('/api/db/workspace/journal/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.saveJournalEntry(user.uid, { ...(req.body || {}), id: req.params.id });
    res.json({ ok: true });
  });

  app.delete('/api/db/workspace/journal/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.deleteJournalEntry(user.uid, req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/db/workspace/todos', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.createPersonalTodo(user.uid, req.body || {});
    res.status(201).json({ ok: true });
  });

  app.patch('/api/db/workspace/todos/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.togglePersonalTodo(user.uid, req.params.id, Boolean(req.body?.done));
    res.json({ ok: true });
  });

  app.delete('/api/db/workspace/todos/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.deletePersonalTodo(user.uid, req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/db/workspace/planner', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.createPlannerItem(user.uid, req.body || {});
    res.status(201).json({ ok: true });
  });

  app.patch('/api/db/workspace/planner/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.togglePlannerItem(user.uid, req.params.id, Boolean(req.body?.done));
    res.json({ ok: true });
  });

  app.delete('/api/db/workspace/planner/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.deletePlannerItem(user.uid, req.params.id);
    res.json({ ok: true });
  });

  // =========================================================================
  // IMMUTABLE LEGAL AGREEMENTS (/api/db/legal/:versionId)
  // =========================================================================

  app.get('/api/db/legal/:versionId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const record = await laptopDb.getLegalAgreement(user.uid, req.params.versionId);
    res.json({ record });
  });

  app.post('/api/db/legal/:versionId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const body = req.body || {};
    const record = await laptopDb.createImmutableLegalAgreement(user.uid, {
      ...body,
      ownerId: user.uid,
      version: req.params.versionId,
    });
    res.status(201).json({ record });
  });

  // =========================================================================
  // CORRIDOR CIRCLE SOCIAL (/api/db/social/*)
  // =========================================================================

  app.post('/api/db/social/profile/ensure', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const body = (req.body || {}) as { profile?: Record<string, unknown>; fallbackName?: string };
    const bp = body.profile && typeof body.profile === 'object' ? body.profile : {};
    const existingSocial = laptopDb.getSocialProfile(user.uid);
    const prof = await laptopDb.ensureSocialProfile(
      user.uid,
      {
        displayName:
          (typeof bp.displayName === 'string' && bp.displayName) ||
          existingSocial?.displayName ||
          user.displayName,
        username:
          (typeof bp.username === 'string' && bp.username) ||
          existingSocial?.username ||
          user.username,
        email: (typeof bp.email === 'string' && bp.email) || user.email,
        phoneNumber: (typeof bp.phoneNumber === 'string' && bp.phoneNumber) || user.phoneNumber,
        photoUrl:
          (typeof bp.photoUrl === 'string' && bp.photoUrl.trim()) ||
          existingSocial?.photoUrl ||
          user.photoUrl,
        avatarPreset:
          (typeof bp.avatarPreset === 'string' && bp.avatarPreset) ||
          existingSocial?.avatarPreset ||
          user.avatarPreset,
        lockEnabled: false,
        biometricEnabled: false,
      },
      body.fallbackName || user.displayName
    );
    res.json({ profile: prof });
  });

  app.patch('/api/db/social/profile', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const prof = await laptopDb.updateSocialProfile(user.uid, req.body || {});
    res.json({ profile: prof });
  });

  app.get('/api/db/social/profiles', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const maxCount = Number(req.query.limit) || 120;
    res.json({ profiles: laptopDb.listSocialProfiles(maxCount) });
  });

  app.get('/api/db/social/profiles/:uid', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ profile: laptopDb.getSocialProfile(req.params.uid) });
  });

  app.get('/api/db/social/follows', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const targetUid = typeof req.query.uid === 'string' && req.query.uid.trim() ? req.query.uid.trim() : user.uid;
    res.json(laptopDb.getFollowEdgesForUser(targetUid));
  });

  app.get('/api/db/social/follows/:uid/counts', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const edges = laptopDb.getFollowEdgesForUser(req.params.uid);
    res.json({
      followersCount: edges.followers.length,
      followingCount: edges.following.length,
    });
  });

  app.post('/api/db/social/follows/:targetUid', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.followUser(user.uid, req.params.targetUid);
    res.json({ ok: true });
  });

  app.delete('/api/db/social/follows/:targetUid', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.unfollowUser(user.uid, req.params.targetUid);
    res.json({ ok: true });
  });

  app.delete('/api/db/social/followers/:requesterUid', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.declineFriendRequest(user.uid, req.params.requesterUid);
    res.json({ ok: true });
  });

  app.get('/api/db/social/posts', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const maxCount = Number(req.query.limit) || 80;
    const ownerId = typeof req.query.ownerId === 'string' ? req.query.ownerId : undefined;
    res.json({ posts: laptopDb.listSocialPosts(maxCount, ownerId) });
  });

  app.post('/api/db/social/posts', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const post = await laptopDb.createSocialPost(user.uid, req.body || {});
    res.status(201).json({ post });
  });

  app.post('/api/db/social/posts/:id/renew', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.renewDaylifePost(user.uid, req.params.id, isAuthorizedAdminUser(user));
    if (!ok) {
      res.status(403).json({ error: 'Cannot renew post.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/db/social/posts/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.updateSocialPost(
      user.uid,
      req.params.id,
      req.body || {},
      isAuthorizedAdminUser(user)
    );
    if (!ok) {
      res.status(403).json({ error: 'Cannot edit post.' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/db/social/posts/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.deleteSocialPost(user.uid, req.params.id, isAuthorizedAdminUser(user));
    if (!ok) {
      res.status(403).json({ error: 'Cannot delete post.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/db/social/posts/:id/interactions', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json(laptopDb.getPostInteractions(req.params.id));
  });

  app.post('/api/db/social/posts/activity', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const postIds = Array.isArray(req.body?.postIds) ? (req.body.postIds as string[]) : [];
    res.json(laptopDb.getPostActivityForPosts(postIds));
  });

  app.post('/api/db/social/posts/:id/like', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const socialProf = laptopDb.getSocialProfile(user.uid);
    const out = await laptopDb.togglePostLike(req.params.id, {
      uid: user.uid,
      displayName: socialProf?.displayName || user.displayName,
      photoUrl: socialProf?.photoUrl || user.photoUrl,
    });
    res.json(out);
  });

  app.post('/api/db/social/posts/:id/comments', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const socialProf = laptopDb.getSocialProfile(user.uid);
    const comment = await laptopDb.addPostComment(req.params.id, {
      ownerId: user.uid,
      authorName: socialProf?.displayName || user.displayName,
      authorUsername: socialProf?.username || user.username,
      authorPhotoUrl: socialProf?.photoUrl || user.photoUrl,
      authorPreset: socialProf?.avatarPreset || user.avatarPreset,
      text: String(req.body?.text || ''),
      mentionedUids: req.body?.mentionedUids,
      replyToName: req.body?.replyToName,
    });
    res.status(201).json({ comment });
  });

  app.delete('/api/db/social/posts/:id/comments/:commentId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.deletePostComment(
      user.uid,
      req.params.id,
      req.params.commentId,
      isAuthorizedAdminUser(user)
    );
    if (!ok) {
      res.status(403).json({ error: 'Cannot delete comment.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---- Direct Messages ----

  app.get('/api/db/social/conversations', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ conversations: laptopDb.listMyConversations(user.uid) });
  });

  app.post('/api/db/social/conversations/open', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const body = req.body || {};
    const me = laptopDb.getSocialProfile(user.uid) || (body.me as ReturnType<typeof laptopDb.getSocialProfile>);
    const other =
      laptopDb.getSocialProfile(String(body.otherUid || body.other?.uid || '')) ||
      (body.other as ReturnType<typeof laptopDb.getSocialProfile>);
    if (!me || !other) {
      res.status(404).json({ error: 'Member profile not found.' });
      return;
    }
    const conversation = await laptopDb.openOrCreateConversation(me, other);
    res.json({ conversation });
  });

  app.get('/api/db/social/conversations/:id/messages', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ messages: laptopDb.listConversationMessages(user.uid, req.params.id) });
  });

  app.post('/api/db/social/conversations/:id/messages', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    try {
      const message = await laptopDb.sendChatMessage(user.uid, req.params.id, req.body || {});
      res.status(201).json({ message });
    } catch {
      res.status(403).json({ error: 'Cannot send message in this conversation.' });
    }
  });

  app.patch('/api/db/social/conversations/:id/messages/:msgId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.editChatMessage(
      user.uid,
      req.params.id,
      req.params.msgId,
      String(req.body?.text || '')
    );
    if (!ok) {
      res.status(403).json({ error: 'Cannot edit message.' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/db/social/conversations/:id/messages/:msgId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.deleteChatMessage(user.uid, req.params.id, req.params.msgId);
    if (!ok) {
      res.status(403).json({ error: 'Cannot delete message.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/db/social/conversations/:id/settings', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.updateConversationSettings(user.uid, req.params.id, req.body || {});
    if (!ok) {
      res.status(403).json({ error: 'Cannot update conversation.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---- Group Forums ----

  app.get('/api/db/social/forums', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ forums: laptopDb.listMyGroupForums(user.uid) });
  });

  app.post('/api/db/social/forums', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const forum = await laptopDb.createGroupForum(user.uid, req.body || {});
    res.status(201).json({ forum });
  });

  app.get('/api/db/social/forums/:id/messages', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ messages: laptopDb.listGroupForumMessages(user.uid, req.params.id) });
  });

  app.post('/api/db/social/forums/:id/messages', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    try {
      const message = await laptopDb.sendGroupForumMessage(user.uid, req.params.id, req.body || {});
      res.status(201).json({ message });
    } catch {
      res.status(403).json({ error: 'Cannot send message to this forum.' });
    }
  });

  app.patch('/api/db/social/forums/:id/messages/:msgId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.editGroupForumMessage(
      user.uid,
      req.params.id,
      req.params.msgId,
      String(req.body?.text || '')
    );
    if (!ok) {
      res.status(403).json({ error: 'Cannot edit forum message.' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/db/social/forums/:id/messages/:msgId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.deleteGroupForumMessage(user.uid, req.params.id, req.params.msgId);
    if (!ok) {
      res.status(403).json({ error: 'Cannot delete forum message.' });
      return;
    }
    res.json({ ok: true });
  });

  app.patch('/api/db/social/forums/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.updateGroupForum(user.uid, req.params.id, req.body || {});
    if (!ok) {
      res.status(403).json({ error: 'Cannot update group forum.' });
      return;
    }
    res.json({ ok: true });
  });

  app.delete('/api/db/social/forums/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.deleteGroupForum(user.uid, req.params.id);
    if (!ok) {
      res.status(403).json({ error: 'Only forum owner can delete.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/db/social/reports', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const report = await laptopDb.submitSocialReport(user.uid, req.body || {});
    res.status(201).json({ report });
  });

  // =========================================================================
  // CALLS (1:1 & GROUP FORUM)
  // =========================================================================

  app.get('/api/db/calls/incoming', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ calls: laptopDb.listIncomingCallsForUser(user.uid) });
  });

  app.get('/api/db/calls/:convId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json(laptopDb.getDirectCall(user.uid, req.params.convId));
  });

  app.post('/api/db/calls/:convId/start', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const call = await laptopDb.startDirectCall(user.uid, {
      ...(req.body || {}),
      convId: req.params.convId,
    });
    res.status(201).json({ call });
  });

  app.post('/api/db/calls/:convId/action', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const action = req.body?.action;
    if (action !== 'answer' && action !== 'end' && action !== 'media') {
      res.status(400).json({ error: 'Invalid call action.' });
      return;
    }
    const ok = await laptopDb.updateDirectCall(user.uid, req.params.convId, action, req.body || {});
    if (!ok) {
      res.status(404).json({ error: 'Call session not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/db/calls/:convId/ice', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const cand = await laptopDb.addDirectCallIceCandidate(user.uid, req.params.convId, req.body || {});
    if (!cand) {
      res.status(404).json({ error: 'Call session not found.' });
      return;
    }
    res.status(201).json({ candidate: cand });
  });

  app.get('/api/db/group-calls/:forumId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json(laptopDb.getGroupCallState(user.uid, req.params.forumId));
  });

  app.post('/api/db/group-calls/:forumId/join', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const session = await laptopDb.joinGroupCall(user.uid, req.params.forumId, req.body || {});
    res.json({ session });
  });

  app.patch('/api/db/group-calls/:forumId/media', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.updateGroupCallMedia(user.uid, req.params.forumId, req.body || {});
    res.json({ ok: true });
  });

  app.post('/api/db/group-calls/:forumId/signal', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.sendGroupCallSignal(user.uid, req.params.forumId, req.body || {});
    res.status(201).json({ ok: true });
  });

  app.post('/api/db/group-calls/:forumId/signals/consume', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ids = Array.isArray(req.body?.signalIds) ? (req.body.signalIds as string[]) : [];
    await laptopDb.consumeGroupCallSignals(user.uid, req.params.forumId, ids);
    res.json({ ok: true });
  });

  app.post('/api/db/group-calls/:forumId/leave', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.leaveGroupCall(user.uid, req.params.forumId);
    res.json({ ok: true });
  });

  // =========================================================================
  // COUPLES 365 (/api/db/couples/*)
  // =========================================================================

  app.get('/api/db/couples/challenges', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ challenges: laptopDb.listMyCoupleChallenges(user.uid) });
  });

  app.post('/api/db/couples/challenges', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const challenge = await laptopDb.createCoupleChallenge(user.uid, req.body || {});
    res.status(201).json({ challenge });
  });

  app.delete('/api/db/couples/challenges/:id', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.deleteCoupleChallenge(user.uid, req.params.id);
    if (!ok) {
      res.status(403).json({ error: 'Only challenge creator can delete.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/db/couples/challenges/:id/entries', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ entries: laptopDb.listCoupleEntries(user.uid, req.params.id) });
  });

  app.post('/api/db/couples/challenges/:id/entries', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    try {
      const entry = await laptopDb.logCoupleDeposit(user.uid, {
        ...(req.body || {}),
        challengeId: req.params.id,
      });
      res.status(201).json({ entry });
    } catch {
      res.status(403).json({ error: 'Cannot log deposit to this challenge.' });
    }
  });

  app.delete('/api/db/couples/challenges/:id/entries/:entryId', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.deleteCoupleEntry(user.uid, req.params.id, req.params.entryId);
    if (!ok) {
      res.status(403).json({ error: 'Cannot delete entry.' });
      return;
    }
    res.json({ ok: true });
  });

  app.get('/api/db/couples/invites/:code', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ invite: laptopDb.lookupCoupleInvite(req.params.code) });
  });

  app.post('/api/db/couples/invites/:code/join', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const out = await laptopDb.joinCoupleChallengeByInvite(
      user.uid,
      req.params.code,
      String(req.body?.partnerBName || user.displayName),
      typeof req.body?.partnerBPhoto === 'string' ? req.body.partnerBPhoto : undefined
    );
    if (!out.ok) {
      res.status(400).json({ error: out.error });
      return;
    }
    res.json(out);
  });

  app.post('/api/db/couples/challenges/:id/nudge', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await laptopDb.sendCoupleNudge(user.uid, {
      ...(req.body || {}),
      challengeId: req.params.id,
    });
    res.json({ ok });
  });

  app.get('/api/db/couples/notifications', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ notifications: laptopDb.listCoupleNotifications(user.uid) });
  });

  app.post('/api/db/couples/notifications/:id/read', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.markCoupleNotificationRead(user.uid, req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/db/couples/notifications/read-all', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await laptopDb.markAllCoupleNotificationsRead(user.uid);
    res.json({ ok: true });
  });

  app.post('/api/db/couples/import', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const counts = await laptopDb.importCoupleArchive(user.uid, req.body || {});
    res.json({ ok: true, counts });
  });

  // =========================================================================
  // BADGES, PROMOS & ADMIN CONTROLS
  // =========================================================================

  app.get('/api/db/badges', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    res.json({ badges: laptopDb.listVerifiedBadges() });
  });

  app.get('/api/db/promos', (req, res) => {
    const kind =
      req.query.kind === 'ad' || req.query.kind === 'video_showcase' ? req.query.kind : undefined;
    const activeOnly = req.query.active === '1';
    res.json({ items: laptopDb.listAdminContent({ kind, activeOnly }) });
  });

  app.get('/api/db/admin/promos', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    res.json({ items: laptopDb.listAdminContent() });
  });

  app.post('/api/db/admin/promos', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const item = await laptopDb.upsertAdminContent(admin.uid, req.body || {});
    res.status(201).json({ item });
  });

  app.patch('/api/db/admin/promos/:id', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    const item = await laptopDb.upsertAdminContent(admin.uid, {
      ...(req.body || {}),
      id: req.params.id,
    });
    res.json({ item });
  });

  app.delete('/api/db/admin/promos/:id', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    await laptopDb.deleteAdminContent(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/db/admin/badges/:userId', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    await laptopDb.setVerifiedBadge({
      ...(req.body || {}),
      userId: req.params.userId,
      grantedBy: admin.uid,
      grantedAtMs: Date.now(),
    });
    res.json({ ok: true });
  });

  app.delete('/api/db/admin/badges/:userId', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    await laptopDb.revokeVerifiedBadge(req.params.userId);
    res.json({ ok: true });
  });

  app.get('/api/db/admin/reports', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    res.json({ reports: laptopDb.listSocialReports() });
  });

  app.patch('/api/db/admin/reports/:id', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    await laptopDb.updateSocialReportStatus(
      admin.uid,
      req.params.id,
      req.body?.status || 'resolved',
      req.body?.resolutionNote
    );
    res.json({ ok: true });
  });

  app.delete('/api/db/admin/posts/:id', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    await laptopDb.deleteSocialPost(admin.uid, req.params.id, true);
    res.json({ ok: true });
  });

  app.get('/api/db/admin/export-community', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    res.json(laptopDb.exportCommunityArchive());
  });

  app.post('/api/db/admin/import-community', async (req, res) => {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    try {
      const counts = await laptopDb.importCommunityArchive(req.body || {});
      res.json({ ok: true, counts });
    } catch {
      res.status(400).json({ error: 'Invalid community archive payload.' });
    }
  });

  app.post('/api/db/social/migrate-user-data', async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    try {
      const out = await laptopDb.mergeUserCommunityData(user.uid, req.body || {});
      res.json({ ok: true, ...out });
    } catch {
      res.status(400).json({ error: 'Could not migrate community profile.' });
    }
  });
}
