# Signal

[Open the dashboard](https://atharvshinde2004.github.io/signal-service-dashboard/) · [View the JSON response](https://atharvshinde2004.github.io/signal-service-dashboard/api/usage.json)

Signal is a morning operations dashboard for eight services from October 1–30, 2026.

**Start with search.** From October 17–23 to October 24–30, its error rate rose from 0.84% to 2.70%. Average daily p95 latency rose from 331 ms to 1,059 ms. Search accounted for 42,156 of 62,655 errors in the last week. I'd check recent search deployments and downstream latency first. These figures alone can't establish a cause.

## Run locally

With Node.js 20 or newer, run this from the repository root.

```sh
npm start
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). No install, database, environment file or API key is needed. Use `PORT` to override the port.

Run `npm test` for the Node test suite. It covers cleaning, missing values, weighted rates, trend detection and the HTTP endpoints.

## How to use it

- Filter by service and inclusive date range. Quick ranges end on the last date in the file.
- Switch the daily chart between errors, requests and cost. Hover or focus the chart and use the arrow keys to inspect a day.
- Choose **Inspect search** or a service row to open the daily measurements, newest first. The overview keeps the selected service when you return.
- Search narrows the table. **Export CSV** includes matching daily rows across all pages. On **Data quality** it exports the full issue log.

## How it works

`server.js` serves the UI and `GET /api/usage.json`. At startup, `usage.js` reads the bundled [source file](data/service-usage.json), validates the fields and returns `{ sourceCount, services, dates, issues, rows }`. The original file stays unchanged. The entire dataset is small enough to fetch once, so filtering and aggregation happen in the browser.

`public/metrics.js` holds the calculations. `public/charts.js` draws the SVG charts. `public/app.js` handles controls and rendering. The GitHub Pages demo serves a snapshot of the same API response, generated with `npm run build` in `dist/`. There is no running Node process on Pages.

### Metrics and alert

| Metric | Calculation |
| --- | --- |
| Total requests | Sum of observed requests. The daily average counts dates with observations. |
| Error rate | Total errors divided by total requests, weighted by traffic. A zero denominator yields no rate. |
| Recorded cost | Sum of known nonnegative amounts in integer cents, displayed as USD. |
| Avg daily p95 | Mean of available daily p95 values per service. Computing a pooled percentile would require underlying samples or histograms. |

The alert compares the most recent seven days with the preceding seven days inside the selected range. Shorter ranges use two equal windows of at least three days, dropping the earliest extra day if needed. A service must have data on every day and an error rate increase of both 0.5 percentage points or more and at least 50% relative to baseline. These are triage heuristics. If several qualify, the largest estimated number of additional failures wins, using the change in error rate times recent requests.

### Data decisions

The [supplied dataset](https://hiring.id8devhub.com/datasets/service-usage.json) contains 241 rows. Signal includes 239 rows and reports six observations in **Data quality**.

| Date | Decision |
| --- | --- |
| Oct 5 and 15 | Leave missing p95 values for media-resize and auth-api blank. Keep their traffic and spend. |
| Oct 9 | Exclude the −$130.28 search cost until someone confirms whether it is a credit. Retain the other measurements. |
| Oct 12 | Count the duplicate payments-api record once. |
| Oct 19 | Two payments records share a normalized service, region and date. Keep the canonical lowercase row with 95,398 requests. Quarantine the conflicting mixed-case row with 588,035 requests. |
| Oct 19 | web-gateway is missing. Leave a gap. The conflicting row resembles its traffic, but there is no reliable identifier to justify relabeling it. |

Totals are observed amounts and may be incomplete. With these choices the snapshot has **44,229,319 requests**, **167,518 errors** (0.38%) and **$16,713.25 recorded spend**.

## What I would change

Use stable service IDs from the source system and reconcile conflicting rows with the producer. That would resolve the October 19 attribution without relying on capitalization.

## Assets

[Inter](public/inter-LICENSE.txt) and [Lucide icons](public/lucide-LICENSE.txt) are bundled locally with their licenses.
