export const metrics = {
  requests: { title: 'Total requests', icon: 'activity', color: '#407afa' },
  rate: { title: 'Error rate', icon: 'triangle-alert', color: '#fa5c25' },
  cost: { title: 'Recorded cost', icon: 'circle-dollar-sign', color: '#0ca77c' },
};

export const number = (n) => (n == null ? '—' : n.toLocaleString('en-US'));
export const money = (n) =>
  n == null ? '—' : n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const percent = (n) => (n == null ? '—' : n.toFixed(2) + '%');
export const format = { requests: number, rate: percent, cost: money };
export const dateLabel = (date, year = false) =>
  new Date(date).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: year ? 'numeric' : undefined,
  });

// Split on missing days so a gap cannot look like zero or continuous traffic.
function draw(values, color, id, x, y, bottom, small) {
  const lines = [];
  let line = [];
  values.forEach((value, i) => {
    if (value == null) line = [];
    else {
      if (!line.length) lines.push(line);
      line.push([x(i), y(value)]);
    }
  });
  const gradient = `<defs><linearGradient id="${id}" x2="0" y2="1">
    <stop stop-color="${color}" stop-opacity=".22"/><stop offset="1" stop-color="${color}" stop-opacity=".01"/>
    </linearGradient></defs>`;
  const paths = lines.map((points) => {
    const [lastX, lastY] = points.at(-1);
    const d = 'M' + points.join(' L');
    const dot = points.length === 1 || (!small && lastX === x(values.length - 1));
    return `<path fill="url(#${id})" d="${d} V${bottom} H${points[0][0]} Z"/>
      <path d="${d}" stroke="${color}" stroke-linejoin="round" stroke-linecap="round"
        fill="none" stroke-width="${small ? 1.9 : 2.7}" vector-effect="non-scaling-stroke"/>
      ${dot ? `<circle cx="${lastX}" cy="${lastY}" r="${small ? 2 : 4.6}" fill="${color}" stroke="white" stroke-width="2"/>` : ''}`;
  });
  return gradient + paths.join('');
}

export function spark(values, color, id) {
  const valid = values.filter((v) => v != null);
  if (valid.length < 2) return '';
  const min = Math.min(...valid);
  const span = Math.max(...valid) - min;
  const line = draw(
    values,
    color,
    id,
    (i) => 2 + (116 * i) / (values.length - 1),
    (v) => (span ? 39 - (34 * (v - min)) / span : 22),
    46,
    true,
  );
  return `<svg aria-hidden="true" viewBox="0 0 120 46" preserveAspectRatio="none" class="spark">${line}</svg>`;
}

function tick(value, key) {
  if (key === 'rate') return +value.toFixed(3) + '%';
  const compact = Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });
  return (key === 'cost' ? '$' : '') + compact.format(value);
}

export function chart(series, key, width, height) {
  const values = series.map((day) => day[key]);
  const max = Math.max(...values);
  const target = (max || 1) / 4;
  const unit = 10 ** Math.floor(Math.log10(target));
  const step = unit * [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * unit >= target);
  const left = 54,
    right = width - 22,
    bottom = height - 31;
  const x = (i) =>
    values.length === 1 ? (left + right) / 2 : left + ((right - left) * i) / (values.length - 1);
  const y = (v) => bottom - ((bottom - 11) * v) / (4 * step);
  const grid = Array.from({ length: 5 }, (_, i) => {
    const pos = y(i * step);
    return `<path d="M${left} ${pos}H${right}" stroke="#e4e7eb" stroke-dasharray="${i ? '4 4' : 'none'}"/>
      <text x="${left - 12}" y="${pos + 4}" text-anchor="end">${tick(i * step, key)}</text>`;
  });
  const ticks = Math.min(values.length, Math.max(2, Math.floor((right - left) / 77) + 1));
  for (let i = 0; i < ticks; i++) {
    const index = ticks === 1 ? 0 : Math.round((i * (values.length - 1)) / (ticks - 1));
    grid.push(
      `<text x="${x(index)}" y="${height - 5}" text-anchor="middle">${dateLabel(series[index].date)}</text>`,
    );
  }
  const paths = draw(values, metrics[key].color, 'main-fill', x, y, bottom, false);
  return {
    html: `<svg width="${width}" height="${height}" aria-hidden="true">${grid.join('')}${paths}</svg>`,
    points: values.map((v, i) => ({ x: x(i), y: y(v) })),
  };
}
