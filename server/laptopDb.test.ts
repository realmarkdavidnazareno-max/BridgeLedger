import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ADMIN_CONSOLE_EMAIL,
  DEFAULT_LAPTOP_DB_DIR,
  LaptopDatabase,
  isSafeCookiePhotoUrl,
  isSafeStoredUrl,
  sanitizeDbId,
} from './laptopDb';
import {
  isAuthorizedAdminUser,
  signSessionToken,
  verifySessionToken,
} from './laptopRoutes';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'budgetledger-laptopdb-test-'));

after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('sanitizeDbId and isSafeStoredUrl block traversal and unsafe schemes', () => {
  assert.equal(sanitizeDbId('../../etc/passwd'), 'etcpasswd');
  assert.equal(sanitizeDbId('tx_123-abc.1'), 'tx_123-abc.1');

  assert.equal(isSafeStoredUrl('/api/social/media/post-1.mp4'), '/api/social/media/post-1.mp4');
  assert.equal(isSafeStoredUrl('https://example.com/photo.jpg'), 'https://example.com/photo.jpg');
  assert.equal(isSafeStoredUrl('javascript:alert(1)'), '');
  assert.equal(isSafeStoredUrl('/api/social/media/../secret.json'), '');
});

test('session token signing and verification rejects tampering', () => {
  const token = signSessionToken('u_test_alice');
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.uid, 'u_test_alice');

  const [payload, sig] = token.split('.');
  const badSig = `${payload}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
  assert.equal(verifySessionToken(badSig), null);
  assert.equal(verifySessionToken('invalid'), null);
});

test('accounts: first-admin claim, duplicate guard, password hashing, lockout, and password change', async () => {
  const db = new LaptopDatabase(tmpDir);
  assert.equal(db.hasAnyAdminUser(), false);

  const adminRes = await db.registerUser({
    username: 'OwnerAdmin',
    password: 'StrongPassword!123',
    displayName: 'Laptop Owner',
    asFirstAdmin: true,
  });
  assert.equal(adminRes.ok, true);
  if (!adminRes.ok) throw new Error('expected admin creation');
  assert.equal(adminRes.user.role, 'admin');
  assert.equal(db.hasAnyAdminUser(), true);
  assert.equal(isAuthorizedAdminUser(adminRes.user), true);

  // Second first-admin claim must be rejected
  const secondAdmin = await db.registerUser({
    username: 'RogueAdmin',
    password: 'Password!123',
    asFirstAdmin: true,
  });
  assert.equal(secondAdmin.ok, false);
  if (secondAdmin.ok) throw new Error('expected conflict');
  assert.equal(secondAdmin.status, 409);

  // Member registration & duplicate username rejection
  const aliceRes = await db.registerUser({
    username: 'alice_ph',
    password: 'AliceSecret99!',
    displayName: 'Alice',
  });
  assert.equal(aliceRes.ok, true);
  if (!aliceRes.ok) throw new Error('expected alice registration');
  assert.equal(aliceRes.user.role, 'member');
  assert.equal(isAuthorizedAdminUser(aliceRes.user), false);

  const dupAlice = await db.registerUser({
    username: 'ALICE_PH',
    password: 'AnotherPassword123',
  });
  assert.equal(dupAlice.ok, false);
  if (dupAlice.ok) throw new Error('expected duplicate conflict');
  assert.equal(dupAlice.status, 409);

  // Public account list never leaks password hashes/salts
  const accounts = db.listPublicAccounts();
  assert.equal(accounts.length, 2);
  assert.equal('passwordHash' in (accounts[0] as unknown as Record<string, unknown>), false);
  assert.equal('passwordSalt' in (accounts[0] as unknown as Record<string, unknown>), false);

  // Change password rejects wrong current password & accepts valid change
  const badChange = await db.changePassword(aliceRes.user.uid, 'WrongPass', 'NewAlicePass!123');
  assert.equal(badChange.ok, false);
  const goodChange = await db.changePassword(aliceRes.user.uid, 'AliceSecret99!', 'NewAlicePass!123');
  assert.equal(goodChange.ok, true);

  const loginNew = await db.loginUser({ username: 'alice_ph', password: 'NewAlicePass!123' });
  assert.equal(loginNew.ok, true);

  // Brute-force lockout after 5 wrong attempts
  for (let i = 0; i < 4; i++) {
    const attempt = await db.loginUser({ username: 'alice_ph', password: 'WrongPassword' });
    assert.equal(attempt.ok, false);
    if (!attempt.ok) assert.equal(attempt.status, 401);
  }
  const lockedAttempt = await db.loginUser({ username: 'alice_ph', password: 'WrongPassword' });
  assert.equal(lockedAttempt.ok, false);
  if (!lockedAttempt.ok) {
    assert.equal(lockedAttempt.status, 429);
    assert.ok((lockedAttempt.retryAfterSeconds ?? 0) >= 1);
  }
});

test('workspace persistence across fresh LaptopDatabase restart and write-once legal agreement', async () => {
  const db1 = new LaptopDatabase(tmpDir);
  const bobRes = await db1.registerUser({
    username: 'bob_tw',
    password: 'BobPassword123!',
    displayName: 'Bob',
  });
  assert.equal(bobRes.ok, true);
  if (!bobRes.ok) throw new Error('expected bob');

  await db1.upsertTransaction(bobRes.user.uid, {
    id: 'tx-milk-tea',
    title: 'Milk Tea',
    amount: 65,
    currency: 'NTD',
    type: 'expense',
    category: 'Food',
    date: '2026-12-30',
  });
  await db1.createGoal(bobRes.user.uid, {
    id: 'goal-ph-home',
    title: 'PH House Downpayment',
    region: 'PH',
    currency: 'PHP',
    targetAmount: 100000,
    currentAmount: 5000,
    targetDate: '2027-12-31',
    depositHistory: [
      { id: 'dep-1', date: '2026-12-30', amount: 5000, note: 'Initial deposit' },
    ],
  });
  const firstLegal = await db1.createImmutableLegalAgreement(bobRes.user.uid, {
    ownerId: bobRes.user.uid,
    version: 'v1.0',
    agreementHash: 'abc123',
    termsAccepted: true,
    privacyAccepted: true,
    financialAndAntiBotAccepted: true,
    humanVerified: true,
    humanVerificationHash: 'proof-1',
    humanChallengeKind: 'code',
    userAgentSummary: 'test-runner',
    locale: 'en-PH',
    locked: true,
    acceptedAtIso: '2026-12-30T00:00:00.000Z',
    source: 'local',
  });
  assert.equal(firstLegal.source, 'laptop-server');

  // Second write must return the original write-once record unchanged
  const secondLegal = await db1.createImmutableLegalAgreement(bobRes.user.uid, {
    ...firstLegal,
    agreementHash: 'tampered-hash',
  });
  assert.equal(secondLegal.agreementHash, 'abc123');

  await db1.flush();

  // Reload completely from disk in a brand-new instance
  const db2 = new LaptopDatabase(tmpDir);
  const loaded = await db2.getWorkspacePayload(bobRes.user.uid);
  assert.equal(loaded.state.transactions.length, 1);
  assert.equal(loaded.state.transactions[0].title, 'Milk Tea');
  assert.equal(loaded.state.goals.length, 1);
  assert.equal(loaded.state.goals[0].currentAmount, 5000);
  const persistedLegal = await db2.getLegalAgreement(bobRes.user.uid, 'v1.0');
  assert.equal(persistedLegal?.agreementHash, 'abc123');
});

test('couples 365 invite, join, deposit notifications, and access enforcement', async () => {
  const db = new LaptopDatabase(tmpDir);
  const p1 = await db.registerUser({ username: 'partner_one', password: 'Password111!' });
  const p2 = await db.registerUser({ username: 'partner_two', password: 'Password222!' });
  const stranger = await db.registerUser({ username: 'stranger_user', password: 'Password333!' });
  if (!p1.ok || !p2.ok || !stranger.ok) throw new Error('expected partner accounts');

  const ch = await db.createCoupleChallenge(p1.user.uid, {
    partnerAName: 'Partner One',
    title: '2026 Together',
    year: 2026,
    currency: 'NTD',
    planMode: 'classic',
    targetTotal: 66795,
    inviteCode: 'LOVE2026',
  });
  assert.equal(db.lookupCoupleInvite('LOVE2026')?.challengeId, ch.id);

  const joinOk = await db.joinCoupleChallengeByInvite(p2.user.uid, 'love2026', 'Partner Two');
  assert.equal(joinOk.ok, true);

  // 3rd partner cannot join a full 2-partner vault
  const joinThird = await db.joinCoupleChallengeByInvite(stranger.user.uid, 'LOVE2026', 'Stranger');
  assert.equal(joinThird.ok, false);

  await db.logCoupleDeposit(p2.user.uid, {
    challengeId: ch.id,
    ownerName: 'Partner Two',
    dayNumber: 1,
    dateIso: '2026-01-01',
    dateLabel: 'Jan 1',
    amount: 100,
    currency: 'NTD',
  });

  const p1Notifs = db.listCoupleNotifications(p1.user.uid);
  assert.equal(p1Notifs.some((n) => n.type === 'deposit' && n.amount === 100), true);

  await assert.rejects(() =>
    db.logCoupleDeposit(stranger.user.uid, {
      challengeId: ch.id,
      ownerName: 'Stranger',
      dayNumber: 2,
      dateIso: '2026-01-02',
      dateLabel: 'Jan 2',
      amount: 50,
      currency: 'NTD',
    })
  );
});

test('Hybrid Mode: DEFAULT_LAPTOP_DB_DIR ignores DATA_DIR and uses laptop-db', () => {
  if (!process.env.LAPTOP_DB_DIR?.trim()) {
    assert.equal(path.basename(DEFAULT_LAPTOP_DB_DIR), 'laptop-db');
    assert.equal(DEFAULT_LAPTOP_DB_DIR.includes('032005123'), false);
  }
});

test('Hybrid Mode: embedded Firebase claims in session tokens round-trip and reject tampering', () => {
  const token = signSessionToken('fb_user_123', {
    email: 'alice@example.com',
    emailVerified: true,
    displayName: 'Alice',
    username: 'alice',
    photoUrl: 'https://example.com/alice.png',
    role: 'member',
  });
  const verified = verifySessionToken(token);
  assert.ok(verified);
  assert.equal(verified.uid, 'fb_user_123');
  assert.equal(verified.claims?.email, 'alice@example.com');
  assert.equal(verified.claims?.emailVerified, true);
  assert.equal(verified.claims?.role, 'member');

  const [payload, sig] = token.split('.');
  const tamperedSig = `${payload}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
  assert.equal(verifySessionToken(tamperedSig), null);
});

