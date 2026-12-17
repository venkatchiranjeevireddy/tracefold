import CallMap from "./CallMap.jsx";
import { orderRequests } from "./topology.js";
import {
  Waypoints,
  ChartNoAxesGantt,
  ChartColumn,
  ArrowRight,
  RotateCcw,
  History,
  FilePlus2,
  CircleCheck,
} from "lucide-react";
import cart from "./cart.otlp.json";
import Access from "./Access.jsx";
import { motion, MotionConfig, useReducedMotion } from "motion/react";
import Replay from "./Replay.jsx";
import { activeAt } from "./replay.js";
import { Sun, Moon, ArrowUpRight } from "lucide-react";
import Changes from "./Changes.jsx";
import { compare } from "./comparison.js";
import React, { useMemo, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpFromLine,
  Download,
  RefreshCw,
  Search,
  X,
  Activity,
  NotebookPen,
  TriangleAlert,
  Route,
  Clock3,
} from "lucide-react";
import "@fontsource-variable/inter/wght.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "./style.css";
import { parseTrace } from "./otlp.js";
import { analyze } from "./trace.js";
import { examples } from "./examples.js";

const colors = [
  "#6d92f7",
  "#36b493",
  "#9478eb",
  "#d6a447",
  "#48b6d4",
  "#d887a5",
  "#80ab61",
  "#8999a3",
];
const enter = { opacity: 1, y: 0 };
const easing = [0.32, 0.72, 0, 1];
const ms = (n) => n.toLocaleString("en-US") + " ms";
function download(name, data) {
  const url = URL.createObjectURL(
    new Blob([data], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function api(path = "", body) {
  const res = await fetch("/api/traces" + path, {
    signal: AbortSignal.timeout(9000),
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (res.status === 401) window.dispatchEvent(new Event("signedout"));
  const json = await res.json();
  if (!res.ok)
    throw Object.assign(new Error(json.error), { latest: json.latest });
  return json;
}
function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="between">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
function Import({ close, done, demo }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function upload(e) {
    e.preventDefault();
    setBusy(true);
    try {
      if (new Blob([value]).size > 131072)
        throw Error("Choose a JSON file under 128 KB.");
      const data = parseTrace(JSON.parse(value));
      done(
        demo
          ? {
              ...data,
              createdAt: new Date(),
              _id: crypto.randomUUID(),
              notes: [],
              version: 0,
              state: "Unreviewed",
            }
          : await api("", data),
      );
    } catch (err) {
      setError(
        err instanceof SyntaxError
          ? "Invalid JSON. Check the example format."
          : err.message,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Import trace"
      close={() => {
        if (!busy) close();
      }}
    >
      <p>
        Choose one Tracefold or OpenTelemetry (OTLP) JSON trace. Remove personal
        data and secrets first.
      </p>
      <form onSubmit={upload}>
        <input
          type="file"
          accept=".json,application/json"
          aria-label="Choose JSON file"
          onChange={async (e) => {
            const f = e.target.files[0];
            if (!f) return;
            setError("");
            setValue("");
            if (f.size > 131072) return setError("File exceeds 128 KB.");
            try {
              setValue(await f.text());
            } catch {
              setError("Cannot read file.");
            }
          }}
        />
        <textarea
          aria-label="Trace JSON"
          placeholder="Or paste trace JSON here"
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        {error && <p role="alert">{error}</p>}
        <div className="between">
          <button
            type="button"
            onClick={() => {
              setValue(JSON.stringify(examples[1], null, 2));
              setError("");
            }}
          >
            Load example
          </button>
          <button
            type="button"
            onClick={() => {
              setValue(JSON.stringify(cart, null, 2));
              setError("");
            }}
          >
            OTLP sample
          </button>
          <button disabled={busy} className="primary">
            Import
          </button>
        </div>
      </form>
    </Modal>
  );
}
function Investigation({ demo, viewer, trace, span, done, close }) {
  const [snapshot, setLatest] = useState(trace);
  const latest = trace.version > snapshot.version ? trace : snapshot;
  const [reviewed, setReviewed] = useState(trace.version);

  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    if (latest.version > reviewed) {
      setReview(true);
      setBusy(false);
      return;
    }
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    if (fields.text.trim().length < 4) {
      setError("Write a finding of at least four characters.");
      setBusy(false);
      return;
    }
    if (demo) {
      done({
        ...trace,
        state: fields.state,
        version: trace.version + 1,
        notes: [
          ...trace.notes,
          { ...fields, spanId: span.id, author: "Demo", at: new Date() },
        ],
      });
      return;
    }
    try {
      done(
        await api("/" + trace._id + "/notes", {
          ...fields,
          version: latest.version,
          spanId: span.id,
        }),
      );
    } catch (err) {
      if (err.latest) {
        setLatest(err.latest);
        setReview(true);
      }
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Investigation"
      close={() => {
        if (!busy) {
          if (latest.version > trace.version) done(latest);
          else close();
        }
      }}
    >
      <h3>{trace.name}</h3>
      {latest.notes.map((n, k) => (
        <article key={k}>
          <strong>{n.state}</strong> ·{" "}
          {trace.spans.find((s) => s.id === n.spanId)?.operation}
          <p>{n.text}</p>
          <small>
            {n.author && n.author + " · "}
            {new Date(n.at).toLocaleString()}
          </small>
        </article>
      ))}
      {!viewer && latest.version > reviewed && (
        <p role="status" className="changed">
          A teammate added a finding. Review the update before saving your
          draft.
        </p>
      )}
      {viewer ? (
        <p>Read-only access · {latest.notes.length} findings</p>
      ) : (
        <form onSubmit={submit}>
          <label>
            Status
            <select
              name="state"
              defaultValue={
                trace.state === "Resolved" ? "Resolved" : "Investigating"
              }
            >
              <option>Investigating</option>
              <option>Resolved</option>
            </select>
          </label>
          <label>
            Finding for {span.service} · {span.operation}
            <textarea
              name="text"
              required
              minLength="4"
              maxLength="800"
              placeholder="What did you observe? What should be checked next?"
            />
          </label>
          {error && <p role="alert">{error}</p>}
          {review && (
            <button
              type="button"
              onClick={() => {
                setReviewed(latest.version);
                setReview(false);
                setError("");
              }}
            >
              I reviewed the new findings
            </button>
          )}
          <button disabled={busy || review} className="primary">
            Save finding
          </button>
        </form>
      )}
    </Modal>
  );
}
function Waterfall({ demo, viewer, trace, traces, save, lock, target }) {
  const { rows, errors, slowest, duration } = useMemo(
    () => analyze(trace),
    [trace],
  );
  const [position, seek] = useState(null);
  const [replayKey, restart] = useState(0);
  const reduced = useReducedMotion();
  const [selected, setSelected] = useState((errors[0] || slowest).id);
  const [modal, setModal] = useState(false);

  const comparison = useMemo(() => compare(trace, traces), [trace, traces]);
  const [tour, guide] = useState(-1);
  const [mode, setMode] = useState(demo ? "Call map" : "Waterfall");
  const [focus, setFocus] = useState("");
  const visibleRows = rows.filter(
    (s) =>
      !focus ||
      [s.operation, s.service, s.error]
        .join(" ")
        .toLowerCase()
        .includes(focus.toLowerCase()),
  );
  const span =
    visibleRows.find((s) => s.id === selected) || visibleRows[0] || rows[0];
  const jump = (id) => {
    guide(-1);
    restart((k) => k + 1);
    seek(null);
    setFocus("");
    setSelected(id);
    setMode("Waterfall");
    requestAnimationFrame(() =>
      document.querySelector(".span[aria-pressed=true]")?.focus(),
    );
  };
  useEffect(() => {
    if (modal) lock(trace._id);
    return () => {
      if (modal) lock("");
    };
  }, [modal, trace._id, lock]);
  useEffect(() => {
    if (target?.id === trace._id && target.spanId) {
      setFocus("");
      setSelected(target.spanId);
      setMode("Waterfall");
      setModal(true);
    }
  }, [target]);
  const lead = comparison?.rows.find((r) => r.delta > 0);
  const services = [...new Set(rows.map((s) => s.service))];
  return (
    <motion.section
      className="board"
      initial={reduced ? false : { opacity: 0, y: 7 }}
      animate={enter}
      transition={{ duration: 0.28, ease: easing }}
    >
      <div className="overview">
        <div className="between">
          <div className="name">
            <h2>{trace.name}</h2>
            <span className={errors.length ? "bad" : "good"}>
              {errors.length ? "Error" : "OK"}
            </span>
          </div>
          <div className="actions">
            {demo && trace._id === "1" && tour < 0 && (
              <button
                className="tourStart"
                onClick={() => {
                  guide(0);
                  setSelected("5");
                  seek(null);
                  setMode("Call map");
                  setFocus("");
                }}
              >
                Walkthrough
              </button>
            )}
            <button
              aria-label="Export trace"
              title="Export trace JSON"
              onClick={() =>
                download(
                  "trace-" + trace._id + ".json",
                  JSON.stringify(
                    { name: trace.name, spans: trace.spans },
                    null,
                    2,
                  ),
                )
              }
            >
              <Download />
            </button>
          </div>
        </div>
        <div className="metrics">
          <span>
            <Clock3 />
            {ms(duration)}
          </span>
          <span>{rows.length} spans</span>
          <span>{services.length} services</span>
          <span>{trace.state}</span>
        </div>
      </div>
      {demo && trace._id === "1" && tour >= 0 && (
        <div className="walk" aria-live="polite">
          <div>
            <small>CHECKOUT · {tour + 1} / 3</small>
            <button aria-label="End walkthrough" onClick={() => guide(-1)}>
              <X />
            </button>
          </div>
          <div>
            <p>
              {
                [
                  "The checkout took 1,280 ms. Follow the highlighted path from the gateway to payments.",
                  "Payments spent 988 ms outside its child calls. A successful checkout spent 88 ms on the same work.",
                  "The payment span reports a timeout. Record what you observed so the next responder knows where to start.",
                ][tour]
              }
            </p>
            <button
              onClick={() => {
                setSelected("5");
                setFocus("");
                seek(null);
                if (tour === 0) {
                  guide(1);
                  setMode("Compare");
                } else if (tour === 1) {
                  guide(2);
                  setMode("Waterfall");
                } else {
                  guide(-1);
                  setModal(true);
                }
              }}
            >
              {["Check difference", "Inspect timing", "Write a finding"][tour]}
              <ArrowRight />
            </button>
          </div>
        </div>
      )}
      {comparison && tour < 0 && (
        <div className="compareHeader">
          <div>
            <small>
              MEDIAN · {comparison.count}{" "}
              {comparison.count === 1 ? "REQUEST" : "REQUESTS"}
            </small>
            <div className="changeValue">
              <strong>{ms(comparison.reference)}</strong>
              <span
                className={
                  comparison.delta > 0
                    ? "increase"
                    : comparison.delta < 0
                      ? "decrease"
                      : ""
                }
              >
                {comparison.delta > 0 ? "+" : ""}
                {ms(comparison.delta)}
              </span>
            </div>
          </div>
          {lead && (
            <button className="lead" onClick={() => jump(lead.ids[0])}>
              <small>LARGEST SELF-TIME INCREASE</small>
              <strong>
                {lead.service} · +{ms(lead.delta)} <ArrowUpRight />
              </strong>
            </button>
          )}
        </div>
      )}
      <div className="modes">
        {["Waterfall", "Call map", "Compare"].map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              guide(-1);
              if (m !== mode) {
                seek(null);
                setSelected(span.id);
                setFocus("");
              }
              setMode(m);
            }}
            disabled={m === "Compare" && !comparison}
          >
            {m === "Call map" ? (
              <Waypoints />
            ) : m === "Waterfall" ? (
              <ChartNoAxesGantt />
            ) : (
              <ChartColumn />
            )}
            {m}
          </button>
        ))}
        {mode === "Waterfall" && (
          <input
            type="search"
            aria-label="Filter spans"
            value={focus}
            placeholder="Filter spans"
            onChange={(e) => setFocus(e.target.value)}
          />
        )}
      </div>
      {!comparison && mode === "Waterfall" && (
        <p className="noRef">
          Comparison needs another successful{" "}
          {trace.sample ? "sample" : "import"} with the same request name and
          root operation.
        </p>
      )}
      {mode === "Compare" && comparison ? (
        <Changes result={comparison} jump={jump} />
      ) : (
        <>
          {mode === "Call map" ? (
            <CallMap rows={rows} span={span} select={setSelected} jump={jump} />
          ) : (
            <>
              <Replay
                key={replayKey}
                spans={trace.spans}
                duration={duration}
                position={position}
                seek={seek}
                blocked={modal}
              />
              <div className="scroll">
                <div className="chart">
                  <div className="grid axis">
                    <span>SERVICE / OPERATION</span>
                    <div className="scale">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <small key={i}>{Math.round((duration * i) / 4)}</small>
                      ))}
                    </div>
                    <span>TIME (MS)</span>
                  </div>
                  {!visibleRows.length && (
                    <p className="noRef">
                      No matching spans. Clear the filter to see all operations.
                    </p>
                  )}
                  {visibleRows.map((s) => {
                    const color = s.error
                      ? "var(--error-bar)"
                      : colors[services.indexOf(s.service) % colors.length];
                    return (
                      <button
                        key={s.id}
                        aria-pressed={span.id === s.id}
                        data-playing={
                          position === null ? undefined : activeAt(s, position)
                        }
                        className="grid span"
                        onClick={() => setSelected(s.id)}
                      >
                        <div
                          className="op"
                          style={{ paddingLeft: Math.min(s.depth, 4) * 10 }}
                        >
                          <i style={{ background: color }} />
                          <span>
                            <strong>{s.service}</strong>
                            <small>{s.operation}</small>
                          </span>
                          {s.error && <TriangleAlert />}
                        </div>
                        <div className="track">
                          {position !== null && (
                            <i
                              className="needle"
                              style={{
                                left: (position / duration) * 100 + "%",
                              }}
                            />
                          )}
                          <div
                            className="bar"
                            style={{
                              background: color,
                              left: (s.start / duration) * 100 + "%",
                              width: (s.duration / duration) * 100 + "%",
                            }}
                          />
                        </div>
                        <small>{s.duration.toLocaleString("en-US")}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
          {visibleRows.length > 0 && (
            <div className="details">
              <div className="between">
                <strong>
                  {span.service} / {span.operation}
                </strong>
                <button onClick={() => setModal(true)}>
                  <NotebookPen />
                  Findings ({trace.notes.length})
                </button>
              </div>
              {span.error && (
                <p className="warning">
                  <TriangleAlert />
                  {span.error}
                </p>
              )}
              <div className="metrics">
                <span>Start {ms(span.start)}</span>
                <span>Self {ms(span.self)}</span>
                <span>
                  {Math.round((100 * span.duration) / duration)}% of request
                </span>
              </div>
              <p>
                Largest self time · <b>{slowest.service}</b> spent{" "}
                {ms(slowest.self)} outside recorded child calls.
              </p>
            </div>
          )}
        </>
      )}
      {modal && (
        <Investigation
          demo={demo}
          viewer={viewer}
          trace={trace}
          span={span}
          close={() => setModal(false)}
          done={(saved) => {
            save(saved);
            setModal(false);
          }}
        />
      )}
    </motion.section>
  );
}
function RecentActivity({ items, open, close }) {
  const changes = items
    .flatMap((trace) => [
      ...(!trace.sample
        ? [
            {
              trace,
              at: trace.createdAt,
              author: trace.importedBy || "Workspace",
              state: "Imported",
            },
          ]
        : []),
      ...trace.notes.map((note) => ({ ...note, trace })),
    ])
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 40);
  return (
    <Modal title="Recent activity" close={close}>
      <div className="events">
        {!changes.length && (
          <p>Import a trace or save a finding to start the team history.</p>
        )}
        {changes.map(({ trace, spanId, state, text, author, at }, i) => {
          const Icon = spanId
            ? state === "Resolved"
              ? CircleCheck
              : NotebookPen
            : FilePlus2;
          return (
            <button
              key={trace._id + "-" + i}
              onClick={() => open(trace, spanId)}
            >
              <Icon />
              <div>
                <div className="between">
                  <strong>{trace.name}</strong>
                  <small>
                    {new Date(at).toLocaleString(undefined, {
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </small>
                </div>
                <p>
                  {text ||
                    trace.spans.length +
                      " spans · " +
                      ms(trace.spans[0].duration)}
                </p>
                <span>
                  {author || "Team"} · {state}
                </span>
              </div>
              <ArrowRight />
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
function App({ viewer, account, connection, demo = false }) {
  const reduced = useReducedMotion();
  const [dark, setDark] = useState(
    () => localStorage.getItem("tracefold-theme") === "dark",
  );
  useEffect(() => {
    document.body.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("tracefold-theme", dark ? "dark" : "light");
  }, [dark]);
  const [items, setItems] = useState(() =>
    demo
      ? examples.map((t, i) => ({
          ...t,
          _id: String(i + 1),
          sample: true,
          notes: [],
          version: 0,
          state: "Unreviewed",
        }))
      : [],
  );
  const [order, sort] = useState("Newest");
  const search = useRef();
  useEffect(() => {
    function key(e) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        search.current.focus();
        search.current.select();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const [id, setId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [cases, setCases] = useState(false);
  const [loading, setLoading] = useState(!demo);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(false);
  const [locked, lock] = useState("");
  const [target, point] = useState(null);
  const [activity, showActivity] = useState(false);
  const request = useRef(0);
  async function load(quiet = false) {
    const seq = ++request.current;
    if (quiet !== true) setLoading(true);
    try {
      const data = await api();
      if (seq === request.current) {
        setItems((old) => {
          const previous = new Map(old.map((t) => [t._id, t]));
          return data.map((t) =>
            previous.get(t._id)?.version >= t.version ? previous.get(t._id) : t,
          );
        });
        setError("");
      }
    } catch {
      if (seq === request.current)
        setError("Could not load traces. Check the server and refresh.");
    } finally {
      if (seq === request.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (demo) return;
    load();
    let timer;
    function sync() {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        load(true);
      }, 120);
    }
    window.addEventListener("traces", sync);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("traces", sync);
    };
  }, [demo]);
  function reset(view = false) {
    setQuery("");
    setFilter("All");
    setCases(view);
    point(null);
    sort("Newest");
    setId("");
  }
  function save(t) {
    request.current++;
    if (!demo) window.dispatchEvent(new Event("traces"));
    setLoading(false);
    setError("");
    setModal(false);
    setItems((old) =>
      old.some((x) => x._id === t._id)
        ? old.map((x) => (x._id === t._id && x.version <= t.version ? t : x))
        : [t, ...old],
    );
    setQuery("");
    setFilter("All");
    setId(t._id);
    if (!t.notes.length) setCases(false);
  }
  const visible = orderRequests(
    items.filter(
      (t) =>
        (!cases || t.notes.length) &&
        [
          t.name,
          ...t.spans.flatMap((s) => [s.service, s.operation, s.error]),
          ...t.notes.map((n) => n.text),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()) &&
        (filter === "All" ||
          (filter === "Errors"
            ? t.spans.some((s) => s.error)
            : filter === "Slow"
              ? t.spans[0].duration >= 500
              : t.state === filter)),
    ),
    order,
  );
  const maxTime = visible.reduce((m, t) => Math.max(m, t.spans[0].duration), 1);
  const current =
    (locked && items.find((t) => t._id === locked)) ||
    visible.find((t) => t._id === id) ||
    visible[0];
  const currentId = current?._id;
  useEffect(() => {
    if (currentId) setId(currentId);
  }, [currentId]);
  return (
    <>
      <header>
        <nav>
          <button className="brand" onClick={() => reset()}>
            <b>
              <i />
              <i />
              <i />
            </b>
            Tracefold
          </button>
          <button className={!cases ? "active" : ""} onClick={() => reset()}>
            <Activity />
            Explorer
          </button>
          <button className={cases ? "active" : ""} onClick={() => reset(true)}>
            <NotebookPen />
            Investigations
          </button>
          <aside className="sync" role="status">
            <i
              className={
                error || (!demo && connection !== "Live") ? "offline" : ""
              }
            />
            {demo
              ? "Sample workspace"
              : loading
                ? "Syncing"
                : error
                  ? "Offline"
                  : connection}
          </aside>
          <button
            className="historyButton"
            title="Recent activity"
            aria-label="Recent activity"
            onClick={() => showActivity(true)}
          >
            <History />
          </button>
          <button
            className="theme"
            title="Switch theme"
            aria-label={dark ? "Use light theme" : "Use dark theme"}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          {demo ? (
            location.protocol === "file:" ? (
              <small>Demo</small>
            ) : (
              <a className="back" href="./">
                Sign in <ArrowRight />
              </a>
            )
          ) : (
            account
          )}
        </nav>
      </header>
      <main>
        {demo && (
          <div className="demoBar">
            <span>
              <strong>Demo</strong> Changes stay in this tab until reload.
            </span>
            <button onClick={() => location.reload()}>
              <RotateCcw /> Reset
            </button>
          </div>
        )}
        <div className="between heading">
          <h1>{cases ? "Investigations" : "Request explorer"}</h1>
          <div className="actions">
            {!demo && (
              <button aria-label="Refresh" disabled={loading} onClick={load}>
                <RefreshCw />
              </button>
            )}
            {viewer ? (
              <small>Read only</small>
            ) : (
              <motion.button
                whileTap={reduced ? undefined : { scale: 0.96 }}
                className="primary"
                onClick={() => setModal(true)}
              >
                <ArrowUpFromLine />
                Import trace
              </motion.button>
            )}
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="layout">
          <section className="list">
            <div className="tools">
              <label>
                <Search />
                <input
                  type="search"
                  ref={search}
                  aria-label="Search traces"
                  placeholder="Find requests or services"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                {!query && <kbd>Ctrl K</kbd>}
              </label>
              <div className="filters">
                {(cases
                  ? ["All", "Investigating", "Resolved"]
                  : ["All", "Errors", "Slow"]
                ).map((f) => (
                  <button
                    key={f}
                    aria-pressed={filter === f}
                    className={filter === f ? "active" : ""}
                    onClick={() => setFilter(f)}
                  >
                    {f === "Slow" ? "≥ 500 ms" : f}
                  </button>
                ))}
              </div>
            </div>
            <div className="sortRow">
              <span>
                {visible.length} {visible.length === 1 ? "request" : "requests"}
              </span>
              <select
                aria-label="Order requests"
                value={order}
                onChange={(e) => {
                  sort(e.target.value);
                  setId("");
                }}
              >
                {["Newest", "Slowest", "Most calls"].map((label) => (
                  <option key={label}>{label}</option>
                ))}
              </select>
            </div>
            <div className="requests">
              {visible.map((t, index) => {
                const failed = t.spans.some((s) => s.error);
                return (
                  <motion.button
                    initial={reduced ? false : { opacity: 0, y: 8 }}
                    whileInView={enter}
                    viewport={{ once: true }}
                    transition={{
                      duration: 0.28,
                      delay: Math.min(index, 5) * 0.035,
                      ease: easing,
                    }}
                    className="request"
                    aria-pressed={current?._id === t._id}
                    key={t._id}
                    onClick={() => {
                      setId(t._id);
                      point(null);
                    }}
                  >
                    <div className="between">
                      <strong>{t.name}</strong>
                      <small>{ms(t.spans[0].duration)}</small>
                    </div>
                    <div className="between">
                      <span>
                        <i className={failed ? "offline" : ""} />
                        {cases ? t.state : failed ? "Error" : "OK"} ·{" "}
                        {t.spans.length} spans
                      </span>
                      <small>
                        {t.sample
                          ? "Sample " + Number.parseInt(t._id, 16)
                          : new Date(t.createdAt).toLocaleTimeString()}
                      </small>
                    </div>
                    <div className="durationStrip" aria-hidden="true">
                      <div
                        style={{
                          width: (100 * t.spans[0].duration) / maxTime + "%",
                          background: failed
                            ? "var(--error-bar)"
                            : "var(--success)",
                        }}
                      />
                    </div>
                  </motion.button>
                );
              })}
            </div>
            {!visible.length && (
              <p>{loading ? "Loading…" : "No requests found"}</p>
            )}
          </section>
          {current ? (
            <Waterfall
              lock={lock}
              target={target}
              demo={demo}
              viewer={viewer}
              key={current._id}
              trace={current}
              traces={items}
              save={save}
            />
          ) : (
            <section className="empty">
              <Route />
              <h2>
                {loading
                  ? "Loading requests…"
                  : cases
                    ? "No matching investigations"
                    : "No matching traces"}
              </h2>
              <p>
                {cases
                  ? "Select a span in Explorer and save a finding to start."
                  : "Try another search or import a JSON trace."}
              </p>
              <button onClick={() => reset()}>Show all traces</button>
            </section>
          )}
        </div>
      </main>
      {activity && (
        <RecentActivity
          items={items}
          close={() => showActivity(false)}
          open={(trace, spanId) => {
            reset();
            setId(trace._id);
            point({ id: trace._id, spanId });
            showActivity(false);
          }}
        />
      )}
      {modal && (
        <Import demo={demo} close={() => setModal(false)} done={save} />
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <MotionConfig reducedMotion="user">
    {new URLSearchParams(location.search).has("demo") ||
    location.protocol === "file:" ? (
      <App demo />
    ) : (
      <Access App={App} />
    )}
  </MotionConfig>,
);
