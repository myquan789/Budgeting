/* The month at a glance. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, UI = BD.UI, Charts = BD.Charts, h = UI.h;
  var TOP = 8, showAll = false;

  function start() {
    function option(title, text, run) { return h('button', { type: 'button', on: { click: run } }, h('strong', null, title), h('span', null, text)); }
    return h('div', { class: 'start' },
      h('h1', null, 'Add your first transactions'),
      h('p', null, 'Everything you add is encrypted with your passcode and stays in this browser.'),
      h('div', { class: 'options' },
        option('Import a bank CSV', 'Bring in months of transactions at once.', BD.Import.open),
        option('Add one by hand', 'Good for cash and one-off costs.', function () { BD.Transactions.edit(null); }),
        option('Look around with sample data', 'Made-up numbers you can remove in one click.', function () {
          BD.Store.change(BD.Sample.addTo);
          BD.App.show('dashboard');
        })));
  }

  function compare(now, before, month) {
    if (before === 0) return null;
    var difference = now - before, name = UI.monthOnly(Core.addMonths(month, -1));
    if (difference === 0) return 'Same as ' + name;
    return UI.money(Math.abs(difference)) + (difference > 0 ? ' more' : ' less') + ' than ' + name;
  }

  function result(s, before, month) {
    var over = s.net < 0;
    function fact(label, key, value, change) {
      return h('div', null, h('dt', null, key ? h('span', { class: 'key ' + key }) : null, label), h('dd', null, value, change ? h('div', { class: 'change' }, change) : null));
    }
    var ratio = s.income > 0 ? s.spending / s.income : s.spending > 0 ? 1 : 0;
    var sentence = s.income <= 0 && s.spending <= 0 ? 'No income or spending recorded this month.'
      : s.income <= 0 ? 'No income recorded this month.'
      : over ? 'You spent more than came in this month.'
      : 'Left over. You spent ' + UI.percent(ratio) + ' of what came in.';
    return h('section', { class: 'result', 'aria-label': 'Result for ' + UI.monthName(month) },
      h('div', null,
        h('p', { class: 'figure' }, UI.money(s.net)),
        s.income > 0 || s.spending > 0 ? UI.meter(ratio, over ? 'over' : 'ok', 'Spending is ' + UI.percent(ratio) + ' of income') : null,
        h('p', { class: 'caption' }, sentence)),
      h('dl', { class: 'facts' },
        fact('Income', 'income', UI.money(s.income), compare(s.income, before.income, month)),
        fact('Spending', 'spending', UI.money(s.spending), compare(s.spending, before.spending, month)),
        fact('Savings rate', null, s.savingsRate === null ? 'None' : UI.percent(s.savingsRate), s.savingsRate === null ? 'Needs income' : 'of income kept')));
  }

  function categories(s, month) {
    var list = s.byCategory, largest = list.length ? Math.max(1, list[0].amount) : 1;
    if (!list.length) return UI.panel('Where it went', null, UI.empty('No spending recorded in ' + UI.monthName(month) + '.'));
    var shown = showAll ? list : list.slice(0, TOP);
    return UI.panel('Where it went', list.length > TOP ? UI.button(showAll ? 'Show fewer' : 'Show all ' + list.length, function () { showAll = !showAll; BD.App.render(); }, { look: 'quiet', focus: 'categories-all' }) : null,
      h('ul', { class: 'bars' }, shown.map(function (c) {
        var share = Math.max(0, c.amount) / largest;
        return h('li', null, h('button', { type: 'button', title: s.spending > 0 && c.amount > 0 ? UI.percent(c.amount / s.spending) + ' of spending' : null, on: { click: function () { BD.App.show('transactions', { filter: { month: month, category: c.name } }); } } },
          h('span', { class: 'name' }, c.name),
          h('span', { class: 'track' }, h('span', { class: 'bar', css: { width: 'calc((100% - 96px) * ' + share.toFixed(4) + ')' } }), h('span', { class: 'amount' }, UI.money(c.amount)))));
      })));
  }

  function budgetState(b) {
    if (b.state === 'over') return h('p', { class: 'state over' }, UI.icon('over'), UI.money(-b.left) + ' over');
    if (b.state === 'near') return h('p', { class: 'state near' }, UI.icon('alert'), b.left === 0 ? 'Nothing left' : UI.money(b.left) + ' left');
    return h('p', { class: 'state' }, UI.money(b.left) + ' left');
  }

  function budgetLine(b) {
    return h('li', null,
      h('div', { class: 'line' }, h('span', { class: 'name' }, b.name), h('span', { class: 'amounts' }, UI.money(b.spent) + ' of ' + UI.money(b.limit))),
      UI.meter(b.ratio, b.state, b.name + ': ' + UI.percent(b.ratio) + ' of the limit used'), budgetState(b));
  }

  function budgets(data, month) {
    var rows = Core.budgetProgress(data, month).sort(function (a, b) { return b.ratio - a.ratio; });
    if (!rows.length) return UI.panel('Budgets', null, UI.empty('Set a monthly limit for a category to see how close you are to it.', UI.button('Set a budget', function () { BD.App.show('budgets'); })));
    return UI.panel('Budgets', UI.button('Edit', function () { BD.App.show('budgets'); }, { look: 'quiet', aria: 'Edit budgets' }), h('ul', { class: 'progress-list' }, rows.map(budgetLine)));
  }

  function year(data, month) {
    var rows = Core.monthlyTotals(data, month, 12);
    var made = Charts.figure({
      summary: 'Income and spending for the 12 months to ' + UI.monthName(month) + '. The same numbers are in the table below.',
      legend: h('div', { class: 'legend' }, h('span', null, h('span', { class: 'key income' }), 'Income'), h('span', null, h('span', { class: 'key spending' }), 'Spending')),
      table: UI.table('Income and spending by month', ['Month', 'Income', 'Spending', 'Left over'], rows.slice().reverse().map(function (r) { return [UI.monthName(r.month), UI.money(r.income), UI.money(r.spending), UI.money(r.net)]; }))
    });
    BD.App.afterRender(function () { Charts.monthly(made.canvas, rows, month, function (m) { BD.App.show('dashboard', { month: m }); }); });
    return UI.panel('Income and spending, 12 months', null, made.node);
  }

  function goals(data) {
    if (!data.goals.length) return UI.panel('Savings goals', null, UI.empty('Name something you are saving for and track it here.', UI.button('Add a goal', function () { BD.Goals.editGoal(null); })));
    return UI.panel('Savings goals', UI.button('Edit', function () { BD.App.show('goals'); }, { look: 'quiet', aria: 'Edit savings goals' }), h('ul', { class: 'progress-list' }, data.goals.map(BD.Goals.goalLine)));
  }

  BD.Dashboard = {
    budgetState: budgetState,
    render: function (data, month) {
      if (!data.transactions.length && !data.goals.length && !data.accounts.length) return [start()];
      var s = Core.summarizeMonth(data, month), before = Core.summarizeMonth(data, Core.addMonths(month, -1));
      var unsorted = data.transactions.filter(function (t) { return t.category === Core.UNCATEGORIZED && Core.monthOf(t.date) === month; }).length;
      return [
        h('div', { class: 'page-head' }, UI.monthSwitcher(month, function (m) { BD.App.show('dashboard', { month: m }); }),
          h('div', { class: 'actions' }, UI.button('Add transaction', function () { BD.Transactions.edit(null); }), UI.button('Import CSV', BD.Import.open, { look: 'primary' }))),
        result(s, before, month),
        unsorted ? h('div', { class: 'notice' }, h('p', null, UI.plural(unsorted, 'transaction') + (unsorted === 1 ? ' has' : ' have') + ' no category yet.'),
          UI.button('Choose categories', function () { BD.App.show('transactions', { filter: { month: month, category: Core.UNCATEGORIZED } }); })) : null,
        h('div', { class: 'columns' }, categories(s, month), budgets(data, month)),
        year(data, month),
        h('div', { class: 'columns' }, BD.Goals.netWorthPanel(data, month, true), goals(data))
      ];
    }
  };
})();
