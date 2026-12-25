/* The frame around every screen: tabs, the chosen month, notices, and redrawing. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core, Store = BD.Store, UI = BD.UI, h = UI.h;
  var TABS = [
    { id: 'dashboard', label: 'Dashboard', view: 'Dashboard' },
    { id: 'transactions', label: 'Transactions', view: 'Transactions' },
    { id: 'budgets', label: 'Budgets', view: 'Budgets' },
    { id: 'goals', label: 'Goals', view: 'Goals' },
    { id: 'settings', label: 'Settings', view: 'Settings' }
  ];
  var BACKUP_DAYS = 30;
  var tab = 'dashboard', month = null, main = null, tabs = null, later = [], reminderHidden = false, saveFailed = false;

  function notices(data) {
    var out = [];
    if (saveFailed) out.push(h('div', { class: 'notice failed', role: 'alert' }, UI.icon('alert'), h('p', null, 'Your last change is not saved, because the browser\'s storage is full or blocked. Export a backup before you close this page.'), UI.button('Export backup', BD.Settings.exportBackup)));
    if (BD.Sample.isLoaded(data)) {
      out.push(h('div', { class: 'notice' }, h('p', null, 'You are looking at made-up sample data.'), UI.button('Remove sample data', function () { Store.change(BD.Sample.removeFrom); render(); UI.toast('Sample data removed.'); })));
    } else if (!reminderHidden && tab !== 'settings' && data.transactions.length) {
      var last = data.settings.lastBackupAt, days = last ? Core.daysBetween(last, Core.todayISO()) : null;
      if (days === null || days > BACKUP_DAYS) out.push(h('div', { class: 'notice' }, h('p', null, last ? 'Your last backup was ' + days + ' days ago.' : 'Your data exists only in this browser. Make a backup so you can get it back.'),
        UI.button('Export backup', BD.Settings.exportBackup), UI.button('Not now', function () { reminderHidden = true; render(); }, { look: 'quiet' })));
    }
    return out;
  }

  function render() {
    if (!Store.data || !main) return;
    var focused = document.activeElement && document.activeElement.getAttribute('data-focus');
    var data = Store.data;
    BD.Charts.clear();
    later = [];
    var view = BD[TABS.find(function (t) { return t.id === tab; }).view];
    var content = view.render(data, month).filter(Boolean);
    main.replaceChildren.apply(main, notices(data).concat(content));
    tabs.querySelectorAll('button').forEach(function (b) {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    later.forEach(function (run) { run(); });
    if (focused) {
      var again = Array.from(main.querySelectorAll('[data-focus]')).find(function (n) { return n.getAttribute('data-focus') === focused; });
      if (again) again.focus({ preventScroll: true });
    }
  }

  /* Opens a tab, or redraws the current one when id is null. */
  function show(id, options) {
    var o = options || {}, moved = id && id !== tab;
    if (id) tab = id;
    if (o.month) month = o.month;
    if (o.filter) BD.Transactions.setFilter(o.filter);
    render();
    if (moved && main) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }

  function start() {
    var root = document.getElementById('root');
    month = latestMonth();
    tab = 'dashboard'; reminderHidden = false; saveFailed = false;
    tabs = h('nav', { class: 'tabs', 'aria-label': 'Main' }, TABS.map(function (t) {
      return h('button', { type: 'button', 'data-tab': t.id, on: { click: function () { if (t.id === 'transactions') BD.Transactions.setFilter({ month: hasMonth() ? month : null }); show(t.id); } } }, UI.icon(t.id), t.label);
    }));
    main = h('main', { class: 'main', tabindex: '-1' });
    root.replaceChildren(h('div', { class: 'app' },
      h('div', { class: 'side' }, h('div', { class: 'brand' }, h('img', { src: 'icons/icon.svg', alt: '' }), 'Budget'), tabs, h('button', { type: 'button', class: 'lock', on: { click: BD.Lock.lockNow } }, UI.icon('lock'), 'Lock')),
      main));
    render();
    main.focus({ preventScroll: true });
  }

  /* This month, or the last month with transactions when this one is still empty. */
  function latestMonth() {
    var now = Core.monthOf(Core.todayISO()), last = '';
    Store.data.transactions.forEach(function (t) { var m = Core.monthOf(t.date); if (m <= now && m > last) last = m; });
    return last || now;
  }

  function hasMonth() { return Store.data.transactions.some(function (t) { return Core.monthOf(t.date) === month; }); }

  function stop() { BD.Charts.clear(); later = []; main = null; tabs = null; }

  Store.onSaveFailed = function () { saveFailed = true; render(); };
  Store.onOutsideChange = function (ok) {
    if (ok) { if (!document.querySelector('dialog[open]')) render(); } else BD.Lock.lockNow();
  };
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);

  BD.App = { start: start, stop: stop, show: show, render: render, afterRender: function (run) { later.push(run); } };
  BD.Lock.show();
})();
