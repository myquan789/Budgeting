'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Papa = require('../vendor/papaparse.min.js');
const Core = require('../js/core.js');

const parse = (csv) => Core.splitTable(Papa.parse(csv).data);
const read = (csv, change = {}) => {
  const table = parse(csv);
  const map = Object.assign(Core.guessMapping(table), change);
  return { table, map, ...Core.mapRows(table, map) };
};
const tx = (date, amount, category, extra = {}) => ({ id: Core.newId(), date, amount, category, description: 'x', account: '', note: '', source: 'manual', importKey: null, ...extra });
const withTx = (...transactions) => Object.assign(Core.emptyData(), { transactions });

test('amounts are read as whole cents', () => {
  const cases = [
    ['12.30', 1230], ['-12.30', -1230], ['$1,234.56', 123456], ['-$1,234.56', -123456], ['$-5', -500],
    ['(45.10)', -4510], ['($1,000.00)', -100000], ['12.30-', -1230], ['+7.5', 750], ['.99', 99], ['1,234', 123400],
    ['12.30 DR', -1230], ['12.30 CR', 1230], ['USD 9.99', 999], ['9.99 USD', 999], ['\u221212.30', -1230], ['0.00', 0], ['0.29', 29], ['19.99', 1999], ['1.005', 101]
  ];
  for (const [text, cents] of cases) assert.equal(Core.toCents(text, '.'), cents, text);
  for (const text of ['', ' ', 'abc', '12.3.4', '1/2/2026', null, undefined, '--5', '12a5']) assert.equal(Core.toCents(text, '.'), null, String(text));
});

test('European amounts use a comma for cents', () => {
  assert.equal(Core.toCents('1.234,56', ','), 123456);
  assert.equal(Core.toCents('-12,5', ','), -1250);
  assert.equal(Core.detectDecimal(['1.234,56', '-3,20', '15,00']), ',');
  assert.equal(Core.detectDecimal(['1,234.56', '-3.20', '1,000']), '.');
  assert.equal(Core.detectDecimal(['1.250.000 \u20ab']), ',');
  assert.equal(Core.toCents('1.250.000 \u20ab', ','), 125000000);
});

test('dates are read in each order and impossible dates are refused', () => {
  assert.equal(Core.parseDate('01/05/2026', 'MDY'), '2026-01-05');
  assert.equal(Core.parseDate('01/05/2026', 'DMY'), '2026-05-01');
  assert.equal(Core.parseDate('1/5/26', 'MDY'), '2026-01-05');
  assert.equal(Core.parseDate('2026-01-05', 'MDY'), '2026-01-05');
  assert.equal(Core.parseDate('2026-01-05T23:59:00Z', 'DMY'), '2026-01-05');
  assert.equal(Core.parseDate('01/05/2026 10:33', 'MDY'), '2026-01-05');
  assert.equal(Core.parseDate('20260105', 'MDY'), '2026-01-05');
  assert.equal(Core.parseDate('05 Jan 2026', 'MDY'), '2026-01-05');
  assert.equal(Core.parseDate('5-Jan-26', 'MDY'), '2026-01-05');
  assert.equal(Core.parseDate('Jan 5, 2026', 'MDY'), '2026-01-05');
  assert.equal(Core.parseDate('02/29/2028', 'MDY'), '2028-02-29');
  for (const bad of ['02/30/2026', '02/29/2026', '13/01/2026', 'Pending', '', '12.30']) assert.equal(Core.parseDate(bad, 'MDY'), null, bad);
});

test('date order is detected, and a tie is flagged', () => {
  assert.deepEqual(Core.detectDateFormat(['01/05/2026', '01/25/2026']), { format: 'MDY', ambiguous: false, hits: 2 });
  assert.equal(Core.detectDateFormat(['05/01/2026', '25/01/2026']).format, 'DMY');
  assert.equal(Core.detectDateFormat(['01/05/2026', '02/05/2026']).ambiguous, true);
  assert.equal(Core.detectDateFormat(['2026-01-05']).ambiguous, false);
});

