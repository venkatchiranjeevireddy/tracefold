import { analyze } from "./trace.js";

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Match a call by its ancestor chain. Repeated siblings with the same
// operation get one total per trace, so retries cannot skew the sample count.
function operations(trace) {
  const paths = new Map(),
    groups = new Map();
  for (const span of analyze(trace).rows) {
    const path = [
      ...(paths.get(span.parent) || []),
      [span.service, span.operation],
    ];
    paths.set(span.id, path);
    const key = JSON.stringify(path);
    const group = groups.get(key) || {
      service: span.service,
      operation: span.operation,
      ids: [],
      self: 0,
      path,
    };
    group.ids.push(span.id);
    group.self += span.self;
    groups.set(key, group);
  }
  return groups;
}

export function compare(trace, all) {
  const baseline = all.filter(
    (t) =>
      t !== trace &&
      (!trace._id || t._id !== trace._id) &&
      Boolean(t.sample) === Boolean(trace.sample) &&
      t.name === trace.name &&
      t.spans[0].service === trace.spans[0].service &&
      t.spans[0].operation === trace.spans[0].operation &&
      !t.spans.some((s) => s.error),
  );
  if (!baseline.length) return null;
  const reference = median(baseline.map((t) => t.spans[0].duration));
  const previous = baseline.map(operations);
  const active = operations(trace);
  const keys = new Set([
    ...active.keys(),
    ...previous.flatMap((m) => [...m.keys()]),
  ]);
  const rows = [...keys].map((key) => {
    const item = active.get(key);
    const matches = previous.map((m) => m.get(key)).filter(Boolean);
    const { service, operation, path } = item || matches[0];
    const typical = matches.length ? median(matches.map((g) => g.self)) : null;
    return {
      key,
      service,
      operation,
      path,
      ids: item?.ids || [],
      self: item?.self ?? null,
      typical,
      count: matches.length,
      delta: item && typical !== null ? item.self - typical : null,
    };
  });
  rows.sort(
    (a, b) =>
      (b.delta === null ? -1 : Math.abs(b.delta)) -
        (a.delta === null ? -1 : Math.abs(a.delta)) ||
      a.key.localeCompare(b.key),
  );
  return {
    count: baseline.length,
    reference,
    delta: trace.spans[0].duration - reference,
    rows,
  };
}
