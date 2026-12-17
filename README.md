# Tracefold

**Follow a distributed request. Find where its time went. Record what to investigate next.**

Tracefold is a MERN application for exploring distributed request traces. It turns spans into a call map and waterfall, calculates exclusive time when child calls overlap, and compares a request with successful examples. The project includes an authenticated team workspace and a single-file offline walkthrough.

## The problem and the approach

An end-to-end duration does not show which service or operation accounts for the delay. Subtracting child durations from a parent can also be wrong when calls run in parallel. Tracefold validates a trace tree, merges overlapping child intervals to calculate exclusive time, and presents the result alongside replay and successful-trace comparison. Findings stay attached to the span being investigated. The application helps identify leads; it does not claim root cause.

## Features

- Call map, waterfall, span detail, search, service/error filters and trace replay.
- Exclusive-time analysis and comparison against matching successful traces using per-path medians.
- Tracefold JSON and OpenTelemetry JSON file imports, plus trace and span export.
- Span findings, Viewer/Analyst/Admin roles, invitations, session controls and live update notifications.
- Offline demo with six fictional traces; its data stays in browser memory and resets on reload.

## Technology and architecture

| Layer           | Technology                               |
| --------------- | ---------------------------------------- |
| Database        | MongoDB 7                                |
| API and runtime | Express 5 on Node.js 22.12 or later      |
| User interface  | React 19                                 |
| Build and tests | Vite, Node.js test runner and Playwright |

```mermaid
flowchart LR
  subgraph Browser["Browser · React"]
    UI["Explorer and account views"]
    Client["Comparison, replay and call-map layout"]
    Local["Offline demo state: file:// or ?demo, no API"]
    UI --> Client
    UI --> Local
  end
  Shared["Shared trace validation and OTLP parsing"]
  subgraph Runtime["Node.js · Express"]
    API["Same-origin JSON API and static client"]
    Auth["Sessions and role checks"]
    Events["SSE invalidation events"]
    API --> Auth
    API --> Events
  end
  DB[("MongoDB")]
  UI --> Shared
  API --> Shared
  UI --> API
  API --> DB
  Auth --> DB
  Events --> UI
  Local -.-> UI
```

The browser and server share trace validation and OTLP parsing. The browser also uses local modules for comparison, replay and call-map layout. The server initializes MongoDB, applies session and role checks, serves the built client, and returns event-only invalidations; the browser fetches current data through the API.

## Run the offline walkthrough

Requirements: Node.js 22.12 or later and npm.

```sh
npm ci
npm run build
node demo.js
```

Open `dist/Tracefold-Demo.html` directly in a browser and choose **Walkthrough**. It works without the server or MongoDB. Example inputs are in [`checkout.json`](checkout.json) and [`cart.otlp.json`](cart.otlp.json).

## Run the authenticated application

Requirements: Node.js 22.12 or later, npm, and MongoDB 7. The included Compose file starts MongoDB on loopback. Skip the Docker command if MongoDB is already available locally.

```sh
git clone https://github.com/venkatchiranjeevireddy/tracefold.git
cd tracefold
docker compose up -d
npm ci
npm run build
npm run setup
npm start
```

`npm run setup` is for the first administrator only. It prints a private, single-use invitation that expires after 30 minutes. Open [http://127.0.0.1:3000](http://127.0.0.1:3000), select **Activate account**, and enter the invitation and account details. By default, the server uses `mongodb://127.0.0.1:27017/tracefold` and port `3000`; `MONGODB_URI` and `PORT` can override these values. Stop the server with Ctrl+C and stop Compose with `docker compose stop`.

## Screenshots

**Call map:** highlighted request path leading to the payment operation.

![Tracefold call map with the checkout path highlighted](map.png)

**Waterfall:** span timings on the shared request timeline.

![Tracefold request waterfall](explorer.png)

**Comparison:** selected request compared with matching successful calls.

![Tracefold comparison view](comparison.png)

**Responsive layout and sign-in:** existing captures of the phone layout and account screen.

![Tracefold phone layout](mobile.png)

![Tracefold sign-in screen](login.png)

## Tests and recorded results

Run the suites with a disposable MongoDB server available. Tests use unique temporary database names and drop them during cleanup.

```sh
npm test
npx playwright install chromium
npm run test:ui
```

Set `TEST_MONGODB_URI` to select a dedicated test server. Set `CHROMIUM_PATH` if Playwright should use a specific local Chromium executable.

**Recorded verification, 17 December 2026:** clean `npm ci` and production build passed; `node demo.js` passed. Node tests: 18 of 20 passed; two database-dependent tests could not connect to `127.0.0.1:27017`. Playwright tests: 2 of 5 passed; the served guest and standalone-file workflows passed, while three database-backed workflows stopped at MongoDB setup. Both offline flows made no API requests and had no page or console errors. MongoDB-backed behavior has not been verified with the updated driver.

## AI-assisted development experience

Codex assisted with the final engineering review: architecture and feature-flow analysis, algorithm checks and regression tests, backend and database review, security and dependency improvements, and frontend testing. The MongoDB driver update and regression tests are documented in the technical report. CodeZero integration was not completed: its installed extension did not detect the available CLI, Tracefold was not connected or indexed, and no CodeZero engineering task ran. Codex activities are not attributed to CodeZero.

## Known limitations

- MongoDB-backed tests and authenticated workflows need rerunning against a disposable MongoDB 7 instance.
- Trace listings and findings have no pagination or retention policy; findings are embedded in trace documents.
- File import is supported, but the application is not an OTLP collector and does not accept protobuf streams.
- Rate limiting and live update delivery are process-local; multi-process deployment needs shared coordination.
- There is no self-service password recovery or Admin transfer flow. A full accessibility audit, load test and production deployment review have not been completed.

## Technical report

See the [Tracefold Technical Project Report](TECHNICAL_REPORT.md) for database and API details, algorithm examples and complexity, security and concurrency design, the full verification record, development activity and outstanding assessment requirements.
