# Tracefold

A checkout took 1,280 ms. A successful request to the same endpoint took 380 ms. Which call accounts for the extra 900 ms?

Tracefold helps a team answer that question. Follow a request across services, compare it with successful calls and leave a finding on the operation that needs attention. The React client and Express API run on Node.js with MongoDB for team data.

![Checkout call map with the path to the payments timeout highlighted](map.png)

[Waterfall](explorer.png) · [Phone layout](mobile.png) · [Sign-in](login.png) · [Tracefold JSON](checkout.json) · [OpenTelemetry JSON](cart.otlp.json)

## Try the checkout walkthrough

With Node.js 22.12 or newer, run these commands from the repository root.

~~~sh
npm ci
npm run build
node demo.js
~~~

Open **dist/Tracefold-Demo.html** directly in a browser. Choose **Walkthrough** on the failing checkout. The demo works offline with six fictional requests. Imported data and findings stay in memory until you reload. If the server is running, **Explore sample traces** on the sign-in page opens the same workspace.

In **Call map**, select any service to highlight the chain of calls leading to it. Repeated calls have separate nodes. Use **View timing** to select that call in the waterfall. On narrow screens the map becomes an indented list. Press Ctrl+K or Cmd+K to search, or sort requests by duration or number of calls. The bars under the request names show duration relative to the longest visible request.

## Replay a request

Select **Play trace** to follow the checkout from start to finish. Drag the timeline or use the arrow keys to inspect a specific millisecond. At 128 ms, the gateway, order creation, inventory and pricing spans overlap. A span stops counting at its end time, so calls that touch at a boundary do not produce an artificial spike.

The chart counts all spans in the request, even when the list is filtered. At 1×, a replay takes six seconds regardless of the original duration. The time display always shows the recorded milliseconds. Reset returns to the peak count.

The theme button switches between dark and light and remembers the choice on this device. Request and panel transitions use Motion for React and respect reduced-motion preferences. Replay starts only on request.

## See where the extra 900 ms went

Choose the failing checkout and open **Compare**. The payment operation went from 88 ms of self time to 988 ms. Its parent also took longer, but the parent’s own work stayed flat. Select the payment row to jump to the exact call. Filter spans by service, operation or error message.

![Selected request compared with matched successful calls](comparison.png)

The reference is the median duration of other error-free traces with the same request name, root service and root operation. Built-in samples stay separate from imports. Import a successful and a failing trace for the same endpoint to use this view with your own data.

Each row matches a sequence of service and operation names from the root. Repeated calls on a path are summed within each trace before the median is calculated. The reference count shows how often that path was present. **New** and **Absent** distinguish missing paths from measured zeroes. Parallel calls can overlap, so the changes do not necessarily add up to the request duration. A single reference is useful for a demo but cannot establish a trend.

## Run the authenticated workspace

Use Node.js 22.12 or later, npm and MongoDB. The included Compose file starts MongoDB 7 on loopback. Skip the Docker command if you already have a local MongoDB server.

~~~sh
git clone https://github.com/venkatchiranjeevireddy/tracefold.git
cd tracefold
docker compose up -d
npm ci
npm run build
npm run setup
npm start
~~~

**First run only** – copy the private invitation printed by setup. It expires after 30 minutes. Running setup again before activation replaces it. Once the administrator exists, skip setup.

