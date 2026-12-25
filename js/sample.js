/* Made-up data for looking around. Every name and amount here is invented. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core;

  var BUDGETS = { Groceries: 60000, Dining: 28000, Transport: 18000, Shopping: 25000, Entertainment: 9000, Subscriptions: 5000 };

  // A fixed sequence, so the sample looks the same every time.
  function sequence(seed) {
    return function () {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
  }

  function build(today) {
    var random = sequence(20260105);
    var months = Core.monthsEnding(Core.monthOf(today), 12);
    var transactions = [];

    function add(month, day, description, amount, category, account) {
      var date = month + '-' + (day < 10 ? '0' : '') + day;
      if (date > today) return;
      transactions.push({ id: Core.newId(), date: date, description: description, amount: amount, category: category, account: account || 'Sample checking', note: '', source: 'sample', importKey: null });
    }
    function around(cents, spread) { return Math.round(cents * (1 - spread + random() * spread * 2)); }
    function day(from, to) { return from + Math.floor(random() * (to - from + 1)); }

    months.forEach(function (month, i) {
      var winter = /-(12|01|02)$/.test(month);
      add(month, 1, 'Maple Street Apartments rent', -145000, 'Housing');
      add(month, 1, 'Northwind Studio payroll', 236000, 'Income');
      add(month, 15, 'Northwind Studio payroll', 236000, 'Income');
      add(month, 4, 'City Power and Light', -around(winter ? 13800 : 8600, 0.15), 'Utilities');
      add(month, 6, 'Fiberline internet', -6500, 'Utilities');
      add(month, 3, 'Streambox', -1599, 'Subscriptions', 'Sample credit card');
      add(month, 9, 'Tunewave music', -1099, 'Subscriptions', 'Sample credit card');
      add(month, 2, 'Transfer to savings', -40000, 'Transfer');
      for (var g = 0; g < 5; g++) add(month, Math.min(28, 2 + g * 6 + day(0, 2)), ['Green Basket Market', 'Corner Grocer', 'Harvest Foods'][day(0, 2)], -around(9800, 0.35), 'Groceries', 'Sample credit card');
      for (var d = 0; d < 7; d++) add(month, day(1, 28), ['Noodle House', 'Cafe Lumen', 'Blue Door Pizza', 'Taqueria Sol', 'Morning Bun Bakery'][day(0, 4)], -around(3400, 0.6), 'Dining', 'Sample credit card');
      for (var t = 0; t < 3; t++) add(month, day(2, 28), t ? 'Quick Fuel station' : 'Metro transit pass', -around(4400, 0.25), 'Transport', 'Sample credit card');
      for (var s = 0; s < 2 + i % 2; s++) add(month, day(5, 27), ['Hearth and Home', 'Paper Crane Books', 'Fieldhouse Outfitters'][day(0, 2)], -around(7200, 0.5), 'Shopping', 'Sample credit card');
      add(month, day(8, 26), 'Rialto Cinema', -around(3600, 0.3), 'Entertainment', 'Sample credit card');
      if (i % 3 === 1) add(month, 18, 'Lakeview Dental', -around(12500, 0.2), 'Health');
      if (i === 5) { add(month, 11, 'Skyward Air tickets', -48600, 'Travel', 'Sample credit card'); add(month, 20, 'Harbor Inn', -61200, 'Travel', 'Sample credit card'); }
      if (i === 7) add(month, 21, 'Fieldhouse Outfitters refund', 6400, 'Shopping', 'Sample credit card');
    });

    var year = parseInt(today.slice(0, 4), 10);
    var accounts = [
      { id: Core.newId(), name: 'Sample checking', kind: 'asset', sample: true },
      { id: Core.newId(), name: 'Sample savings', kind: 'asset', sample: true },
      { id: Core.newId(), name: 'Sample student loan', kind: 'liability', sample: true }
    ];
    var balances = [];
    months.forEach(function (month, i) {
      if (month + '-01' > today) return;
      balances.push({ accountId: accounts[0].id, date: month + '-01', balance: around(312000 + i * 9000, 0.12) });
      balances.push({ accountId: accounts[1].id, date: month + '-01', balance: 820000 + i * 41500 });
      balances.push({ accountId: accounts[2].id, date: month + '-01', balance: 1460000 - i * 21000 });
    });
    var goals = [
      { id: Core.newId(), name: 'Emergency fund', target: 1500000, saved: 1276500, targetDate: (year + 1) + '-06-30', sample: true },
      { id: Core.newId(), name: 'Trip to the coast', target: 180000, saved: 64000, targetDate: (year + 1) + '-08-15', sample: true }
    ];
    return { transactions: transactions, accounts: accounts, balances: balances, goals: goals, budgets: BUDGETS };
  }

  BD.Sample = {
    isLoaded: function (data) {
      return data.transactions.some(function (t) { return t.source === 'sample'; }) || data.goals.concat(data.accounts).some(function (x) { return x.sample; });
    },
    addTo: function (data) {
      var s = build(Core.todayISO());
      data.transactions = data.transactions.concat(s.transactions);
      data.accounts = data.accounts.concat(s.accounts);
      data.balances = data.balances.concat(s.balances);
      data.goals = data.goals.concat(s.goals);
      Object.keys(s.budgets).forEach(function (k) { if (!data.budgets[k]) data.budgets[k] = s.budgets[k]; });
    },
    removeFrom: function (data) {
      var gone = new Set(data.accounts.filter(function (a) { return a.sample; }).map(function (a) { return a.id; }));
      data.transactions = data.transactions.filter(function (t) { return t.source !== 'sample'; });
      data.accounts = data.accounts.filter(function (a) { return !a.sample; });
      data.balances = data.balances.filter(function (b) { return !gone.has(b.accountId); });
      data.goals = data.goals.filter(function (g) { return !g.sample; });
      Object.keys(BUDGETS).forEach(function (k) { if (data.budgets[k] === BUDGETS[k]) delete data.budgets[k]; });
    }
  };
})();
