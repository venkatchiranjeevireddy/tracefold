import React from "react";
const value = (n) => (n == null ? "—" : n.toLocaleString("en-US"));
export default function Changes({ result, jump }) {
  const max = Math.max(
    1,
    ...result.rows.flatMap((r) => [r.self || 0, r.typical || 0]),
  );
  return (
    <div className="changes">
      <div className="legend">
        <strong>Self time by call path</strong>
        <span>
          <i />
          Selected
        </span>
        <span>
          <i />
          Median
        </span>
      </div>
      <p>
        Time outside child calls, in milliseconds. Select an operation to locate
        it in the waterfall.
      </p>
      <div className="change labels">
        <span>Operation</span>
        <span></span>
        <span>Selected</span>
        <span>Median</span>
        <span>Change</span>
      </div>
      {result.rows.map((r) => (
        <button
          key={r.key}
          className="change"
          disabled={!r.ids.length}
          onClick={() => jump(r.ids[0])}
        >
          <div>
            <strong>
              {r.service} · {r.operation}
            </strong>
            <small>
              {r.path
                .slice(0, -1)
                .map(([s, op]) => s + " / " + op)
                .join(" → ") || "Root"}
              {r.ids.length > 1 ? " · " + r.ids.length + " calls" : ""} ·{" "}
              {r.count}/{result.count} references
            </small>
          </div>
          <div className="pair">
            {[r.self, r.typical].map((n, k) => (
              <div key={k} style={{ width: ((n || 0) * 100) / max + "%" }} />
            ))}
          </div>
          <small>{value(r.self)}</small>
          <small>{value(r.typical)}</small>
          <small
            className={r.delta > 0 ? "increase" : r.delta < 0 ? "decrease" : ""}
          >
            {r.delta == null
              ? r.self == null
                ? "Absent"
                : "New"
              : (r.delta > 0 ? "+" : "") + value(r.delta)}
          </small>
        </button>
      ))}
      <p>
        Repeated calls on the same path are grouped. Medians use only requests
        containing that path. Parallel operations can overlap, so row changes
        may not add up to the total.
      </p>
    </div>
  );
}
