// A span covers [start, start + duration) in milliseconds from the request start.
export function validate(input) {
  const fail = (message) => {
    throw Object.assign(new Error(message), { status: 400 });
  };
  function label(s, max = 64) {
    if (typeof s !== "string" || !s.trim() || s.length > max)
      fail("Provide a nonempty name up to " + max + " characters.");
    return s.trim();
  }
  const name = label(input?.name, 96);
  if (
    !Array.isArray(input.spans) ||
    !input.spans.length ||
    input.spans.length > 100
  )
    fail("Provide between 1 and 100 spans.");
  const ids = new Map();
  const spans = input.spans.map((s) => {
    const id = label(s?.id, 32);
    if (ids.has(id)) fail("Duplicate span ID: " + id);
    const { start, duration } = s;
    if (
      !Number.isSafeInteger(start) ||
      start < 0 ||
      !Number.isSafeInteger(duration) ||
      duration < 1 ||
      start + duration > 3600000
    )
      fail("Span times must be whole milliseconds within one hour.");
    const parent = s.parent == null ? null : label(s.parent, 32);
    if (s.error !== undefined && typeof s.error !== "string")
      fail("Error must be a string.");
    const span = {
      id,
      parent,
      service: label(s.service, 36),
      operation: label(s.operation),
      start,
      duration,
      error: s.error ? label(s.error, 240) : "",
    };
    ids.set(id, span);
    return span;
  });
  const roots = spans.filter((s) => s.parent === null);
  if (roots.length !== 1 || roots[0].start !== 0)
    fail("Provide one root span starting at 0 ms.");
  const children = new Map(spans.map((s) => [s.id, []]));
  for (const s of spans) {
    if (!s.parent) continue;
    const p = ids.get(s.parent);
    if (!p) fail("Unknown parent for " + s.id + ".");
    if (s.start < p.start || s.start + s.duration > p.start + p.duration)
      fail("Span " + s.id + " extends outside its parent.");
    children.get(p.id).push(s);
  }
  // With exactly one parent per non-root, unreachable nodes imply a cycle.
  const ordered = [roots[0]];
  for (const node of ordered) ordered.push(...children.get(node.id));
  if (ordered.length !== spans.length) fail("Circular span dependency.");
  return { name, spans: ordered };
}

// Count overlapping child intervals once. Subtracting each child separately
// would understate the parent's exclusive time when calls run in parallel.
export function analyze(trace) {
  const children = new Map(trace.spans.map((s) => [s.id, []]));
  for (const span of trace.spans)
    if (span.parent) children.get(span.parent).push(span);
  const rows = [];
  function visit(span, depth) {
    const nested = children.get(span.id).sort((a, b) => a.start - b.start);
    let end = span.start,
      covered = 0;
    for (const s of nested) {
      const until = s.start + s.duration;
      covered += Math.max(0, until - Math.max(end, s.start));
      end = Math.max(end, until);
    }
    rows.push({ ...span, depth, self: span.duration - covered });
    nested.forEach((s) => visit(s, depth + 1));
  }
  visit(trace.spans[0], 0);
  const slowest = rows.reduce((a, b) => (a.self >= b.self ? a : b));
  const errors = rows.filter((s) => s.error);
  return { rows, slowest, errors, duration: rows[0].duration };
}
