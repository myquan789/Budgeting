/* Backups, passcode, currency, categories, rules, and deleting data. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, UI = BD.UI, h = UI.h;
  var CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'JPY', 'CNY', 'HKD', 'SGD', 'INR', 'KRW', 'VND', 'THB', 'PHP', 'IDR', 'MYR', 'MXN', 'BRL', 'ZAR', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'TRY', 'ILS', 'AED'];

  function currencyLabel(code) {
    try { return new Intl.DisplayNames(undefined, { type: 'currency' }).of(code) + ' (' + code + ')'; } catch (e) { return code; }
  }

  // ---------- backups ----------

  function exportBackup() {
    UI.formDialog({
      title: 'Export a backup', submit: 'Export backup', busy: 'Encrypting...',
      intro: 'The file is encrypted with this password, so it is safe to keep in iCloud, Google Drive or email. Without the password nobody can open it, including you.',
      fields: BD.Lock.newPasscodeFields('Backup password', 'Can be the same as your passcode.'),
      onSubmit: async function (values) {
        BD.Lock.checkNewPasscode(values);
        var today = Core.todayISO(), before = BD.Store.data.settings.lastBackupAt;
        BD.Store.data.settings.lastBackupAt = today;
        var saved = false;
        try { saved = await UI.saveFile('budget-backup-' + today + '.json', 'application/json', await BD.Store.makeBackup(values.passcode)); } finally {
          if (!saved) BD.Store.data.settings.lastBackupAt = before;
        }
        if (!saved) throw new Error('The backup was not saved. Try again.');
        await BD.Store.save();
        BD.App.render();
        UI.toast('Backup exported. Look for budget-backup-' + today + '.json in your downloads.');
      }
    });
  }

  function restoreBackup() {
    UI.formDialog({
      title: 'Restore a backup', submit: 'Restore backup', busy: 'Opening...', danger: true,
      intro: 'This replaces everything on this device with what is in the file. Your passcode stays the same.',
      fields: [{ name: 'file', label: 'Backup file', type: 'file', accept: '.json,application/json' }, { name: 'password', label: 'Backup password', type: 'password' }],
      onSubmit: async function (values) {
        var data;
        try { data = await BD.Store.readBackup(await values.file.text(), values.password); } catch (e) { throw UI.FieldError(e.code === 'locked' ? 'password' : 'file', e.message); }
        BD.Store.data = data;
        await BD.Store.save();
        BD.Transactions.reset();
        BD.App.render();
        UI.toast('Backup restored: ' + UI.plural(data.transactions.length, 'transaction') + '.');
      }
    });
  }

  function exportCSV() {
    UI.formDialog({
      title: 'Export a readable spreadsheet?', submit: 'Export CSV',
      intro: 'This file is not encrypted. Anyone who opens it can read every transaction. Delete it when you are done with it.',
      fields: [],
      onSubmit: async function () { await UI.saveFile('budget-transactions-' + Core.todayISO() + '.csv', 'text/csv', '\ufeff' + Core.transactionsToCSV(BD.Store.data.transactions)); }
    });
  }

  // ---------- categories ----------

  function editCategory(category) {
    var data = BD.Store.data;
    var used = category ? data.transactions.filter(function (t) { return t.category === category.name; }).length : 0;
    var dialog = UI.formDialog({
      title: category ? 'Edit category' : 'Add a category', submit: category ? 'Save changes' : 'Add category',
      fields: [
        { name: 'name', label: 'Name', value: category ? category.name : '', max: 40 },
        { name: 'kind', label: 'Counts as', type: 'select', value: category ? category.kind : 'expense', options: [{ value: 'expense', label: 'Spending' }, { value: 'income', label: 'Income' }, { value: 'transfer', label: 'Transfer, left out of totals' }] }
      ],
      extra: category ? h('button', { type: 'button', class: 'button quiet remove push', on: { click: function () {
        dialog.close();
        UI.confirmDialog({ title: 'Delete ' + category.name + '?', body: used ? UI.plural(used, 'transaction') + ' will have no category.' : 'No transactions use it.', action: 'Delete category', run: async function () {
          await BD.Store.change(function (d) {
            d.categories = d.categories.filter(function (c) { return c.name !== category.name; });
            d.transactions.forEach(function (t) { if (t.category === category.name) t.category = Core.UNCATEGORIZED; });
            d.rules = d.rules.filter(function (r) { return r.category !== category.name; });
            delete d.budgets[category.name];
          });
          BD.App.render();
        } });
      } } }, 'Delete') : null,
      onSubmit: async function (values) {
        var clash = data.categories.some(function (c) { return c !== category && c.name.toLowerCase() === values.name.toLowerCase(); });
        if (clash) throw UI.FieldError('name', 'You already have a category with this name.');
        await BD.Store.change(function (d) {
          if (!category) { d.categories.splice(d.categories.findIndex(function (c) { return c.name === Core.UNCATEGORIZED; }), 0, { name: values.name, kind: values.kind }); return; }
          var old = category.name;
          category.name = values.name; category.kind = values.kind;
          d.transactions.forEach(function (t) { if (t.category === old) t.category = values.name; });
          d.rules.forEach(function (r) { if (r.category === old) r.category = values.name; });
          var limit = d.budgets[old];
          delete d.budgets[old];
          if (limit && values.kind === 'expense') d.budgets[values.name] = limit;
        });
        BD.App.render();
      }
    });
  }

  var KIND = { expense: 'Spending', income: 'Income', transfer: 'Left out of totals' };

  BD.Settings = {
    exportBackup: exportBackup,
    render: function (data) {
      var last = data.settings.lastBackupAt;
      var personal = data.rules.slice().reverse();
      return [h('div', { class: 'page-head' }, h('h1', null, 'Settings')), h('div', { class: 'settings-grid' },
        UI.panel('Backup', null,
          h('p', null, last ? 'Last backup: ' + UI.dateLong(last) + '.' : 'You have not made a backup yet.'),
          h('p', { class: 'hint' }, 'Your data exists only in this browser. If you clear your browsing data or lose this device, a backup is the only way to get it back. It is also how you move your data to another device.'),
          h('div', { class: 'buttons' }, UI.button('Export backup', exportBackup, { look: 'primary' }), UI.button('Restore backup', restoreBackup))),
        UI.panel('Passcode', null,
          h('p', null, 'The dashboard locks after 5 minutes without activity and whenever the page is closed or reloaded.'),
          h('div', { class: 'buttons' }, UI.button('Lock now', BD.Lock.lockNow, { icon: 'lock' }), UI.button('Change passcode', BD.Lock.changePasscode))),
        UI.panel('Currency', null, h('div', { class: 'setting-line' }, h('div', { class: 'field' }, h('label', { for: 'currency' }, 'Show amounts in'),
          h('select', { id: 'currency', 'data-focus': 'currency', value: data.settings.currency, on: { change: function (event) { var v = event.target.value; BD.Store.change(function (d) { d.settings.currency = v; }); BD.App.render(); } } },
            CURRENCIES.concat(CURRENCIES.indexOf(data.settings.currency) === -1 ? data.settings.currency : []).map(function (c) { return h('option', { value: c }, currencyLabel(c)); })))),
          h('p', { class: 'hint' }, 'This changes the symbol only. Amounts are not converted.')),
        UI.panel('Categories', UI.button('Add a category', function () { editCategory(null); }, { look: 'quiet' }),
          h('ul', { class: 'rows compact' }, data.categories.map(function (c) {
            return h('li', null, h('span', { class: 'grow' }, c.name), h('span', { class: 'hint' }, KIND[c.kind]),
              c.name === Core.UNCATEGORIZED ? null : UI.button('Edit', function () { editCategory(c); }, { look: 'quiet', aria: 'Edit ' + c.name, focus: 'category-' + c.name }));
          }))),
        UI.panel('Category rules', UI.button('Add a rule', function () { BD.Transactions.editRule('', ''); }, { look: 'quiet' }),
          h('p', { class: 'hint' }, 'Common merchants are recognized already. Your own rules come first.'),
          personal.length ? h('ul', { class: 'rows compact' }, personal.map(function (r) {
            return h('li', null, h('span', { class: 'grow' }, 'Contains "' + r.match + '"'), h('span', { class: 'hint' }, r.category), UI.button('Delete', function () {
              BD.Store.change(function (d) { d.rules = d.rules.filter(function (x) { return x !== r; }); });
              BD.App.render();
            }, { look: 'quiet remove', aria: 'Delete the rule for ' + r.match }));
          })) : null),
        UI.panel('Your data', null,
          h('p', null, UI.plural(data.transactions.length, 'transaction') + ' on this device.'),
          h('div', { class: 'buttons' },
            data.transactions.length ? UI.button('Export transactions as CSV', exportCSV) : null,
            BD.Sample.isLoaded(data) ? UI.button('Remove sample data', function () { BD.Store.change(BD.Sample.removeFrom); BD.App.render(); UI.toast('Sample data removed.'); }) : null,
            UI.button('Delete everything', BD.Lock.eraseEverything, { look: 'danger' }))))];
    }
  };
})();
