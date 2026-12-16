import React, { useEffect, useRef, useState } from "react";
import { animate, stagger } from "animejs";
import { tween } from "shifty";
import { ArrowRight, LogOut, X, Users, Eye, EyeOff } from "lucide-react";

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
function Drawer({ user, close }) {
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
    if (user.role === "admin") run(load);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      tween({
        from: { x: 100 },
        to: { x: 0 },
        duration: 250,
        easing: "easeOutCubic",
        render: ({ x }) => (dialog.style.transform = "translateX(" + x + "%)"),
      });
    }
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
      <p>{user.role}</p>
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
      {error && <p role="alert">{error}</p>}
      {user.role === "admin" && (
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
    const timer = setInterval(check, 60000);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("signedout", clear);
    };
  }, [user?.id]);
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
