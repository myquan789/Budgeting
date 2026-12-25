/*
 * The only file that reads or writes browser storage. What it writes is always encrypted.
 * While unlocked, the readable data and the key exist in memory only.
 */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, Vault = BD.Vault;
  var KEY = 'budget-dashboard:v1';

  var key = null, kdf = null;
  var queue = Promise.resolve(), waiting = 0;

  var Store = {
    data: null,
    onSaveFailed: function () {},
    onOutsideChange: function () {},

    storageWorks: function () {
      try {
        localStorage.setItem(KEY + ':test', '1');
        localStorage.removeItem(KEY + ':test');
        return true;
      } catch (e) { return false; }
    },

    exists: function () { return localStorage.getItem(KEY) !== null; },
    isUnlocked: function () { return key !== null; },
    isSaving: function () { return waiting > 0; },

    /* Starts a new encrypted store. Replaces any existing one. */
    create: async function (passcode, data) {
      var newKdf = Vault.newKdf();
      var newKey = await Vault.deriveKey(passcode, newKdf);
      var value = data || Core.emptyData();
      localStorage.setItem(KEY, JSON.stringify(await Vault.seal('vault', value, newKey, newKdf)));
      key = newKey; kdf = newKdf; Store.data = value;
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    },

    unlock: async function (passcode) {
      var env = Vault.readEnvelope(localStorage.getItem(KEY), 'vault');
      var newKey = await Vault.deriveKey(passcode, env.kdf);
      Store.data = Core.normalizeData(await Vault.open(env, newKey));
      key = newKey; kdf = env.kdf;
    },

    lock: function () { key = null; kdf = null; Store.data = null; },

    /* Applies a change, then encrypts and saves. Saves run one after another. */
    change: function (apply) {
      apply(Store.data);
      return Store.save();
    },

    save: function () {
      var value = Store.data, withKey = key, withKdf = kdf;
      waiting++;
      queue = queue.then(async function () {
        // A newer change is already waiting and will include this one.
        if (waiting > 1 && withKey === key) return;
        localStorage.setItem(KEY, JSON.stringify(await Vault.seal('vault', value, withKey, withKdf)));
      }).catch(function (error) { Store.onSaveFailed(error); }).then(function () { waiting--; });
      return queue;
    },

    whenSaved: function () { return queue; },

    changePasscode: async function (current, next) {
      await queue;
      await Vault.open(Vault.readEnvelope(localStorage.getItem(KEY), 'vault'), await Vault.deriveKey(current, kdf));
      var newKdf = Vault.newKdf();
      var newKey = await Vault.deriveKey(next, newKdf);
      localStorage.setItem(KEY, JSON.stringify(await Vault.seal('vault', Store.data, newKey, newKdf)));
      key = newKey; kdf = newKdf;
    },

    makeBackup: async function (password) {
      return JSON.stringify(await Vault.sealWithPassword('backup', Store.data, password));
    },

    readBackup: async function (text, password) {
      try {
        return Core.normalizeData(await Vault.openWithPassword(text, 'backup', password));
      } catch (e) {
        if (e.code === 'locked') e.message = 'That password did not open the file. Check the password, and that you picked the right file.';
        throw e;
      }
    },

    erase: async function () {
      await queue;
      localStorage.removeItem(KEY);
      Store.lock();
    }
  };

  /* Another tab saved, changed the passcode or erased the data. */
  window.addEventListener('storage', async function (event) {
    if ((event.key !== KEY && event.key !== null) || !key) return;
    try {
      Store.data = Core.normalizeData(await Vault.open(Vault.readEnvelope(localStorage.getItem(KEY), 'vault'), key));
      Store.onOutsideChange(true);
    } catch (e) { Store.onOutsideChange(false); }
  });

  window.addEventListener('beforeunload', function (event) {
    if (Store.isSaving()) event.preventDefault();
  });

  BD.Store = Store;
})();
