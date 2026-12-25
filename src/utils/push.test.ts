import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCircleMessagePushPayload,
  formatPushMessageSnippet,
  isValidPushEndpointUrl,
  isValidPushSubscriptionPayload,
  needsIosHomeScreenInstallForPush,
  normalizeVapidKey,
  normalizeVapidSubject,
  parseCommunityDeepLinkFromSearch,
  urlBase64ToUint8Array,
} from './push.ts';

describe('Web Push pure helpers', () => {
  it('converts base64url VAPID public keys to Uint8Array', () => {
    // 65 zero bytes base64url encoded -> length 65
    const bytes = urlBase64ToUint8Array('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
    assert.equal(bytes.length, 65);
    assert.equal(bytes[0], 0);
  });

  it('validates HTTPS push endpoints and rejects local/SSRF targets', () => {
    assert.equal(
      isValidPushEndpointUrl('https://fcm.googleapis.com/fcm/send/abc123_XYZ'),
      true
    );
    assert.equal(
      isValidPushEndpointUrl('https://web.push.apple.com/QAAAA1234'),
      true
    );
    assert.equal(isValidPushEndpointUrl('http://fcm.googleapis.com/fcm/send/abc'), false);
    assert.equal(isValidPushEndpointUrl('https://localhost:3000/push'), false);
    assert.equal(isValidPushEndpointUrl('https://127.0.0.1/push'), false);
    assert.equal(isValidPushEndpointUrl('https://169.254.169.254/latest'), false);
    assert.equal(isValidPushEndpointUrl('https://10.0.0.5/push'), false);
    assert.equal(isValidPushEndpointUrl('https://user:pass@fcm.googleapis.com/send'), false);
  });

  it('validates Web Push subscription payloads strictly', () => {
    assert.equal(
      isValidPushSubscriptionPayload({
        endpoint: 'https://fcm.googleapis.com/fcm/send/token-123',
        expirationTime: null,
        keys: {
          p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
          auth: 'tBHItJI5svbpez7KI4CCXg',
        },
      }),
      true
    );
    assert.equal(
      isValidPushSubscriptionPayload({
        endpoint: 'https://fcm.googleapis.com/fcm/send/token-123',
        keys: { p256dh: 'short', auth: 'tBHItJI5svbpez7KI4CCXg' },
      }),
      false
    );
    assert.equal(isValidPushSubscriptionPayload(null), false);
  });

  it('formats safe notification snippets for text and attachments', () => {
    assert.equal(
      formatPushMessageSnippet({ previewText: 'Hello <script>world</script>' }),
      'Hello script world /script'
    );
    assert.equal(formatPushMessageSnippet({ mediaType: 'image' }), 'Sent a photo');
    assert.equal(formatPushMessageSnippet({ mediaType: 'video' }), 'Sent a video');
    assert.equal(formatPushMessageSnippet({ mediaType: 'sticker' }), 'Sent a sticker');
    assert.equal(
      formatPushMessageSnippet({ mediaType: 'file', fileName: 'remit-receipt.pdf' }),
      'Sent file: remit-receipt.pdf'
    );
  });

  it('builds DM and Group Forum push notification payloads with deep links', () => {
    const dm = buildCircleMessagePushPayload({
      kind: 'dm',
      senderName: 'Bian',
      previewText: 'On my way to Taipei Main!',
      convId: 'uidA_uidB',
    });
    assert.equal(dm.title, 'New message from Bian');
    assert.equal(dm.body, 'On my way to Taipei Main!');
    assert.equal(dm.url, '/?tab=community&subTab=messages&convId=uidA_uidB');
    assert.equal(dm.tag, 'cc-dm-uidA_uidB');

    const forum = buildCircleMessagePushPayload({
      kind: 'forum',
      senderName: 'Mark',
      forumName: 'Manila Weekend',
      forumId: 'forum_123',
      mediaType: 'image',
    });
    assert.equal(forum.title, 'Mark in Manila Weekend');
    assert.equal(forum.body, 'Sent a photo');
    assert.equal(forum.url, '/?tab=community&subTab=messages&forumId=forum_123');
    assert.equal(forum.tag, 'cc-forum-forum_123');
  });

  it('parses deep links from URL query strings safely', () => {
    assert.deepEqual(
      parseCommunityDeepLinkFromSearch('?tab=community&subTab=messages&convId=abc_123'),
      {
        tab: 'community',
        subTab: 'messages',
        convId: 'abc_123',
      }
    );
    assert.deepEqual(
      parseCommunityDeepLinkFromSearch('?tab=unknown&subTab=bad&convId=bad/id'),
      {
        tab: 'overview',
      }
    );
  });

  it('detects when iOS browser needs Add to Home Screen for Web Push', () => {
    const iphoneUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15';
    assert.equal(needsIosHomeScreenInstallForPush(iphoneUa, false), true);
    assert.equal(needsIosHomeScreenInstallForPush(iphoneUa, true), false);
    assert.equal(needsIosHomeScreenInstallForPush('Mozilla/5.0 (Linux; Android 14)', false), false);
  });

  it('normalizes valid base64url/base64/hex VAPID keys and rejects placeholders or bad lengths', () => {
    const validPub =
      'BOpb-xFOG4tEoIHIv4M26iULhQsYzhQMUSWCFQVZTtnNbKFKYs9CTkf1wHs02QZZ1INuUlgCtX1dzeAf-HjzH28';
    const validPriv = '_xuQsN7aezSACSOF5uQlHNFyUttHbtGeao8ET8e55i8';

    assert.equal(normalizeVapidKey(validPub, 65), validPub);
    assert.equal(normalizeVapidKey(`"${validPub}"`, 65), validPub);
    // Standard base64 form with + / = converts cleanly to unpadded base64url
    const stdBase64Pub = `${validPub.replace(/-/g, '+').replace(/_/g, '/')}=`;
    assert.equal(normalizeVapidKey(stdBase64Pub, 65), validPub);
    assert.equal(normalizeVapidKey(validPriv, 32), validPriv);

    // Reject placeholders & invalid lengths
    assert.equal(normalizeVapidKey('MY_VAPID_PUBLIC_KEY', 65), null);
    assert.equal(normalizeVapidKey('YOUR_KEY_HERE', 32), null);
    assert.equal(normalizeVapidKey('short_key', 65), null);
    // 65 zero bytes starts with 0x00, not 0x04
    assert.equal(
      normalizeVapidKey(
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        65
      ),
      null
    );

    assert.equal(normalizeVapidSubject('MY_VAPID_SUBJECT'), 'mailto:support@budgetledger.app');
    assert.equal(normalizeVapidSubject('mailto:team@example.com'), 'mailto:team@example.com');
    assert.equal(normalizeVapidSubject('https://example.com'), 'https://example.com');
    assert.equal(normalizeVapidSubject('http://localhost:3000'), 'mailto:support@budgetledger.app');
  });
});

