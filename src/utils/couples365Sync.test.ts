import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCoupleFirestoreError,
  mergeUniqueCoupleChallenges,
  pickLaptopImportableCoupleChallenges,
  pickRecoverableCoupleChallenges,
  sanitizeCouplePhotoForFirestore,
} from './couples365Sync';
import type { CoupleChallenge, CoupleChallengeEntry } from '../types';

function makeChallenge(overrides: Partial<CoupleChallenge> = {}): CoupleChallenge {
  return {
    id: 'cc_1',
    ownerId: 'user_a',
    partnerIds: ['user_a'],
    partnerAName: 'Alice',
    title: 'Our 365 Goal',
    year: 2026,
    currency: 'NTD',
    planMode: 'classic',
    targetTotal: 66795,
    inviteCode: 'BL365A',
    status: 'waiting',
    createdAtMs: 1000,
    updatedAtMs: 2000,
    ...overrides,
  };
}

function makeEntry(overrides: Partial<CoupleChallengeEntry> = {}): CoupleChallengeEntry {
  return {
    id: 'day_1_user_a',
    challengeId: 'cc_1',
    ownerId: 'user_a',
    ownerName: 'Alice',
    dayNumber: 1,
    dateIso: '2026-01-01',
    dateLabel: 'Jan 1',
    amount: 100,
    currency: 'NTD',
    createdAtMs: 1000,
    updatedAtMs: 2000,
    ...overrides,
  };
}

test('sanitizeCouplePhotoForFirestore enforces firestore.rules isValidSocialPhoto constraints', () => {
  assert.equal(sanitizeCouplePhotoForFirestore('https://example.com/a.jpg'), 'https://example.com/a.jpg');
  assert.equal(
    sanitizeCouplePhotoForFirestore('/api/social/media/avatar_123.webp?v=2'),
    '/api/social/media/avatar_123.webp'
  );
  assert.equal(
    sanitizeCouplePhotoForFirestore('data:image/jpg;base64,QUJDRA=='),
    'data:image/jpeg;base64,QUJDRA=='
  );
  assert.equal(sanitizeCouplePhotoForFirestore('data:image/gif;base64,QUJDRA=='), undefined);
  assert.equal(sanitizeCouplePhotoForFirestore('http://insecure.example.com/a.jpg'), undefined);
  assert.equal(sanitizeCouplePhotoForFirestore('data:image/png;base64,' + 'A'.repeat(120005)), undefined);
});

test('formatCoupleFirestoreError classifies quota, permission, index, and offline errors cleanly', () => {
  const quota = formatCoupleFirestoreError(new Error('Quota exceeded for quota metric resource-exhausted'));
  assert.equal(quota.code, 'quota-exceeded');
  assert.equal(quota.isQuotaOrOffline, true);

  const perm = formatCoupleFirestoreError({ code: 'permission-denied', message: 'Missing permissions' });
  assert.equal(perm.code, 'permission-denied');
  assert.equal(perm.isQuotaOrOffline, false);

  const offline = formatCoupleFirestoreError(new Error('Failed to get document because the client is offline'));
  assert.equal(offline.code, 'offline');
  assert.equal(offline.isQuotaOrOffline, true);

  const idx = formatCoupleFirestoreError(new Error('The query requires an index'));
  assert.equal(idx.code, 'index-required');
});

test('mergeUniqueCoupleChallenges deduplicates by id and inviteCode with primary precedence', () => {
  const cloud = [makeChallenge({ id: 'cloud_1', inviteCode: 'ABC123', updatedAtMs: 5000 })];
  const local = [
    makeChallenge({ id: 'local_dup_code', inviteCode: 'ABC123', updatedAtMs: 1000 }),
    makeChallenge({ id: 'local_new', inviteCode: 'XYZ789', title: 'Vacation', updatedAtMs: 6000 }),
  ];
  const merged = mergeUniqueCoupleChallenges(cloud, local);
  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map((c) => c.id),
    ['local_new', 'cloud_1']
  );
});

test('pickRecoverableCoupleChallenges filters out cloud duplicates, non-owner records, and invalid entries', () => {
  const existingCloud = [makeChallenge({ id: 'cloud_1', inviteCode: 'EXIST1', title: 'Already Here', year: 2026 })];
  const candidates = [
    {
      challenge: makeChallenge({ id: 'dup_code', inviteCode: 'EXIST1', title: 'Different Title' }),
      entries: [makeEntry()],
    },
    {
      challenge: makeChallenge({ id: 'partner_owned', ownerId: 'partner_b', inviteCode: 'PART01' }),
      entries: [makeEntry({ ownerId: 'partner_b' })],
    },
    {
      challenge: makeChallenge({
        id: 'laptop_saved',
        ownerId: 'user_a',
        inviteCode: 'LAPTOP1',
        title: 'Taiwan Trip',
        partnerAPhoto: 'data:image/gif;base64,QUJD',
      }),
      entries: [
        makeEntry({ id: 'valid_e', ownerId: 'user_a', dayNumber: 1, amount: 50 }),
        makeEntry({ id: 'bad_owner', ownerId: 'partner_b', dayNumber: 2, amount: 60 }),
        makeEntry({ id: 'bad_date', ownerId: 'user_a', dayNumber: 3, dateIso: 'invalid', amount: 10 }),
      ],
    },
  ];

  const recoverable = pickRecoverableCoupleChallenges({
    myUid: 'user_a',
    myName: 'Alice',
    existingCloud,
    candidates,
  });

  assert.equal(recoverable.length, 1);
  assert.equal(recoverable[0].challenge.inviteCode, 'LAPTOP1');
  assert.equal(recoverable[0].challenge.partnerAPhoto, undefined);
  assert.equal(recoverable[0].entries.length, 1);
  assert.equal(recoverable[0].entries[0].id, 'valid_e');
});

test('pickLaptopImportableCoupleChallenges preserves active partner links and entries for Partner B', () => {
  const shared = makeChallenge({
    id: 'cc_shared',
    ownerId: 'partner_a',
    partnerIds: ['partner_a', 'partner_b'],
    partnerBId: 'partner_b',
    partnerAName: 'Alice',
    partnerBName: 'Bob',
    inviteCode: 'PAIR26',
    status: 'active',
  });
  const importable = pickLaptopImportableCoupleChallenges({
    myUid: 'partner_b',
    myName: 'Bob',
    existingLaptop: [],
    candidates: [
      {
        challenge: shared,
        entries: [
          makeEntry({ id: 'day_1_a', ownerId: 'partner_a', amount: 50 }),
          makeEntry({ id: 'day_1_b', ownerId: 'partner_b', amount: 50 }),
          makeEntry({ id: 'day_2_rogue', ownerId: 'stranger', amount: 999 }),
        ],
      },
      {
        challenge: makeChallenge({ id: 'cc_unrelated', ownerId: 'stranger', partnerIds: ['stranger'] }),
        entries: [],
      },
    ],
  });

  assert.equal(importable.length, 1);
  assert.equal(importable[0].challenge.status, 'active');
  assert.deepEqual(importable[0].challenge.partnerIds, ['partner_a', 'partner_b']);
  assert.equal(importable[0].entries.length, 2);
});

