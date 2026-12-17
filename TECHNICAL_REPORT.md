# Tracefold — Technical Project Report

**Candidate:** Venkat Chiranjeevi Reddy Basireddy  
**Position:** Software Developer Intern  
**Company:** Frigga Cloud Labs  
**Repository:** Tracefold (`main`; review base `c5fd5bc`)  
**Report date:** 17 December 2026

## 1. Executive Summary

Tracefold is a distributed-request investigation application built with MongoDB, Express, React and Node.js. It imports Tracefold JSON and OpenTelemetry JSON, validates and normalizes spans, and presents each request as a call map, waterfall and replay. Users can compare a trace with matching successful requests, attach findings to spans, and collaborate through role-based accounts and live update signals. A bundled walkthrough runs locally without a server or database.

The production build, clean dependency installation and offline demonstration flows passed in the recorded review. The Node suite had 18 of 20 tests pass; two database-dependent tests could not connect to MongoDB. The Playwright suite had 2 of 5 tests pass; three database-backed workflows stopped during MongoDB setup. These database paths remain unverified against the updated MongoDB driver.

## 2. Problem Statement and Proposed Solution

A distributed request may pass through a gateway, application services, databases and external providers. Its total duration does not identify which operation consumed the time. Subtracting every child duration from its parent also gives misleading results when calls run in parallel and their intervals overlap.

Tracefold represents spans as a validated tree and timeline. It merges sibling intervals to calculate exclusive time, marks errors, displays concurrent calls, replays a request, and compares operation paths with successful traces that share the same request and root operation. Findings stay attached to the span under investigation. These views provide evidence for a human investigation; they do not determine root cause.

The included checkout example takes 1,280 ms, compared with 380 ms for a successful sample. The payment operation has 988 ms of self time after its recorded token lookup. That difference is a useful lead, not proof of a specific delay.

## 3. Application Features and User Workflows

- **Explore traces:** search and filter requests, select calls in the service map or waterfall, and inspect span details and error messages.
- **Analyze timing:** calculate exclusive time, replay spans over time, and compare matching operation paths against successful traces using medians.
- **Import and export:** load Tracefold JSON or one OTLP/JSON trace; export trace names and spans without investigation notes.
- **Record findings:** Analysts and Admins can add a finding to a span, change its state and revisit it after reload.
- **Manage a team:** activate accounts through one-time invitations, assign Viewer or Analyst roles, manage sessions and revoke access.
- **Collaborate:** receive event-only update notifications, refetch current authorized data, and resolve stale finding drafts after a version conflict.
- **Use the offline walkthrough:** explore six fictional traces from the generated single-file HTML demo. Demo changes remain in browser memory and reset on reload.

Viewers can read and export traces. Analysts can also import traces and write findings. Admins can invite users and manage non-admin accounts. One MongoDB database represents one team.

## 4. System Architecture and Technology Stack

```mermaid
flowchart LR
  subgraph Browser["Browser client"]
    UI["React explorer and account UI"]
    View["CallMap, Replay, Changes"]
    Local["In-memory demo state: file:// or ?demo, no API"]
    UI --> View
    UI --> Local
  end
  Shared["Shared trace.js and otlp.js"]
  subgraph Server["Node.js and Express"]
    API["JSON API and static client"]
    Access["Session and role middleware"]
    Live["SSE invalidation events"]
    API --> Access
    API --> Live
  end
  DB[("MongoDB")]
  UI --> Shared
  API --> Shared
  UI --> API
  API --> DB
  Access --> DB
  Live --> UI
  Local -.-> UI
```

The React client in `main.jsx` coordinates selection, filters, dialogs and data refresh. `CallMap.jsx`, `Replay.jsx` and `Changes.jsx` render focused views. The browser and server share validation and OTLP parsing modules; the browser also uses `comparison.js`, `replay.js` and `topology.js` for local analysis and layout.

`server.js` starts the Express application, initializes MongoDB indexes and sample traces, installs access routes and serves the built client. `auth.js` supplies session and role checks; `live.js` maintains the event stream. Authenticated browser requests use the same-origin API. The offline file and `?demo` modes use local React state and do not access the API or database.

