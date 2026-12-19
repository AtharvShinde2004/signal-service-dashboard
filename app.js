import { summarize, series, detect } from './metrics.js';
import { metrics, chart, spark, format, number, dateLabel, percent, money } from './charts.js';

const $ = (selector) => document.querySelector(selector);
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="icons.svg#${name}"/></svg>`;
const latency = (n) => (n == null ? '—' : number(Math.round(n)) + ' ms');
const symbols = {
  search: 'search',
  'auth-api': 'shield-check',
  'payments-api': 'credit-card',
  ledger: 'book-open',
  notifications: 'bell',
  reports: 'file-chart-column',
  'media-resize': 'image',
  'web-gateway': 'globe',
};
const titles = { overview: 'Service overview', records: 'Daily records', quality: 'Data quality' };
const state = { metric: 'rate', page: 0, view: 'overview' };
let data,
  dates,
  rows,
  daily,
  visible,
  points,
  cursor = 0;

function rangeLabel(start, end) {
  if (start === end) return dateLabel(start, true);
  if (start.slice(0, 7) === end.slice(0, 7))
    return dateLabel(start) + ' – ' + Number(end.slice(-2)) + ', ' + end.slice(0, 4);
  return dateLabel(start, true) + ' – ' + dateLabel(end, true);
}

function render() {
  dates = data.dates.filter((d) => d >= state.start && d <= state.end);
  rows = data.rows.filter((r) => dates.includes(r.date) && (!state.service || r.service === state.service));
  daily = series(rows, dates);
  $('#range span').textContent = rangeLabel(state.start, state.end);
  $('#service').value = state.service;
  $('#overview').hidden = state.view !== 'overview';
  $('#quality').hidden = state.view !== 'quality';
  $('#filters').hidden = $('#details').hidden = state.view === 'quality';
  $('h1').textContent = titles[state.view];
  document.title = titles[state.view] + ' · Signal';
  document.querySelectorAll('nav a').forEach((link) => {
    if (link.hash === '#' + state.view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (state.view === 'quality') {
    $('#export').disabled = false;
    return;
  }
  if (state.view === 'overview') {
    renderMetrics();
    renderChart();
    renderInsight();
  }
  renderTable();
}

function renderMetrics() {
  const summary = summarize(rows);
  const covered = daily.filter((d) => d.requests != null).length;
  const notes = {
    requests: covered ? number(Math.round(summary.requests / covered)) + ' per day' : 'No traffic data',
    rate: covered ? number(summary.errors) + ' failed requests' : 'No traffic data',
    cost:
      summary.cost == null
        ? 'No cost data'
        : rows.some((r) => r.cost_usd == null)
          ? 'Excludes 1 unverified cost'
          : 'USD across selected dates',
  };
  $('#metrics').innerHTML = Object.entries(metrics)
    .map(
      ([key, m]) =>
        `<article class="panel" style="--accent:${m.color}">
      <h2><span class="metric-icon">${icon(m.icon)}</span>${m.title}</h2>
      <strong>${format[key](summary[key])}</strong>
      <small>${notes[key]}</small>
      ${spark(
        daily.map((d) => d[key]),
        m.color,
        'mini-' + key,
      )}
    </article>`,
    )
    .join('');
}

function renderChart() {
  hideTip();
  const el = $('#chart');
  if (!el.clientWidth) return;
  for (const button of document.querySelectorAll('#switch button')) {
    button.setAttribute('aria-pressed', button.dataset.metric === state.metric);
  }
  const plot = chart(daily, state.metric, el.clientWidth, el.clientHeight);
  points = plot.points;
  cursor = dates.length - 1;
  $('#plot').innerHTML = daily.every((d) => d[state.metric] == null)
    ? '<p class="empty">No measurements for this selection.</p>'
    : plot.html;
}

function hideTip() {
  $('#tip').hidden = $('#cursor').hidden = true;
}

function showTip(i) {
  cursor = i;
  const day = daily[i],
    tip = $('#tip');
  const incomplete =
    rows.filter((r) => r.date === day.date).length < (state.service ? 1 : data.services.length);
  const partialCost =
    state.metric === 'cost' && rows.some((r) => r.date === day.date && r.cost_usd == null);
  const value = day[state.metric];
  tip.innerHTML = `${dateLabel(day.date, true)}<b>${value == null ? 'No data' : format[state.metric](value)}</b>
    ${value != null && (incomplete || partialCost) ? 'Partial coverage' : ''}`;
  tip.hidden = $('#cursor').hidden = false;
  const { x, y } = points[i];
  $('#cursor').style.left = x + 'px';
  tip.style.left =
    (x + tip.offsetWidth + 12 < $('#chart').clientWidth ? x + 10 : Math.max(0, x - tip.offsetWidth - 10)) +
    'px';
  tip.style.top = Math.max(0, y - tip.offsetHeight - 5) + 'px';
}

function renderInsight() {
  const { days, checked, alert } = detect(rows, dates);
  const panel = $('#insight');
  panel.classList.toggle('alert', Boolean(alert));
  if (!alert) {
    const reason =
      days < 3
        ? 'Select at least six days to compare two periods.'
        : !checked
          ? 'The comparison needs complete traffic data for both periods.'
          : 'No service with complete data crossed both thresholds in the latest ' +
            days +
            ' days compared with the previous ' +
            days +
            '.';
    panel.innerHTML = `<div class="flag">${icon(checked ? 'circle-check' : 'info')} Trend check</div>
      <h2>${checked ? 'No error spike detected' : 'Not enough history'}</h2>
      <p>${reason}</p><a class="text-link" href="#quality">How alerts work ${icon('arrow-right')}</a>`;
    return;
  }
  const { service, from, to } = alert;
  const name = service[0].toUpperCase() + service.slice(1);
  const allErrors = summarize(data.rows.filter((r) => dates.slice(-days).includes(r.date))).errors;
  const share = Math.round((to.errors / allErrors) * 100);
  panel.innerHTML = `<div class="flag">${icon('triangle-alert')} Needs attention</div>
    <h2>${name} errors are rising</h2>
    <p>${name} logged ${number(to.errors)} failures in ${days} days, <b>${share}% of all service errors</b> in that period.</p>
    <div class="comparison">
      <small></small><small>Prior ${days}d</small><small></small><small>Last ${days}d</small>
      <span>Error rate</span><b>${percent(from.rate)}</b>${icon('arrow-right')}<strong>${percent(to.rate)}</strong>
      <span>Avg daily p95</span><b>${latency(from.latency)}</b>${icon('arrow-right')}<strong>${latency(to.latency)}</strong>
    </div>
    <button class="dark" id="inspect">Inspect ${service} ${icon('arrow-right')}</button>`;
  $('#inspect').onclick = () => {
    state.service = service;
    state.metric = 'rate';
    resetSearch();
    location.hash = 'records';
  };
}

function renderQuality() {
  $('#issue-count').textContent = data.issues.length;
  $('#quality').innerHTML = `<section class="panel">
    <h2>Source review</h2>
    <p>${data.sourceCount} source rows · ${data.rows.length} included · ${data.services.length} services · ${rangeLabel(data.dates[0], data.dates.at(-1))}</p>
    ${data.issues
      .map(
        (issue) => `<article><div>${dateLabel(issue.date)} · ${issue.service}</div>
      <div><b>${issue.kind}</b><p>${issue.note}</p></div></article>`,
      )
      .join('')}
    </section>
    <section class="panel"><h2>How to read the numbers</h2>
    <p><b>Error rate</b> divides total errors by total requests. Recorded cost adds known nonnegative amounts in USD. A dash means the measurement is unavailable.</p>
    <p><b>Avg daily p95</b> averages available daily 95th percentile latencies for a service. An overall percentile would require individual timings or histograms.</p>
    <p><b>Needs attention</b> flags a service when its error rate increases by at least 0.5 percentage points and 50% relative to the prior period. The comparison uses the last two equal windows within the filter, up to seven days each and at least three. Services missing days are skipped. The service with the most estimated extra errors appears first.</p>
    </section>`;
}

const columns = {
  date: 'Date',
  service: 'Service',
  region: 'Region',
  requests: 'Requests',
  errors: 'Errors',
  rate: 'Error rate',
  latency: 'Avg daily p95',
  cost: 'Cost (USD)',
};

function renderTable() {
  const overview = state.view === 'overview';
  const query = $('#find').value.trim().toLowerCase();
  visible = rows.filter((r) => r.service.includes(query));
  $('#export').disabled = !visible.length;
  const items = overview
    ? data.services
        .filter((s) => (!state.service || state.service === s) && s.includes(query))
        .map((service) => {
          const group = visible.filter((r) => r.service === service);
          return { service, region: group[0]?.region ?? '—', ...summarize(group), group };
        })
    : visible.map((r) => ({ ...r, ...summarize([r]) }));
  const { sort, dir } = state;
  items.sort((a, b) => {
    if (a[sort] == null || b[sort] == null) return (a[sort] == null) - (b[sort] == null);
    return dir * (typeof a[sort] === 'number' ? a[sort] - b[sort] : a[sort].localeCompare(b[sort]));
  });
  $('#table-title').textContent = overview ? 'Service breakdown' : 'Usage by day';
  $('#row-count').textContent = items.length;
  const keys = Object.keys(columns).filter((k) => !overview || k !== 'date');
  const labels = { ...columns, latency: overview ? 'Avg daily p95' : 'p95' };
  $('#mobile-sort').innerHTML = keys.map((k) => `<option value="${k}">${labels[k]}</option>`).join('');
  $('#mobile-sort').value = sort;
  $('#direction').innerHTML = icon(dir === 1 ? 'arrow-up' : 'arrow-down');
  $('#direction').setAttribute('aria-label', dir === 1 ? 'Sort descending' : 'Sort ascending');
  $('thead').innerHTML =
    '<tr>' +
    keys
      .map(
        (k) => `<th aria-sort="${k !== sort ? 'none' : dir === 1 ? 'ascending' : 'descending'}">
    <button class="plain" data-sort="${k}">${labels[k]}
    ${icon(k !== sort ? 'arrow-up-down' : dir === 1 ? 'arrow-up' : 'arrow-down')}</button></th>`,
      )
      .join('') +
    (overview ? '<th aria-label="Open service"></th>' : '') +
    '</tr>';
  const start = state.page * 30;
  $('tbody').innerHTML =
    items
      .slice(start, start + 30)
      .map((r) => {
        const name = `<span class="service-symbol ${r.service}">${icon(symbols[r.service] || 'layers')}</span>${r.service}`;
        const trend = overview
          ? spark(
              series(r.group, dates).map((d) => d.rate),
              r.rate >= 1 ? '#f36532' : '#7893ad',
              'row-' + r.service,
            )
          : '';
        return `<tr ${overview ? 'data-service="' + r.service + '"' : ''}>
      ${overview ? '' : '<td class="day">' + dateLabel(r.date) + '</td>'}
      <td class="name"><span class="service-name">${name}</span></td><td class="region">${r.region}</td>
      <td data-label="Requests">${number(r.requests)}</td><td data-label="Errors">${number(r.errors)}</td>
      <td data-label="Error rate"><div class="rate">${trend}${percent(r.rate)}</div></td>
      <td data-label="${labels.latency}">${latency(r.latency)}</td><td data-label="Cost (USD)">${money(r.cost)}</td>
      ${overview ? `<td class="open"><button class="plain" aria-label="Daily records for ${r.service}">${icon('chevron-right')}</button></td>` : ''}
    </tr>`;
      })
      .join('') ||
    `<tr><td colspan="8" class="empty">No matching records. Try a different service or date range.</td></tr>`;
  $('#pager').hidden = items.length <= 30;
  $('#pager').innerHTML = `<button ${!start ? 'disabled' : ''} id="prev">Previous</button>
    ${start + 1}–${Math.min(start + 30, items.length)} of ${items.length}
    <button ${start + 30 >= items.length ? 'disabled' : ''} id="next">Next</button>`;
  $('#prev').onclick = () => move(-1);
  $('#next').onclick = () => move(1);
  const missing = data.issues.some(
    (issue) =>
      dates.includes(issue.date) &&
      (!state.service || issue.service === state.service) &&
      ['Missing day', 'Negative cost', 'Missing latency', 'Conflicting records'].includes(issue.kind),
  );
  $('#footnote').innerHTML = missing
    ? 'Some measurements are incomplete. <a href="#quality">Review data quality</a>'
    : '';
  $('#footnote').hidden = !missing;
}

function move(delta) {
  state.page += delta;
  renderTable();
  $('#details').scrollIntoView();
}

function resetSearch() {
  $('#find').value = '';
  state.page = 0;
}

function navigate() {
  const hash = location.hash.slice(1);
  state.view = Object.hasOwn(titles, hash) ? hash : 'overview';
  state.sort = state.view === 'records' ? 'date' : 'rate';
  state.dir = -1;
  resetSearch();
  render();
  window.scrollTo(0, 0);
}

function exportCsv() {
  const quality = state.view === 'quality';
  const records = quality ? data.issues : visible;
  const fields = Object.keys(records[0]);
  const escape = (v) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  const body = [fields.join(','), ...records.map((row) => fields.map((k) => escape(row[k])).join(','))];
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([body.join('\r\n')], { type: 'text/csv' }));
  link.download = quality
    ? 'signal-quality.csv'
    : `signal-${state.service || 'all'}-${state.start}-${state.end}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function bindControls() {
  $('#service').onchange = (e) => {
    state.service = e.target.value;
    resetSearch();
    render();
  };
  $('#range').onclick = () => {
    $('#from').value = state.start;
    $('#through').value = state.end;
    $('#through').setCustomValidity('');
    $('#dates').showModal();
  };
  $('#close').onclick = () => $('#dates').close();
  $('#presets').onclick = (e) => {
    if (!e.target.matches('button')) return;
    const days = Number(e.target.dataset.days);
    $('#from').value = data.dates.slice(-days)[0];
    $('#through').value = data.dates.at(-1);
    $('#through').setCustomValidity('');
  };
  $('form').oninput = () => $('#through').setCustomValidity('');
  $('form').onsubmit = (e) => {
    e.preventDefault();
    if ($('#from').value > $('#through').value) {
      $('#through').setCustomValidity('Choose an end date on or after the start.');
      $('#through').reportValidity();
      return;
    }
    state.start = $('#from').value;
    state.end = $('#through').value;
    state.page = 0;
    $('#dates').close();
    render();
  };
  $('#switch').onclick = (e) => {
    if (!e.target.dataset.metric) return;
    state.metric = e.target.dataset.metric;
    renderChart();
  };
  $('#chart').onpointermove = (e) => {
    const x = e.clientX - $('#chart').getBoundingClientRect().left;
    showTip(
      points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(points[best].x - x) ? i : best), 0),
    );
  };
  $('#chart').onpointerleave = $('#chart').onblur = hideTip;
  $('#chart').onkeydown = (e) => {
    if (e.key === 'Escape') hideTip();
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    showTip(Math.max(0, Math.min(points.length - 1, cursor + (e.key === 'ArrowLeft' ? -1 : 1))));
  };
  function sortBy(key) {
    if (!key) return;
    state.dir = state.sort === key ? -state.dir : ['service', 'region'].includes(key) ? 1 : -1;
    state.sort = key;
    state.page = 0;
    renderTable();
  }
  $('#mobile-sort').onchange = (e) => sortBy(e.target.value);
  $('#direction').onclick = () => sortBy(state.sort);
  $('thead').onclick = (e) => {
    const key = e.target.closest('button')?.dataset.sort;
    if (key) {
      sortBy(key);
      $(`[data-sort="${key}"]`).focus({ preventScroll: true });
    }
  };
  $('tbody').onclick = (e) => {
    const service = e.target.closest('tr')?.dataset.service;
    if (!service) return;
    state.service = service;
    location.hash = 'records';
  };
  $('#find').oninput = () => {
    state.page = 0;
    renderTable();
  };
  $('#export').onclick = exportCsv;
  window.onhashchange = navigate;
  new ResizeObserver(renderChart).observe($('#chart'));
}

async function init() {
  document.querySelectorAll('[data-icon]').forEach((i) => (i.outerHTML = icon(i.dataset.icon)));
  const response = await fetch('api/usage.json');
  if (!response.ok) throw new Error('Usage API error ' + response.status);
  data = await response.json();
  state.service = '';
  state.start = data.dates[0];
  state.end = data.dates.at(-1);
  $('#service').add(new Option('All services', ''));
  data.services.forEach((s) => $('#service').add(new Option(s, s)));
  for (const field of [$('#from'), $('#through')]) {
    field.min = state.start;
    field.max = state.end;
  }
  $('#limits').textContent = 'Available dates · ' + rangeLabel(state.start, state.end);
  renderQuality();
  bindControls();
  $('#dashboard').hidden = false;
  navigate();
  $('#status').hidden = true;
}

init().catch((error) => {
  console.error(error);
  $('#dashboard').hidden = true;
  $('#status').textContent = 'Could not load service data. Please refresh to retry.';
});
