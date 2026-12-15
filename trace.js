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
  const spans = input.spans.map((s, k) => {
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
    const parent = s.parent ?? null;
    if (!k && (parent !== null || start !== 0))
      fail("Start with a root span at 0 ms.");
    if (k) {
      const p = ids.get(parent);
      if (!p) fail("List each parent before its children. Check " + id + ".");
      if (start < p.start || start + duration > p.start + p.duration)
        fail("Span " + id + " extends outside its parent.");
    }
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
  return { name, spans };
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
