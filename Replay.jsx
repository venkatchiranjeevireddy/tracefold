import React, { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, RotateCcw } from "lucide-react";
import { concurrency } from "./replay.js";

export default function Replay({ spans, duration, position, seek, blocked }) {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const cursor = useRef(0);
  const { peak, points } = useMemo(() => concurrency(spans), [spans]);
  const now = position ?? 0;
  const count = points.findLast((p) => p.time <= now)?.count ?? 0;
  const x = (t) => (1000 * t) / duration;
  const shape =
    "M0 39" +
    points
      .map((p) => " H" + x(p.time) + " V" + (39 - (35 * p.count) / peak))
      .join("");
  function move(t) {
    cursor.current = t ?? 0;
    seek(t);
  }
  function stopAt(t) {
    setPlaying(false);
    move(t);
  }
  useEffect(() => {
    if (blocked) setPlaying(false);
    if (!playing || blocked) return;
    const start = performance.now(),
      offset = cursor.current;
    let frame;
    // Normalize to six seconds so even a sub-second trace can be inspected.
    function tick(clock) {
      const t = Math.min(
        duration,
        offset + (Math.max(0, clock - start) * duration * speed) / 6000,
      );
      cursor.current = t;
      seek(t);
      if (t < duration) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, blocked, duration, speed, seek]);
  return (
    <div className="replay">
      <div className="transport">
        <button
          className="play"
          aria-label={playing ? "Pause replay" : "Play trace"}
          title={playing ? "Pause" : "Play trace"}
          onClick={() => {
            if (now >= duration || position === null) move(0);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause /> : <Play />}
        </button>
        <button
          title="Reset replay"
          aria-label="Reset replay"
          onClick={() => stopAt(null)}
        >
          <RotateCcw />
        </button>
        <select
          aria-label="Replay speed"
          title="One replay takes six seconds at 1×"
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
        >
          {[0.5, 1, 2].map((v) => (
            <option value={v} key={v}>
              {v}×
            </option>
          ))}
        </select>
      </div>
      <div className="scrub">
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 42"
          preserveAspectRatio="none"
        >
          <defs>
            <pattern
              id="stripes"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
            >
              <path d="M0 7L7 0" stroke="currentColor" opacity=".4" />
            </pattern>
          </defs>
          <path d={shape + " Z"} fill="url(#stripes)" />
          <path
            d={shape}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <input
          type="range"
          min="0"
          max={duration}
          value={Math.floor(now)}
          aria-label="Trace position"
          aria-valuetext={
            Math.floor(now) + " milliseconds, " + count + " active spans"
          }
          onChange={(e) => stopAt(+e.target.value)}
          onPointerDown={() => setPlaying(false)}
        />
      </div>
      <div className="readout">
        <strong>
          {position === null ? "Peak " + peak : count + " active"}
        </strong>
        <small>
          {position === null
            ? "Concurrent spans"
            : Math.floor(now).toLocaleString("en-US") + " ms"}
        </small>
      </div>
    </div>
  );
}