test('month arithmetic crosses years', () => {
  assert.equal(Core.addMonths('2026-01', -1), '2025-12');
  assert.equal(Core.addMonths('2025-12', 1), '2026-01');
  assert.deepEqual(Core.monthsEnding('2026-02', 3), ['2025-12', '2026-01', '2026-02']);
});

test('Chase style: signed amounts', () => {
  const r = read('Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n12/01/2026,12/02/2026,TRADER JOES #123,Groceries,Sale,-54.20,\n12/03/2026,12/04/2026,Payment Thank You - Web,,Payment,500.00,\n12/14/2026,12/15/2026,SHELL OIL 5744,Gas,Sale,-40.00,\n');
  assert.equal(r.map.amountMode, 'single');
  assert.equal(r.map.flip, false);
  assert.deepEqual(r.items[0], { date: '2026-12-01', description: 'TRADER JOES #123', amount: -5420 });
  assert.equal(r.items[1].amount, 50000);
});

test('American Express style: spending is positive', () => {
  const r = read('Date,Description,Amount\n12/01/2026,WHOLE FOODS,54.20\n12/03/2026,AUTOPAY PAYMENT,-500.00\n12/14/2026,DELTA AIR,340.00\n');
  assert.equal(r.map.flip, true);
  assert.deepEqual(r.items.map((i) => i.amount), [-5420, 50000, -34000]);
});

test('Capital One style: separate debit and credit columns', () => {
  const r = read('Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-12-01,2026-12-02,1234,CHIPOTLE,Dining,12.50,\n2026-12-03,2026-12-03,1234,PAYMENT,Payment,,200.00\n');
  assert.equal(r.map.amountMode, 'split');
  assert.deepEqual(r.items.map((i) => i.amount), [-1250, 20000]);
});

test('Positive amounts with a debit or credit label', () => {
  const r = read('Date,Description,Amount,Transaction Type\n12/01/2026,NETFLIX,15.49,debit\n12/15/2026,PAYROLL,2100.00,credit\n');
  assert.equal(r.map.amountMode, 'typed');
  assert.deepEqual(r.items.map((i) => i.amount), [-1549, 210000]);
});

test('Wells Fargo style: no header row', () => {
  const r = read('"12/01/2026","-12.30","*","","COFFEE SHOP SEATTLE"\n"12/15/2026","2100.00","*","","PAYROLL ACME"\n"12/16/2026","-9.00","*","","PARKING"\n');
  assert.equal(r.table.hasHeader, false);
  assert.equal(r.items.length, 3);
  assert.deepEqual(r.items[0], { date: '2026-12-01', description: 'COFFEE SHOP SEATTLE', amount: -1230 });
});

test('Bank of America style: summary lines above the header', () => {
  const r = read('Description,,Summary Amt.\nBeginning balance as of 12/01/2026,,"1,000.00"\nTotal credits,,"2,100.00"\n\nDate,Description,Amount,Running Bal.\n12/01/2026,Beginning balance as of 12/01/2026,,"1,000.00"\n12/02/2026,"SAFEWAY, STORE 12","-1,054.20","945.80"\n12/03/2026,PAYROLL,"2,100.00","3,045.80"\n12/04/2026,RENT PAYMENT,"-900.00","2,145.80"\n');
  assert.deepEqual(r.table.headers, ['Date', 'Description', 'Amount', 'Running Bal.']);
  assert.deepEqual(r.items.map((i) => i.amount), [-105420, 210000, -90000]);
  assert.equal(r.problems.length, 1);
  assert.equal(r.problems[0].reason, 'no readable amount');
});

test('unreadable rows are reported, not guessed', () => {
  const r = read('Date,Description,Amount\nPending,HOLD,-5.00\n12/02/2026,OK,-6.00\n12/03/2026,ZERO,0.00\n12/04/2026,OK TWO,-7.00\n');
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.problems.map((p) => p.reason), ['no readable date', 'amount is zero']);
});

