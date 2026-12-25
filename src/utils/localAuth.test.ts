import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authenticateLocalAccount,
  changeLocalAccountPassword,
  clearActiveLocalSession,
  hashPassword,
  isLocalAccountUid,
  listLocalAccounts,
  loadActiveLocalSession,
  LOCAL_ACCOUNTS_KEY,
  MAX_PASSWORD_ATTEMPTS,
  PASSWORD_LOCKOUT_SECONDS,
  registerLocalAccount,
  saveActiveLocalSession,
  validatePassword,
  verifyPasswordHash,
  type AuthStorageLike,
} from './localAuth';

function createMemoryStorage(): AuthStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

test('validatePassword enforces length and rejects blank whitespace', () => {
  assert.equal(validatePassword('').ok, false);
  assert.equal(validatePassword('      ').ok, false);
  assert.equal(validatePassword('12345').ok, false);
  assert.equal(validatePassword('secret1').ok, true);
  assert.equal(validatePassword('a'.repeat(129)).ok, false);
});

test('hashPassword and verifyPasswordHash round-trip with unique salts', async () => {
  const first = await hashPassword('TaiwanPHP#2026', undefined, 10_000);
  const second = await hashPassword('TaiwanPHP#2026', undefined, 10_000);

  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, second.hash);
  assert.equal(await verifyPasswordHash('TaiwanPHP#2026', first.hash, first.salt, 10_000), true);
  assert.equal(await verifyPasswordHash('wrong-pass', first.hash, first.salt, 10_000), false);
});

test('registerLocalAccount stores salted hash only and blocks duplicates', async () => {
  const store = createMemoryStorage();
  const created = await registerLocalAccount(
    { username: '@Mark_TW', password: 'strongPassword9', displayName: 'Mark David' },
    store,
    { iterations: 10_000 }
  );

  assert.equal(created.ok, true);
  if (!created.ok) return;

  assert.equal(created.account.username, 'mark_tw');
  assert.equal(created.account.displayName, 'Mark David');
  assert.equal(isLocalAccountUid(created.account.uid), true);

  const rawRegistry = store.getItem(LOCAL_ACCOUNTS_KEY) ?? '';
  assert.equal(rawRegistry.includes('strongPassword9'), false);

  const duplicate = await registerLocalAccount(
    { username: 'mark_tw', password: 'anotherPassword' },
    store,
    { iterations: 10_000 }
  );
  assert.equal(duplicate.ok, false);
  assert.equal(listLocalAccounts(store).length, 1);
});

test('authenticateLocalAccount enforces lockout cooldown and recovers after expiry', async () => {
  const store = createMemoryStorage();
  const t0 = 1_700_000_000_000;
  await registerLocalAccount(
    { username: 'saver1', password: 'correctPassword!' },
    store,
    { iterations: 10_000, nowMs: t0 }
  );

  for (let i = 1; i < MAX_PASSWORD_ATTEMPTS; i += 1) {
    const res = await authenticateLocalAccount(
      { username: 'saver1', password: 'wrong' },
      store,
      t0 + i * 100
    );
    assert.equal(res.ok, false);
  }

  const locked = await authenticateLocalAccount(
    { username: 'saver1', password: 'wrong' },
    store,
    t0 + 1000
  );
  assert.equal(locked.ok, false);
  if (!locked.ok) {
    assert.equal(locked.retryAfterSeconds, PASSWORD_LOCKOUT_SECONDS);
  }

  // Even the right password is blocked during active lockout
  const blockedDuringCooldown = await authenticateLocalAccount(
    { username: 'saver1', password: 'correctPassword!' },
    store,
    t0 + 5_000
  );
  assert.equal(blockedDuringCooldown.ok, false);

  // Succeeds once cooldown expires
  const afterCooldown = await authenticateLocalAccount(
    { username: 'saver1', password: 'correctPassword!' },
    store,
    t0 + 1000 + PASSWORD_LOCKOUT_SECONDS * 1000 + 50
  );
  assert.equal(afterCooldown.ok, true);
});

