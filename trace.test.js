import cart from "./cart.otlp.json" with { type: "json" };
import { parseTrace } from "./otlp.js";
import { issueInvite } from "./auth.js";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import { analyze, validate } from "./trace.js";
import { examples } from "./examples.js";
import { initialize, createApp } from "./server.js";

test("parallel children cover each millisecond once", () => {
  const span = { service: "api", operation: "read" };
  const trace = validate({
    name: "lookup",
    spans: [
      { ...span, id: "a", start: 0, duration: 100 },
      { ...span, id: "b", parent: "a", start: 10, duration: 50 },
      { ...span, id: "c", parent: "a", start: 35, duration: 50 },
    ],
  });
  assert.equal(analyze(trace).rows[0].self, 25);
});
test("exclusive time merges equal-start, nested, overlapping and adjacent children", () => {
  const trace = validate({
    name: "lookup",
    spans: [
      {
        id: "root",
        service: "api",
        operation: "read",
        start: 0,
        duration: 100,
      },
      {
        id: "short",
        parent: "root",
        service: "db",
        operation: "read",
        start: 10,
        duration: 5,
      },
      {
        id: "long",
        parent: "root",
        service: "db",
        operation: "read",
        start: 10,
        duration: 50,
      },
      {
        id: "nested",
        parent: "root",
        service: "cache",
        operation: "read",
        start: 20,
        duration: 10,
      },
      {
        id: "overlap",
        parent: "root",
        service: "queue",
        operation: "read",
        start: 30,
        duration: 40,
      },
      {
        id: "adjacent",
        parent: "root",
        service: "store",
        operation: "read",
        start: 70,
        duration: 20,
      },
    ],
  });
  assert.equal(analyze(trace).rows[0].self, 20);
});
test("checkout identifies payment time outside the token lookup", () => {
  const { slowest, errors } = analyze(examples[0]);
  assert.equal(slowest.self, 988);
  assert.equal(slowest.service, "payments");
  assert.equal(errors.length, 1);
});
test("invalid graphs and oversized fields fail before storage", () => {
  for (const patch of [
    { id: "0" },
    { duration: 0 },
    { duration: 1.5 },
    { start: -1 },
    { start: 1280 },
    { parent: "missing" },
    { service: " " },
    { operation: "a".repeat(65) },
    { error: {} },
  ]) {
    const data = structuredClone(examples[0]);
    Object.assign(data.spans[1], patch);
    assert.throws(() => validate(data), { status: 400 });
  }
});
test("MongoDB persists findings and protects competing writes", async (t) => {
  const client = await new MongoClient(
    process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017",
    { serverSelectionTimeoutMS: 4000 },
  ).connect();
  const db = client.db("tracefold_test_" + randomUUID());
  t.after(async () => {
    await db.dropDatabase();
    await client.close();
  });
  const traces = await initialize(db);
  await initialize(db);
  assert.equal(await traces.traces.countDocuments(), 6);
  const server = createApp(traces).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/traces";

  const post = (
    body,
    path = "",
    cookie = admin,
    origin = new URL(url).origin,
  ) =>
    fetch(url + path, {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const password = randomUUID();
  const credentials = { username: "owner", password };
  const extract = (res) => res.headers.get("set-cookie").split(";")[0];
  assert.equal((await fetch(url)).status, 401);
  const { code } = await issueInvite(db, "admin");
  const signup = await post({ ...credentials, code }, "/../activate", "");
  assert.equal(signup.status, 200);
  assert.match(signup.headers.get("set-cookie"), /HttpOnly/i);
  const admin = extract(signup);
  assert.equal(
    (
      await post(
        { ...credentials, code, username: "duplicate" },
        "/../activate",
      )
    ).status,
    400,
  );
  const expired = await issueInvite(db, "viewer");
  await db
    .collection("invites")
    .updateMany({}, { $set: { expires: new Date(0) } });
  assert.equal(
    (
      await post(
        { ...credentials, code: expired.code, username: "late" },
        "/../activate",
      )
    ).status,
    400,
  );
  assert.equal(
    (await post({}, "", admin, "https://other.example")).status,
    403,
  );
  assert.equal((await post({ role: "admin" }, "/../team/invite")).status, 400);
  const invite = await (
    await post({ role: "viewer" }, "/../team/invite")
  ).json();
  const member = await post(
    { username: "reader", password, role: "admin", code: invite.code },
    "/../activate",
    "",
  );
  const reader = extract(member);
  const { id, role } = await member.json();
  assert.equal(role, "viewer");
  assert.equal((await post(examples[0], "", reader)).status, 403);
  assert.equal((await post({}, "/../team/invite", reader)).status, 403);
  const edit = "/../team/" + id;
  assert.equal(
    (await post({ role: "analyst", disabled: false }, edit)).status,
    200,
  );
  assert.equal((await post(examples[0], "", reader)).status, 201);
  assert.equal(
    (await post({ role: "analyst", disabled: true }, edit)).status,
    200,
  );
  assert.equal((await fetch(url, { headers: { cookie: reader } })).status, 401);
  assert.equal(
    (await post({ ...credentials, password: randomUUID() }, "/../login", ""))
      .status,
    401,
  );
  const session = extract(await post(credentials, "/../login", ""));
  await post({}, "/../logout", session);
  assert.equal(
    (await fetch(url, { headers: { cookie: session } })).status,
    401,
  );
  assert.equal((await post({ spans: [] })).status, 400);
  assert.equal((await post({ name: "x".repeat(140000) })).status, 413);
  const imported = await post(cart);
  assert.equal(imported.status, 201);
  assert.equal((await imported.json()).spans[1].error, "Cart unavailable");
  assert.equal((await post({ resourceSpans: [] })).status, 400);
  const saved = await post({
    ...examples[0],
    notes: ["invalid"],
    state: "Resolved",
  });
  assert.equal(saved.status, 201);
  const trace = await saved.json();
  assert.deepEqual(trace.notes, []);
  const path = "/" + trace._id + "/notes";
  const note = {
    spanId: "5",
    state: "Investigating",
    version: 0,
    text: "Inspect timeout",
  };
  assert.equal((await post({ ...note, spanId: "missing" }, path)).status, 400);
  assert.equal(
    (await post(note, "/ffffffffffffffffffffffff/notes")).status,
    404,
  );
  const replies = await Promise.all([post(note, path), post(note, path)]);
  assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
  const conflict = await replies.find((r) => r.status === 409).json();
  assert.equal(conflict.latest.notes[0].author, "owner");
  assert.equal(conflict.latest.version, 1);
  assert.equal(conflict.latest.notes[0].text, note.text);
  assert.equal(
    (await post({ ...note, version: 1, state: "Resolved" }, path)).status,
    200,
  );
  const history = await (
    await fetch(url, { headers: { cookie: admin } })
  ).json();
  const latest = history.find((t) => t._id === trace._id);
  assert.equal(latest.notes.length, 2);
  assert.equal(latest.state, "Resolved");
});

test("out-of-order traces normalize before analysis", () => {
  const source = examples[0];
  const reversed = validate({ ...source, spans: [...source.spans].reverse() });
  assert.deepEqual(analyze(reversed), analyze(source));
});
test("rejects a disconnected cycle even if all timings fit", () => {
  const span = { service: "api", operation: "call", start: 0, duration: 10 };
  const trace = {
    name: "loop",
    spans: [
      { ...span, id: "root" },
      { ...span, id: "a", parent: "b" },
      { ...span, id: "b", parent: "a" },
    ],
  };
  assert.throws(() => validate(trace), /Circular/);
  trace.spans[1].parent = null;
  assert.throws(() => validate(trace), /one root/);
});
test("OTLP import keeps short calls and strips unrelated metadata", () => {
  const input = structuredClone(cart);
  input.resourceSpans.reverse();
  input.resourceSpans[0].scopeSpans[0].spans[0].attributes = [
    { key: "secret" },
  ];
  const result = parseTrace(input);
  assert.equal(result.name, "GET /cart");
  assert.deepEqual(
    result.spans.map((s) => [s.start, s.duration]),
    [
      [0, 280],
      [15, 255],
      [17, 1],
    ],
  );
  assert.ok(!JSON.stringify(result).includes("secret"));
});
test("OTLP rejects mixed traces, missing parents and malformed times", () => {
  for (const patch of [
    { traceId: "a".repeat(32) },
    { parentSpanId: "b".repeat(16) },
    { startTimeUnixNano: 123 },
    { endTimeUnixNano: "1780000000269500001" },
    { spanId: "0".repeat(16) },
  ]) {
    const input = structuredClone(cart);
    Object.assign(input.resourceSpans[2].scopeSpans[0].spans[0], patch);
    assert.throws(() => parseTrace(input), { status: 400 });
  }
});