| Stack layer            | Technology and role                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| Database               | MongoDB 7 stores team traces, findings, users, sessions and invitations.                          |
| API                    | Express 5 on Node.js 22.12 or later serves JSON routes, access middleware and the built client.   |
| Client                 | React 19 renders the explorer and account workflows.                                              |
| Build and verification | Vite builds the client; Node's test runner and Playwright cover logic, API and browser workflows. |
| Database driver        | MongoDB Node.js driver 7.10.1.                                                                    |

## 5. Database Design and API Architecture

Each team uses one database. A trace document contains normalized spans, state, a revision number and embedded findings. Embedding keeps a trace and its findings together for the small-team workflow; list and history operations currently load the collection without pagination.

| Collection | Data and constraints                                                                                                                                                                                                                    |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`    | Normalized username, role, password salt and hash, disabled status, and optional session revision. Username is unique; a partial unique index permits at most one Admin.                                                                |
| `invites`  | SHA-256 digest of a one-time invitation, role and expiry. The invitation expires after 30 minutes and is removed atomically on activation.                                                                                              |
| `sessions` | Digest of the session token, user ID, revision, public ID, start time, approximate device and expiry. Session expiry is eight hours; a TTL index removes expired records.                                                               |
| `traces`   | Name, normalized spans, sample flag, creation time, importing user, state, revision and embedded findings. A descending creation-time index supports newest-first listing; fixed sample IDs and `$setOnInsert` make seeding idempotent. |

The API is same-origin under `/api`. JSON writes require `application/json`; request bodies are limited to 128 KB. The server revalidates imported data before persistence.

| Route group          | Representative routes                                                      | Access                                                                               |
| -------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Account              | `POST /api/activate`, `POST /api/login`, `POST /api/logout`, `GET /api/me` | Activation and login are public and rate-limited; identity requires a valid session. |
| Session and security | `GET /api/sessions`, `POST /api/sessions/revoke`, `POST /api/password`     | Signed-in user; password changes are rate-limited.                                   |
| Team                 | `GET /api/team`, `POST /api/team/invite`, `POST /api/team/:id`             | Admin.                                                                               |
| Traces and findings  | `GET /api/traces`, `POST /api/traces`, `POST /api/traces/:id/notes`        | Read for signed-in users; imports and findings require Analyst or Admin.             |
| Live updates         | `GET /api/events`                                                          | Signed-in user; streams invalidation event names rather than trace contents.         |

Trace validation requires one root at 0 ms and between 1 and 100 unique spans. Times must be whole milliseconds within one hour, every parent must exist, and each child interval must fit within its parent. OpenTelemetry imports require one trace ID, hexadecimal span IDs, nanosecond timestamp strings and a `service.name` resource attribute. OTLP attributes, events and links are not retained.

## 6. Core Algorithms and Engineering Decisions

### Validation and tree ordering

`validate` checks names, IDs, integer time bounds, parent references and interval containment. It builds an ID map and child lists, then traverses from the single root. Any non-root nodes not reached from that root form an invalid disconnected cycle. Validation and ordering use O(n) time and space, where n is the number of spans.

### Exclusive time

Spans use half-open intervals `[start, start + duration)`. For each parent, `analyze` sorts its children by start time and counts the union of their intervals once:

```text
cursor = parent.start
covered = 0
for child in children sorted by child.start:
    end = child.start + child.duration
    covered += max(0, end - max(cursor, child.start))
    cursor = max(cursor, end)
