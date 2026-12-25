import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decryptTextWithKey,
  decryptWithPassphrase,
  encryptTextWithKey,
  encryptWithPassphrase,
  isEncryptedEnvelope,
} from './crypto.ts';

test('encryptWithPassphrase / decryptWithPassphrase round-trips cleanly', async () => {
  const sample = JSON.stringify({ secret: 'NT$50,000', note: 'Taiwan rent' });
  const env = await encryptWithPassphrase(sample, 'my-strong-pass!');
  const serialized = JSON.stringify(env);

  assert.equal(isEncryptedEnvelope(serialized), true);
  assert.equal(isEncryptedEnvelope(sample), false);
  assert.equal(serialized.includes('NT$50,000'), false);

  const decrypted = await decryptWithPassphrase(serialized, 'my-strong-pass!');
  assert.equal(decrypted, sample);
});

test('decryptWithPassphrase rejects wrong passphrase and tampered ciphertext', async () => {
  const env = await encryptWithPassphrase('{"ok":true}', 'correct-horse-battery');

  await assert.rejects(() => decryptWithPassphrase(env, 'wrong-passphrase'), /Wrong passphrase/);

  const tampered = { ...env, ct: env.ct.slice(0, -2) + (env.ct.endsWith('AA') ? 'BB' : 'AA') };
  await assert.rejects(() => decryptWithPassphrase(tampered, 'correct-horse-battery'), /Wrong passphrase|corrupted/);
});

test('encryptWithPassphrase enforces minimum passphrase length', async () => {
  await assert.rejects(() => encryptWithPassphrase('data', '123'), /at least 6/);
});

test('encryptTextWithKey / decryptTextWithKey protects local device payloads', async () => {
  const key = await globalThis.crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const plain = JSON.stringify({ balance: 12345 });
  const env = await encryptTextWithKey(key, plain);

  assert.equal(env.kdf, 'DEVICE-KEY');
  assert.equal(JSON.stringify(env).includes('12345'), false);

  const roundTripped = await decryptTextWithKey(key, env);
  assert.equal(roundTripped, plain);
});
