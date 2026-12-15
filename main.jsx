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
import { analyze, validate } from "./trace.js";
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
function Import({ close, done }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function upload(e) {
    e.preventDefault();
    setBusy(true);
    try {
      if (new Blob([value]).size > 131072)
        throw Error("Choose a JSON file under 128 KB.");
      const data = validate(JSON.parse(value));
      done(await api("", data));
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
        Use a single request with relative times in milliseconds. Remove
        personal data and secrets first.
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
          <button disabled={busy} className="primary">
            Import
          </button>
        </div>
      </form>
    </Modal>
  );
}
function Investigation({ viewer, trace, span, done, close }) {
  const [latest, setLatest] = useState(trace);
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    const fields = Object.fromEntries(new FormData(e.currentTarget));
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
          if (latest !== trace) done(latest);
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
function Waterfall({ viewer, trace, traces, save }) {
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
  const [mode, setMode] = useState("Waterfall");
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
    restart((k) => k + 1);
    seek(null);
    setFocus("");
    setSelected(id);
    setMode("Waterfall");
    requestAnimationFrame(() =>
      document.querySelector(".span[aria-pressed=true]")?.focus(),
    );
  };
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
      {comparison && (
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
        {["Waterfall", "Compare"].map((m) => (
          <button
            key={m}
            aria-pressed={mode === m}
            onClick={() => {
              if (m !== mode) seek(null);
              setMode(m);
            }}
            disabled={m === "Compare" && !comparison}
          >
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
      {!comparison && (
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
                          style={{ left: (position / duration) * 100 + "%" }}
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
function App({ viewer, account }) {
  const reduced = useReducedMotion();
  const [dark, setDark] = useState(
    () => localStorage.getItem("tracefold-theme") === "dark",
  );
  useEffect(() => {
    document.body.dataset.theme = dark ? "dark" : "light";
    localStorage.setItem("tracefold-theme", dark ? "dark" : "light");
  }, [dark]);
  const [items, setItems] = useState([]);
  const [id, setId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");
  const [cases, setCases] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(false);
  const request = useRef(0);
  async function load() {
    const seq = ++request.current;
    setLoading(true);
    try {
      const data = await api();
      if (seq === request.current) {
        setItems(data);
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
    load();
  }, []);
  function reset(view = false) {
    setQuery("");
    setFilter("All");
    setCases(view);
    setId("");
  }
  function save(t) {
    request.current++;
    setLoading(false);
    setError("");
    setModal(false);
    setItems((old) =>
      old.some((x) => x._id === t._id)
        ? old.map((x) => (x._id === t._id ? t : x))
        : [t, ...old],
    );
    setQuery("");
    setFilter("All");
    setId(t._id);
    if (!t.notes.length) setCases(false);
  }
  const visible = items.filter(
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
  );
  const current = visible.find((t) => t._id === id) || visible[0];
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
          <aside>
            <i className={error ? "offline" : ""} />
            {loading ? "Syncing" : error ? "Offline" : "Connected"}
          </aside>
          <button
            className="theme"
            title="Switch theme"
            aria-label={dark ? "Use light theme" : "Use dark theme"}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          {account}
        </nav>
      </header>
      <main>
        <div className="between heading">
          <h1>{cases ? "Investigations" : "Request explorer"}</h1>
          <div className="actions">
            <button aria-label="Refresh" disabled={loading} onClick={load}>
              <RefreshCw />
            </button>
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
                  aria-label="Search traces"
                  placeholder="Search requests or services"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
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
                    onClick={() => setId(t._id)}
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
      {modal && <Import close={() => setModal(false)} done={save} />}
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <MotionConfig reducedMotion="user">
    <Access App={App} />
  </MotionConfig>,
);
