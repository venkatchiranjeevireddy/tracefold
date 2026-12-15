# Tracefold

A request explorer for debugging slow API calls across services. Import a request, inspect its timing waterfall, and attach a finding to the exact operation you investigated. The six built-in examples run locally without a cloud account.

![Checkout trace with a payment timeout selected](explorer.png)

[See the phone layout](mobile.png) · [Try the example JSON](checkout.json)

## Run locally

Use Node.js 22.12 or later, npm and MongoDB. The included Compose file starts MongoDB 7 on loopback. Skip the Docker command if you already have a local MongoDB server.

~~~sh
git clone https://github.com/venkatchiranjeevireddy/tracefold.git
cd tracefold
docker compose up -d
npm ci
npm run build
npm start
~~~

Open [127.0.0.1:3000](http://127.0.0.1:3000). The first start adds the samples. Later starts preserve saved findings. Stop Node with Ctrl+C and MongoDB with `docker compose stop`. Rebuild after editing the browser code.

The server reads `MONGODB_URI` and `PORT` from the shell. Defaults are `mongodb://127.0.0.1:27017/tracefold` and `3000`. Specify a database in the URI. Keep credentials out of Git. If startup fails, confirm MongoDB is accepting connections before running npm start again.

## A one-minute investigation

1. Open **POST /checkout** with the error flag. It took 1,280 ms. The successful sample for the same route took 380 ms.
2. Select **payments → Authorize card**. The call lasted 1,020 ms. Its token lookup used 32 ms, leaving 988 ms outside recorded child calls. The timeout is a lead to investigate. Missing instrumentation or waiting on another system can also account for that time.
3. Open **Findings**, record what to check next and save. Reload and open **Investigations**. The note stays attached to the selected span.
4. Use **Export trace** to download the timing data without investigation notes. Import that JSON again or choose **Load example** to inspect the format.

## Why the timing calculation matters

Two calls can run at once. Suppose a 100 ms parent has children covering 10–60 ms and 35–85 ms. Together they cover 75 ms. The parent has 25 ms of self time. Simply subtracting both durations would give zero.

The analyzer sorts children by start time and advances a cursor past intervals already counted. Each group of siblings is sorted once. Worst-case time is O(n log n) and auxiliary space is O(n). The longest self time is a useful starting point, not a proven root cause. The comparison uses the newest other error-free request with the same name. It is a single reference request, not a percentile.

## Data flow

| File | Responsibility |
| --- | --- |
| main.jsx and style.css | React explorer, search, filters, span selection, JSON import/export and investigation forms |
| trace.js | Shared schema validation, parent checks and exclusive time calculation |
| server.js | Express routes, MongoDB startup, conflict handling and static delivery of the Vite build |
| examples.js | Six synthetic requests including parallel calls, timeouts and a successful checkout |

The browser sends JSON to Express. The server validates again and stores each trace, its notes and a revision number in one MongoDB document. When two people submit against the same version, the conditional update accepts one and returns HTTP 409 to the other. Refresh and review the existing notes before retrying.

| Endpoint | Contract |
| --- | --- |
| GET /api/traces | Returns traces and notes, newest imports first |
| POST /api/traces | Accepts name and spans. Returns the saved document with HTTP 201 |
| POST /api/traces/:id/notes | Accepts spanId, version, state and text. Returns the updated document |

The import format uses a single root starting at zero. Give each span a unique string ID, service, operation, integer start and positive duration in milliseconds. List parents before children. Child intervals must fit inside the parent. An optional error string marks a failed operation. The body limit is 128 KB, with up to 100 spans and a one-hour time window. The format is specific to Tracefold. Raw OpenTelemetry exports need conversion.

## Tests

Run with MongoDB available and the client built. Both suites use unique temporary databases and drop them after the tests. Use a disposable local instance. Set TEST_MONGODB_URI to select a different test server.

~~~sh
npm test
npx playwright install chromium
npm run test:ui
~~~

The Node tests cover overlapping spans, invalid graphs, oversized payloads, duplicate startup seeds, missing records, version conflicts and saved findings. The Playwright tests run at 1360 and 390 pixels. They exercise filtering, saving, reload, malformed JSON, download and reimport. Set CHROMIUM_PATH to use an existing executable.

Verified on Node 24 with MongoDB 6.0.20 and headless Chromium. The Compose configuration has not been run here.

## Scope and limits

This local demo has no authentication and binds to loopback. Use sanitized traces. Sample data is fictional. Exports include service names, operations and error messages. The app reads the full collection on refresh and keeps notes embedded, which suits small investigations. A shared deployment would need access control, pagination, retention rules and redaction.

## Development tools

Codex assisted with implementation, test coverage and browser checks. Visual review uncovered an overlap at the right edge of the mobile time scale. Aligning the last tick inward fixed it.

**Code0 review pending.** No Code0 sessions were recorded in this environment. The following are proposed checks for a hands-on [Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0) review in VS Code.

- Trace the import path from the React form through server validation. Try a child ending one millisecond after its parent.
- Inspect the interval calculation. Add a regression case for a fully nested sibling interval.
- Review the version check with two open tabs. Verify the stale write returns 409 without overwriting the first note.
- Review keyboard access to the waterfall. Test opening a span, saving a finding and closing the dialog without a mouse.
