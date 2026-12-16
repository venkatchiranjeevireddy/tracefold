import React, { useRef, useEffect, useMemo } from "react";
import { layoutCalls } from "./topology.js";
import { ArrowRight, Layers, TriangleAlert, Crosshair } from "lucide-react";

const step = 194,
  pitch = 80,
  width = 148,
  height = 56;
const x = (node) => node.span.depth * step + 22;
const y = (node) => node.lane * pitch + 18;
function route(parent, child) {
  const start = x(parent) + width,
    end = x(child),
    middle = (start + end) / 2;
  const a = y(parent) + height / 2,
    b = y(child) + height / 2;
  return `M${start},${a} C${middle},${a} ${middle},${b} ${end},${b}`;
}

export default function CallMap({ rows, span, select, jump }) {
  const { nodes, columns, lanes } = useMemo(
    () => layoutCalls(rows, span.id),
    [rows, span.id],
  );
  const canvas = useRef();
  function center() {
    const area = canvas.current,
      button = area.querySelector("[aria-pressed=true]");
    area.scrollLeft =
      button.offsetLeft - (area.clientWidth - button.offsetWidth) / 2;
    area.scrollTop =
      button.offsetTop - (area.clientHeight - button.offsetHeight) / 2;
  }
  useEffect(center, [span.id]);
  const selected = nodes.filter((n) => n.highlight);
  return (
    <div className="topology">
      <div className="mapTools">
        <span>
          <Layers /> {rows.length} calls · {columns} levels
        </span>
        <button onClick={center}>
          <Crosshair />
          Center
        </button>
      </div>
      <div className="mapCanvas" ref={canvas}>
        <div
          className="tree"
          style={{ width: columns * step, height: lanes * pitch + 12 }}
        >
          <svg aria-hidden="true" width="100%" height="100%">
            {nodes.flatMap((parent) =>
              parent.children.map((child) => (
                <path
                  key={child.span.id}
                  className={child.highlight ? "hot" : ""}
                  d={route(parent, child)}
                />
              )),
            )}
          </svg>
          {nodes.map((node) => {
            const s = node.span;
            return (
              <button
                key={s.id}
                title={s.service + " / " + s.operation}
                className={"callNode" + (s.error ? " fault" : "")}
                style={{
                  "--depth": Math.min(s.depth, 7),
                  left: x(node),
                  top: y(node),
                  width,
                  height,
                }}
                aria-pressed={span.id === s.id}
                onClick={() => select(s.id)}
              >
                <strong>{s.service}</strong>
                <small>{s.duration.toLocaleString("en-US")} ms</small>
                {s.error && <TriangleAlert />}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mapTrail">
        <div aria-label="Call path">
          {selected.map(({ span: s }, i) => (
            <React.Fragment key={s.id}>
              {i > 0 && <ArrowRight />}
              <button onClick={() => select(s.id)}>{s.service}</button>
            </React.Fragment>
          ))}
        </div>
        <button onClick={() => jump(span.id)}>
          View timing <ArrowRight />
        </button>
      </div>
    </div>
  );
}