test('importing the same file twice adds nothing, and twin rows in one file are kept', () => {
  const items = [
    { date: '2026-12-01', description: 'Coffee', amount: -400 },
    { date: '2026-12-01', description: 'COFFEE ', amount: -400 },
    { date: '2026-12-02', description: 'Coffee', amount: -400 }
  ];
  const first = Core.markDuplicates(items, []);
  assert.deepEqual(first.map((i) => i.duplicate), [false, false, false]);
  const second = Core.markDuplicates(items.concat({ date: '2026-12-02', description: 'Coffee', amount: -400 }), first);
  assert.deepEqual(second.map((i) => i.duplicate), [true, true, true, false]);
});

test('built-in hints and personal rules pick categories', () => {
  const cats = Core.DEFAULT_CATEGORIES;
  assert.equal(Core.categorize('TRADER JOE S #552', [], cats), 'Groceries');
  assert.equal(Core.categorize('UBER EATS PENDING', [], cats), 'Dining');
  assert.equal(Core.categorize('UBER TRIP', [], cats), 'Transport');
  assert.equal(Core.categorize('SCHUBERTS MUSIC', [], cats), 'Uncategorized');
  assert.equal(Core.categorize('Payment Thank You - Web', [], cats), 'Transfer');
  assert.equal(Core.categorize('TARGET 0123', [{ match: 'target', category: 'Groceries' }], cats), 'Groceries');
  assert.equal(Core.categorize('TARGET 0123', [{ match: 'target', category: 'Groceries' }, { match: 'target', category: 'Health' }], cats), 'Health');
  assert.equal(Core.categorize('TARGET 0123', [{ match: 'target', category: 'Deleted' }], cats), 'Shopping');
});

test('the merchant is picked out of a bank description', () => {
  assert.equal(Core.merchantText('STARBUCKS STORE #1234 SEATTLE WA'), 'starbucks store');
  assert.equal(Core.merchantText('SQ *BLUE BOTTLE 88213'), 'blue bottle');
  assert.equal(Core.merchantText('TRADER JOES 552'), 'trader joes');
  for (const d of ['STARBUCKS STORE #1234', 'SQ *BLUE BOTTLE 88213', 'AMZN Mktp US*2K4', 'X1']) assert.ok(d.toLowerCase().includes(Core.merchantText(d)), d);
});

test('monthly totals leave out transfers and count refunds against spending', () => {
  const s = Core.summarizeMonth(withTx(
    tx('2026-12-01', 500000, 'Income'), tx('2026-12-02', -20000, 'Groceries'), tx('2026-12-03', 5000, 'Groceries'),
    tx('2026-12-04', -30000, 'Dining'), tx('2026-12-05', -90000, 'Transfer'), tx('2026-12-05', 90000, 'Transfer'),
    tx('2026-12-06', 2500, 'Uncategorized'), tx('2026-12-06', -1500, 'Uncategorized'), tx('2026-11-30', -99999, 'Dining')
  ), '2026-12');
  assert.equal(s.income, 502500);
  assert.equal(s.spending, 46500);
  assert.equal(s.net, 456000);
  assert.deepEqual(s.byCategory, [{ name: 'Dining', amount: 30000 }, { name: 'Groceries', amount: 15000 }, { name: 'Uncategorized', amount: 1500 }]);
  assert.equal(Core.summarizeMonth(withTx(), '2026-12').savingsRate, null);
});

test('the 12-month series agrees with the single-month totals', () => {
  const data = withTx(tx('2026-12-01', 1000, 'Income'), tx('2026-10-01', -300, 'Dining'), tx('2026-12-31', -200, 'Dining'), tx('2024-01-01', -5, 'Dining'));
  const series = Core.monthlyTotals(data, '2026-12', 12);
  assert.equal(series.length, 12);
  for (const m of series) {
    const s = Core.summarizeMonth(data, m.month);
    assert.deepEqual([m.income, m.spending, m.net], [s.income, s.spending, s.net], m.month);
  }
});

