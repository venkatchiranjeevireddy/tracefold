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
  assert.equal(await traces.countDocuments(), 6);
  const server = createApp(traces).listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/traces";
  const post = (body, path = "") =>
    fetch(url + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  assert.equal((await post({ spans: [] })).status, 400);
  assert.equal((await post({ name: "x".repeat(140000) })).status, 413);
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
  assert.equal(conflict.latest.version, 1);
  assert.equal(conflict.latest.notes[0].text, note.text);
  assert.equal(
    (await post({ ...note, version: 1, state: "Resolved" }, path)).status,
    200,
  );
  const [latest] = await (await fetch(url)).json();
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
