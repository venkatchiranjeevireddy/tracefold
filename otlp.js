import { validate } from "./trace.js";

function requireField(ok, message) {
  if (!ok) throw Object.assign(new Error(message), { status: 400 });
}
function id(value, size) {
  requireField(
    typeof value === "string" &&
      value.length === size &&
      /^[0-9a-f]+$/i.test(value) &&
      !/^0+$/.test(value),
    "Invalid OpenTelemetry ID.",
  );
  return value.toLowerCase();
}
function nanos(value) {
  requireField(
    typeof value === "string" &&
      /^\d{1,20}$/.test(value) &&
      BigInt(value) <= 18446744073709551615n,
    "Use nanosecond timestamps as decimal strings.",
  );
  return BigInt(value);
}

// Accept a single OTLP/JSON trace. Only retain fields used by the explorer.
export function parseTrace(data) {
  if (data?.resourceSpans === undefined) return validate(data);
  requireField(Array.isArray(data.resourceSpans), "Expected resourceSpans.");
  let traceId;
  const calls = new Map();
  for (const group of data.resourceSpans) {
    const attributes = group?.resource?.attributes;
    const service =
      Array.isArray(attributes) &&
      attributes.find((a) => a?.key === "service.name")?.value?.stringValue;
    requireField(
      typeof service === "string" && Array.isArray(group.scopeSpans),
      "Every resource needs service.name and scopeSpans.",
    );
    for (const scope of group.scopeSpans) {
      requireField(
        Array.isArray(scope?.spans),
        "Expected spans in each scope.",
      );
      for (const s of scope.spans) {
        const key = id(s?.spanId, 16);
        const trace = id(s.traceId, 32);
        traceId ??= trace;
        requireField(trace === traceId, "Import one trace at a time.");
        requireField(
          calls.size < 100 && !calls.has(key),
          "Use up to 100 unique spans.",
        );
        const parent =
          s.parentSpanId == null || s.parentSpanId === ""
            ? null
            : id(s.parentSpanId, 16);
        const start = nanos(s.startTimeUnixNano),
          end = nanos(s.endTimeUnixNano);
        requireField(end > start, "Each span must end after it starts.");
        calls.set(key, {
          id: key,
          parent,
          service,
          operation: s.name,
          start,
          end,
          error:
            s.status?.code === 2
              ? s.status.message || "Error reported by service"
              : "",
        });
      }
    }
  }
  const roots = [...calls.values()].filter((x) => !x.parent);
  requireField(roots.length === 1, "Include exactly one complete trace root.");
  const root = roots[0];
  const spans = [...calls.values()].map(({ start, end, ...span }) => {
    const caller = calls.get(span.parent);
    if (span.parent)
      requireField(
        caller && caller.start <= start && caller.end >= end,
        "Check parent IDs and nested timestamps.",
      );
    // Subtract epoch times before converting to milliseconds. Round outwards
    // so even a call shorter than one millisecond remains visible.
    const offset = (start - root.start) / 1000000n;
    return {
      ...span,
      start: Number(offset),
      duration: Number((end - root.start + 999999n) / 1000000n - offset),
    };
  });
  return validate({ name: root.operation, spans });
}
