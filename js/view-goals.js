/* Savings goals, and net worth from account balances the person types in. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, UI = BD.UI, Charts = BD.Charts, h = UI.h;

  function find(list, id) { return list.find(function (x) { return x.id === id; }); }

  // ---------- goals ----------

  function planText(goal) {
    var plan = Core.goalPlan(goal, Core.todayISO());
    if (plan.left === 0) return h('p', { class: 'state' }, UI.icon('check'), 'Reached');
    if (plan.late) return h('p', { class: 'state near' }, UI.icon('alert'), UI.money(plan.left) + ' to go. The date has passed.');
    return h('p', { class: 'state' }, UI.money(plan.left) + ' to go' + (plan.perMonth ? ', ' + UI.money(plan.perMonth) + ' a month to reach it by ' + UI.dateLong(goal.targetDate) : ''));
  }

  function goalLine(goal) {
    var plan = Core.goalPlan(goal, Core.todayISO());
    return h('li', { class: 'goal' },
      h('div', { class: 'line' }, h('span', { class: 'name' }, goal.name), h('span', { class: 'amounts' }, UI.money(goal.saved) + ' of ' + UI.money(goal.target))),
      UI.meter(plan.ratio, 'ok', goal.name + ': ' + UI.percent(plan.ratio) + ' saved'), planText(goal));
  }

  function editGoal(goal) {
    var dialog = UI.formDialog({
      title: goal ? 'Edit goal' : 'Add a goal', submit: goal ? 'Save changes' : 'Add goal',
      fields: [
        { name: 'name', label: 'What are you saving for?', value: goal ? goal.name : '', max: 80 },
        { name: 'target', label: 'Target amount', type: 'money', min: 1, value: goal ? Core.centsToPlain(goal.target) : '' },
        { name: 'saved', label: 'Saved so far', type: 'money', min: 0, value: goal ? Core.centsToPlain(goal.saved) : '0' },
        { name: 'targetDate', label: 'Target date', type: 'date', optional: true, value: goal && goal.targetDate ? goal.targetDate : '' }
      ],
      extra: goal ? h('button', { type: 'button', class: 'button quiet remove push', on: { click: function () {
        dialog.close();
        BD.Store.change(function (d) { d.goals = d.goals.filter(function (g) { return g.id !== goal.id; }); });
        BD.App.render();
        UI.toast('Goal deleted.', { label: 'Undo', run: function () { BD.Store.change(function (d) { d.goals.push(goal); }); BD.App.render(); } });
      } } }, 'Delete') : null,
      onSubmit: async function (values) {
        await BD.Store.change(function (d) {
          if (goal) Object.assign(find(d.goals, goal.id) || goal, values);
          else d.goals.push(Object.assign({ id: Core.newId(), sample: false }, values));
        });
        BD.App.render();
        UI.toast(goal ? 'Changes saved.' : 'Goal added.');
      }
    });
  }

  function addMoney(goal) {
    UI.formDialog({
      title: 'Add to ' + goal.name, submit: 'Add money',
      intro: 'This updates the goal. It does not move money or add a transaction.',
      fields: [{ name: 'amount', label: 'Amount', type: 'money', hint: 'Use a minus sign to take money out.' }],
      onSubmit: async function (values) {
        if (goal.saved + values.amount < 0) throw UI.FieldError('amount', 'Only ' + UI.money(goal.saved) + ' is saved in this goal.');
        await BD.Store.change(function (d) { var g = find(d.goals, goal.id); if (g) g.saved += values.amount; });
        BD.App.render();
      }
    });
  }

  // ---------- accounts and net worth ----------

  function setBalance(data, account, date, amount) {
    data.balances = data.balances.filter(function (b) { return !(b.accountId === account.id && b.date === date); });
    data.balances.push({ accountId: account.id, date: date, balance: account.kind === 'liability' ? Math.abs(amount) : amount });
  }

  function editAccount(account) {
    var fields = [
      { name: 'name', label: 'Account name', value: account ? account.name : '', max: 80, hint: 'Use a nickname. Leave out account numbers.' },
      { name: 'kind', label: 'This is something you', type: 'choice', value: account ? account.kind : 'asset', options: [{ value: 'asset', label: 'Own' }, { value: 'liability', label: 'Owe' }] }
    ];
    if (!account) fields.push({ name: 'balance', label: 'Balance today', type: 'money', hint: 'For a loan or card, enter what you owe as a positive number.' });
    var dialog = UI.formDialog({
      title: account ? 'Edit account' : 'Add an account', submit: account ? 'Save changes' : 'Add account', fields: fields,
      extra: account ? h('button', { type: 'button', class: 'button quiet remove push', on: { click: function () {
        dialog.close();
        UI.confirmDialog({ title: 'Delete ' + account.name + '?', body: 'Its balance history is deleted too, which changes your net worth chart. Transactions stay.', action: 'Delete account', run: async function () {
          await BD.Store.change(function (d) {
            d.accounts = d.accounts.filter(function (a) { return a.id !== account.id; });
            d.balances = d.balances.filter(function (b) { return b.accountId !== account.id; });
          });
          BD.App.render();
        } });
      } } }, 'Delete') : null,
      onSubmit: async function (values) {
        await BD.Store.change(function (d) {
          var target = account ? find(d.accounts, account.id) : { id: Core.newId(), sample: false };
          target.name = values.name; target.kind = values.kind;
          if (!account) { d.accounts.push(target); setBalance(d, target, Core.todayISO(), values.balance); }
        });
        BD.App.render();
      }
    });
  }

  function updateBalance(account) {
    UI.formDialog({
      title: 'Update ' + account.name, submit: 'Save balance',
      fields: [
        { name: 'balance', label: account.kind === 'liability' ? 'Amount you owe' : 'Balance', type: 'money' },
        { name: 'date', label: 'As of', type: 'date', value: Core.todayISO(), hint: 'A balance already saved for this date is replaced.' }
      ],
      onSubmit: async function (values) {
        await BD.Store.change(function (d) { setBalance(d, find(d.accounts, account.id) || account, values.date, values.balance); });
        BD.App.render();
      }
    });
  }

  function history(account) {
    var data = BD.Store.data, dialog;
    var rows = data.balances.filter(function (b) { return b.accountId === account.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    dialog = UI.openDialog(account.name + ' history', h('div', { class: 'intro' },
      h('ul', { class: 'rows' }, rows.map(function (b) {
        var line = h('li', null, h('span', { class: 'grow' }, UI.dateLong(b.date)), h('span', { class: 'value' }, UI.money(b.balance)),
          UI.button('Remove', function () {
            BD.Store.change(function (d) { d.balances = d.balances.filter(function (x) { return !(x.accountId === b.accountId && x.date === b.date); }); });
            line.remove();
            BD.App.render();
          }, { look: 'quiet remove', aria: 'Remove the balance from ' + UI.dateLong(b.date) }));
        return line;
      })), h('div', { class: 'buttons' }, UI.button('Close', function () { dialog.close(); }))));
  }

  function netWorthPanel(data, month, compact) {
    var rows = Core.netWorthSeries(data, month, 12);
    if (!data.accounts.length) return UI.panel('Net worth', null, UI.empty('Add what you own and owe, such as savings and loans, to see your net worth over time.', UI.button('Add an account', function () { editAccount(null); })));
    if (!rows.length) return UI.panel('Net worth', null, UI.empty('No balances recorded up to ' + UI.monthName(month) + '.'));
    var last = rows[rows.length - 1], first = rows[0];
    var change = last.net - first.net;
    var note = 'You own ' + UI.money(last.assets) + ' and owe ' + UI.money(last.debts) + '.';
    if (rows.length > 1) note += ' ' + (change === 0 ? 'No change' : UI.money(Math.abs(change)) + (change > 0 ? ' more' : ' less')) + ' since ' + UI.monthName(first.month) + '.';
    var made = null;
    if (rows.length > 1) {
      made = Charts.figure({
        summary: 'Net worth by month, from ' + UI.money(first.net) + ' in ' + UI.monthName(first.month) + ' to ' + UI.money(last.net) + ' in ' + UI.monthName(last.month) + '. The same numbers are in the table below.',
        table: UI.table('Net worth by month', ['Month', 'Own', 'Owe', 'Net worth'], rows.slice().reverse().map(function (r) { return [UI.monthName(r.month), UI.money(r.assets), UI.money(r.debts), UI.money(r.net)]; }))
      });
      BD.App.afterRender(function () { Charts.netWorth(made.canvas, rows); });
    }
    return UI.panel('Net worth', compact ? UI.button('Update', function () { BD.App.show('goals'); }, { look: 'quiet', aria: 'Update account balances' }) : null,
      h('p', { class: 'big' }, UI.money(last.net)), h('p', { class: 'hint' }, note),
      made ? made.node : h('p', { class: 'hint' }, 'A chart appears once you have balances in two different months.'));
  }

  BD.Goals = {
    goalLine: goalLine, editGoal: editGoal, netWorthPanel: netWorthPanel,
    render: function (data) {
      var month = Core.monthOf(Core.todayISO());
      return [
        h('div', { class: 'page-head' }, h('h1', null, 'Goals and net worth')),
        UI.panel('Savings goals', UI.button('Add a goal', function () { editGoal(null); }, { look: 'quiet' }),
          data.goals.length ? h('ul', { class: 'rows' }, data.goals.map(function (g) {
            return h('li', null, h('ul', { class: 'progress-list grow' }, goalLine(g)), h('div', { class: 'actions' },
              UI.button('Add money', function () { addMoney(g); }, { look: 'quiet', aria: 'Add money to ' + g.name, focus: 'goal-' + g.id }), UI.button('Edit', function () { editGoal(g); }, { look: 'quiet', aria: 'Edit ' + g.name })));
          })) : UI.empty('Name something you are saving for, such as an emergency fund or a trip.')),
        netWorthPanel(data, month, false),
        data.accounts.length ? UI.panel('Accounts', UI.button('Add an account', function () { editAccount(null); }, { look: 'quiet' }),
          h('ul', { class: 'rows' }, data.accounts.map(function (a) {
            var b = Core.latestBalance(data, a.id);
            return h('li', null, h('div', { class: 'grow' }, h('strong', null, a.name), h('p', { class: 'hint' }, (a.kind === 'liability' ? 'You owe this' : 'You own this') + (b ? ', as of ' + UI.dateLong(b.date) : ', no balance yet'))),
              h('span', { class: 'value' }, b ? UI.money(b.balance) : ''),
              h('div', { class: 'actions' }, UI.button('Update', function () { updateBalance(a); }, { look: 'quiet', aria: 'Update the balance of ' + a.name, focus: 'account-' + a.id }), UI.button('History', function () { history(a); }, { look: 'quiet', aria: 'Balance history of ' + a.name }), UI.button('Edit', function () { editAccount(a); }, { look: 'quiet', aria: 'Edit ' + a.name })));
          }))) : null
      ];
    }
  };
})();
