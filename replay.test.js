import test from "node:test";
import assert from "node:assert/strict";
import { activeAt, concurrency } from "./replay.js";
import { examples } from "./examples.js";
test("adjacent calls do not create a false peak", () => {
  const spans = [
    { start: 0, duration: 10 },
    { start: 10, duration: 5 },
  ];
  assert.equal(concurrency(spans).peak, 1);
  assert.equal(activeAt(spans[0], 10), false);
  assert.equal(activeAt(spans[1], 10), true);
});
test("the checkout timeline agrees with every individual call at each millisecond", () => {
  const { spans } = examples[0];
  const { peak, points } = concurrency(spans);
  assert.equal(peak, 4);
  for (let t = 0; t <= 1280; t++) {
    assert.equal(
      points.findLast((p) => p.time <= t).count,
      spans.filter((s) => activeAt(s, t)).length,
    );
  }
});