self = parent.duration - covered
```

For a 100 ms parent with child intervals `[10, 60)` and `[35, 85)`, the union is 75 ms and the parent's exclusive time is 25 ms. Sorting sibling sets takes O(n log n) time in the worst case; the traversal and result use O(n) space.

### Concurrent span count and call map

`concurrency` records `+1` at each start and `-1` at each end, combines events at identical timestamps and scans the sorted event times. It uses O(n log n) time and O(n) space. Its half-open interval rule makes a span ending at time t inactive at t while a span starting at t is active. `layoutCalls` attaches each call to its parent and places leaves in lanes; construction and placement use O(n) time and space.

### Successful-trace comparison

`compare` uses other traces of the same sample/import class, name and root service/operation, excluding failed traces and the current trace. It groups calls by their full service/operation ancestry path. Repeated calls on one path are summed within each trace; medians are then computed across traces where that path exists. Missing paths remain distinct from measured zeroes and appear as New or Absent. Even-sized medians average their middle pair.

Let B be the number of matching baselines, n the spans per trace, and h the maximum tree depth. Tree analysis and path preparation take O(B(n log n + nh)) time and retain O(Bnh) path state. Matching every distinct path against each baseline and sorting path medians can reach O(nB² log B + Bn log(Bn)) time in the worst case. The span limit is 100; baseline count is not currently capped.

## 7. Security and Concurrency Management

Passwords are derived with Node's `scrypt`, random salts and timing-safe comparison. Invitation codes and session tokens are stored as SHA-256 digests. Invitations expire after 30 minutes; sessions expire after eight hours. The API resolves the current user and role for protected requests, and password changes rotate the session revision and remove other sessions.

Cookies are `HttpOnly`, `SameSite=Strict`, host-only and scoped to `/`; production adds `Secure` and uses the `__Host-tracefold` name. Production requires an exact HTTPS `APP_ORIGIN`. Writes check request origin and `Sec-Fetch-Site`; Helmet supplies security headers and Content Security Policy. Login, activation and password hashing are rate-limited, and scrypt work is serialized through a bounded queue.

Finding writes use compare-and-swap. The API validates the span and submits a MongoDB update filtered by both trace ID and expected `version`. One concurrent write increments the version; a stale write receives HTTP 409 and the latest trace. The browser preserves the draft and asks the user to review the new finding before retrying. This behavior is covered by integration and browser scenarios, but those database-backed scenarios remain unverified in the available environment.

Live events contain invalidation signals only. The browser refetches data through the authorized API; a 15-second heartbeat rechecks the session. The event stream and rate limiter are process-local, so a multi-process deployment would need shared coordination.

The dependency review identified a critical [MongoDB SRV validation advisory](https://github.com/mongodb/node-mongodb-native/security/advisories/GHSA-qmhq-mh7j-xr7c) and a moderate [OIDC environment-confusion advisory](https://github.com/advisories/GHSA-c5cf-gf4q-92vj) affecting the previous driver version, 6.22.0. The driver was updated to 7.10.1; a clean dependency install reported zero known vulnerabilities. This source review is not a penetration test.

## 8. Application Screenshots and User Experience

The existing screenshots document the desktop investigation flow and compact layouts:

**Call map.** A selected path highlights the calls leading to the payment operation.

![Tracefold call map with the checkout path highlighted](map.png)

**Waterfall.** Span durations and parallel calls are shown on a shared request timeline.

![Tracefold request waterfall](explorer.png)

**Comparison.** The selected failing trace is compared with matching successful calls.

![Tracefold comparison view](comparison.png)

**Compact layout and account access.** Existing captures show the phone layout and sign-in screen.

![Tracefold phone layout](mobile.png)

![Tracefold sign-in screen](login.png)

The explorer supports keyboard search with Ctrl/Cmd+K, keyboard-operable controls, native dialog escape behavior and reduced-motion preferences. Browser scenarios target 360, 390 and 1360 pixel widths. The visual captures are existing repository assets; no new screenshots were generated for this report.

## 9. Testing and Verification

| Verification          | Recorded result                                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean install         | `npm ci` completed and reported zero known vulnerabilities after the MongoDB driver update.                                                                |
| Production build      | `npm run build -- --logLevel error` passed.                                                                                                                |
| Standalone demo       | `node demo.js` passed and generated `dist/Tracefold-Demo.html`.                                                                                            |
| Node tests            | 18 of 20 passed. Two database-dependent tests could not connect to `127.0.0.1:27017` before their test bodies ran.                                         |
| Playwright tests      | 2 of 5 passed: the served guest workflow and standalone file demo. Three database-backed workflows stopped during MongoDB setup.                           |
| Offline flows         | Both tested offline workflows made no API requests and had no page or console errors.                                                                      |
| Database verification | Not completed. MongoDB was unavailable and the Docker daemon could not be reached; persistence, authorization, session and conflict behavior need a rerun. |

Run the database-backed suites against a disposable MongoDB instance. The tests create unique temporary database names and drop them during cleanup. `TEST_MONGODB_URI` can select a dedicated test server; do not use production data. The exact commands are in the README.

## 10. AI-Assisted Development Experience

The following attribution covers the final engineering review only; the available record does not establish who performed earlier development. Codex assisted with the five activities below. No independent candidate sign-off is claimed.

### 10.1 Architecture and feature-flow analysis

**Objective:** trace the offline and authenticated paths from the browser through validation, API access, persistence and live updates.  
**Assistance and findings:** Codex inspected the React views, shared modules, Express routes and database initialization. The offline and `?demo` modes use in-memory state; authenticated requests use server-side validation and role checks.  
**Engineering action:** documented the component boundaries, data flow and architecture diagram. No application restructuring was needed.  
**Verification and outcome:** the diagram and route descriptions were cross-checked against source. The production build passed; no architectural defect requiring a code change was found.

### 10.2 Algorithm correctness and regression testing

**Objective:** check validation, interval union, replay concurrency, comparison paths and odd/even medians.  
**Assistance and findings:** Codex traced `validate`, `analyze`, `concurrency`, `compare` and `layoutCalls` and compared outputs with hand-calculated examples. No algorithm defect was reproduced.  
**Engineering action:** added edge cases for nested, overlapping, adjacent and equal-start intervals in `trace.test.js`, plus odd/even median checks in `comparison.test.js`. Production algorithms were unchanged.  
**Verification and outcome:** both new pure-function cases passed in the 20-test run; two unrelated database tests could not connect to MongoDB. See Section 9.

### 10.3 Backend API and database review

**Objective:** inspect route access, trace persistence, idempotent seed setup and finding conflict recovery.  
**Assistance and findings:** Codex followed the `_id` and `version` conditional update and the client’s HTTP 409 draft-recovery flow. Source inspection confirmed the intended compare-and-swap behavior.  
**Engineering action:** reduced missing-database server-selection timeouts to four seconds in `session.test.js` and the browser test setup. No API or schema implementation changed.  
**Verification and outcome:** database-backed API and browser tests remained blocked at connection setup; runtime persistence, authorization and conflict behavior are unverified.

### 10.4 Security and dependency improvements

**Objective:** review authentication, session and role enforcement, request protections and dependency advisories.  
**Assistance and findings:** Codex examined `auth.js`, `server.js`, the dependency lockfile and npm advisory results. The locked MongoDB driver 6.22.0 was affected by one critical and one moderate advisory.  
**Engineering action:** upgraded the MongoDB driver to 7.10.1 and refreshed the lockfile. Existing authentication and authorization logic was not rewritten.  
**Verification and outcome:** a clean `npm ci` completed with zero known vulnerabilities. Live database compatibility and dynamic account/security behavior still require testing.

### 10.5 Frontend testing and final verification

**Objective:** verify the offline walkthrough, a file-opened demo, responsive layouts and the final working diff.  
**Assistance and findings:** Codex reviewed the React workflows and Playwright coverage. The generated offline file had not previously been covered by a browser test.  
**Engineering action:** added a `file://` test for the generated demo and no-request/error checks to the offline workflows. No application UI redesign was made.  
**Verification and outcome:** the production build, `node demo.js` and both offline browser workflows passed. Three database-backed Playwright workflows stopped during MongoDB setup.

