import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanTextForSpeech,
  computeSyncedRevealLength,
  pickGentleMaleVoice,
} from './assistantVoice';

test('cleanTextForSpeech strips markdown and formats NTD/PHP naturally', () => {
  const cleaned = cleanTextForSpeech('**Nice move!** Logged NT$1,200 → ₱2,340 on food!!');
  assert.equal(cleaned.includes('*'), false);
  assert.equal(cleaned.includes('1,200 NTD'), true);
  assert.equal(cleaned.includes('2,340 pesos'), true);
  assert.equal(cleaned.includes('to'), true);
  assert.equal(cleaned.endsWith('!'), true);
});

test('cleanTextForSpeech trims long replies cleanly at a sentence boundary', () => {
  const longText =
    'Great job saving today! '.repeat(40);
  const cleaned = cleanTextForSpeech(longText, 120);
  assert.ok(cleaned.length <= 120);
  assert.equal(cleaned.endsWith('!'), true);
});

test('pickGentleMaleVoice prefers warm male voices matching language', () => {
  const voices = [
    { name: 'Samantha', lang: 'en-US', localService: true },
    { name: 'Daniel', lang: 'en-GB', localService: true },
    { name: 'Google US English', lang: 'en-US', localService: false },
    { name: 'Microsoft Mark - English (United States)', lang: 'en-US', localService: true },
  ];
  const picked = pickGentleMaleVoice(voices, 'en-US');
  assert.equal(picked?.name, 'Microsoft Mark - English (United States)');

  const zhVoices = [
    { name: 'Microsoft HsiaoChen Online (Natural)', lang: 'zh-TW' },
    { name: 'Microsoft Yunxi Online (Natural)', lang: 'zh-CN' },
  ];
  const pickedZh = pickGentleMaleVoice(zhVoices, 'zh-TW');
  assert.equal(pickedZh?.name, 'Microsoft Yunxi Online (Natural)');
});

test('pickGentleMaleVoice returns null for empty voice list', () => {
  assert.equal(pickGentleMaleVoice([], 'en-US'), null);
});

test('computeSyncedRevealLength snaps cleanly to word boundaries from 0 to full text', () => {
  const text = 'Nice move saving money today!';
  assert.equal(computeSyncedRevealLength(text, 0), 0);
  assert.equal(computeSyncedRevealLength(text, -0.2), 0);
  const mid = computeSyncedRevealLength(text, 0.35);
  assert.ok(mid > 0 && mid < text.length);
  assert.equal(text[mid], ' ');
  assert.equal(computeSyncedRevealLength(text, 1), text.length);
  assert.equal(computeSyncedRevealLength('', 0.5), 0);
});

test('selectLockedVoice stays pinned to the previously selected voice', async () => {
  const { selectLockedVoice } = await import('./assistantVoice');
  const voices = [
    { name: 'Google US English', lang: 'en-US', localService: false },
    { name: 'Microsoft Mark - English (United States)', lang: 'en-US', localService: true },
    { name: 'Daniel', lang: 'en-GB', localService: true },
  ];
  assert.equal(selectLockedVoice(voices, 'en-US', 'Daniel')?.name, 'Daniel');
  assert.equal(
    selectLockedVoice(voices, 'en-US', 'Removed Voice')?.name,
    'Microsoft Mark - English (United States)'
  );
  assert.equal(selectLockedVoice([], 'en-US', 'Daniel'), null);
});

test('resolveFreeVoice locks to Andrew and sanitizeTextForSsml removes XML breakers', async () => {
  const { FREE_VOICE_OPTIONS, resolveFreeVoice, sanitizeTextForSsml } = await import('./assistantVoice');
  assert.equal(FREE_VOICE_OPTIONS.length, 1);
  assert.equal(resolveFreeVoice(undefined).id, 'andrew');
  assert.equal(resolveFreeVoice('ava').edgeVoice, 'en-US-AndrewNeural');
  assert.equal(resolveFreeVoice('unknown').id, 'andrew');
  assert.equal(sanitizeTextForSsml('NTD & PHP <save> now'), 'NTD and PHP save now');
});

