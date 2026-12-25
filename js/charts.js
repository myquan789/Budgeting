/* The two canvas charts. Income is always blue and spending always orange, here and everywhere else. */
(function () {
  'use strict';
  var BD = window.BD = window.BD || {};
  var UI = BD.UI;
  var live = [];

  function color(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function still() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  /* A pale band behind the month shown on the page. */
  var selectedBand = {
    id: 'selectedBand',
    beforeDatasetsDraw: function (chart, args, options) {
      if (options.index === undefined || options.index < 0) return;
      var x = chart.scales.x, area = chart.chartArea, width = x.width / chart.data.labels.length;
      chart.ctx.save();
      chart.ctx.fillStyle = options.color;
      chart.ctx.fillRect(x.getPixelForValue(options.index) - width / 2, area.top, width, area.height);
      chart.ctx.restore();
    }
  };

  /* A thin vertical line that follows the pointer from month to month. */
  var crosshair = {
    id: 'crosshair',
    afterDatasetsDraw: function (chart, args, options) {
      var active = chart.tooltip && chart.tooltip.getActiveElements();
      if (!options.color || !active || !active.length) return;
      var x = active[0].element.x, area = chart.chartArea;
      chart.ctx.save();
      chart.ctx.strokeStyle = options.color;
      chart.ctx.lineWidth = 1;
      chart.ctx.beginPath(); chart.ctx.moveTo(x, area.top); chart.ctx.lineTo(x, area.bottom); chart.ctx.stroke();
      chart.ctx.restore();
    }
  };

  function baseOptions(rows) {
    var ink = color('--ink'), ink2 = color('--ink-2');
    return {
      responsive: true, maintainAspectRatio: false,
      animation: still() ? false : { duration: 250 },
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { display: false }, border: { color: color('--axis') }, ticks: { color: ink2, maxRotation: 0, autoSkipPadding: 8 } },
        y: {
          border: { display: false }, grid: { color: color('--grid') },
          ticks: { color: ink2, maxTicksLimit: 6, callback: function (v) { return UI.axisMoney(v, Math.max(Math.abs(this.max), Math.abs(this.min))); } }
        }
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: color('--surface'), borderColor: color('--line-strong'), borderWidth: 1, padding: 10, cornerRadius: 6,
          titleColor: ink2, titleFont: { weight: 'normal' }, bodyColor: ink, bodyFont: { weight: '600' }, footerColor: ink, footerFont: { weight: '600' },
          usePointStyle: true, boxHeight: 8,
          callbacks: { title: function (items) { return UI.monthName(rows[items[0].dataIndex].month); } }
        }
      }
    };
  }

  function start(canvas, config) {
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.font.size = 12;
    var chart = new Chart(canvas, config);
    live.push(chart);
    return chart;
  }

  /* Money in and money out for each month. Clicking a month shows it on the page. */
  function monthly(canvas, rows, selected, onPick) {
    var options = baseOptions(rows);
    options.scales.y.beginAtZero = true;
    options.plugins.selectedBand = { index: rows.findIndex(function (r) { return r.month === selected; }), color: color('--band') };
    options.plugins.tooltip.callbacks.label = function (item) { return ' ' + UI.money(item.raw) + '  ' + item.dataset.label; };
    options.plugins.tooltip.callbacks.footer = function (items) { return UI.money(rows[items[0].dataIndex].net) + '  Left over'; };
    // Waits until the chart has finished with the click, because showing a month redraws the page.
    options.onClick = function (event, items) { if (items.length) setTimeout(function () { onPick(rows[items[0].index].month); }, 0); };
    options.onHover = function (event, items) { event.native.target.style.cursor = items.length ? 'pointer' : 'default'; };
    function bars(label, field, name) {
      return {
        label: label, data: rows.map(function (r) { return r[field]; }), backgroundColor: color(name), hoverBackgroundColor: color(name),
        borderRadius: 4, borderSkipped: 'start', maxBarThickness: 24, categoryPercentage: 0.72, barPercentage: 0.9, pointStyle: 'line', borderColor: color(name), borderWidth: 0
      };
    }
    return start(canvas, {
      type: 'bar', plugins: [selectedBand],
      data: { labels: rows.map(function (r) { return UI.monthShort(r.month); }), datasets: [bars('Income', 'income', '--income'), bars('Spending', 'spending', '--spending')] },
      options: options
    });
  }

  function netWorth(canvas, rows) {
    var options = baseOptions(rows), line = color('--accent-mark');
    options.layout = { padding: { right: 8, top: 8 } };
    options.plugins.crosshair = { color: color('--axis') };
    options.plugins.tooltip.callbacks.label = function (item) { return ' ' + UI.money(item.raw) + '  Net worth'; };
    options.plugins.tooltip.callbacks.footer = function (items) {
      var r = rows[items[0].dataIndex];
      return UI.money(r.assets) + '  Owned\n' + UI.money(r.debts) + '  Owed';
    };
    return start(canvas, {
      type: 'line', plugins: [crosshair],
      data: { labels: rows.map(function (r) { return UI.monthShort(r.month); }), datasets: [{
        label: 'Net worth', data: rows.map(function (r) { return r.net; }), borderColor: line, borderWidth: 2, borderJoinStyle: 'round', borderCapStyle: 'round',
        backgroundColor: color('--accent-wash'), fill: 'origin', pointStyle: 'circle', pointBackgroundColor: line, pointBorderColor: color('--surface'), pointBorderWidth: 2,
        pointRadius: rows.map(function (r, i) { return i === rows.length - 1 ? 5 : 0; }), pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBackgroundColor: line, pointHoverBorderColor: color('--surface'), pointHitRadius: 24
      }] },
      options: options
    });
  }

  /* A chart, its text description and the same numbers as a table. */
  function figure(options) {
    var canvas = UI.h('canvas', { role: 'img', 'aria-label': options.summary });
    var details = UI.h('details', { class: 'as-table' }, UI.h('summary', null, 'Show as a table'), options.table);
    return { canvas: canvas, node: UI.h('figure', { class: 'chart' }, options.legend || null, UI.h('div', { class: 'chart-box' }, canvas), details) };
  }

  BD.Charts = {
    monthly: monthly, netWorth: netWorth, figure: figure,
    clear: function () { live.forEach(function (c) { c.destroy(); }); live = []; }
  };
})();
