/* Passcode setup, unlocking, automatic locking, and the way back in from a backup. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, Vault = BD.Vault, Store = BD.Store, UI = BD.UI, h = UI.h;
  var IDLE_MS = 5 * 60 * 1000;
  var lastActive = 0;

  // ---------- passcode rules ----------

  function newPasscodeFields(label, hint) {
    return [
      { name: 'passcode', label: label, type: 'password', autocomplete: 'new-password', hint: hint },
      { name: 'again', label: label + ', again', type: 'password', autocomplete: 'new-password' }
    ];
  }

  function checkNewPasscode(values) {
    var p = values.passcode;
    if (p.length < 8) throw UI.FieldError('passcode', 'Use at least 8 characters. A short phrase works well.');
    if (/^\d+$/.test(p) && p.length < 12) throw UI.FieldError('passcode', 'Numbers alone are easy to guess. Add letters, or use at least 12 digits.');
    if (new Set(p.toLowerCase()).size < 4 || /^(password|passcode|qwerty|letmein|iloveyou|abcdefgh)/i.test(p)) throw UI.FieldError('passcode', 'This one is easy to guess. Try a few unrelated words.');
    if (p !== values.again) throw UI.FieldError('again', 'The two entries do not match.');
  }

  // ---------- screens ----------

  function screen(title, content) {
    var root = document.getElementById('root');
    root.replaceChildren(h('main', { class: 'gate' }, h('div', { class: 'gate-card' }, h('h1', null, title), content)));
    var first = root.querySelector('input');
    if (first) first.focus();
  }

  function begin() {
    BD.Transactions.reset();
    lastActive = Date.now();
    BD.App.start();
  }

  /* restored: data from a backup that is waiting for a passcode on this device. */
  function setup(restored) {
    var made = UI.form({
      intro: [restored ? 'Your backup is open. Choose the passcode for this device.' : 'It encrypts your data on this device. You will enter it each time you open the dashboard.',
        'Nobody can reset it for you. Write it down and keep it somewhere safe.'],
      fields: newPasscodeFields('Passcode', 'At least 8 characters. A few unrelated words are strong and easy to remember.'),
      submit: restored ? 'Save and open dashboard' : 'Create dashboard', busy: 'Encrypting...',
      onSubmit: async function (values) {
        checkNewPasscode(values);
        try { await Store.create(values.passcode, restored); } catch (e) { throw new Error('This browser would not save the data. Free up space or leave private browsing, then try again.'); }
        begin();
      }
    });
    screen(restored ? 'Choose a passcode' : 'Set a passcode', [made.node, h('div', { class: 'gate-more' }, restored ? UI.button('Cancel', show) : UI.button('I have a backup file', fromBackup))]);
  }

  function unlock() {
    var made = UI.form({
      fields: [{ name: 'passcode', label: 'Passcode', type: 'password', autocomplete: 'current-password' }],
      submit: 'Unlock', busy: 'Unlocking...',
      onSubmit: async function (values) {
        try { await Store.unlock(values.passcode); } catch (e) {
          if (e.code === 'locked') throw UI.FieldError('passcode', 'That passcode did not work. Try again.');
          throw e;
        }
        begin();
      }
    });
    screen('Unlock your budget', [made.node, h('div', { class: 'gate-more' }, UI.button('I forgot my passcode', forgot))]);
  }

  function forgot() {
    screen('Forgot your passcode', [
      h('div', { class: 'intro' }, h('p', null, 'The data on this device cannot be opened without the passcode. If you have a backup file and its password, you can restore from it.')),
      h('div', { class: 'buttons' }, UI.button('Restore from a backup', fromBackup, { look: 'primary' }), UI.button('Try the passcode again', show)),
      h('div', { class: 'gate-more' }, UI.button('Erase and start over', eraseEverything, { look: 'quiet remove' }))]);
  }

  function fromBackup() {
    var made = UI.form({
      intro: Store.exists() ? 'This replaces the locked data on this device with what is in the file.' : 'Pick the file you exported from the dashboard on your other device.',
      fields: [{ name: 'file', label: 'Backup file', type: 'file', accept: '.json,application/json' }, { name: 'password', label: 'Backup password', type: 'password' }],
      submit: 'Open backup', busy: 'Opening...',
      onSubmit: async function (values) {
        var data;
        try { data = await Store.readBackup(await values.file.text(), values.password); } catch (e) { throw UI.FieldError(e.code === 'locked' ? 'password' : 'file', e.message); }
        setup(data);
      }
    });
    screen('Restore from a backup', [made.node, h('div', { class: 'gate-more' }, UI.button('Back', show))]);
  }

  function show() {
    if (!Vault.supported()) return screen('This page cannot encrypt here', h('p', { class: 'intro' }, 'Encryption needs a secure page. Open the dashboard from its https:// link in an up-to-date browser.'));
    if (!Store.storageWorks()) return screen('This browser is blocking storage', h('p', { class: 'intro' }, 'The dashboard keeps your data in this browser. Leave private browsing or allow site data for this page, then reload.'));
    if (Store.exists()) unlock(); else setup();
  }

  // ---------- locking ----------

  async function lockNow() {
    if (!Store.isUnlocked()) return;
    var saved = Store.whenSaved();
    // The screen clears first. The last save already holds its own copy of the key.
    UI.closeDialogs();
    document.getElementById('toasts').replaceChildren();
    BD.App.stop();
    Store.lock();
    show();
    await saved;
  }

  function checkIdle() { if (Store.isUnlocked() && Date.now() - lastActive >= IDLE_MS) lockNow(); }

  function active() {
    // After a long sleep, the first touch must lock the page instead of waking it.
    if (Store.isUnlocked() && Date.now() - lastActive >= IDLE_MS) lockNow();
    else lastActive = Date.now();
  }

  ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(function (e) { window.addEventListener(e, active, { capture: true, passive: true }); });
  ['visibilitychange', 'focus', 'pageshow'].forEach(function (e) { (e === 'visibilitychange' ? document : window).addEventListener(e, checkIdle); });
  setInterval(checkIdle, 5000);

  // ---------- from Settings ----------

  function changePasscode() {
    UI.formDialog({
      title: 'Change passcode', submit: 'Change passcode', busy: 'Encrypting...',
      intro: 'Older backups keep the password they were made with.',
      fields: [{ name: 'current', label: 'Current passcode', type: 'password', autocomplete: 'current-password' }].concat(newPasscodeFields('New passcode', 'At least 8 characters.')),
      onSubmit: async function (values) {
        checkNewPasscode(values);
        try { await Store.changePasscode(values.current, values.passcode); } catch (e) {
          if (e.code === 'locked') throw UI.FieldError('current', 'That is not your current passcode.');
          throw e;
        }
        UI.toast('Passcode changed.');
      }
    });
  }

  function eraseEverything() {
    UI.confirmDialog({
      title: 'Delete everything?', typed: 'delete', action: 'Delete everything', busy: 'Deleting...',
      body: 'Every transaction, budget, goal and account on this device is deleted. This cannot be undone. Backup files you exported are not touched.',
      run: async function () {
        await Store.erase();
        BD.App.stop();
        show();
      }
    });
  }

  BD.Lock = { show: show, lockNow: lockNow, changePasscode: changePasscode, eraseEverything: eraseEverything, newPasscodeFields: newPasscodeFields, checkNewPasscode: checkNewPasscode, IDLE_MS: IDLE_MS };
})();
