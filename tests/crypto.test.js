'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Vault = require('../js/crypto.js');

const secret = { transactions: [{ description: 'SECRET PHARMACY', amount: -4242 }], note: 'caf\u00e9 \u20ac' };
const flip = (b64) => { const b = Buffer.from(b64, 'base64'); b[b.length >> 1] ^= 1; return b.toString('base64'); };

test('data comes back unchanged with the right password', async () => {
  const env = await Vault.sealWithPassword('backup', secret, 'correct horse battery');
  assert.deepEqual(await Vault.openWithPassword(JSON.stringify(env), 'backup', 'correct horse battery'), secret);
});

test('nothing readable is left in the file', async () => {
  const text = JSON.stringify(await Vault.sealWithPassword('backup', secret, 'correct horse battery'));
  for (const word of ['SECRET', 'PHARMACY', '4242', 'horse', Buffer.from('SECRET PHARMACY').toString('base64').slice(0, 12)]) assert.ok(!text.includes(word), word);
});

test('a wrong password is refused', async () => {
  const text = JSON.stringify(await Vault.sealWithPassword('backup', secret, 'correct horse battery'));
  await assert.rejects(Vault.openWithPassword(text, 'backup', 'Correct horse battery'), { code: 'locked' });
});

test('any change to the file is detected', async () => {
  const env = await Vault.sealWithPassword('backup', secret, 'correct horse battery');
  for (const change of [{ data: flip(env.data) }, { iv: flip(env.iv) }, { zip: 'none' }, { kdf: { ...env.kdf, salt: flip(env.kdf.salt) } }, { kdf: { ...env.kdf, iterations: 600001 } }]) {
    await assert.rejects(Vault.openWithPassword(JSON.stringify({ ...env, ...change }), 'backup', 'correct horse battery'), { code: 'locked' }, JSON.stringify(Object.keys(change)));
  }
});

test('a device vault cannot be passed off as a backup', async () => {
  const env = await Vault.sealWithPassword('vault', secret, 'correct horse battery');
  await assert.rejects(Vault.openWithPassword(JSON.stringify(env), 'backup', 'correct horse battery'), { code: 'format' });
  await assert.rejects(Vault.openWithPassword(JSON.stringify({ ...env, type: 'backup' }), 'backup', 'correct horse battery'), { code: 'locked' });
});

test('files that would weaken the key or freeze the page are refused early', () => {
  const kdf = { name: 'PBKDF2', hash: 'SHA-512', iterations: 600000, salt: 'AAAA' };
  const env = { app: 'budget-dashboard', type: 'backup', v: 1, kdf, zip: 'none', iv: 'AAAA', data: 'AAAA' };
  assert.ok(Vault.readEnvelope(JSON.stringify(env), 'backup'));
  for (const bad of ['', 'not json', 'null', '[]', '{}', JSON.stringify({ ...env, app: 'x' }), JSON.stringify({ ...env, kdf: { ...kdf, iterations: 1 } }), JSON.stringify({ ...env, kdf: { ...kdf, iterations: 4e9 } })]) {
    assert.throws(() => Vault.readEnvelope(bad, 'backup'), { code: 'format' }, bad);
  }
  assert.throws(() => Vault.readEnvelope(JSON.stringify({ ...env, v: 2 }), 'backup'), { code: 'version' });
});

test('every save uses a new random IV, and keys cannot be exported', async () => {
  const kdf = Vault.newKdf();
  assert.equal(kdf.iterations, 600000);
  const key = await Vault.deriveKey('correct horse battery', kdf);
  const a = await Vault.seal('vault', secret, key, kdf), b = await Vault.seal('vault', secret, key, kdf);
  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.data, b.data);
  await assert.rejects(crypto.subtle.exportKey('raw', key));
});

test('a large history stays small enough for browser storage', async () => {
  const transactions = Array.from({ length: 20000 }, (_, i) => ({ id: crypto.randomUUID().slice(0, 18), date: '2026-01-' + String(i % 28 + 1).padStart(2, '0'), description: 'MERCHANT ' + (i % 300) + ' STORE ' + i, amount: -i * 7, category: 'Dining', account: 'Checking', note: '', source: 'csv', importKey: '2026-01-01|' + -i * 7 + '|merchant ' + i + '|1' }));
  const size = JSON.stringify(await Vault.sealWithPassword('vault', { transactions }, 'correct horse battery')).length;
  assert.ok(size < 2500000, String(size));
});
