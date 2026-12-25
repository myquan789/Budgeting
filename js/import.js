/* Bank CSV import: choose a file, confirm what each column means against a preview, then add the rows. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, UI = BD.UI, h = UI.h;
  var MAX_BYTES = 10 * 1024 * 1024, MAX_ROWS = 50000, PREVIEW_ROWS = 12;

  /* Older bank exports are not UTF-8. Reading them as Windows-1252 keeps accented names intact. */
  async function readText(file) {
    var bytes = await file.arrayBuffer();
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) { return new TextDecoder('windows-1252').decode(bytes); }
  }

  async function readTable(file) {
    if (/\.(xlsx?|pdf|ofx|qfx|numbers)$/i.test(file.name)) throw UI.FieldError('file', 'This is not a CSV file. In your bank\'s download options, choose CSV.');
    if (file.size > MAX_BYTES) throw UI.FieldError('file', 'This file is larger than 10 MB. Download a shorter date range.');
    var parsed = Papa.parse(await readText(file), { skipEmptyLines: 'greedy' });
    if (parsed.data.length > MAX_ROWS) throw UI.FieldError('file', 'This file has more than ' + MAX_ROWS.toLocaleString() + ' rows. Download a shorter date range.');
    var table = Core.splitTable(parsed.data);
    if (!table.rows.length || table.headers.length < 2) throw UI.FieldError('file', 'No transactions were found in this file. Check that it is a CSV export from your bank.');
    return table;
  }

  function openPicker() {
    UI.formDialog({
      title: 'Import a bank CSV', submit: 'Read file', busy: 'Reading...',
      intro: 'On your bank\'s website, open the account, choose Download or Export, and pick CSV. The file is read here in your browser and is not uploaded.',
      fields: [{ name: 'file', label: 'CSV file', type: 'file', accept: '.csv,.txt,text/csv,text/plain' }],
      extra: h('a', { href: 'sample/sample-transactions.csv', download: 'sample-transactions.csv', class: 'button quiet' }, 'Get a practice file'),
      onSubmit: async function (values) {
        var table = await readTable(values.file);
        setTimeout(function () { openMapping(table); }, 0);
      }
    });
  }

  function openMapping(table) {
    var data = BD.Store.data;
    var guess = Core.guessMapping(table);
    var known = data.settings.csvMappings[table.signature];
    var map = Object.assign({}, guess);
    if (known) ['date', 'description', 'amountMode', 'amount', 'debit', 'credit', 'type', 'dateFormat', 'flip', 'decimal', 'account'].forEach(function (k) { if (typeof known[k] === typeof guess[k]) map[k] = known[k]; });

    var firstRow = table.rows[0] || [];
    var columns = [{ value: '-1', label: 'Choose a column' }].concat(table.headers.map(function (name, i) {
      return { value: String(i), label: table.hasHeader ? name : name + ': ' + (Core.clean(firstRow[i]).slice(0, 24) || 'blank') };
    }));
    var accounts = Array.from(new Set(data.transactions.map(function (t) { return t.account; }).filter(Boolean)));

    var controls = h('div', { class: 'mapping' }), preview = h('div', { class: 'preview' });
    var problem = h('p', { class: 'form-problem', role: 'alert', hidden: true });
    var add = UI.button('Add transactions', finish, { look: 'primary' });
    var result = { fresh: [], repeated: 0, problems: [] }, keepRepeats = false;
    var dialog;

    function select(label, value, options, onPick, hint) {
      var id = 'map-' + label.replace(/\W+/g, '-').toLowerCase();
      return h('div', { class: 'field' }, h('label', { for: id }, label),
        h('select', { id: id, value: String(value), on: { change: function (event) { onPick(event.target.value); draw(id); } } }, options.map(function (o) { return h('option', { value: o.value }, o.label); })),
        hint ? h('p', { class: 'hint' }, hint) : null);
    }
    function columnSelect(label, field) {
      return select(label, map[field], columns, function (v) { map[field] = Number(v); });
    }

    function draw(focusId) {
      var parts = [
        columnSelect('Date column', 'date'), columnSelect('Description column', 'description'),
        select('How amounts are listed', map.amountMode, [
          { value: 'single', label: 'One amount column' }, { value: 'split', label: 'Money out and money in, two columns' }, { value: 'typed', label: 'One amount column and a debit or credit label' }
        ], function (v) { map.amountMode = v; })
      ];
      if (map.amountMode === 'split') parts.push(columnSelect('Money out column', 'debit'), columnSelect('Money in column', 'credit'));
      else parts.push(columnSelect('Amount column', 'amount'));
      if (map.amountMode === 'typed') parts.push(columnSelect('Debit or credit column', 'type'));
      if (map.amountMode === 'single') parts.push(select('Spending is shown as', map.flip ? 'positive' : 'negative', [
        { value: 'negative', label: 'Negative numbers (-12.50)' }, { value: 'positive', label: 'Positive numbers (12.50)' }
      ], function (v) { map.flip = v === 'positive'; }));
      parts.push(
        select('Date order', map.dateFormat, [{ value: 'MDY', label: 'Month, day, year' }, { value: 'DMY', label: 'Day, month, year' }, { value: 'YMD', label: 'Year, month, day' }], function (v) { map.dateFormat = v; map.dateAmbiguous = false; }),
        select('Number style', map.decimal, [{ value: '.', label: '1,234.56' }, { value: ',', label: '1.234,56' }], function (v) { map.decimal = v; }),
        h('div', { class: 'field' }, h('label', { for: 'map-account' }, 'Account name', h('span', { class: 'optional' }, ' (optional)')),
          h('input', { id: 'map-account', value: map.account, maxlength: 60, autocomplete: 'off', placeholder: 'Checking', list: 'map-accounts', on: { input: function (event) { map.account = Core.clean(event.target.value); } } }),
          h('datalist', { id: 'map-accounts' }, accounts.map(function (a) { return h('option', { value: a }); })))
      );
      controls.replaceChildren.apply(controls, parts);
      if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus();
      refresh();
    }

    function missing() {
      if (map.date < 0) return 'Choose the date column.';
      if (map.description < 0) return 'Choose the description column.';
      if (map.amountMode === 'split' ? map.debit < 0 || map.credit < 0 : map.amount < 0) return 'Choose the amount column.';
      if (map.amountMode === 'typed' && map.type < 0) return 'Choose the column that says debit or credit.';
      return '';
    }

    function refresh() {
      var lacking = missing();
      problem.textContent = lacking; problem.hidden = !lacking;
      if (lacking) { preview.replaceChildren(); add.disabled = true; add.textContent = 'Add transactions'; return; }
      var read = Core.mapRows(table, map);
      var marked = Core.markDuplicates(read.items, data.transactions);
      marked.forEach(function (t) { t.category = Core.categorize(t.description, data.rules, data.categories); });
      var repeats = marked.filter(function (t) { return t.duplicate; }).length;
      result = { fresh: marked.filter(function (t) { return keepRepeats || !t.duplicate; }), repeated: keepRepeats ? 0 : repeats, problems: read.problems };
      add.disabled = !result.fresh.length;
      add.textContent = result.fresh.length ? 'Add ' + UI.plural(result.fresh.length, 'transaction') : 'Nothing new to add';

      var notes = [];
      if (map.dateAmbiguous && !known) notes.push(h('div', { class: 'warn' }, UI.icon('alert'), h('p', null, 'These dates can be read two ways. Check that the first dates below are right, and change the date order if they are not.')));
      if (repeats) notes.push(h('p', { class: 'hint' }, UI.plural(repeats, 'row') + (repeats === 1 ? ' is' : ' are') + ' already in your dashboard and will be skipped.'),
        h('div', { class: 'field check' }, h('label', null, h('input', { type: 'checkbox', id: 'map-repeats', checked: keepRepeats, on: { change: function (event) { keepRepeats = event.target.checked; refresh(); document.getElementById('map-repeats').focus(); } } }), h('span', null, 'Add them anyway, because they are from a different account'))));
      if (read.problems.length) notes.push(h('details', { class: 'as-table' }, h('summary', null, UI.plural(read.problems.length, 'row') + ' could not be read and will be left out'),
        h('ul', { class: 'hint' }, read.problems.slice(0, 50).map(function (p) { return h('li', null, 'Row ' + p.row + ', ' + p.reason + ': ' + p.text.slice(0, 120)); }))));

      var rows = marked.slice(0, PREVIEW_ROWS);
      preview.replaceChildren(
        h('h3', null, 'Check the first rows'),
        h('p', { class: 'hint' }, 'Money you spent should have a minus sign. Money you received should have a plus sign.'),
        rows.length ? h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': 'Preview' }, h('table', null,
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Date'), h('th', { scope: 'col' }, 'Description'), h('th', { scope: 'col' }, 'Category'), h('th', { scope: 'col', class: 'number' }, 'Amount'))),
          h('tbody', null, rows.map(function (t) {
            return h('tr', { class: t.duplicate && !keepRepeats ? 'skipped' : null }, h('td', null, UI.dateLong(t.date)), h('td', null, t.description), h('td', null, t.category), h('td', { class: 'number' }, UI.signed(t.amount)));
          })))) : h('p', { class: 'form-problem' }, 'No rows could be read with these choices. Check the columns above.'),
        h('div', null, notes));
    }

    async function finish() {
      if (add.disabled) return;
      add.disabled = true;
      var fresh = result.fresh, repeated = result.repeated;
      await BD.Store.change(function (d) {
        d.settings.csvMappings[table.signature] = { date: map.date, description: map.description, amountMode: map.amountMode, amount: map.amount, debit: map.debit, credit: map.credit, type: map.type, dateFormat: map.dateFormat, flip: map.flip, decimal: map.decimal, account: map.account };
        fresh.forEach(function (t) {
          d.transactions.push({ id: Core.newId(), date: t.date, description: t.description.slice(0, 300), amount: t.amount, category: t.category, account: map.account, note: '', source: 'csv', importKey: t.importKey });
        });
      });
      dialog.close();
      var latest = fresh.reduce(function (m, t) { return t.date > m ? t.date : m; }, fresh[0].date);
      BD.App.show('transactions', { month: Core.monthOf(latest), filter: { month: Core.monthOf(latest) } });
      UI.toast(UI.plural(fresh.length, 'transaction') + ' added.' + (repeated ? ' ' + UI.plural(repeated, 'repeat') + ' skipped.' : ''));
    }

    dialog = UI.openDialog('Check the columns', h('div', null,
      h('p', { class: 'intro' }, known ? 'You imported a file like this before, so your earlier choices are filled in.' : 'This is a best guess at what each column holds. Your choices are remembered for next time.'),
      controls, problem, preview,
      h('div', { class: 'buttons' }, add, UI.button('Cancel', function () { dialog.close(); }))), { wide: true });
    draw();
  }

  BD.Import = { open: openPicker };
})();
