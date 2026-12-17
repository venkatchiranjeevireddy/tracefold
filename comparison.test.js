import test from "node:test";
import assert from "node:assert/strict";
import { compare } from "./comparison.js";
import { examples } from "./examples.js";
import { validate } from "./trace.js";
const simple = (duration, children = []) =>
  validate({
    name: "GET /",
    spans: [
      { id: "root", service: "api", operation: "GET /", start: 0, duration },
      ...children,
    ],
  });
const child = (id, start, duration, parent = "root") => ({
  id,
  start,
  duration,
  parent,
  service: "db",
  operation: "read",
});
test("sample comparison isolates the payment delay", () => {
  const result = compare(examples[0], examples);
  assert.equal(result.reference, 380);
  assert.equal(result.delta, 900);
  assert.equal(result.rows[0].service, "payments");
  assert.equal(result.rows[0].delta, 900);
  assert.equal(result.rows.filter((r) => r.delta).length, 1);
});
test("median excludes current request, failures, fixtures and unrelated roots", () => {
  const current = simple(100);
  const other = simple(90);
  other.spans[0].service = "cdn";
  const failed = simple(500);
  failed.spans[0].error = "Timeout";
  const group = [current, other, failed, { ...simple(200), sample: true }];
  assert.equal(compare(current, group), null);
  const r = compare(current, [
    ...group,
    simple(3),
    simple(10),
    simple(40),
    simple(1000),
  ]);
  assert.equal(r.count, 4);
  assert.equal(r.reference, 25);
});
test("retry totals contribute once per request and missing operations stay distinct", () => {
  const a = simple(100, [child("first", 5, 5), child("again", 20, 15)]);
  const b = simple(100, [child("single", 20, 8)]);
  const c = simple(100);
  const row = compare(a, [b, c]).rows.find((r) => r.service === "db");
  assert.deepEqual(
    [row.self, row.typical, row.delta, row.count],
    [20, 8, 12, 1],
  );
  assert.equal(compare(c, [b]).rows.find((r) => r.service === "db").self, null);
  assert.equal(
    compare(b, [c]).rows.find((r) => r.service === "db").typical,
    null,
  );
});
test("the same operation under different parents is compared separately", () => {
  const a = simple(100, [
    child("outer", 0, 50),
    child("inner", 20, 10, "outer"),
  ]);
  const b = simple(100, [
    child("other", 0, 50),
    child("nested", 20, 5, "other"),
  ]);
  const changes = compare(a, [b])
    .rows.filter((r) => r.service === "db")
    .map((r) => r.delta);
  assert.deepEqual(
    changes.sort((x, y) => x - y),
    [-5, 5],
  );
});
test("operation medians are correct for even and odd reference counts", () => {
  const current = simple(100, [child("current", 10, 50)]);
  const refs = [10, 20, 30, 40].map((duration, i) =>
    simple(100, [child("even-" + i, 10, duration)]),
  );
  const row = (traces) =>
    compare(current, traces).rows.find((entry) => entry.service === "db");
  assert.equal(row(refs).typical, 25);
  assert.equal(row(refs.slice(0, 3)).typical, 20);
});
