export function summarize(rows) {
  if (!rows.length) return { requests: null, errors: null, rate: null, cost: null, latency: null };
  const sum = (key) => rows.reduce((n, r) => n + r[key], 0);
  const requests = sum('requests');
  const errors = sum('errors');
  const costs = rows.filter((r) => r.cost_usd != null);
  const latency = rows.filter((r) => r.p95_ms != null);
  return {
    requests,
    errors,
    rate: requests ? (100 * errors) / requests : null,
    cost: costs.length ? costs.reduce((n, r) => n + Math.round(r.cost_usd * 100), 0) / 100 : null,
    // An average of daily p95s, never a pooled percentile.
    latency: latency.length ? sum('p95_ms') / latency.length : null,
  };
}

export function series(rows, dates) {
  return dates.map((date) => ({ date, ...summarize(rows.filter((r) => r.date === date)) }));
}

// Compare up to two full weeks inside the selection. For shorter ranges
// use two equal windows, with at least three days of evidence in each.
export function detect(rows, dates) {
  const days = Math.min(7, Math.floor(dates.length / 2));
  if (days < 3) return { days, checked: 0 };
  const previous = dates.slice(-2 * days, -days);
  const recent = dates.slice(-days);
  const alerts = [];
  let checked = 0;
  for (const service of new Set(rows.map((r) => r.service))) {
    const selected = rows.filter((r) => r.service === service);
    const before = selected.filter((r) => previous.includes(r.date));
    const after = selected.filter((r) => recent.includes(r.date));
    if (new Set([...before, ...after].map((r) => r.date)).size !== days * 2) continue;
    const from = summarize(before);
    const to = summarize(after);
    if (from.rate == null || to.rate == null) continue;
    checked++;
    const increase = to.rate - from.rate;
    if (increase >= 0.5 && to.rate >= 1.5 * from.rate) {
      alerts.push({ service, from, to, excess: (increase / 100) * to.requests });
    }
  }
  alerts.sort((a, b) => b.excess - a.excess);
  return { days, checked, alert: alerts[0] };
}
