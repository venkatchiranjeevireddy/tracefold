// Every leaf gets a lane. Place each caller midway between its outermost children.
// Span IDs stay distinct even when retries hit the same service.
export function layoutCalls(rows, selected) {
  const calls = new Map(
    rows.map((span) => [span.id, { span, children: [], highlight: false }]),
  );
  for (const call of calls.values())
    if (call.span.parent !== null)
      calls.get(call.span.parent).children.push(call);
  let lanes = 0;
  function place(call) {
    const { children } = call;
    children.forEach(place);
    call.lane = children.length
      ? (children[0].lane + children.at(-1).lane) / 2
      : lanes++;
    call.highlight =
      call.span.id === selected || children.some((child) => child.highlight);
  }
  place(calls.get(rows[0].id));
  return {
    nodes: [...calls.values()],
    lanes,
    columns: 1 + Math.max(...rows.map((row) => row.depth)),
  };
}

export function orderRequests(traces, order) {
  if (order === "Slowest")
    return [...traces].sort(
      (a, b) => b.spans[0].duration - a.spans[0].duration,
    );
  if (order === "Most calls")
    return [...traces].sort((a, b) => b.spans.length - a.spans.length);
  return traces;
}