### CodeZero integration status

CodeZero extension 2.3.4 was present in VS Code, but its provider menu showed the Codex CLI as unavailable even though `codex --version` worked in the review shell. A CLI location picker opened, but provider selection was not confirmed. The Files view had no connected repositories. No CodeZero graph, plan, specialist review or engineering task ran. The CodeZero assessment requirement remains incomplete; Codex activities above are not attributed to CodeZero.

## 11. Known Limitations and Future Scope

- MongoDB-backed tests and authenticated browser journeys need rerunning with MongoDB 7 and the updated Node driver.
- Traces and findings have no pagination or retention policy. Findings are embedded in trace documents, and one database represents one team.
- Imports are files; the application is not an OTLP collector and does not accept protobuf streams. OTLP attributes, events and links are discarded.
- Rate limiting and live update delivery are process-local. Multi-process operation requires shared coordination.
- There is no self-service password recovery or Admin transfer flow.
- A full accessibility audit, load test, production deployment review and independent candidate review remain outstanding.

## 12. Conclusion

Tracefold combines a useful trace-investigation workflow with interval-aware timing calculations, server-side validation, role-based access, optimistic conflict handling and a fully offline demonstration. Its build and offline flows were verified, and the driver advisory was addressed without changing the product architecture. Assessment completion still depends on database-backed verification, the outstanding integration documented in Section 10, and independent candidate review.
