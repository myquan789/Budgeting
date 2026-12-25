/* The ledger: search, sort into categories, add, edit and delete. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, UI = BD.UI, h = UI.h;
  var STEP = 150;
  var filter = { month: null, category: '', search: '' }, limit = STEP;

  function categoryOptions(data) { return data.categories.map(function (c) { return { value: c.name, label: c.name }; }); }

  function matching(data) {
    var words = filter.search.toLowerCase().split(' ').filter(Boolean);
    return data.transactions.filter(function (t) {
      if (filter.month && Core.monthOf(t.date) !== filter.month) return false;
      if (filter.category && t.category !== filter.category) return false;
      if (!words.length) return true;
      var text = (t.description + ' ' + t.note + ' ' + t.account + ' ' + t.category + ' ' + Core.centsToPlain(Math.abs(t.amount))).toLowerCase();
      return words.every(function (w) { return text.indexOf(w) !== -1; });
    }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
  }

  // ---------- categories and rules ----------

  function setCategory(t, name) {
    BD.Store.change(function () { t.category = name; });
    BD.App.render();
    var merchant = Core.merchantText(t.description);
    if (name === Core.UNCATEGORIZED || Core.categorize(t.description, BD.Store.data.rules, BD.Store.data.categories) === name) return;
    UI.toast('Moved to ' + name + '.', { label: 'Always do this for "' + merchant + '"', run: function () { editRule(merchant, name); } });
  }

  /* A rule sorts future imports, and past transactions that have no category yet. */
  function editRule(match, category) {
    var data = BD.Store.data;
    UI.formDialog({
      title: 'Always use a category', submit: 'Save rule',
      intro: 'Transactions whose description contains this text get the category on every import. Past ones without a category are sorted now.',
      fields: [
        { name: 'match', label: 'Description contains', value: match || '', max: 100 },
        { name: 'category', label: 'Category', type: 'select', value: category || data.categories[0].name, options: categoryOptions(data).filter(function (o) { return o.value !== Core.UNCATEGORIZED; }) }
      ],
      onSubmit: async function (values) {
        var text = values.match.toLowerCase(), sorted = 0;
        if (text.length < 3) throw UI.FieldError('match', 'Use at least 3 characters, so the rule does not match everything.');
        await BD.Store.change(function (d) {
          d.rules = d.rules.filter(function (r) { return r.match !== text; }).concat({ match: text, category: values.category });
          d.transactions.forEach(function (t) {
            if (t.category === Core.UNCATEGORIZED && t.description.toLowerCase().indexOf(text) !== -1) { t.category = values.category; sorted++; }
          });
        });
        BD.App.render();
        UI.toast('Rule saved.' + (sorted ? ' ' + UI.plural(sorted, 'past transaction') + ' moved to ' + values.category + '.' : ''));
      }
    });
  }

  // ---------- add, edit, delete ----------

  function edit(t) {
    var data = BD.Store.data, today = Core.todayISO();
    var accounts = Array.from(new Set(data.transactions.map(function (x) { return x.account; }).filter(Boolean)));
    var categories = categoryOptions(data);
    var dialog = UI.formDialog({
      title: t ? 'Edit transaction' : 'Add transaction', submit: t ? 'Save changes' : 'Add transaction',
      fields: [
        { name: 'direction', label: 'Direction', type: 'choice', value: t && t.amount > 0 ? 'in' : 'out', options: [{ value: 'out', label: 'Money out' }, { value: 'in', label: 'Money in' }] },
        { name: 'amount', label: 'Amount', type: 'money', min: 1, value: t ? Core.centsToPlain(Math.abs(t.amount)) : '' },
        { name: 'description', label: 'Description', value: t ? t.description : '', max: 300 },
        { name: 'date', label: 'Date', type: 'date', value: t ? t.date : today },
        { name: 'category', label: 'Category', type: 'select', value: t ? t.category : '', options: t ? categories : [{ value: '', label: 'Pick from the description' }].concat(categories) },
        { name: 'account', label: 'Account', optional: true, value: t ? t.account : '', suggestions: accounts, max: 60 },
        { name: 'note', label: 'Note', optional: true, value: t ? t.note : '', max: 500 }
      ],
      extra: t ? h('button', { type: 'button', class: 'button quiet remove push', on: { click: function () { dialog.close(); remove(t); } } }, 'Delete') : null,
      onSubmit: async function (values) {
        var amount = values.direction === 'in' ? values.amount : -values.amount;
        var category = values.category;
        if (!category) {
          category = Core.categorize(values.description, data.rules, data.categories);
          if (category === Core.UNCATEGORIZED && amount > 0 && data.categories.some(function (c) { return c.name === 'Income'; })) category = 'Income';
        }
        var fields = { date: values.date, description: values.description, amount: amount, category: category, account: values.account, note: values.note };
        await BD.Store.change(function (d) {
          if (t) Object.assign(d.transactions.find(function (x) { return x.id === t.id; }) || t, fields);
          else d.transactions.push(Object.assign({ id: Core.newId(), source: 'manual', importKey: null }, fields));
        });
        var month = Core.monthOf(values.date);
        if (!t && filter.month) filter.month = month;
        BD.App.show(null, t ? {} : { month: month });
        UI.toast(t ? 'Changes saved.' : 'Added to ' + category + '.');
      }
    });
  }

  function remove(t) {
    BD.Store.change(function (d) { d.transactions = d.transactions.filter(function (x) { return x.id !== t.id; }); });
    BD.App.render();
    UI.toast('Transaction deleted.', { label: 'Undo', run: function () {
      BD.Store.change(function (d) { d.transactions.push(t); });
      BD.App.render();
    } });
  }

  // ---------- the list ----------

  function entry(t, data) {
    var details = [t.account, t.note].filter(Boolean).join(', ');
    return h('li', { class: 'entry' },
      h('button', { type: 'button', class: 'what', 'data-focus': 'edit-' + t.id, on: { click: function () { edit(t); } } }, t.description, details ? h('small', null, details) : null),
      h('select', { class: t.category === Core.UNCATEGORIZED ? 'unset' : null, 'aria-label': 'Category for ' + t.description, 'data-focus': 'category-' + t.id, value: t.category, on: { change: function (event) { setCategory(t, event.target.value); } } },
        categoryOptions(data).map(function (o) { return h('option', { value: o.value }, o.label); })),
      h('span', { class: 'amount' + (t.amount > 0 ? ' in' : '') }, UI.signed(t.amount)));
  }

  function list(data) {
    var rows = matching(data), kinds = Core.kindMap(data.categories);
    if (!rows.length) {
      var filtered = filter.search || filter.category || filter.month;
      return h('div', { class: 'panel' }, h('div', { class: 'panel-body' }, UI.empty(
        data.transactions.length ? 'No transactions match these filters.' : 'No transactions yet. Import a CSV from your bank or add one by hand.',
        data.transactions.length && filtered ? UI.button('Clear filters', function () { filter = { month: null, category: '', search: '' }; BD.App.render(); }) : null)));
    }
    var income = 0, spending = 0, moved = 0;
    rows.forEach(function (t) {
      var bucket = Core.bucketOf(t, kinds);
      if (bucket === 'income') income += t.amount; else if (bucket === 'expense') spending -= t.amount; else moved++;
    });
    var days = [];
    rows.slice(0, limit).forEach(function (t) {
      if (!days.length || days[days.length - 1].date !== t.date) days.push({ date: t.date, items: [] });
      days[days.length - 1].items.push(t);
    });
    return h('div', null,
      h('p', { class: 'totals', role: 'status' }, h('span', null, UI.plural(rows.length, 'transaction')), h('span', null, 'Income ' + UI.money(income)), h('span', null, 'Spending ' + UI.money(spending)),
        moved ? h('span', null, UI.plural(moved, 'transfer') + ' not counted') : null),
      h('div', { class: 'ledger' }, days.map(function (d) {
        return h('section', { class: 'day' }, h('h2', null, filter.month ? UI.dayName(d.date) : UI.dateLong(d.date)), h('ul', null, d.items.map(function (t) { return entry(t, data); })));
      })),
      rows.length > limit ? h('div', { class: 'more' }, UI.button('Show ' + Math.min(STEP, rows.length - limit) + ' more', function () { limit += STEP; BD.App.render(); }, { focus: 'more' })) : null);
  }

  BD.Transactions = {
    edit: edit, editRule: editRule,
    reset: function () { filter = { month: null, category: '', search: '' }; limit = STEP; },
    setFilter: function (next) { filter = Object.assign({ month: null, category: '', search: '' }, next); limit = STEP; },
    render: function (data) {
      var months = Array.from(new Set(data.transactions.map(function (t) { return Core.monthOf(t.date); }).concat(filter.month || []))).sort().reverse();
      var results = h('div', null, list(data));
      function pick(id, label, value, options, onPick) {
        return h('div', null, h('label', { for: id }, label), h('select', { id: id, value: value || '', 'data-focus': id, on: { change: function (event) { onPick(event.target.value); limit = STEP; BD.App.render(); } } },
          options.map(function (o) { return h('option', { value: o.value }, o.label); })));
      }
      return [
        h('div', { class: 'page-head' }, h('h1', null, 'Transactions'),
          h('div', { class: 'actions' }, UI.button('Add transaction', function () { edit(null); }), UI.button('Import CSV', BD.Import.open, { look: 'primary' }))),
        data.transactions.length ? h('div', { class: 'filters', role: 'search' },
          pick('filter-month', 'Month', filter.month, [{ value: '', label: 'All months' }].concat(months.map(function (m) { return { value: m, label: UI.monthName(m) }; })), function (v) { filter.month = v || null; }),
          pick('filter-category', 'Category', filter.category, [{ value: '', label: 'All categories' }].concat(categoryOptions(data)), function (v) { filter.category = v; }),
          h('div', { class: 'search' }, h('label', { for: 'filter-search' }, 'Search'), h('input', { id: 'filter-search', type: 'search', value: filter.search, autocomplete: 'off', placeholder: 'Description, note or amount', on: { input: function (event) {
            filter.search = event.target.value; limit = STEP;
            results.replaceChildren(list(BD.Store.data));
          } } }))) : null,
        results
      ];
    }
  };
})();