test('changeLocalAccountPassword verifies current password and rotates hash', async () => {
  const store = createMemoryStorage();
  const created = await registerLocalAccount(
    { username: 'budgeter', password: 'oldPassword1' },
    store,
    { iterations: 10_000 }
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;

  const badCurrent = await changeLocalAccountPassword(
    { uid: created.account.uid, currentPassword: 'nope', newPassword: 'newPassword2' },
    store,
    { iterations: 10_000 }
  );
  assert.equal(badCurrent.ok, false);

  const changed = await changeLocalAccountPassword(
    { uid: created.account.uid, currentPassword: 'oldPassword1', newPassword: 'newPassword2' },
    store,
    { iterations: 10_000 }
  );
  assert.equal(changed.ok, true);

  const oldAttempt = await authenticateLocalAccount(
    { username: 'budgeter', password: 'oldPassword1' },
    store
  );
  assert.equal(oldAttempt.ok, false);

  const newAttempt = await authenticateLocalAccount(
    { username: 'budgeter', password: 'newPassword2' },
    store
  );
  assert.equal(newAttempt.ok, true);
});

test('local session persistence saves, loads, and clears cleanly', () => {
  const store = createMemoryStorage();
  assert.equal(loadActiveLocalSession(store), null);

  saveActiveLocalSession({ uid: 'local_abc', username: 'mark', displayName: 'Mark' }, store);
  assert.deepEqual(loadActiveLocalSession(store), {
    uid: 'local_abc',
    username: 'mark',
    displayName: 'Mark',
    email: '',
    linkedProvider: 'local',
  });

  clearActiveLocalSession(store);
  assert.equal(loadActiveLocalSession(store), null);
});

test('linkCredentialsToExistingAccount attaches offline login to existing Google UID without collisions', async () => {
  const { linkCredentialsToExistingAccount, hasLocalCredentialsForUid, getLocalAccountByUid } =
    await import('./localAuth');
  const store = createMemoryStorage();
  const googleUid = 'firebase_google_uid_123';

  assert.equal(hasLocalCredentialsForUid(googleUid, store), false);

  const linked = await linkCredentialsToExistingAccount(
    {
      uid: googleUid,
      username: '@MarkGoogle',
      password: 'OfflinePassword#1',
      displayName: 'Mark David',
      email: 'mark@example.com',
      provider: 'google',
    },
    store,
    { iterations: 10_000 }
  );

  assert.equal(linked.ok, true);
  if (!linked.ok) return;
  assert.equal(linked.account.uid, googleUid);
  assert.equal(linked.account.username, 'markgoogle');
  assert.equal(linked.account.linkedProvider, 'google');
  assert.equal(linked.account.email, 'mark@example.com');
  assert.equal(hasLocalCredentialsForUid(googleUid, store), true);
  assert.equal(getLocalAccountByUid(googleUid, store)?.username, 'markgoogle');

  const rawRegistry = store.getItem(LOCAL_ACCOUNTS_KEY) ?? '';
  assert.equal(rawRegistry.includes('OfflinePassword#1'), false);

  const authRes = await authenticateLocalAccount(
    { username: 'markgoogle', password: 'OfflinePassword#1' },
    store
  );
  assert.equal(authRes.ok, true);
  if (authRes.ok) {
    assert.equal(authRes.account.uid, googleUid);
    assert.equal(authRes.account.linkedProvider, 'google');
  }

  const collision = await linkCredentialsToExistingAccount(
    {
      uid: 'other_uid_456',
      username: 'markgoogle',
      password: 'OtherPassword#2',
      provider: 'google',
    },
    store,
    { iterations: 10_000 }
  );
  assert.equal(collision.ok, false);

  const updated = await linkCredentialsToExistingAccount(
    {
      uid: googleUid,
      username: 'mark_updated',
      password: 'NewOfflinePassword#3',
      provider: 'google',
    },
    store,
    { iterations: 10_000 }
  );
  assert.equal(updated.ok, true);
  assert.equal(getLocalAccountByUid(googleUid, store)?.username, 'mark_updated');
});

