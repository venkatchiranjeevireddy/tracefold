// Intervals are half open so a call ending at t is gone before the next starts.
export function activeAt(span, time) {
  return span.start <= time && time < span.start + span.duration;
}

export function concurrency(spans) {
  const changes = new Map();
  for (const { start, duration } of spans) {
    changes.set(start, (changes.get(start) || 0) + 1);
    const end = start + duration;
    changes.set(end, (changes.get(end) || 0) - 1);
  }
  let count = 0,
    peak = 0;
  const points = [];
  for (const time of [...changes.keys()].sort((a, b) => a - b)) {
    count += changes.get(time);
    peak = Math.max(peak, count);
    points.push({ time, count });
  }
  return { peak, points };
}
