/*
 * Encryption for the data on this device and for backup files.
 * Uses only the browser's built-in Web Crypto: PBKDF2-SHA-512 turns the passcode into a key,
 * and AES-GCM 256 encrypts. The passcode and the key are never written anywhere.
 */
(function (root, factory) {
  'use strict';
  var Vault = factory();
  if (typeof module === 'object' && module.exports) module.exports = Vault;
  else { root.BD = root.BD || {}; root.BD.Vault = Vault; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var APP = 'budget-dashboard';
  var FORMAT = 1;
  var ITERATIONS = 600000;
  // A damaged or hostile file must not weaken the key or freeze the page.
  var MIN_ITERATIONS = 100000, MAX_ITERATIONS = 5000000;

  function VaultError(code, message) {
    var e = new Error(message);
    e.code = code;
    return e;
  }

  function supported() {
    return !!(globalThis.crypto && globalThis.crypto.subtle);
  }

  function toBase64(bytes) {
    var out = '';
    for (var i = 0; i < bytes.length; i += 32768) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    return btoa(out);
  }

  function fromBase64(text) {
    var raw = atob(text), bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
  }

  function randomBytes(n) { return globalThis.crypto.getRandomValues(new Uint8Array(n)); }

  function newKdf() {
    return { name: 'PBKDF2', hash: 'SHA-512', iterations: ITERATIONS, salt: toBase64(randomBytes(16)) };
  }

  async function deriveKey(passcode, kdf) {
    var material = await globalThis.crypto.subtle.importKey('raw', new TextEncoder().encode(passcode.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return globalThis.crypto.subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-512', salt: fromBase64(kdf.salt), iterations: kdf.iterations },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function pipe(bytes, stream) {
    var response = new Response(new Blob([bytes]).stream().pipeThrough(stream));
    return new Uint8Array(await response.arrayBuffer());
  }

  /* The settings stored next to the encrypted data are authenticated too, so changing them is detected. */
  function header(env) {
    return new TextEncoder().encode([env.app, env.type, env.v, env.kdf.name, env.kdf.hash, env.kdf.iterations, env.kdf.salt, env.zip].join('|'));
  }

  async function seal(type, value, key, kdf) {
    var bytes = new TextEncoder().encode(JSON.stringify(value));
    var zip = 'none';
    if (typeof CompressionStream === 'function') {
      bytes = await pipe(bytes, new CompressionStream('deflate'));
      zip = 'deflate';
    }
    var iv = randomBytes(12);
    var env = { app: APP, type: type, v: FORMAT, kdf: kdf, zip: zip, iv: toBase64(iv) };
    var sealed = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: header(env) }, key, bytes);
    env.data = toBase64(new Uint8Array(sealed));
    return env;
  }

  /* Checks the outside of an envelope before spending time on it. */
  function readEnvelope(text, type) {
    var env;
    try { env = JSON.parse(text); } catch (e) { throw VaultError('format', 'This is not a dashboard backup file.'); }
    var kdf = env && env.kdf;
    if (!env || env.app !== APP || env.type !== type || !kdf) throw VaultError('format', 'This is not a dashboard backup file.');
    if (env.v > FORMAT) throw VaultError('version', 'This was made by a newer version of the dashboard. Reload the page and try again.');
    var ok = env.v === FORMAT && kdf.name === 'PBKDF2' && kdf.hash === 'SHA-512' && Number.isInteger(kdf.iterations) &&
      kdf.iterations >= MIN_ITERATIONS && kdf.iterations <= MAX_ITERATIONS && typeof kdf.salt === 'string' &&
      typeof env.iv === 'string' && typeof env.data === 'string' && (env.zip === 'none' || env.zip === 'deflate');
    if (!ok) throw VaultError('format', 'This file is damaged and cannot be opened.');
    return env;
  }

  async function open(env, key) {
    var bytes;
    try {
      bytes = new Uint8Array(await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(env.iv), additionalData: header(env) }, key, fromBase64(env.data)));
    } catch (e) {
      // AES-GCM gives the same failure for a wrong passcode and for altered data.
      throw VaultError('locked', 'That passcode did not work.');
    }
    if (env.zip === 'deflate') {
      if (typeof DecompressionStream !== 'function') throw VaultError('browser', 'This browser is too old to open this data. Update it and try again.');
      bytes = await pipe(bytes, new DecompressionStream('deflate'));
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  /* One-step versions for backup files, which have their own password and salt. */
  async function sealWithPassword(type, value, password) {
    var kdf = newKdf();
    return seal(type, value, await deriveKey(password, kdf), kdf);
  }

  async function openWithPassword(text, type, password) {
    var env = readEnvelope(text, type);
    var key;
    try { key = await deriveKey(password, env.kdf); } catch (e) { throw VaultError('format', 'This file is damaged and cannot be opened.'); }
    return open(env, key);
  }

  return {
    ITERATIONS: ITERATIONS, supported: supported, newKdf: newKdf, deriveKey: deriveKey, seal: seal, open: open,
    readEnvelope: readEnvelope, sealWithPassword: sealWithPassword, openWithPassword: openWithPassword
  };
});
