import { readFileSync } from 'node:fs';

export function loadUsage() {
  const source = new URL('./data/service-usage.json', import.meta.url);
  return clean(JSON.parse(readFileSync(source, 'utf8')));
}

// A service reports once per region and UTC day in this feed.
export function clean(input) {
  const issues = [];
  const groups = new Map();
  for (const row of input) {
    // Labels go into HTML and CSV. This feed uses only short identifiers.
    if (
      ![row.service, row.region].every(
        (v) => typeof v === 'string' && /^[a-z][a-z0-9-]*$/i.test(v.trim()),
      ) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
      ![row.requests, row.errors].every((v) => Number.isSafeInteger(v) && v >= 0) ||
      row.errors > row.requests ||
      ![row.p95_ms, row.cost_usd].every((v) => v === null || Number.isFinite(v))
    ) {
      throw new Error('Invalid service usage record');
    }
    const service = row.service.trim().toLowerCase();
    const key = JSON.stringify([row.date, service, row.region]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const rows = [];
  for (const candidates of groups.values()) {
    const service = candidates[0].service.trim().toLowerCase();
    // Prefer the exact canonical spelling regardless of input order.
    const preferred = candidates.findIndex((r) => r.service === service);
    const [chosen] = candidates.splice(Math.max(preferred, 0), 1);
    const row = { ...chosen, service };
    const report = (kind, note) => issues.push({ date: row.date, service, kind, note });
    for (const other of candidates) {
      const same = ['requests', 'errors', 'p95_ms', 'cost_usd'].every((k) => chosen[k] === other[k]);
      if (same) report('Duplicate removed', 'Counted the matching record only once.');
      else
        report(
          'Conflicting records',
          `Kept ${chosen.service} (${chosen.requests.toLocaleString('en-US')} requests). Excluded ${other.service} (${other.requests.toLocaleString('en-US')} requests) pending review. No reassignment.`,
        );
    }
    if (row.cost_usd < 0) {
      report(
        'Negative cost',
        `Excluded −$${Math.abs(row.cost_usd).toFixed(2)} from spend until confirmed as a credit. Traffic and latency remain included.`,
      );
      row.cost_usd = null;
    }
    if (row.p95_ms === null) {
      report('Missing latency', 'Left p95 blank. Other measurements are still included.');
    }
    rows.push(row);
  }

  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const services = [...new Set(rows.map((r) => r.service))].sort();
  const present = new Set(rows.map((r) => r.date + '/' + r.service));
  for (const date of dates) {
    for (const service of services) {
      if (!present.has(date + '/' + service)) {
        issues.push({
          date,
          service,
          kind: 'Missing day',
          note: 'No matching record. Totals are partial. No traffic or cost was inferred.',
        });
      }
    }
  }
  issues.sort((a, b) => a.date.localeCompare(b.date));
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service));
  return { sourceCount: input.length, services, dates, issues, rows };
}