test('budget states', () => {
  const data = withTx(tx('2026-12-01', -7900, 'Dining'), tx('2026-12-01', -8000, 'Groceries'), tx('2026-12-01', -10001, 'Health'), tx('2026-12-01', -10000, 'Travel'));
  Object.assign(data.budgets, { Dining: 10000, Groceries: 10000, Health: 10000, Travel: 10000, Housing: 5000 });
  const states = Object.fromEntries(Core.budgetProgress(data, '2026-12').map((b) => [b.name, b.state]));
  assert.deepEqual(states, { Groceries: 'near', Dining: 'ok', Housing: 'ok', Health: 'over', Travel: 'near' });
});

test('average spending skips empty months', () => {
  const data = withTx(tx('2026-11-01', -3000, 'Dining'), tx('2026-09-01', -1000, 'Dining'), tx('2026-12-01', -99999, 'Dining'));
  assert.equal(Core.averageSpending(data, '2026-12', 3).get('Dining'), 2000);
});

test('net worth carries balances forward and subtracts debts', () => {
  const data = Core.emptyData();
  data.accounts = [{ id: 'a', name: 'Savings', kind: 'asset' }, { id: 'b', name: 'Loan', kind: 'liability' }];
  data.balances = [{ accountId: 'a', date: '2026-09-15', balance: 100000 }, { accountId: 'b', date: '2026-10-31', balance: 40000 }, { accountId: 'a', date: '2026-12-01', balance: 150000 }];
  assert.deepEqual(Core.netWorthSeries(data, '2026-12', 12).map((m) => [m.month, m.net]), [['2026-09', 100000], ['2026-10', 60000], ['2026-11', 60000], ['2026-12', 110000]]);
  assert.deepEqual(Core.netWorthSeries(Core.emptyData(), '2026-12', 12), []);
});

test('goal plans', () => {
  assert.deepEqual(Core.goalPlan({ target: 120000, saved: 0, targetDate: '2027-12-01' }, '2026-12-25'), { left: 120000, ratio: 0, perMonth: 10000, late: false });
  assert.equal(Core.goalPlan({ target: 1000, saved: 500, targetDate: '2026-01-01' }, '2026-12-25').late, true);
  assert.equal(Core.goalPlan({ target: 1000, saved: 2000, targetDate: null }, '2026-12-25').ratio, 1);
});

test('saved data is rebuilt safely', () => {
  const data = withTx(tx('2026-12-01', -100, 'Dining'));
  data.budgets.Dining = 5000;
  assert.deepEqual(Core.normalizeData(JSON.parse(JSON.stringify(data))), data);
  const fixed = Core.normalizeData({ version: 1, transactions: [tx('2026-02-31', 1, 'Dining'), tx('2026-01-01', 1.5, 'Dining'), tx('2026-01-01', 100, 'Nope'), null], budgets: { Dining: -5, Nope: 4 }, settings: { currency: '<b>' } });
  assert.equal(fixed.transactions.length, 1);
  assert.equal(fixed.transactions[0].category, 'Uncategorized');
  assert.deepEqual(Object.keys(fixed.budgets), []);
  assert.equal(fixed.settings.currency, 'USD');
  assert.throws(() => Core.normalizeData({}), /does not contain/);
  assert.throws(() => Core.normalizeData({ version: 99, transactions: [] }), /newer version/);
});

test('CSV export survives a round trip and blocks spreadsheet formulas', () => {
  const csv = Core.transactionsToCSV([tx('2026-12-02', -123456, 'Dining', { description: 'A "quoted", place' }), tx('2026-12-01', 5, 'Dining', { description: '=HYPERLINK("x")' })]);
  const rows = Papa.parse(csv.trim()).data;
  assert.deepEqual(rows[1].slice(0, 3), ['2026-12-01', '\'=HYPERLINK("x")', '0.05']);
  assert.deepEqual(rows[2].slice(0, 3), ['2026-12-02', 'A "quoted", place', '-1234.56']);
});