test('Hybrid Mode: isAuthorizedAdminUser enforces emailVerified for ADMIN_CONSOLE_EMAIL', () => {
  const baseUser = {
    uid: 'fb_admin_candidate',
    username: 'mark',
    displayName: 'Mark',
    email: ADMIN_CONSOLE_EMAIL,
    phoneNumber: '',
    photoUrl: '',
    avatarPreset: 'sky',
    createdAtMs: Date.now(),
  };

  assert.equal(
    isAuthorizedAdminUser({ ...baseUser, role: 'member', emailVerified: true }),
    true
  );
  assert.equal(
    isAuthorizedAdminUser({ ...baseUser, role: 'member', emailVerified: false }),
    false
  );
  assert.equal(
    isAuthorizedAdminUser({
      ...baseUser,
      email: 'someone@example.com',
      role: 'member',
      emailVerified: true,
    }),
    false
  );
  assert.equal(
    isAuthorizedAdminUser({
      ...baseUser,
      email: 'someone@example.com',
      role: 'admin',
      emailVerified: false,
    }),
    true
  );
});

test('Hybrid Mode: importCommunityArchive & exportCommunityArchive merge without overwriting newer disk records', async () => {
  const db = new LaptopDatabase(tmpDir);
  const alice = await db.registerUser({ username: 'mig_alice', password: 'Password123!' });
  if (!alice.ok) throw new Error('expected alice');

  await db.ensureSocialProfile(alice.user.uid, {
    displayName: 'Alice Local Newer',
    username: 'mig_alice',
    email: '',
    phoneNumber: '',
    photoUrl: '',
    avatarPreset: 'sky',
    lockEnabled: false,
    biometricEnabled: false,
  });

  const imported = await db.importCommunityArchive({
    profiles: [
      {
        uid: alice.user.uid,
        ownerId: alice.user.uid,
        displayName: 'Alice Older Firestore',
        username: 'mig_alice',
        bio: 'Old bio',
        photoUrl: '',
        avatarPreset: 'sky',
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
      {
        uid: 'fb_legacy_user_1',
        ownerId: 'fb_legacy_user_1',
        displayName: 'Legacy User',
        username: 'legacy_u1',
        bio: 'From Firestore',
        photoUrl: '',
        avatarPreset: 'amber',
        createdAtMs: 1000,
        updatedAtMs: 1000,
      },
    ],
    posts: [
      {
        id: 'fb_post_1',
        ownerId: 'fb_legacy_user_1',
        authorName: 'Legacy User',
        authorUsername: 'legacy_u1',
        authorPhotoUrl: '',
        authorPreset: 'amber',
        caption: 'Hello from Firestore',
        mediaType: 'none',
        mediaUrl: '',
        postKind: 'post',
        createdAtMs: 2000,
        updatedAtMs: 2000,
        comments: {
          cmt_1: {
            id: 'cmt_1',
            ownerId: alice.user.uid,
            authorName: 'Alice',
            authorUsername: 'mig_alice',
            authorPhotoUrl: '',
            authorPreset: 'sky',
            text: 'Welcome!',
            createdAtMs: 2500,
          },
        },
        likes: {},
      },
    ],
  });

  assert.equal(imported.profilesImported, 1);
  assert.equal(imported.postsImported, 1);
  assert.equal(imported.commentsImported, 1);
  assert.equal(db.getSocialProfile(alice.user.uid)?.displayName, 'Alice Local Newer');
  assert.equal(db.getSocialProfile('fb_legacy_user_1')?.displayName, 'Legacy User');

  const exported = db.exportCommunityArchive();
  assert.ok(exported.profiles.some((p) => p.uid === 'fb_legacy_user_1'));
  assert.ok(exported.posts.some((p) => p.id === 'fb_post_1'));
});

test('Hybrid Mode: mergeUserCommunityData rejects other users conversations and forums', async () => {
  const db = new LaptopDatabase(tmpDir);
  const out = await db.mergeUserCommunityData('fb_user_a', {
    conversations: [
      {
        id: 'conv_mine',
        participantA: 'fb_user_a',
        participantB: 'fb_user_b',
        participantAName: 'A',
        participantBName: 'B',
        lastMessage: 'Hi',
        lastSenderId: 'fb_user_a',
        createdAtMs: 1000,
        updatedAtMs: 1000,
        messages: {},
      },
      {
        id: 'conv_not_mine',
        participantA: 'fb_user_c',
        participantB: 'fb_user_d',
        participantAName: 'C',
        participantBName: 'D',
        lastMessage: 'Secret',
        lastSenderId: 'fb_user_c',
        createdAtMs: 1000,
        updatedAtMs: 1000,
        messages: {},
      },
    ],
  });

  assert.equal(out.merged, true);
  assert.equal(db.listMyConversations('fb_user_a').length, 1);
  assert.equal(db.listMyConversations('fb_user_c').length, 0);
});

test('Hybrid Mode: user data:image photos are preserved across profile updates, ensure calls, and backfill', async () => {
  const sampleDataImg = 'data:image/jpeg;base64,' + 'A'.repeat(3000);
  const sampleCoverImg = 'data:image/webp;base64,' + 'B'.repeat(4000);

  assert.equal(isSafeStoredUrl(sampleDataImg), sampleDataImg);
  assert.equal(isSafeStoredUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(isSafeCookiePhotoUrl(sampleDataImg), '');
  assert.equal(isSafeCookiePhotoUrl('/api/social/media/avatar.jpg'), '/api/social/media/avatar.jpg');

  const db = new LaptopDatabase(tmpDir);
  const uid = 'fb_photo_user';
  await db.ensureSocialProfile(uid, {
    displayName: 'Photo User',
    username: 'photo_user',
    email: '',
    phoneNumber: '',
    photoUrl: '',
    avatarPreset: 'sky',
    lockEnabled: false,
    biometricEnabled: false,
  });

  const updated = await db.updateSocialProfile(uid, {
    photoUrl: sampleDataImg,
    coverPhotoUrl: sampleCoverImg,
    avatarPreset: 'emerald',
  });
  assert.equal(updated.photoUrl, sampleDataImg);
  assert.equal(updated.coverPhotoUrl, sampleCoverImg);
  assert.equal(updated.avatarPreset, 'emerald');

  // Re-ensuring with empty personal photoUrl must NOT erase the social profile photo
  const reEnsured = await db.ensureSocialProfile(uid, {
    displayName: 'Photo User',
    username: 'photo_user',
    email: '',
    phoneNumber: '',
    photoUrl: '',
    avatarPreset: 'emerald',
    lockEnabled: false,
    biometricEnabled: false,
  });
  assert.equal(reEnsured.photoUrl, sampleDataImg);

  // Backfill fills empty photo on an existing post when re-imported
  await db.importCommunityArchive({
    posts: [
      {
        id: 'post_missing_img',
        ownerId: uid,
        authorName: 'Photo User',
        authorUsername: 'photo_user',
        authorPhotoUrl: '',
        authorPreset: 'emerald',
        caption: 'Pic',
        mediaType: 'image',
        mediaUrl: '',
        postKind: 'post',
        createdAtMs: 1000,
        updatedAtMs: 1000,
        comments: {},
        likes: {},
      },
    ],
  });
  const backfill = await db.importCommunityArchive({
    posts: [
      {
        id: 'post_missing_img',
        ownerId: uid,
        authorName: 'Photo User',
        authorUsername: 'photo_user',
        authorPhotoUrl: sampleDataImg,
        authorPreset: 'emerald',
        caption: 'Pic',
        mediaType: 'image',
        mediaUrl: sampleCoverImg,
        postKind: 'post',
        createdAtMs: 1000,
        updatedAtMs: 1000,
        comments: {},
        likes: {},
      },
    ],
  });
  assert.equal(backfill.postsImported, 1);
  assert.equal(db.listSocialPosts(10, uid)[0]?.mediaUrl, sampleCoverImg);
  assert.equal(db.listSocialPosts(10, uid)[0]?.authorPhotoUrl, sampleDataImg);
});

test('Personal Workspace initializes Google user defaults and imports full AppState cleanly', async () => {
  const db = new LaptopDatabase(tmpDir);
  const uid = 'fb_google_ws_1';

  const initial = await db.getWorkspacePayload(uid, {
    displayName: 'Maria Cruz',
    email: 'maria@gmail.com',
    username: 'mariacruz',
    photoUrl: 'https://lh3.googleusercontent.com/a/photo.png',
  });
  assert.equal(initial.profile.displayName, 'Maria Cruz');
  assert.equal(initial.profile.email, 'maria@gmail.com');
  assert.equal(initial.profile.username, 'mariacruz');
  assert.equal(initial.profile.photoUrl, 'https://lh3.googleusercontent.com/a/photo.png');

  await db.importWorkspace(uid, {
    version: 2,
    activeMonth: '2026-12',
    theme: 'dark',
    fx: { rate: 1.85, updatedAt: '2026-12-31', source: 'fallback' },
    budgets: {
      ntdMonthlyBudget: 15000,
      phpMonthlyBudget: 25000,
      monthlyRemittanceTargetNtd: 10000,
      openingPhpVaultBalance: 50000,
      openingNtdBalance: 8000,
    },
    transactions: [
      {
        id: 'tx_mig_1',
        title: 'Salary',
        amount: 42000,
        currency: 'NTD',
        type: 'income',
        category: 'Salary',
        date: '2026-12-25',
      },
    ],
    tasks: [
      {
        id: 'task_mig_1',
        title: 'Rent',
        dueDate: '2026-12-31',
        currency: 'NTD',
        category: 'Housing',
        priority: 'high',
        completed: false,
      },
    ],
    goals: [
      {
        id: 'goal_mig_1',
        title: 'PH House Fund',
        region: 'PH',
        currency: 'PHP',
        targetAmount: 500000,
        currentAmount: 100000,
        targetDate: '2028-01-01',
        depositHistory: [{ id: 'dep_1', date: '2026-12-20', amount: 100000 }],
      },
    ],
    targetRemittanceRate: 1.88,
    assistantName: 'Ate Devey',
    assistantAutoSpeak: false,
    journalBook: {
      title: 'Taiwan Notes',
      author: 'Maria Cruz',
      coverTheme: 'navy',
      viewMode: '3d',
      lockEnabled: false,
    },
    journalEntries: [
      {
        id: 'jrn_mig_1',
        date: '2026-12-28',
        title: 'First payday',
        content: 'Saved extra this month.',
        mood: 'great',
        updatedAt: '2026-12-28T10:00:00.000Z',
      },
    ],
    personalTodos: [
      {
        id: 'todo_mig_1',
        title: 'Send box to Manila',
        done: false,
        priority: 'medium',
        createdAt: '2026-12-28T10:00:00.000Z',
      },
    ],
    plannerItems: [
      {
        id: 'plan_mig_1',
        date: '2026-12-31',
        title: 'Call family',
        done: true,
        kind: 'plan',
      },
    ],
  });

  const reloaded = await db.getWorkspacePayload(uid);
  assert.equal(reloaded.state.transactions.length, 1);
  assert.equal(reloaded.state.tasks.length, 1);
  assert.equal(reloaded.state.goals[0]?.depositHistory?.length, 1);
  assert.equal(reloaded.state.journalEntries?.length, 1);
  assert.equal(reloaded.state.personalTodos?.length, 1);
  assert.equal(reloaded.state.plannerItems?.length, 1);
  assert.equal(reloaded.state.assistantName, 'Ate Devey');
  assert.equal(reloaded.state.journalBook?.title, 'Taiwan Notes');
});

test('importCoupleArchive preserves shared partner links, both partner entries, and rejects unauthorized challenges', async () => {
  const db = new LaptopDatabase(tmpDir);
  const partnerA = 'fb_partner_a';
  const partnerB = 'fb_partner_b';
  const stranger = 'fb_stranger_c';

  const result = await db.importCoupleArchive(partnerB, {
    challenges: [
      {
        challenge: {
          id: 'cc_shared_firestore',
          ownerId: partnerA,
          partnerIds: [partnerA, partnerB],
          partnerBId: partnerB,
          partnerAName: 'Alice',
          partnerBName: 'Bob',
          title: 'Dream Home 365',
          year: 2026,
          currency: 'PHP',
          planMode: 'classic',
          targetTotal: 66795,
          inviteCode: 'DREAM1',
          status: 'active',
          createdAtMs: 1000,
          updatedAtMs: 5000,
        },
        entries: [
          {
            id: `day_1_${partnerA}`,
            challengeId: 'cc_shared_firestore',
            ownerId: partnerA,
            ownerName: 'Alice',
            dayNumber: 1,
            dateIso: '2026-01-01',
            dateLabel: 'Jan 1',
            amount: 100,
            currency: 'PHP',
            createdAtMs: 2000,
            updatedAtMs: 2000,
          },
          {
            id: `day_1_${partnerB}`,
            challengeId: 'cc_shared_firestore',
            ownerId: partnerB,
            ownerName: 'Bob',
            dayNumber: 1,
            dateIso: '2026-01-01',
            dateLabel: 'Jan 1',
            amount: 100,
            currency: 'PHP',
            createdAtMs: 3000,
            updatedAtMs: 3000,
          },
        ],
      },
      {
        challenge: {
          id: 'cc_not_mine',
          ownerId: stranger,
          partnerIds: [stranger],
          partnerAName: 'Stranger',
          title: 'Secret',
          year: 2026,
          currency: 'NTD',
          planMode: 'classic',
          targetTotal: 66795,
          inviteCode: 'NOPE99',
          status: 'waiting',
          createdAtMs: 1000,
          updatedAtMs: 1000,
        },
        entries: [],
      },
    ],
    notifications: [
      {
        id: 'cnotif_1',
        recipientUid: partnerB,
        senderUid: partnerA,
        senderName: 'Alice',
        challengeId: 'cc_shared_firestore',
        challengeTitle: 'Dream Home 365',
        type: 'deposit',
        dayNumber: 1,
        dateLabel: 'Jan 1',
        amount: 100,
        currency: 'PHP',
        message: 'Alice saved PHP 100!',
        read: false,
        createdAtMs: 2500,
      },
    ],
  });

  assert.equal(result.challengesImported, 1);
  assert.equal(result.entriesImported, 2);
  assert.equal(result.notificationsImported, 1);

  const bobList = db.listMyCoupleChallenges(partnerB);
  assert.equal(bobList.length, 1);
  assert.equal(bobList[0].status, 'active');
  assert.equal(bobList[0].partnerBName, 'Bob');

  const aliceList = db.listMyCoupleChallenges(partnerA);
  assert.equal(aliceList.length, 1);

  const entries = db.listCoupleEntries(partnerA, 'cc_shared_firestore');
  assert.equal(entries.length, 2);

  const inv = db.lookupCoupleInvite('DREAM1');
  assert.equal(inv?.status, 'claimed');

  assert.equal(db.listMyCoupleChallenges(stranger).length, 0);
  assert.equal(db.listCoupleNotifications(partnerB).length, 1);
});

test('Security hardening: self-registration ignores admin email & importCoupleArchive blocks existing challenge hijack', async () => {
  const db = new LaptopDatabase(tmpDir);

  // Attempting to register with ADMIN_CONSOLE_EMAIL must NOT grant admin or verified email
  const fakeAdmin = await db.registerUser({
    username: 'spoof_admin_try',
    password: 'StrongPassword99!',
    email: ADMIN_CONSOLE_EMAIL,
  });
  assert.equal(fakeAdmin.ok, true);
  if (!fakeAdmin.ok) throw new Error('expected member account');
  assert.equal(fakeAdmin.user.role, 'member');
  assert.equal(fakeAdmin.user.emailVerified, false);
  assert.equal(isAuthorizedAdminUser(fakeAdmin.user), false);

  // Attacker trying to hijack an existing Couples 365 challenge by ID must be blocked
  const hijacked = await db.importCoupleArchive('fb_stranger_hijacker', {
    challenges: [
      {
        challenge: {
          id: 'cc_shared_firestore',
          ownerId: 'fb_stranger_hijacker',
          partnerIds: ['fb_stranger_hijacker'],
          partnerAName: 'Hijacker',
          title: 'Dream Home 365',
          year: 2026,
          currency: 'PHP',
          planMode: 'classic',
          targetTotal: 66795,
          inviteCode: 'WRONG_CODE',
          status: 'active',
          createdAtMs: 1000,
          updatedAtMs: 999999,
        },
        entries: [
          {
            id: 'day_2_hijack',
            challengeId: 'cc_shared_firestore',
            ownerId: 'fb_stranger_hijacker',
            ownerName: 'Hijacker',
            dayNumber: 2,
            dateIso: '2026-01-02',
            dateLabel: 'Jan 2',
            amount: 9999,
            currency: 'PHP',
            createdAtMs: 999999,
            updatedAtMs: 999999,
          },
        ],
      },
    ],
  });
  assert.equal(hijacked.challengesImported, 0);
  assert.equal(hijacked.entriesImported, 0);
  assert.equal(db.listMyCoupleChallenges('fb_stranger_hijacker').length, 0);
  assert.equal(db.listCoupleEntries('fb_partner_a', 'cc_shared_firestore').length, 2);
});




