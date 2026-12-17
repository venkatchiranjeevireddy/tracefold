import React, { useEffect, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { tween } from "shifty";
import {
  ArrowRight,
  LogOut,
  X,
  Users,
  Eye,
  EyeOff,
  Monitor,
  ShieldCheck,
  KeyRound,
} from "lucide-react";

async function call(path, body) {
  const res = await fetch("/api/" + path, {
    signal: AbortSignal.timeout(12000),
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (res.status === 401 && path !== "login")
    window.dispatchEvent(new Event("signedout"));
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
function Plate() {
  const title = useRef();
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const anim = animate(title.current.children, {
      opacity: [0, 1],
      y: [22, 0],
      duration: 580,
      delay: stagger(40),
    });
    return () => anim.revert();
  }, []);
  return (
    <div className="plate">
      <div ref={title} className="word" aria-label="Tracefold">
        {[..."Tracefold"].map((c, i) => (
          <span aria-hidden key={i}>
            {c}
          </span>
        ))}
      </div>
      <svg viewBox="0 0 600 490" aria-hidden="true">
        <g stroke="currentColor" strokeDasharray="4 6" opacity=".75">
          <path d="M300 0V490 M66 105V385 M534 105V385 M0 95L600 395 M600 95L0 395" />
        </g>
        {[2, 1, 0].map((i) => (
          <g key={i} transform={"translate(300 " + (145 + i * 92) + ")"}>
            <g className={"layer layer" + i}>
              <path
                d="M-234 0L0 117 234 0V12L0 129 -234 12Z"
                fill="#29201e"
                stroke="#29201e"
                strokeWidth="2"
              />
              <path
                d="M-234 0L0 -117 234 0 0 117Z"
                stroke="#29201e"
                strokeWidth="2"
                fill={["#fff2d9", "#ffb48a", "#ff693d"][i]}
              />
              <g transform="matrix(1 .5 -1 .5 0 -92)">
                {Array.from({ length: 15 }, (_, j) => (
                  <path
                    key={j}
                    stroke="#221c1a"
                    opacity=".18"
                    d={"M" + j * 13 + " 0v182"}
                  />
                ))}
                {[
                  [0, 182],
                  [10, 58],
                  [32, 40],
                  [75, 100],
                  [87, 23],
                  [112, 56],
                  [145, 30],
                ].map(([x, w], j) => (
                  <rect
                    key={j}
                    x={x}
                    y={j * 25}
                    width={w}
                    height="14"
                    rx="2"
                    fill={j === 3 ? "#fa491c" : "#242322"}
                  />
                ))}
              </g>
            </g>
          </g>
        ))}
      </svg>
      <div className="caption">
        Tracefold <span>Distributed tracing</span>
      </div>
    </div>
  );
}
function Login({ enter }) {
  const [activate, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [visible, show] = useState(false);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      enter(
        await call(
          activate ? "activate" : "login",
          Object.fromEntries(new FormData(e.currentTarget)),
        ),
      );
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="gate">
      <Plate />
      <div className="credentials">
        <form key={activate} onSubmit={submit}>
          <div className="kicker">Tracefold / Workspace</div>
          <h1>{activate ? "Join your team" : "Sign in"}</h1>
          <p>
            {activate
              ? "Use the one-time code from your administrator."
              : "Find the call slowing down a request and share your findings."}
          </p>
          {activate && (
            <label>
              Invitation code
              <input autoComplete="off" name="code" required maxLength={43} />
            </label>
          )}
          <label>
            Username
            <input
              name="username"
              autoComplete="username"
              required
              maxLength={32}
              autoCapitalize="none"
            />
          </label>
          <label>
            Password
            <div className="pass">
              <input
                type={visible ? "text" : "password"}
                name="password"
                required
                autoComplete={activate ? "new-password" : "current-password"}
                minLength={15}
                maxLength={128}
              />
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => show(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </label>
          {activate && (
            <small>Choose a password with at least 15 characters.</small>
          )}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>
            {busy ? "Checking…" : activate ? "Create account" : "Sign in"}
            <ArrowRight />
          </button>
          {!activate && (
            <a className="trial" href="?demo">
              Explore sample traces <ArrowRight />
            </a>
          )}
          <button
            type="button"
            className="switch"
            onClick={() => {
              toggle(!activate);
              fail("");
              show(false);
            }}
            disabled={busy}
          >
            {activate ? "Back to sign in" : "Activate account"}
          </button>
        </form>
      </div>
    </div>
  );
}
function Role({ value, change }) {
  return (
    <select
      aria-label="Role"
      value={value}
      onChange={(e) => change(e.target.value)}
    >
      <option value="viewer">Viewer</option>
      <option value="analyst">Analyst</option>
    </select>
  );
}

function Security() {
  const [sessions, setSessions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, show] = useState("");
  const [error, fail] = useState("");
  const seq = useRef(0);
  async function load() {
    const next = ++seq.current;
    try {
      const rows = await call("sessions");
      if (seq.current === next) setSessions(rows);
    } catch (err) {
      if (seq.current === next) fail(err.message);
    }
  }
  useEffect(() => {
    load();
    window.addEventListener("devices", load);
    return () => window.removeEventListener("devices", load);
  }, []);
  async function run(action) {
    setBusy(true);
    show("");
    fail("");
    try {
      await action();
      await load();
    } catch (err) {
      fail(err.message);
    } finally {
      setBusy(false);
    }
  }
  function revoke(id) {
    run(async () => {
      const { revoked } = await call("sessions/revoke", { id });
      show(revoked === 1 ? "Session ended." : revoked + " sessions ended.");
    });
  }
  function change(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const { current, password, repeat } = Object.fromEntries(
      new FormData(form),
    );
    if (password !== repeat) {
      fail("The new passwords do not match.");
      return;
    }
    run(async () => {
      await call("password", { current, password });
      form.reset();
      show("Password changed. All other devices were signed out.");
    });
  }
  return (
    <div className="security">
      <h3>
        <ShieldCheck /> Active sessions
      </h3>
      <p>End access on a device you no longer use.</p>
      {sessions.map((s) => (
        <div key={s.id || s.expires} className="device">
          <Monitor />
          <div>
            <strong>{s.device}</strong>
            <span>Expires {new Date(s.expires).toLocaleString()}</span>
          </div>
          {s.current ? (
            <b>This device</b>
          ) : (
            s.id && (
              <button disabled={busy} onClick={() => revoke(s.id)}>
                Revoke
              </button>
            )
          )}
        </div>
      ))}
      {sessions.length > 1 && (
        <button disabled={busy} onClick={() => revoke("others")}>
          Sign out other sessions
        </button>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <form onSubmit={change}>
        <h3>
          <KeyRound /> Change password
        </h3>
        <p>
          Use 15–128 characters. Changing your password signs out your other
          sessions.
        </p>
        {Object.entries({
          current: "Current password",
          password: "New password",
          repeat: "Confirm new password",
        }).map(([name, label]) => (
          <label key={name}>
            {label}
            <input
              type="password"
              name={name}
              autoComplete={
                name === "current" ? "current-password" : "new-password"
              }
              minLength={15}
              maxLength={128}
              required
            />
          </label>
        ))}
        <button className="primary" disabled={busy}>
          Update password
        </button>
      </form>
    </div>
  );
}

function Drawer({ user, close }) {
  const [security, chooseTab] = useState(user.role !== "admin");
  const ref = useRef();
  const [members, set] = useState([]),
    [role, choose] = useState("viewer"),
    [invite, give] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function run(action) {
    wait(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  async function load() {
    set(await call("team"));
  }
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    const refresh = () => load().catch((err) => fail(err.message));
    if (user.role === "admin") {
      run(load);
      window.addEventListener("team", refresh);
    }
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      tween({
        from: { x: 100 },
        to: { x: 0 },
        duration: 250,
        easing: "easeOutCubic",
        render: ({ x }) => (dialog.style.transform = "translateX(" + x + "%)"),
      });
    }
    return () => window.removeEventListener("team", refresh);
  }, [user.role]);
  function update(m, changes) {
    run(async () => {
      await call("team/" + m._id, {
        role: m.role,
        disabled: m.disabled,
        ...changes,
      });
      await load();
    });
  }
  return (
    <dialog ref={ref} className="drawer" aria-label="Account" onClose={close}>
      <div className="between">
        <h2>{user.username}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <div className="between">
        <b className="roleName">{user.role}</b>
        <button
          onClick={() =>
            run(async () => {
              await call("logout", {});
              window.dispatchEvent(new Event("signedout"));
            })
          }
        >
          <LogOut /> Sign out
        </button>
      </div>
      {user.role === "admin" && (
        <div className="accountTabs">
          <button aria-pressed={!security} onClick={() => chooseTab(false)}>
            <Users />
            Team
          </button>
          <button aria-pressed={security} onClick={() => chooseTab(true)}>
            <ShieldCheck />
            Security
          </button>
        </div>
      )}
      {security && <Security />}
      {error && <p role="alert">{error}</p>}
      {user.role === "admin" && !security && (
        <fieldset disabled={busy}>
          <h3>Invite a teammate</h3>
          <p>
            Viewers can inspect and export traces. Analysts can also import
            traces and write findings.
          </p>
          <div className="between">
            <Role value={role} change={choose} />
            <button
              className="primary"
              onClick={() =>
                run(async () =>
                  give({ ...(await call("team/invite", { role })), role }),
                )
              }
            >
              Create invite
            </button>
          </div>
          {invite && (
            <label>
              One-time {invite.role} code · expires at{" "}
              {new Date(invite.expires).toLocaleTimeString()}
              <input
                readOnly
                value={invite.code}
                onFocus={(e) => e.target.select()}
              />
            </label>
          )}
          <div className="between">
            <h3>Members</h3>
            <button onClick={() => run(load)}>Reload</button>
          </div>
          {members.map((m) => (
            <div key={m._id} className="between member">
              <strong>{m.username}</strong>
              {m.role === "admin" ? (
                "Admin"
              ) : (
                <>
                  <Role value={m.role} change={(role) => update(m, { role })} />
                  <button onClick={() => update(m, { disabled: !m.disabled })}>
                    {m.disabled ? "Enable" : "Disable"}
                  </button>
                </>
              )}
            </div>
          ))}
        </fieldset>
      )}
    </dialog>
  );
}
export default function Access({ App }) {
  const [connection, status] = useState("Connecting");
  const [user, set] = useState(undefined),
    [open, show] = useState(false),
    [offline, fail] = useState(false);
  useEffect(() => {
    let active = true;
    const clear = () => {
      show(false);
      set(null);
    };
    const check = () =>
      call("me")
        .then((data) => {
          if (active) {
            set(data);
            fail(false);
          }
        })
        .catch(() => {
          if (active && user === undefined) fail(true);
        });
    window.addEventListener("signedout", clear);
    window.addEventListener("focus", check);
    if (user === undefined) check();
    let stream;
    function notify(name) {
      window.dispatchEvent(new Event(name));
    }
    if (user) {
      stream = new EventSource("/api/events");
      stream.addEventListener("ready", () => {
        status("Live");
        check();
        notify("traces");
        notify("team");
        notify("devices");
      });
      for (const event of ["traces", "team", "devices", "account"])
        stream.addEventListener(event, () =>
          event === "account" ? check() : notify(event),
        );
      stream.onerror = () => {
        status("Reconnecting");
        check();
      };
    }
    const timer = setInterval(() => {
      if (user) {
        check();
        notify("traces");
        notify("team");
        notify("devices");
      }
    }, 60000);
    return () => {
      active = false;
      stream?.close();
      clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("signedout", clear);
    };
  }, [user?.id, user?.role]);
  if (user === undefined)
    return offline ? (
      <button onClick={() => location.reload()}>
        Connection failed. Retry
      </button>
    ) : null;
  if (!user) return <Login enter={set} />;
  return (
    <>
      <App
        key={user.id + user.role}
        connection={connection}
        viewer={user.role === "viewer"}
        account={
          <button
            aria-label="Account and team"
            className="account"
            onClick={() => show(true)}
          >
            <Users />
            {user.username.slice(0, 2).toUpperCase()}
          </button>
        }
      />
      {open && (
        <Drawer
          key={user.id + user.role}
          user={user}
          close={() => show(false)}
        />
      )}
    </>
  );
}