Open [127.0.0.1:3000](http://127.0.0.1:3000), select **Activate account**, and enter the invitation, a username (3–32 characters, starting with a letter or digit, with dots, underscores and hyphens allowed) and a password of 15–128 characters. The first start adds the samples. Later starts preserve saved findings. Stop Node with Ctrl+C and MongoDB with `docker compose stop`. Rebuild after editing the browser code.

The server reads `MONGODB_URI` and `PORT` from the shell. Defaults are `mongodb://127.0.0.1:27017/tracefold` and `3000`. Specify a database in the URI. Keep credentials out of Git. If startup fails, confirm MongoDB is accepting connections before running npm start again.

## Team access

Open the initials in the top bar to sign out or manage the team. One database represents one team. Everyone in it can read and export every trace.

| Role | Permissions |
| --- | --- |
| Viewer | Search, replay, compare, read findings and export |
| Analyst | Viewer permissions plus imports and new findings |
| Admin | Analyst permissions plus invitations, role changes and account suspension |

To invite a teammate, select a role and use **Create invite**. Share the single-use code privately. The member list updates when they join. Disabling a member revokes their sessions. A role change refreshes their permissions in the browser. The server checks current access on each protected request.

## Follow a live investigation

Open the workspace in two browser profiles. Invite an analyst from the first profile and activate the account in the second. Keep the same checkout open in both windows.

1. Start writing a finding in one window. Save a different finding in the other window. The first window shows the update and retains the draft for review.
2. Open **Recent activity** in the header. Pick a finding to open its operation, or an import to inspect its trace. The list shows the 40 most recent imports and findings.
3. In the account drawer, open **Security** if you are an admin. Other members see their sessions directly. Revoke a session, sign out other sessions or change your password. Password changes require your current password and replace your session cookie. Device labels come from browser headers and are approximate.

The browser connects to an authenticated Server-Sent Events stream. The server sends a signal after a write. Clients then request fresh data over the authenticated API. A reconnect triggers another fetch, and a one-minute refresh covers missed events. The offline demo never opens a stream.

Live notifications run in one Node process. Disable response buffering for the event route on a reverse proxy. Multiple processes would need a shared notification channel for immediate updates across instances.

## Save a team investigation

1. Open **POST /checkout** with the error flag. It took 1,280 ms. The successful sample for the same route took 380 ms.
2. Select **payments → Authorize card**. The call lasted 1,020 ms. Its token lookup used 32 ms, leaving 988 ms outside recorded child calls. The timeout is a lead to investigate. Missing instrumentation or waiting on another system can also account for that time.
3. Open **Findings**, record what to check next and save. Reload and open **Investigations**. The note stays attached to the selected span.
4. Use **Export trace** to download the timing data without investigation notes. Import that JSON again or choose **Load example** to inspect the format.

## Why the timing calculation matters

Two calls can run at once. Suppose a 100 ms parent has children covering 10–60 ms and 35–85 ms. Together they cover 75 ms. The parent has 25 ms of self time. Simply subtracting both durations would give zero.

The analyzer sorts children by start time and advances a cursor past intervals already counted. Each group of siblings is sorted once. Worst-case time is O(n log n) and auxiliary space is O(n). Use self time to decide where to investigate next. It does not establish the root cause.

## Data flow

| File | Responsibility |
| --- | --- |
| setup.js and auth.js | Bootstrap one administrator, verify passwords with scrypt and enforce session and role checks |
| live.js | Manage event streams, recheck access and notify connected clients |
| Access.jsx | Account activation, sign-in, team drawer and sign-out. Anime.js animates the wordmark and Shifty opens the drawer |
| main.jsx and style.css | React explorer, search, filters, span selection, JSON import/export and investigation forms |
| replay.js and Replay.jsx | Compute concurrent span counts and control playback, speed and seeking |
| comparison.js and Changes.jsx | Match successful requests, rank changes by absolute self-time difference and navigate back to the waterfall |
| CallMap.jsx and topology.js | Lay out the call tree, highlight ancestors and order requests |
| otlp.js | Parse OpenTelemetry JSON and convert timestamps to relative milliseconds |
| trace.js | Shared schema validation, parent checks and exclusive time calculation |
| server.js | Express routes, MongoDB startup, conflict handling and static delivery of the Vite build |
| examples.js | Six synthetic requests including parallel calls, timeouts and a successful checkout |

The browser sends JSON to Express. The server validates again and stores each trace, its notes and a revision number in one MongoDB document. When two people submit against the same version, the conditional update accepts one and returns HTTP 409 to the other. The dialog retains the draft and displays the latest findings. Acknowledge the new information before resubmitting.

| Endpoint | Contract |
| --- | --- |
| POST /api/activate and /api/login | Exchange credentials (and a code for activation) for an eight-hour HTTP-only session cookie |
| GET /api/me and POST /api/logout | Read the current identity or revoke its session |
| GET /api/events | Stream workspace update signals |
| GET /api/sessions and POST /api/sessions/revoke | List your sessions or revoke another session by public ID |
| POST /api/password | Check the current password and rotate credentials |
| GET /api/team | Admin member list |
| POST /api/team/invite and /api/team/:id | Admin invite creation or member role and disabled status updates |
| GET /api/traces | Returns traces and notes, newest imports first |
| POST /api/traces | Accepts name and spans. Returns the saved document with HTTP 201 |
| POST /api/traces/:id/notes | Accepts spanId, version, state and text. Returns the updated document |

The import format uses a single root starting at zero. Give each span a unique string ID, service, operation, integer start and positive duration in milliseconds. Spans may arrive in any order. The server normalizes the tree and rejects missing parents, duplicate IDs, extra roots and cycles. Child intervals must fit inside the parent. An optional error string marks a failed operation. The body limit is 128 KB, with up to 100 spans and a one-hour time window.

### OpenTelemetry imports

Choose **Import trace → OTLP sample → Import** or use [cart.otlp.json](cart.otlp.json). The browser converts the trace locally before sending it. The authenticated API also accepts this JSON directly at POST /api/traces.

- Supply one complete trace in an OTLP JSON resourceSpans array, with scopeSpans and a service.name resource attribute per resource.
- Use hexadecimal trace and span IDs, nanosecond timestamps as decimal strings and numeric status codes. Code 2 marks an error.
- The importer checks parent boundaries before rounding starts down and ends up to whole milliseconds. Sub-millisecond calls remain visible. Rounding can add apparent overlap.
- Tracefold retains span IDs, relationships, service names, operation names, timings and error messages. Remove sensitive values before import. Trace attributes, events and links are discarded.

This importer handles files. It does not run an OTLP collector or accept protobuf streams. Coordinate clocks before export because the tree requires nested times.

## Tests

Run with MongoDB available and the client built. Both suites use unique temporary databases and drop them after the tests. Use a disposable local instance. Set TEST_MONGODB_URI to select a different test server.

~~~sh
npm test
npx playwright install chromium
npm run test:ui
~~~

The 18 Node tests cover session ownership, password changes, OTLP timestamps and malformed input, call paths, sorting, invitation expiry and reuse, permission changes, sign-out, invalid credentials, origin checks, replay boundaries, concurrent span counts, median selection, repeated calls, shuffled trees, cycles, overlapping spans, invalid graphs, oversized payloads, duplicate startup seeds, missing records, version conflicts and saved findings. Four Playwright tests include desktop and mobile workflows at 1360, 390 and 360 pixels. The guest test checks that the demo sends zero API requests. A separate two-session test checks live imports, concurrent edits, role changes and revocation at 360 pixels. The browser tests exercise account activation, playback, theme persistence, comparison navigation, filtering, draft recovery after a concurrent update, saving, reload, malformed JSON, download and reimport. Set CHROMIUM_PATH to use an existing executable.

Verified on Node 24 with MongoDB 6.0.20 and headless Chromium. The Compose configuration has not been run here.

## Scope and limits

The default listener binds to loopback. For HTTPS deployment set NODE_ENV=production and APP_ORIGIN to the exact HTTPS origin without a trailing slash. Production requires a matching Origin on writes and sets a Secure, host-only cookie. Keep MongoDB private and use a dedicated database user. Session and invitation tokens are stored as SHA-256 digests. Both expiry checks and MongoDB TTL indexes are used.

This is a small-team assessment build. The login limiter is per process and IP, and one password hash runs at a time per process. Configure rate limiting at the edge behind a proxy. Up to six more password operations can queue. Further requests may need a retry. There is no self-service password recovery or admin transfer. Use sanitized traces. Sample data is fictional. Exports include service names, operations and error messages. The app reads the full collection on refresh and keeps notes embedded, which suits small investigations. A shared deployment would need pagination, retention rules and redaction.

## Development tools

Codex assisted with implementation, test coverage and browser checks. Visual review uncovered an overlap at the right edge of the mobile time scale. Aligning the last tick inward fixed it.

**Code0 review pending.** No Code0 sessions were recorded in this environment. The following are proposed checks for a hands-on [Code0](https://marketplace.visualstudio.com/items?itemName=frigga.code0) review in VS Code.

- Trace the import path from the React form through server validation. Try a child ending one millisecond after its parent.
- Inspect the interval calculation. Add a regression case for a fully nested sibling interval.
- Review the version check with two open tabs. Review the conflict recovery dialog and test a third write before retrying.
- Review keyboard access to the waterfall. Test opening a span, saving a finding and closing the dialog without a mouse.
