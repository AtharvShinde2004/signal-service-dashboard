import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, loadUsage } from '../usage.js';
import { detect, summarize, series } from '../public/metrics.js';
import { createApp } from '../server.js';

const { rows, dates, services, issues } = loadUsage();
const sample = rows[0];

test('invalid identifiers and impossible request counts fail validation', () => {
  assert.throws(() => clean([{ ...sample, service: '<bad>' }]), /Invalid/);
  assert.throws(() => clean([{ ...sample, errors: sample.requests + 1 }]), /Invalid/);
});

test('October snapshot contains eight services, one gap and no duplicate keys', () => {
  assert.equal(dates.length, 30);
  assert.equal(services.length, 8);
  assert.equal(rows.length, 239);
  assert.equal(new Set(rows.map((r) => [r.service, r.region, r.date].join('/'))).size, 239);
  assert.equal(issues.length, 6);
  const total = summarize(rows);
  assert.equal(total.requests, 44229319);
  assert.equal(total.errors, 167518);
  assert.equal(total.cost, 16713.25);
});

test('duplicate rows count once and the canonical payment record wins in either order', () => {
  const duplicate = { ...sample };
  const conflict = { ...sample, service: sample.service.toUpperCase(), requests: 999999 };
  for (const input of [
    [conflict, duplicate, sample],
    [sample, duplicate, conflict],
  ]) {
    const result = clean(input);
    assert.deepEqual(result.rows, [sample]);
    assert.deepEqual(result.issues.map((i) => i.kind).sort(), ['Conflicting records', 'Duplicate removed']);
  }
  const payments = rows.find((r) => r.date === '2026-10-19' && r.service === 'payments-api');
  assert.equal(payments.requests, 95398);
});

test('negative cost and unknown latency stay missing without erasing traffic', () => {
  const original = { ...sample, cost_usd: -130.28, p95_ms: null };
  const invalid = clean([original]).rows[0];
  assert.equal(original.cost_usd, -130.28);
  assert.equal(summarize([invalid]).cost, null);
  assert.equal(summarize([invalid]).latency, null);
  const summary = summarize([invalid, sample]);
  assert.equal(summary.cost, sample.cost_usd);
  assert.equal(summary.latency, sample.p95_ms);
  assert.equal(summary.requests, sample.requests * 2);
});

test('rate is weighted by request count and sums use cents', () => {
  const summary = summarize([
    { ...sample, requests: 1, errors: 1, cost_usd: 0.1 },
    { ...sample, requests: 99, errors: 0, cost_usd: 0.2 },
  ]);
  assert.equal(summary.rate, 1);
  assert.equal(summary.cost, 0.3);
  assert.equal(summarize([{ ...sample, requests: 0, errors: 0 }]).rate, null);
});

test('a missing day yields a gap and disqualifies the service from the comparison', () => {
  const gateway = rows.filter((r) => r.service === 'web-gateway');
  const gap = series(gateway, dates).find((r) => r.date === '2026-10-19');
  assert.equal(gap.requests, null);
  assert.equal(gap.rate, null);
  assert.equal(detect(gateway, dates).checked, 0);
});

test('search is flagged in the final fortnight but not in the first fortnight', () => {
  const { alert, days } = detect(rows, dates);
  assert.equal(days, 7);
  assert.equal(alert.service, 'search');
  assert.equal(alert.to.errors, 42156);
  assert.equal(alert.from.errors, 13495);
  assert.equal(detect(rows, dates.slice(0, 14)).alert, undefined);
  assert.equal(detect(rows, dates.slice(-5)).checked, 0);
});

test('the HTTP server serves the dashboard and cleaned API, and restricts other paths and methods', async (t) => {
  const server = createApp();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.match(await (await fetch(base)).text(), /Service overview/);
  const api = await fetch(base + '/api/usage.json');
  assert.equal(api.status, 200);
  assert.deepEqual((await api.json()).rows, rows);
  assert.equal((await fetch(base + '/data/service-usage.json')).status, 404);
  assert.equal((await fetch(base + '/api/usage.json', { method: 'POST' })).status, 405);
});
