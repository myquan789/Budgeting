/* Monthly limits. A limit applies to every month until it is changed. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, UI = BD.UI, h = UI.h;

  function row(data, name, spent, average) {
    var limit = data.budgets[name] || 0, id = 'budget-' + name.replace(/\W+/g, '-').toLowerCase();
    var error = h('p', { class: 'field-error', id: id + '-error', hidden: true });
    function save(value) {
      BD.Store.change(function (d) { if (value > 0) d.budgets[name] = value; else delete d.budgets[name]; });
      BD.App.render();
    }
    var input = h('input', { id: id, inputmode: 'decimal', autocomplete: 'off', placeholder: 'No limit', 'data-focus': id, 'aria-describedby': id + '-error', value: limit ? Core.centsToPlain(limit) : '', on: {
      keydown: function (event) { if (event.key === 'Enter') input.blur(); },
      change: function () {
        var text = Core.clean(input.value), cents = text ? UI.readMoney(text) : 0;
        if (cents === null || cents < 0) {
          error.textContent = 'Enter an amount, such as 250. Leave it blank for no limit.'; error.hidden = false; input.setAttribute('aria-invalid', 'true');
          return;
        }
        save(cents);
      }
    } });
    var b = Object.assign({ limit: limit, spent: spent }, Core.budgetState(spent, limit));
    return h('div', { class: 'budget-row' },
      h('div', null,
        h('div', { class: 'line' }, h('h3', null, name), h('span', { class: 'amounts' }, limit ? UI.money(spent) + ' of ' + UI.money(limit) : UI.money(spent) + ' spent')),
        limit ? [UI.meter(b.ratio, b.state, name + ': ' + UI.percent(b.ratio) + ' of the limit used'), BD.Dashboard.budgetState(b)] : null,
        !limit && average > 0 ? UI.button('Use your recent average, ' + UI.money(average), function () { save(average); }, { look: 'quiet suggest', aria: 'Set the ' + name + ' limit to your recent average, ' + UI.money(average) }) : null),
      h('div', null, h('label', { for: id }, 'Monthly limit', h('span', { class: 'visually-hidden' }, ' for ' + name)), input, error));
  }

  BD.Budgets = {
    render: function (data, month) {
      var spent = new Map(Core.summarizeMonth(data, month).byCategory.map(function (c) { return [c.name, c.amount]; }));
      var average = Core.averageSpending(data, month, 3);
      var names = data.categories.filter(function (c) { return c.kind === 'expense' && c.name !== Core.UNCATEGORIZED; }).map(function (c) { return c.name; });
      var limited = names.filter(function (n) { return data.budgets[n] > 0; }), rest = names.filter(function (n) { return !(data.budgets[n] > 0); });
      function rows(list) { return list.map(function (n) { return row(data, n, spent.get(n) || 0, average.get(n) || 0); }); }
      var limitTotal = limited.reduce(function (sum, n) { return sum + data.budgets[n]; }, 0);
      var spentTotal = limited.reduce(function (sum, n) { return sum + (spent.get(n) || 0); }, 0);
      var total = Object.assign({ limit: limitTotal, spent: spentTotal }, Core.budgetState(spentTotal, limitTotal));
      return [
        h('div', { class: 'page-head' }, UI.monthSwitcher(month, function (m) { BD.App.show('budgets', { month: m }); })),
        limited.length ? UI.panel('Budgets', null,
          h('ul', { class: 'progress-list' }, h('li', null,
            h('div', { class: 'line' }, h('span', { class: 'name' }, 'All budgets together'), h('span', { class: 'amounts' }, UI.money(spentTotal) + ' of ' + UI.money(limitTotal))),
            UI.meter(total.ratio, total.state, 'All budgets: ' + UI.percent(total.ratio) + ' used'), BD.Dashboard.budgetState(total))),
          h('div', { class: 'budget-rows' }, rows(limited))) : null,
        UI.panel(limited.length ? 'Categories without a limit' : 'Set a monthly limit', null, rest.length ? rows(rest) : UI.empty('Every category has a limit.'))
      ];
    }
  };
})();
