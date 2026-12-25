/*
 * Shared building blocks: elements, money and date text, dialogs, forms, messages.
 * All text goes in through textContent, so a bank description can never run as code.
 */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var Core = BD.Core;
  var SVG = 'http://www.w3.org/2000/svg';
  var counter = 0;

  // ---------- elements ----------

  function append(node, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(function (c) { append(node, c); });
    else node.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }

  function h(tag, attrs) {
    var node = document.createElement(tag), value;
    Object.keys(attrs || {}).forEach(function (name) {
      var v = attrs[name];
      if (v === null || v === undefined || v === false) return;
      if (name === 'class') node.className = v;
      else if (name === 'on') Object.keys(v).forEach(function (e) { node.addEventListener(e, v[e]); });
      else if (name === 'css') Object.keys(v).forEach(function (p) { node.style.setProperty(p, v[p]); });
      else if (name === 'value') value = v;
      else node.setAttribute(name, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) append(node, arguments[i]);
    if (value !== undefined) node.value = value;
    return node;
  }

  var ICONS = {
    dashboard: 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z',
    transactions: 'M4 6h16M4 12h16M4 18h10',
    budgets: 'M4 8h16M4 8v8M20 8v8M4 16h16M12 8v8',
    goals: 'M6 21V4M6 5h12l-3 4 3 4H6',
    settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    prev: 'M14.5 5.5 8 12l6.5 6.5',
    next: 'M9.5 5.5 16 12l-6.5 6.5',
    alert: 'M12 4 3 20h18zM12 10v4.5M12 17.2v.3',
    over: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 8v5M12 15.8v.3',
    check: 'M5 12.5 10 17.5 19.5 7'
  };

  function icon(name) {
    var svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.appendChild(path);
    return svg;
  }

  function button(label, onClick, options) {
    var o = options || {};
    return h('button', { type: o.type || 'button', class: 'button ' + (o.look || 'plain'), 'aria-label': o.aria, 'data-focus': o.focus, on: onClick ? { click: onClick } : null }, o.icon ? icon(o.icon) : null, label);
  }

  // ---------- money and dates ----------

  var formats = new Map();
  function formatter(name, options) {
    var id = name + (options.currency || '');
    if (!formats.has(id)) formats.set(id, name === 'number' || name === 'compact' || name === 'whole' ? new Intl.NumberFormat(undefined, options) : new Intl.DateTimeFormat(undefined, options));
    return formats.get(id);
  }
  function currency() { return BD.Store.data ? BD.Store.data.settings.currency : 'USD'; }

  function money(cents) { return formatter('number', { style: 'currency', currency: currency() }).format((cents || 0) / 100); }

  /* Money in gets a plus sign, so direction never depends on color. */
  function signed(cents) { return (cents > 0 ? '+' : '') + money(cents); }

  /* Axis labels: whole numbers, shortened from ten thousand up. */
  function axisMoney(cents, largest) {
    return largest >= 1000000
      ? formatter('compact', { style: 'currency', currency: currency(), notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100)
      : formatter('whole', { style: 'currency', currency: currency(), maximumFractionDigits: 0 }).format(cents / 100);
  }

  function utc(iso) { return new Date(iso + 'T00:00:00Z'); }
  function monthName(month) { return formatter('month', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(utc(month + '-01')); }
  function monthShort(month) { return formatter('monthShort', { month: 'short', timeZone: 'UTC' }).format(utc(month + '-01')); }
  function monthOnly(month) { return formatter('monthOnly', { month: 'long', timeZone: 'UTC' }).format(utc(month + '-01')); }
  function dateLong(iso) { return formatter('dateLong', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(utc(iso)); }
  function dayName(iso) { return formatter('day', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(utc(iso)); }
  function percent(ratio) { return Math.round(ratio * 100) + '%'; }
  function plural(n, one, many) { return n.toLocaleString() + ' ' + (n === 1 ? one : many || one + 's'); }

  // ---------- small pieces ----------

  /* state: ok, near or over. The words beside the bar carry the state as well as its color. */
  function meter(ratio, state, label) {
    var shown = Math.max(0, Math.min(1, ratio));
    return h('div', { class: 'meter ' + (state || 'ok'), role: 'img', 'aria-label': label },
      h('span', { css: { width: (shown * 100).toFixed(1) + '%' } }));
  }

  function panel(title, actions) {
    var body = h('div', { class: 'panel-body' });
    for (var i = 2; i < arguments.length; i++) append(body, arguments[i]);
    return h('section', { class: 'panel' }, h('header', null, h('h2', null, title), actions ? h('div', { class: 'actions' }, actions) : null), body);
  }

  function empty(message, action) {
    return h('div', { class: 'empty' }, h('p', null, message), action);
  }

  function table(caption, headings, rows) {
    return h('div', { class: 'table-scroll', tabindex: '0', role: 'region', 'aria-label': caption },
      h('table', null, h('caption', { class: 'visually-hidden' }, caption),
        h('thead', null, h('tr', null, headings.map(function (t, i) { return h('th', { scope: 'col', class: i ? 'number' : null }, t); }))),
        h('tbody', null, rows.map(function (r) {
          return h('tr', null, r.map(function (c, i) { return h(i ? 'td' : 'th', { scope: i ? null : 'row', class: i ? 'number' : null }, c); }));
        }))));
  }

  function monthSwitcher(month, onPick) {
    var now = Core.monthOf(Core.todayISO());
    return h('div', { class: 'month-switcher' },
      h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Previous month', 'data-focus': 'month-prev', on: { click: function () { onPick(Core.addMonths(month, -1)); } } }, icon('prev')),
      h('h1', { 'aria-live': 'polite' }, monthName(month)),
      h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Next month', 'data-focus': 'month-next', on: { click: function () { onPick(Core.addMonths(month, 1)); } } }, icon('next')),
      month !== now ? button('This month', function () { onPick(now); }, { look: 'quiet' }) : null);
  }

  // ---------- messages ----------

  function toast(message, action) {
    var holder = document.getElementById('toasts');
    var note = h('div', { class: 'toast' }, h('p', null, message));
    var timer = setTimeout(remove, action ? 12000 : 5000);
    function remove() { clearTimeout(timer); note.remove(); }
    if (action) note.appendChild(button(action.label, function () { remove(); action.run(); }, { look: 'on-dark' }));
    note.appendChild(button('Dismiss', remove, { look: 'on-dark' }));
    // Reading or tabbing into a message keeps it on screen.
    ['pointerenter', 'focusin'].forEach(function (e) { note.addEventListener(e, function () { clearTimeout(timer); }); });
    holder.replaceChildren(note);
  }

  // ---------- dialogs ----------

  function openDialog(title, content, options) {
    var o = options || {}, id = 'dialog-' + (++counter);
    var dialog = h('dialog', { 'aria-labelledby': id, class: o.wide ? 'wide' : null }, h('h2', { id: id }, title), content);
    dialog.addEventListener('close', function () { dialog.remove(); if (o.onClose) o.onClose(); });
    dialog.addEventListener('cancel', function (event) { if (dialog.dataset.busy) event.preventDefault(); });
    document.body.appendChild(dialog);
    dialog.showModal();
    return dialog;
  }

  function closeDialogs() {
    document.querySelectorAll('dialog').forEach(function (d) { if (d.open) d.close(); d.remove(); });
  }

  /* An error that belongs to one field of a form. */
  function FieldError(field, message) { var e = new Error(message); e.field = field; return e; }

  function readMoney(text) { return Core.toCents(text, Core.detectDecimal([text])); }

  /*
   * One form, used by every dialog and by the lock screens.
   * fields: { name, label, type, value, options, hint, optional, min, autocomplete, accept }
   * types: text, money, date, select, choice, password, file, check, note
   */
  function form(config) {
    var parts = {}, uid = 'form-' + (++counter);
    var problem = h('p', { class: 'form-problem', role: 'alert', hidden: true });
    var submit = h('button', { type: 'submit', class: 'button ' + (config.danger ? 'danger' : 'primary') }, config.submit);

    function build(f) {
      if (f.type === 'note') return h('p', { class: 'hint' }, f.label);
      var id = uid + '-' + f.name, control;
      var error = h('p', { class: 'field-error', id: id + '-error', hidden: true });
      var describedBy = [f.hint ? id + '-hint' : '', id + '-error'].filter(Boolean).join(' ');
      if (f.type === 'choice') {
        control = h('div', { class: 'choice' }, f.options.map(function (o, i) {
          return h('label', null, h('input', { type: 'radio', name: id, value: o.value, checked: (f.value === undefined ? i === 0 : o.value === f.value), on: { change: function () { if (f.onChange) f.onChange(o.value); } } }), h('span', null, o.label));
        }));
        parts[f.name] = { field: f, error: error, focus: function () { control.querySelector('input').focus(); }, read: function () { return control.querySelector('input:checked').value; } };
        return h('fieldset', { class: 'field' }, h('legend', null, f.label), control, error);
      }
      if (f.type === 'check') {
        control = h('input', { type: 'checkbox', id: id, checked: f.value });
        parts[f.name] = { field: f, error: error, node: control, focus: function () { control.focus(); }, read: function () { return control.checked; } };
        return h('div', { class: 'field check' }, h('label', { for: id }, control, h('span', null, f.label)), error);
      }
      if (f.type === 'select') {
        control = h('select', { id: id, value: f.value, 'aria-describedby': describedBy, on: { change: function () { if (f.onChange) f.onChange(control.value); } } },
          f.options.map(function (o) { return h('option', { value: o.value === undefined ? o : o.value }, o.label === undefined ? o : o.label); }));
      } else {
        control = h('input', {
          id: id, value: f.value, 'aria-describedby': describedBy, accept: f.accept, list: f.suggestions ? id + '-list' : null,
          type: f.type === 'money' ? 'text' : f.type || 'text', inputmode: f.type === 'money' ? 'decimal' : null,
          autocomplete: f.autocomplete || 'off', maxlength: f.type === 'text' || !f.type ? f.max || 200 : null,
          autocapitalize: f.type === 'password' ? 'none' : null, spellcheck: f.type === 'password' ? 'false' : null,
          on: { change: function () { if (f.onChange) f.onChange(f.type === 'file' ? control.files[0] : control.value); } }
        });
      }
      parts[f.name] = {
        field: f, error: error, node: control, focus: function () { control.focus(); },
        read: function () {
          if (f.type === 'file') { if (!control.files[0]) throw FieldError(f.name, 'Choose a file.'); return control.files[0]; }
          if (f.type === 'password') { if (!control.value) throw FieldError(f.name, 'Fill this in.'); return control.value; }
          var v = Core.clean(control.value);
          if (f.type === 'select') return control.value;
          if (!v) { if (f.optional) return f.type === 'money' || f.type === 'date' ? null : ''; throw FieldError(f.name, 'Fill this in.'); }
          if (f.type === 'money') {
            var cents = readMoney(v);
            if (cents === null) throw FieldError(f.name, 'Enter an amount, such as 12.50.');
            if (f.min !== undefined && cents < f.min) throw FieldError(f.name, f.min > 0 ? 'Enter an amount above zero.' : 'Enter zero or more.');
            return cents;
          }
          if (f.type === 'date' && !Core.parseDate(v)) throw FieldError(f.name, 'Enter a full date.');
          return v;
        }
      };
      return h('div', { class: 'field' }, h('label', { for: id }, f.label, f.optional ? h('span', { class: 'optional' }, ' (optional)') : null), control,
        f.suggestions ? h('datalist', { id: id + '-list' }, f.suggestions.map(function (s) { return h('option', { value: s }); })) : null,
        f.hint ? h('p', { class: 'hint', id: id + '-hint' }, f.hint) : null, error);
    }

    function show(name, message) {
      var p = parts[name];
      p.error.textContent = message; p.error.hidden = !message;
      if (p.node) p.node.toggleAttribute('aria-invalid', !!message);
      if (p.node && message) p.node.setAttribute('aria-invalid', 'true');
    }
    function general(message) { problem.textContent = message || ''; problem.hidden = !message; }

    var fields = config.fields.map(build);
    var passwords = config.fields.filter(function (f) { return f.type === 'password'; });
    if (passwords.length) {
      fields.push(h('div', { class: 'field check' }, h('label', null, h('input', { type: 'checkbox', on: { change: function (event) {
        passwords.forEach(function (f) { parts[f.name].node.type = event.target.checked ? 'text' : 'password'; });
      } } }), h('span', null, passwords[0].showLabel || 'Show what I type'))));
    }

    var node = h('form', { novalidate: true, on: { submit: async function (event) {
      event.preventDefault();
      if (submit.disabled) return;
      general('');
      var values = {}, first = null;
      config.fields.forEach(function (f) {
        if (f.type === 'note') return;
        show(f.name, '');
        try { values[f.name] = parts[f.name].read(); } catch (e) { show(f.name, e.message); first = first || f.name; }
      });
      if (first) { parts[first].focus(); return; }
      var host = node.closest('dialog');
      submit.disabled = true;
      if (host) host.dataset.busy = '1';
      submit.textContent = config.busy || config.submit;
      try {
        await config.onSubmit(values);
      } catch (e) {
        if (e.field && parts[e.field]) { show(e.field, e.message); parts[e.field].focus(); if (parts[e.field].field.type === 'password') parts[e.field].node.select(); }
        else general(e.message || 'Something went wrong. Try again.');
      } finally {
        submit.disabled = false;
        submit.textContent = config.submit;
        if (host) delete host.dataset.busy;
      }
    } } }, config.intro ? h('div', { class: 'intro' }, [].concat(config.intro).map(function (t) { return t instanceof Node ? t : h('p', null, t); })) : null,
      fields, problem, h('div', { class: 'buttons' }, submit, config.buttons));

    return { node: node, set: function (name, value) { parts[name].node.value = value; }, showError: show, setSubmit: function (label, disabled) { config.submit = label; submit.textContent = label; submit.disabled = !!disabled; } };
  }

  function formDialog(config) {
    var dialog;
    var made = form(Object.assign({}, config, {
      buttons: [button('Cancel', function () { dialog.close(); }), config.extra],
      onSubmit: async function (values) { await config.onSubmit(values); dialog.close(); }
    }));
    dialog = openDialog(config.title, made.node, config);
    return { close: function () { dialog.close(); }, form: made };
  }

  /* typed: a word the person must type before a destructive action runs. */
  function confirmDialog(config) {
    formDialog({
      title: config.title, intro: config.body, submit: config.action, busy: config.busy, danger: true,
      fields: config.typed ? [{ name: 'word', label: 'Type ' + config.typed + ' to confirm' }] : [],
      onSubmit: async function (values) {
        if (config.typed && values.word.toLowerCase() !== config.typed.toLowerCase()) throw FieldError('word', 'Type ' + config.typed + ' exactly.');
        await config.run();
      }
    });
  }

  /* Hands a file to the person. A page opened from an iPhone home screen has to use the share sheet. */
  async function saveFile(name, type, content) {
    var file = new File([content], name, { type: type });
    if (navigator.standalone === true && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
    var url = URL.createObjectURL(file);
    var link = h('a', { href: url, download: name });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    return true;
  }

  BD.UI = {
    h: h, icon: icon, button: button, money: money, signed: signed, axisMoney: axisMoney,
    monthName: monthName, monthShort: monthShort, monthOnly: monthOnly, dateLong: dateLong, dayName: dayName, percent: percent, plural: plural,
    meter: meter, panel: panel, empty: empty, table: table, monthSwitcher: monthSwitcher,
    toast: toast, openDialog: openDialog, closeDialogs: closeDialogs, form: form, formDialog: formDialog, confirmDialog: confirmDialog,
    FieldError: FieldError, readMoney: readMoney, saveFile: saveFile
  };
})();
