/*
 * Money rules: dates, amounts, CSV rows, categories, monthly totals.
 * Nothing in this file touches the page or browser storage, so it can be tested in Node.
 * Amounts are whole cents. Money in is positive, money out is negative.
 */
(function (root, factory) {
  'use strict';
  var Core = factory();
  if (typeof module === 'object' && module.exports) module.exports = Core;
  else { root.BD = root.BD || {}; root.BD.Core = Core; }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var UNCATEGORIZED = 'Uncategorized';
  var DATA_VERSION = 1;

  var DEFAULT_CATEGORIES = [
    { name: 'Groceries', kind: 'expense' },
    { name: 'Dining', kind: 'expense' },
    { name: 'Housing', kind: 'expense' },
    { name: 'Utilities', kind: 'expense' },
    { name: 'Transport', kind: 'expense' },
    { name: 'Shopping', kind: 'expense' },
    { name: 'Entertainment', kind: 'expense' },
    { name: 'Health', kind: 'expense' },
    { name: 'Subscriptions', kind: 'expense' },
    { name: 'Travel', kind: 'expense' },
    { name: 'Other', kind: 'expense' },
    { name: UNCATEGORIZED, kind: 'expense' },
    { name: 'Income', kind: 'income' },
    { name: 'Transfer', kind: 'transfer' }
  ];

  // Built-in merchant hints. The user's own rules always win over these.
  var DEFAULT_RULES = [
    ['Transfer', ['payment thank you', 'credit card payment', 'card payment', 'autopay payment', 'online payment', 'mobile payment', 'online transfer', 'transfer to', 'transfer from', 'internal transfer']],
    ['Income', ['payroll', 'direct dep', 'direct deposit', 'salary', 'interest paid', 'interest payment', 'dividend', 'tax refund', 'irs treas']],
    ['Groceries', ['grocery', 'groceries', 'supermarket', 'trader joe', 'whole foods', 'wholefds', 'safeway', 'kroger', 'aldi', 'publix', 'wegmans', 'h-e-b', 'food lion', 'sprouts', 'costco', 'instacart', 'market basket', 'giant food', 'stop & shop']],
    ['Dining', ['restaurant', 'cafe', 'coffee', 'starbucks', 'dunkin', 'mcdonald', 'chipotle', 'subway', 'pizza', 'doordash', 'uber eats', 'ubereats', 'grubhub', 'panera', 'taco bell', 'chick-fil-a', 'wendy', 'burger', 'sushi', 'bakery', 'diner', 'taqueria']],
    ['Housing', ['rent payment', 'property mgmt', 'property management', 'mortgage', 'apartments', 'hoa dues', 'home insurance', 'renters insurance']],
    ['Utilities', ['electric', 'water utility', 'water dept', 'gas company', 'natural gas', 'internet', 'comcast', 'xfinity', 'verizon', 'at&t', 't-mobile', 'spectrum', 'pg&e', 'con edison', 'coned', 'sewer', 'waste management']],
    ['Transport', ['uber', 'lyft', 'shell oil', 'chevron', 'exxon', 'gas station', 'fuel', 'parking', 'transit', 'metro', 'amtrak', 'toll', 'e-zpass', 'ezpass', 'auto insurance', 'geico', 'jiffy lube']],
    ['Subscriptions', ['netflix', 'spotify', 'hulu', 'disney plus', 'disneyplus', 'youtube premium', 'apple.com/bill', 'icloud', 'google storage', 'google one', 'audible', 'patreon', 'nytimes', 'amazon prime', 'prime video', 'dropbox', 'adobe']],
    ['Shopping', ['amazon', 'amzn', 'target', 'walmart', 'wal-mart', 'best buy', 'ikea', 'home depot', 'lowes', 'etsy', 'ebay', 'macys', 'nordstrom', 'old navy', 'tj maxx']],
    ['Health', ['pharmacy', 'cvs', 'walgreens', 'rite aid', 'dental', 'dentist', 'doctor', 'medical', 'hospital', 'clinic', 'optical', 'gym', 'fitness', 'yoga']],
    ['Entertainment', ['cinema', 'theater', 'theatre', 'amc ', 'ticketmaster', 'steam games', 'steampowered', 'playstation', 'nintendo', 'xbox', 'museum', 'concert', 'bowling']],
    ['Travel', ['airline', 'airlines', 'delta air', 'united air', 'southwest', 'jetblue', 'hotel', 'marriott', 'hilton', 'airbnb', 'expedia', 'booking.com', 'hertz', 'car rental']]
  ];

  // ---------- small helpers ----------

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function newId() {
    var bytes = new Uint8Array(9);
    globalThis.crypto.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
    return out;
  }

  function clean(value) {
    return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim();
  }

  // ---------- amounts ----------

  /*
   * Turns text such as "$1,234.56", "(12.30)", "12.30-", "12.30 DR" or "1.234,56" into cents.
   * decimal is "." or ",". Returns null when the text is not an amount.
   */
  function toCents(text, decimal) {
    if (typeof text === 'number') return isFinite(text) ? Math.round(text * 100) : null;
    var s = clean(text);
    if (!s) return null;
    var negative = false;
    s = s.replace(/[\u2212\u2010\u2011\u2012\u2013\u2014]/g, '-');
    if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
    var suffix = s.match(/\s*(CR|DR)\.?$/i);
    if (suffix) {
      if (suffix[1].toUpperCase() === 'DR') negative = true;
      s = s.slice(0, suffix.index);
    }
    s = s.replace(/[\s'\u00a0]/g, '').replace(/^([-+]?)[A-Za-z]{0,3}\p{Sc}?([-+]?)/u, '$1$2').replace(/\p{Sc}?[A-Za-z]{0,3}$/u, '');
    if (/^-/.test(s)) { negative = true; s = s.slice(1); }
    else if (/^\+/.test(s)) s = s.slice(1);
    else if (/-$/.test(s)) { negative = true; s = s.slice(0, -1); }
    if (decimal === ',') s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) return null;
    var parts = s.split('.');
    var whole = parseInt(parts[0] || '0', 10);
    var fraction = (parts[1] || '') + '000';
    var cents = whole * 100 + parseInt(fraction.slice(0, 2), 10) + (fraction.charAt(2) >= '5' ? 1 : 0);
    if (!Number.isSafeInteger(cents)) return null;
    if (cents === 0) return 0;
    return negative ? -cents : cents;
  }

  /* Looks at a column of amounts and decides whether "," or "." marks the cents. */
  function detectDecimal(values) {
    var comma = 0, dot = 0;
    values.forEach(function (v) {
      var m = clean(v).match(/([.,])(\d{1,2})\D*$/);
      if (m) { if (m[1] === ',') comma++; else dot++; }
      else if (/^\D*\d{1,3}(\.\d{3}){2,}\D*$/.test(clean(v))) comma++;
    });
    return comma > dot ? ',' : '.';
  }

  // ---------- dates ----------

  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  function makeDate(y, m, d) {
    if (y < 100) y += y >= 70 ? 1900 : 2000;
    if (y < 1970 || y > 2200 || m < 1 || m > 12 || d < 1) return null;
    if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
    return y + '-' + pad2(m) + '-' + pad2(d);
  }

  /* format is "MDY", "DMY" or "YMD". Text that starts with a 4-digit year is always read as YMD. */
  function parseDate(text, format) {
    var s = clean(text);
    if (!s) return null;
    var m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?=$|[T\s])/);
    if (m) return makeDate(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (m) return makeDate(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?=$|[T\s,])/);
    if (m) {
      if (format === 'DMY') return makeDate(+m[3], +m[2], +m[1]);
      if (format === 'YMD') return makeDate(+m[1], +m[2], +m[3]);
      return makeDate(+m[3], +m[1], +m[2]);
    }
    m = s.match(/^(\d{1,2})[-\s.]([A-Za-z]{3})[A-Za-z]*\.?[-\s,]+(\d{4}|\d{2})(?=$|\s)/);
    if (m && MONTHS[m[2].toLowerCase()]) return makeDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
    m = s.match(/^(?:[A-Za-z]{3,9},?\s+)?([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(?=$|\s)/);
    if (m && MONTHS[m[1].toLowerCase()]) return makeDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
    return null;
  }

  /* Finds the date order that reads the most rows. ambiguous means both orders fit equally well. */
  function detectDateFormat(values) {
    var sample = values.map(clean).filter(Boolean);
    function hits(format) {
      return sample.reduce(function (n, v) { return n + (parseDate(v, format) ? 1 : 0); }, 0);
    }
    var mdy = hits('MDY'), dmy = hits('DMY'), ymd = hits('YMD');
    var numeric = sample.some(function (v) { return /^\d{1,2}[-\/.]\d{1,2}[-\/.]\d{2,4}/.test(v); });
    if (ymd > mdy && ymd > dmy) return { format: 'YMD', ambiguous: false, hits: ymd };
    if (dmy > mdy) return { format: 'DMY', ambiguous: false, hits: dmy };
    return { format: 'MDY', ambiguous: numeric && mdy === dmy && mdy > 0, hits: mdy };
  }

  function todayISO(now) {
    var d = now || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function monthOf(date) { return date.slice(0, 7); }

  function addMonths(month, count) {
    var total = parseInt(month.slice(0, 4), 10) * 12 + parseInt(month.slice(5, 7), 10) - 1 + count;
    return Math.floor(total / 12) + '-' + pad2(total % 12 + 1);
  }

  /* The n months that end with the given month, oldest first. */
  function monthsEnding(month, n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) out.push(addMonths(month, -i));
    return out;
  }

  function monthsBetween(from, to) {
    return (parseInt(to.slice(0, 4), 10) - parseInt(from.slice(0, 4), 10)) * 12 +
      parseInt(to.slice(5, 7), 10) - parseInt(from.slice(5, 7), 10);
  }

  function daysBetween(fromISO, toISO) {
    return Math.round((Date.parse(toISO + 'T00:00:00Z') - Date.parse(fromISO + 'T00:00:00Z')) / 86400000);
  }

  // ---------- reading a bank CSV ----------

  var HEADER_WORDS = {
    date: ['transaction date', 'trans date', 'trans. date', 'date', 'posted date', 'posting date', 'post date', 'booking date', 'value date'],
    description: ['description', 'transaction description', 'merchant', 'merchant name', 'payee', 'name', 'details', 'transaction', 'narrative', 'memo', 'reference'],
    amount: ['amount', 'transaction amount', 'amount (usd)', 'amount usd', 'value', 'billing amount'],
    debit: ['debit', 'debit amount', 'withdrawal', 'withdrawals', 'withdrawal amount', 'money out', 'paid out', 'debits', 'charge'],
    credit: ['credit', 'credit amount', 'deposit', 'deposits', 'deposit amount', 'money in', 'paid in', 'credits'],
    type: ['transaction type', 'type', 'debit/credit', 'credit/debit', 'credit debit indicator', 'dr/cr', 'cr/dr']
  };

  function findColumn(headers, words) {
    var lower = headers.map(function (h) { return clean(h).toLowerCase(); });
    for (var i = 0; i < words.length; i++) {
      var exact = lower.indexOf(words[i]);
      if (exact !== -1) return exact;
    }
    for (var j = 0; j < words.length; j++) {
      if (words[j].length < 5) continue;
      for (var k = 0; k < lower.length; k++) if (lower[k].indexOf(words[j]) !== -1) return k;
    }
    return -1;
  }

  function looksLikeDataRow(row) {
    var hasDate = row.some(function (c) { return parseDate(c, 'MDY') || parseDate(c, 'DMY'); });
    var hasAmount = row.some(function (c) {
      return !parseDate(c, 'MDY') && !parseDate(c, 'DMY') && toCents(c, '.') !== null;
    });
    return hasDate && hasAmount;
  }

  /*
   * Splits a parsed CSV into headers and rows. Copes with banks that put summary lines above
   * the header, and with banks that leave the header out.
   */
  function splitTable(rawRows) {
    var rows = rawRows.filter(function (r) { return r.some(function (c) { return clean(c) !== ''; }); });
    var headerAt = -1;
    for (var i = 0; i < Math.min(rows.length, 20); i++) {
      if (looksLikeDataRow(rows[i])) break;
      var hasDate = findColumn(rows[i], HEADER_WORDS.date) !== -1;
      var hasMoney = findColumn(rows[i], HEADER_WORDS.amount) !== -1 ||
        findColumn(rows[i], HEADER_WORDS.debit) !== -1 || findColumn(rows[i], HEADER_WORDS.credit) !== -1;
      if (hasDate && hasMoney) { headerAt = i; break; }
    }
    if (headerAt === -1 && rows.length && !looksLikeDataRow(rows[0]) && rows.length > 1 && looksLikeDataRow(rows[1])) headerAt = 0;
    var body = rows.slice(headerAt + 1);
    var width = body.reduce(function (w, r) { return Math.max(w, r.length); }, headerAt === -1 ? 0 : rows[headerAt].length);
    var headers = [];
    for (var c = 0; c < width; c++) {
      var given = headerAt === -1 ? '' : clean(rows[headerAt][c]);
      headers.push(given || 'Column ' + (c + 1));
    }
    return {
      headers: headers,
      rows: body,
      hasHeader: headerAt !== -1,
      signature: headerAt === -1 ? 'no-header:' + width : headers.join('|').toLowerCase()
    };
  }

  function column(rows, index) {
    return index < 0 ? [] : rows.map(function (r) { return clean(r[index]); }).filter(Boolean);
  }

  var TYPE_WORD = /^(debit|credit|dr|cr|withdrawal|deposit)$/i;

  /* Best first guess at which column holds what. The user confirms it against a preview. */
  function guessMapping(table) {
    var headers = table.headers, rows = table.rows.slice(0, 200);
    var map = { date: -1, description: -1, amountMode: 'single', amount: -1, debit: -1, credit: -1, type: -1, dateFormat: 'MDY', dateAmbiguous: false, flip: false, decimal: '.', account: '' };
    if (table.hasHeader) {
      map.date = findColumn(headers, HEADER_WORDS.date);
      map.description = findColumn(headers, HEADER_WORDS.description);
      map.amount = findColumn(headers, HEADER_WORDS.amount);
      map.debit = findColumn(headers, HEADER_WORDS.debit);
      map.credit = findColumn(headers, HEADER_WORDS.credit);
      map.type = findColumn(headers, HEADER_WORDS.type);
    }
    function share(index, test) {
      var vals = column(rows, index);
      return vals.length ? vals.filter(test).length / vals.length : 0;
    }
    var isDate = function (v) { return !!(parseDate(v, 'MDY') || parseDate(v, 'DMY')); };
    if (map.date === -1) {
      for (var i = 0; i < headers.length; i++) if (share(i, isDate) > 0.8) { map.date = i; break; }
    }
    if (map.amount === -1 && (map.debit === -1 || map.credit === -1)) {
      for (var j = 0; j < headers.length; j++) {
        if (j !== map.date && share(j, function (v) { return !isDate(v) && toCents(v, detectDecimal([v])) !== null; }) > 0.8) { map.amount = j; break; }
      }
    }
    if (map.description === -1 || map.description === map.date) {
      var best = -1, bestLength = 0;
      headers.forEach(function (_, k) {
        if (k === map.date || k === map.amount || k === map.debit || k === map.credit) return;
        var vals = column(rows, k);
        var length = vals.reduce(function (n, v) { return n + v.length; }, 0) / (rows.length || 1);
        if (length > bestLength) { best = k; bestLength = length; }
      });
      map.description = best;
    }
    if (map.debit !== -1 && map.credit !== -1 && map.debit !== map.credit) map.amountMode = 'split';
    var amountColumns = map.amountMode === 'split' ? [map.debit, map.credit] : [map.amount];
    var amounts = amountColumns.reduce(function (all, c) { return all.concat(column(rows, c)); }, []);
    map.decimal = detectDecimal(amounts);
    if (map.amountMode === 'single') {
      var cents = amounts.map(function (v) { return toCents(v, map.decimal); }).filter(function (v) { return v; });
      var negatives = cents.filter(function (v) { return v < 0; }).length;
      var typed = map.type !== -1 && share(map.type, function (v) { return TYPE_WORD.test(v); }) > 0.8;
      if (negatives === 0 && typed) map.amountMode = 'typed';
      // Most rows in any statement are spending, so mostly positive amounts mean spending is positive.
      else map.flip = cents.length > 0 && negatives < cents.length / 2;
    }
    var dates = detectDateFormat(column(rows, map.date));
    map.dateFormat = dates.format;
    map.dateAmbiguous = dates.ambiguous;
    return map;
  }

  function rowAmount(row, map) {
    if (map.amountMode === 'split') {
      var debit = toCents(row[map.debit], map.decimal), credit = toCents(row[map.credit], map.decimal);
      if (debit === null && credit === null) return null;
      return Math.abs(credit || 0) - Math.abs(debit || 0);
    }
    var amount = toCents(row[map.amount], map.decimal);
    if (amount === null) return null;
    if (map.amountMode === 'typed') {
      return /^(debit|dr|withdrawal)$/i.test(clean(row[map.type])) ? -Math.abs(amount) : Math.abs(amount);
    }
    return map.flip && amount !== 0 ? -amount : amount;
  }

  /* Applies the confirmed mapping. Rows that cannot be read are reported, never guessed at. */
  function mapRows(table, map) {
    var items = [], problems = [];
    table.rows.forEach(function (row, i) {
      var date = parseDate(row[map.date], map.dateFormat);
      var amount = rowAmount(row, map);
      var description = clean(row[map.description]);
      if (!date) problems.push({ row: i + 1, reason: 'no readable date', text: row.map(clean).join(', ') });
      else if (amount === null) problems.push({ row: i + 1, reason: 'no readable amount', text: row.map(clean).join(', ') });
      else if (amount === 0) problems.push({ row: i + 1, reason: 'amount is zero', text: row.map(clean).join(', ') });
      else items.push({ date: date, description: description || 'No description', amount: amount });
    });
    return { items: items, problems: problems };
  }

  function baseKey(item) {
    return item.date + '|' + item.amount + '|' + clean(item.description).toLowerCase();
  }

  /*
   * Marks rows that are already stored. Identical rows inside one file are numbered,
   * so two equal coffees on one day are both kept, and importing the file again adds none.
   */
  function markDuplicates(items, existing) {
    var stored = new Set(existing.map(function (t) { return t.importKey; }).filter(Boolean));
    var seen = new Map();
    return items.map(function (item) {
      var base = baseKey(item);
      var n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      var key = base + '|' + n;
      return Object.assign({}, item, { importKey: key, duplicate: stored.has(key) });
    });
  }

  // ---------- categories ----------

  /* The user's rules come first, newest first. Then the longest built-in hint that fits. */
  function categorize(description, rules, categories) {
    var text = clean(description).toLowerCase();
    var known = categories ? new Set(categories.map(function (c) { return c.name; })) : null;
    for (var i = (rules || []).length - 1; i >= 0; i--) {
      if (rules[i].match && text.indexOf(rules[i].match) !== -1 && (!known || known.has(rules[i].category))) return rules[i].category;
    }
    var best = null, bestLength = 0;
    DEFAULT_RULES.forEach(function (rule) {
      if (known && !known.has(rule[0])) return;
      rule[1].forEach(function (word) {
        if (word.length <= bestLength) return;
        var at = text.indexOf(word);
        if (at === -1) return;
        // Hints must start at a word edge, so "uber" does not match "schuberts".
        if (at > 0 && /[a-z0-9]/.test(text.charAt(at - 1))) return;
        best = rule[0]; bestLength = word.length;
      });
    });
    return best || UNCATEGORIZED;
  }

  /* Suggests the part of a bank description that names the merchant. */
  function merchantText(description) {
    var text = clean(description).toLowerCase()
      .replace(/^(pos|debit card purchase|purchase|card purchase|checkcard|recurring payment|ach debit|ach credit|sq \*|tst\* ?|paypal \*)\s*/g, '')
      .replace(/^(sq \*|tst\* ?|paypal \*)\s*/g, '');
    var cut = text.search(/\s*(#|\*|\d{3,}|\s\d{1,2}\/\d{1,2})/);
    if (cut > 2) text = text.slice(0, cut);
    var words = text.trim().split(' ').slice(0, 3).join(' ').trim();
    return words.length >= 3 ? words : clean(description).toLowerCase();
  }

  function kindOf(categories, name) {
    for (var i = 0; i < categories.length; i++) if (categories[i].name === name) return categories[i].kind;
    return 'expense';
  }

  /*
   * Which total a transaction belongs to. A refund (money in, spending category) lowers spending.
   * Uncategorized money in counts as income until it gets a category.
   */
  function bucketOf(t, kinds) {
    var kind = kinds.get(t.category) || 'expense';
    if (kind === 'expense' && t.amount > 0 && (t.category === UNCATEGORIZED || !kinds.has(t.category))) return 'income';
    return kind;
  }

  function kindMap(categories) {
    return new Map(categories.map(function (c) { return [c.name, c.kind]; }));
  }

  // ---------- totals ----------

  function summarizeMonth(data, month) {
    var kinds = kindMap(data.categories);
    var income = 0, spending = 0, byCategory = new Map();
    data.transactions.forEach(function (t) {
      if (monthOf(t.date) !== month) return;
      var bucket = bucketOf(t, kinds);
      if (bucket === 'income') income += t.amount;
      else if (bucket === 'expense') {
        spending -= t.amount;
        var name = kinds.has(t.category) ? t.category : UNCATEGORIZED;
        byCategory.set(name, (byCategory.get(name) || 0) - t.amount);
      }
    });
    var list = Array.from(byCategory, function (e) { return { name: e[0], amount: e[1] }; })
      .filter(function (c) { return c.amount !== 0; })
      .sort(function (a, b) { return b.amount - a.amount || a.name.localeCompare(b.name); });
    return { month: month, income: income, spending: spending, net: income - spending, savingsRate: income > 0 ? (income - spending) / income : null, byCategory: list };
  }

  function monthlyTotals(data, endMonth, count) {
    var kinds = kindMap(data.categories);
    var months = monthsEnding(endMonth, count);
    var index = new Map(months.map(function (m, i) { return [m, i]; }));
    var out = months.map(function (m) { return { month: m, income: 0, spending: 0, net: 0 }; });
    data.transactions.forEach(function (t) {
      var i = index.get(monthOf(t.date));
      if (i === undefined) return;
      var bucket = bucketOf(t, kinds);
      if (bucket === 'income') out[i].income += t.amount;
      else if (bucket === 'expense') out[i].spending -= t.amount;
    });
    out.forEach(function (m) { m.net = m.income - m.spending; });
    return out;
  }

  /* Average monthly spending over the months before this one that contain any transactions. */
  function averageSpending(data, month, count) {
    var result = new Map(), used = 0;
    monthsEnding(addMonths(month, -1), count).forEach(function (m) {
      if (!data.transactions.some(function (t) { return monthOf(t.date) === m; })) return;
      used++;
      summarizeMonth(data, m).byCategory.forEach(function (c) { result.set(c.name, (result.get(c.name) || 0) + c.amount); });
    });
    result.forEach(function (v, k) { result.set(k, Math.round(v / used)); });
    return result;
  }

  function budgetState(spent, limit) {
    var ratio = limit > 0 ? spent / limit : 0;
    return { ratio: ratio, left: limit - spent, state: ratio > 1 ? 'over' : ratio >= 0.8 ? 'near' : 'ok' };
  }

  function budgetProgress(data, month) {
    var spent = new Map(summarizeMonth(data, month).byCategory.map(function (c) { return [c.name, c.amount]; }));
    return data.categories.filter(function (c) { return c.kind === 'expense' && data.budgets[c.name] > 0; }).map(function (c) {
      var amount = spent.get(c.name) || 0, limit = data.budgets[c.name];
      return Object.assign({ name: c.name, spent: amount, limit: limit }, budgetState(amount, limit));
    });
  }

  function latestBalance(data, accountId, onOrBefore) {
    var best = null;
    data.balances.forEach(function (b) {
      if (b.accountId !== accountId || (onOrBefore && b.date > onOrBefore)) return;
      if (!best || b.date >= best.date) best = b;
    });
    return best;
  }

  /* Month-end net worth. Months before the first recorded balance are left out. */
  function netWorthSeries(data, endMonth, count) {
    if (!data.balances.length) return [];
    var first = data.balances.reduce(function (m, b) { return b.date < m ? b.date : m; }, data.balances[0].date);
    return monthsEnding(endMonth, count).filter(function (m) { return m >= monthOf(first); }).map(function (m) {
      var assets = 0, debts = 0;
      data.accounts.forEach(function (a) {
        var b = latestBalance(data, a.id, m + '-31');
        if (!b) return;
        if (a.kind === 'liability') debts += b.balance; else assets += b.balance;
      });
      return { month: m, assets: assets, debts: debts, net: assets - debts };
    });
  }

  /* What a goal still needs, and how much per month to reach it by its date. */
  function goalPlan(goal, today) {
    var left = Math.max(0, goal.target - goal.saved);
    var ratio = goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 0;
    var perMonth = null, late = false;
    if (left > 0 && goal.targetDate) {
      late = goal.targetDate < today;
      if (!late) perMonth = Math.ceil(left / Math.max(1, monthsBetween(monthOf(today), monthOf(goal.targetDate))));
    }
    return { left: left, ratio: ratio, perMonth: perMonth, late: late };
  }

  // ---------- saving and loading ----------

  function emptyData() {
    return {
      version: DATA_VERSION,
      transactions: [],
      categories: DEFAULT_CATEGORIES.map(function (c) { return { name: c.name, kind: c.kind }; }),
      rules: [],
      budgets: Object.create(null),
      goals: [],
      accounts: [],
      balances: [],
      settings: { currency: 'USD', csvMappings: Object.create(null), lastBackupAt: null }
    };
  }

  function isISODate(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && parseDate(v) === v; }
  function int(v, fallback) { return Number.isSafeInteger(v) ? v : fallback; }
  function text(v, max) { return clean(typeof v === 'string' ? v : '').slice(0, max); }
  function list(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : []; }

  /*
   * Rebuilds saved data field by field. A backup from a newer version is refused.
   * Anything missing or malformed gets a safe default, so a bad record cannot break the page.
   */
  function normalizeData(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.transactions)) throw new Error('This file does not contain dashboard data.');
    if (int(raw.version, 0) > DATA_VERSION) throw new Error('This data was made by a newer version of the dashboard. Reload the page and try again.');
    var data = emptyData();
    var names = new Set();
    var categories = list(raw.categories).map(function (c) {
      return { name: text(c.name, 40), kind: ['expense', 'income', 'transfer'].indexOf(c.kind) === -1 ? 'expense' : c.kind };
    }).filter(function (c) {
      if (!c.name || names.has(c.name)) return false;
      names.add(c.name);
      return true;
    });
    if (categories.length) data.categories = categories;
    if (!data.categories.some(function (c) { return c.name === UNCATEGORIZED; })) data.categories.push({ name: UNCATEGORIZED, kind: 'expense' });
    names = new Set(data.categories.map(function (c) { return c.name; }));

    data.transactions = list(raw.transactions).filter(function (t) { return isISODate(t.date) && Number.isSafeInteger(t.amount); }).map(function (t) {
      return {
        id: text(t.id, 40) || newId(), date: t.date, description: text(t.description, 300) || 'No description', amount: t.amount,
        category: names.has(t.category) ? t.category : UNCATEGORIZED, account: text(t.account, 60), note: text(t.note, 500),
        source: ['csv', 'manual', 'sample'].indexOf(t.source) === -1 ? 'manual' : t.source,
        importKey: typeof t.importKey === 'string' ? t.importKey.slice(0, 400) : null
      };
    });
    data.rules = list(raw.rules).map(function (r) { return { match: text(r.match, 100).toLowerCase(), category: r.category }; })
      .filter(function (r) { return r.match && names.has(r.category); });
    Object.keys(raw.budgets || {}).forEach(function (k) { if (names.has(k) && int(raw.budgets[k], 0) > 0) data.budgets[k] = raw.budgets[k]; });
    data.goals = list(raw.goals).map(function (g) {
      return { id: text(g.id, 40) || newId(), name: text(g.name, 80) || 'Goal', target: Math.max(0, int(g.target, 0)), saved: Math.max(0, int(g.saved, 0)), targetDate: isISODate(g.targetDate) ? g.targetDate : null, sample: g.sample === true };
    });
    data.accounts = list(raw.accounts).map(function (a) {
      return { id: text(a.id, 40) || newId(), name: text(a.name, 80) || 'Account', kind: a.kind === 'liability' ? 'liability' : 'asset', sample: a.sample === true };
    });
    var accountIds = new Set(data.accounts.map(function (a) { return a.id; }));
    data.balances = list(raw.balances).filter(function (b) { return accountIds.has(b.accountId) && isISODate(b.date) && Number.isSafeInteger(b.balance); })
      .map(function (b) { return { accountId: b.accountId, date: b.date, balance: b.balance }; });
    var settings = raw.settings || {};
    data.settings.currency = /^[A-Z]{3}$/.test(settings.currency) ? settings.currency : 'USD';
    data.settings.lastBackupAt = isISODate(settings.lastBackupAt) ? settings.lastBackupAt : null;
    Object.keys(settings.csvMappings || {}).slice(0, 50).forEach(function (k) {
      var m = settings.csvMappings[k];
      if (m && typeof m === 'object') data.settings.csvMappings[k] = m;
    });
    return data;
  }

  /* Text cells that start like a formula get a leading quote, so a spreadsheet will not run them. */
  function csvCell(value) {
    var s = String(value);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function centsToPlain(cents) {
    var abs = Math.abs(cents);
    return (cents < 0 ? '-' : '') + Math.floor(abs / 100) + '.' + pad2(abs % 100);
  }

  function transactionsToCSV(transactions) {
    var rows = [['Date', 'Description', 'Amount', 'Category', 'Account', 'Note']];
    transactions.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }).forEach(function (t) {
      rows.push([t.date, t.description, centsToPlain(t.amount), t.category, t.account, t.note]);
    });
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
  }

  return {
    UNCATEGORIZED: UNCATEGORIZED, DATA_VERSION: DATA_VERSION, DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    newId: newId, clean: clean, toCents: toCents, detectDecimal: detectDecimal, parseDate: parseDate, detectDateFormat: detectDateFormat,
    todayISO: todayISO, monthOf: monthOf, addMonths: addMonths, monthsEnding: monthsEnding, monthsBetween: monthsBetween, daysBetween: daysBetween,
    splitTable: splitTable, guessMapping: guessMapping, mapRows: mapRows, markDuplicates: markDuplicates,
    categorize: categorize, merchantText: merchantText, kindOf: kindOf, kindMap: kindMap, bucketOf: bucketOf,
    summarizeMonth: summarizeMonth, monthlyTotals: monthlyTotals, averageSpending: averageSpending,
    budgetState: budgetState, budgetProgress: budgetProgress, latestBalance: latestBalance, netWorthSeries: netWorthSeries, goalPlan: goalPlan,
    emptyData: emptyData, normalizeData: normalizeData, transactionsToCSV: transactionsToCSV, centsToPlain: centsToPlain
  };
});
