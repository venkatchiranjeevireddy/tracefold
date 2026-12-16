import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutCalls, orderRequests } from "./topology.js";
import { analyze } from "./trace.js";
import { examples } from "./examples.js";

test("the highlighted payment path excludes its siblings and token lookup", () => {
  const { nodes, columns, lanes } = layoutCalls(analyze(examples[0]).rows, "5");
  assert.deepEqual(
    nodes.filter((n) => n.highlight).map((n) => n.span.service),
    ["gateway", "orders", "payments"],
  );
  assert.equal(columns, 4);
  assert.equal(lanes, 5);
  for (let depth = 0; depth < columns; depth++) {
    const positions = nodes
      .filter((n) => n.span.depth === depth)
      .map((n) => n.lane);
    assert.equal(new Set(positions).size, positions.length);
  }
});
test("repeated services can be selected independently", () => {
  const rows = analyze(examples[2]).rows;
  const selected = rows.at(-1);
  const { nodes } = layoutCalls(rows, selected.id);
  assert.deepEqual(
    nodes.filter((n) => n.highlight).map((n) => n.span.operation),
    ["POST /login", "Validate credentials", "Check hash"],
  );
});
test("duration and count ordering preserve the server order for ties", () => {
  const original = [...examples];
  assert.deepEqual(
    orderRequests(examples, "Slowest").map((t) => t.spans[0].duration),
    [1280, 712, 506, 380, 243, 184],
  );
  assert.deepEqual(orderRequests(examples, "Most calls").slice(0, 2), [
    original[0],
    original[5],
  ]);
  assert.deepEqual(examples, original);
});
