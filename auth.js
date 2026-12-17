import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { parseCookie, stringifySetCookie } from "cookie";
import { rateLimit } from "express-rate-limit";
import { ObjectId } from "mongodb";
function deviceName(agent) {
  const browser = /Edg\//.test(agent)
    ? "Edge"
    : /Firefox/.test(agent)
      ? "Firefox"
      : /Chrome/.test(agent)
        ? "Chrome"
        : /Safari/.test(agent)
          ? "Safari"
          : "Browser";
  const system = [
    "Android",
    "iPhone",
    "iPad",
    "Windows",
    "Macintosh",
    "Linux",
  ].find((os) => agent.includes(os));
  return system ? browser + " · " + system : browser;
}
const derive = promisify(scrypt);
const token = () => randomBytes(32).toString("base64url");
const digest = (value) => createHash("sha256").update(value).digest("hex");
const lifetime = 8 * 3600;
const roles = ["analyst", "viewer"];
const publicUser = ({ _id, username, role }) => ({
  id: String(_id),
  username,
  role,
});
const reject = (res, status, error) => res.status(status).json({ error });
const passwordHash = (password, salt) =>
  derive(password, salt, 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  });

export async function initAccess(db) {
  await db.collection("users").createIndex({ username: 1 }, { unique: true });
  await db
    .collection("users")
    .createIndex(
      { role: 1 },
      { unique: true, partialFilterExpression: { role: "admin" } },
    );
  await db.collection("sessions").createIndex({ userId: 1 });
  for (const name of ["sessions", "invites"])
    await db
      .collection(name)
      .createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
}
export async function issueInvite(db, role) {
  const code = token();
  const expires = new Date(Date.now() + 30 * 60000);
  await db
    .collection("invites")
    .insertOne({ _id: digest(code), role, expires });
  return { code, expires };
}
export function access(app, db, live) {
  const users = db.collection("users"),
    sessions = db.collection("sessions");
  const secure = process.env.NODE_ENV === "production";
  const name = secure ? "__Host-tracefold" : "tracefold";
  const cookie = (value, maxAge) =>
    stringifySetCookie({
      name,
      value,
      maxAge,
      path: "/",
      secure,
      httpOnly: true,
      sameSite: "strict",
    });
  const limit = rateLimit({
    windowMs: 15 * 60000,
    limit: 15,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { error: "Too many attempts. Try again in 15 minutes." },
  });
  const allowedOrigin = process.env.APP_ORIGIN;
  if (
    secure &&
    (!allowedOrigin ||
      !allowedOrigin.startsWith("https://") ||
      new URL(allowedOrigin).origin !== allowedOrigin)
  )
    throw Error("Set APP_ORIGIN to the public HTTPS origin.");
  app.use("/api", (req, res, next) => {
    const origin = req.get("origin");
    if (
      req.method !== "GET" &&
      ((origin && origin !== (allowedOrigin || "http://" + req.get("host"))) ||
        req.get("sec-fetch-site") === "cross-site" ||
        (secure && !origin))
    )
      return reject(res, 403, "Request origin rejected.");
    req.key = digest(parseCookie(req.headers.cookie || "")[name] || "");
    next();
  });
  async function signIn(req, res, user) {
    const value = token();
    await sessions.deleteOne({ _id: req.key });
    await sessions.insertOne({
      _id: digest(value),
      userId: user._id,
      revision: user.revision || 0,
      publicId: new ObjectId(),
      started: new Date(),
      device: deviceName(req.get("user-agent") || ""),
      expires: new Date(Date.now() + 1000 * lifetime),
    });
    res.set("Set-Cookie", cookie(value, lifetime)).json(publicUser(user));
    live.publish("account", (peer) => peer.key === req.key);
    live.publish("devices", (peer) => peer.user.id === String(user._id));
  }
  // Bound the memory used by concurrent scrypt work on this process.
  const queue = [];
  let hashing = false;
  async function hashSlot(res, work) {
    if (queue.length >= 6)
      return reject(res, 429, "Sign-in is busy. Please try again shortly.");
    if (hashing) await new Promise((resolve) => queue.push(resolve));
    hashing = true;
    try {
      if (!res.destroyed) return await work();
    } finally {
      if (queue.length) queue.shift()();
      else hashing = false;
    }
  }
  app.post(["/api/login", "/api/activate"], limit, async (req, res) => {
    const { password, code } = req.body || {};
    const username =
      typeof req.body?.username === "string"
        ? req.body.username.trim().toLowerCase()
        : "";
    if (
      !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username) ||
      typeof password !== "string" ||
      password.length < 15 ||
      password.length > 128
    )
      return reject(
        res,
        400,
        "Use a 3–32 character username and a 15–128 character password.",
      );
    return hashSlot(res, async () => {
      if (req.path === "/api/activate") {
        if (typeof code !== "string" || code.length !== 43)
          return reject(res, 400, "Invalid invitation.");
        const invites = db.collection("invites");
        const filter = { _id: digest(code), expires: { $gt: new Date() } };
        if (!(await invites.findOne(filter)))
          return reject(res, 400, "Invalid or expired invitation.");
        if (await users.findOne({ username }))
          return reject(res, 409, "Username unavailable.");
        const salt = token();
        const hash = (await passwordHash(password, salt)).toString("hex");
        const invite = await invites.findOneAndDelete({
          ...filter,
          expires: { $gt: new Date() },
        });
        if (!invite) return reject(res, 400, "Invalid or expired invitation.");
        const user = {
          _id: new ObjectId(),
          username,
          role: invite.role,
          salt,
          hash,
          disabled: false,
        };
        try {
          await users.insertOne(user);
        } catch (err) {
          if (err.code === 11000)
            return reject(
              res,
              409,
              "Username unavailable. Request a new invitation.",
            );
          throw err;
        }
        live.publish("team", (peer) => peer.user.role === "admin");
        return await signIn(req, res, user);
      }
      const user = await users.findOne({ username });
      const actual = await passwordHash(password, user?.salt || token());
      if (
        !timingSafeEqual(
          actual,
          Buffer.from(user?.hash || "00".repeat(64), "hex"),
        ) ||
        !user ||
        user.disabled
      )
        return reject(res, 401, "Incorrect credentials or inactive account.");
      await signIn(req, res, user);
    });
  });
  app.post("/api/logout", async (req, res) => {
    const old = await sessions.findOneAndDelete({ _id: req.key });
    res.set("Set-Cookie", cookie("", 0)).json({ ok: true });
    live.publish("account", (peer) => peer.key === req.key);
    if (old)
      live.publish("devices", (peer) => peer.user.id === String(old.userId));
  });
  async function identify(key) {
    const session = await sessions.findOne({
      _id: key,
      expires: { $gt: new Date() },
    });
    if (!session) return null;
    const user = await users.findOne(
      { _id: session.userId, disabled: false },
      { projection: { username: 1, role: 1, revision: 1 } },
    );
    return user && (session.revision || 0) === (user.revision || 0)
      ? publicUser(user)
      : null;
  }
  app.use("/api", async (req, res, next) => {
    req.user = await identify(req.key);
    if (!req.user) return reject(res, 401, "Sign in to continue.");
    next();
  });
  app.get("/api/events", (req, res) => live.connect(req, res, identify));
  app.get("/api/me", (req, res) => res.json(req.user));
  app.get("/api/sessions", async (req, res) => {
    const docs = await sessions
      .find({ userId: new ObjectId(req.user.id), expires: { $gt: new Date() } })
      .sort({ expires: -1 })
      .toArray();
    res.json(
      docs.map((s) => ({
        current: s._id === req.key,
        id: s.publicId || null,
        device: s.device || "Earlier session",
        started: s.started,
        expires: s.expires,
      })),
    );
  });
  app.post("/api/sessions/revoke", async (req, res) => {
    const id = req.body?.id;
    if (
      id !== "others" &&
      (typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id))
    )
      return reject(res, 400, "Choose a valid session.");
    const filter = { userId: new ObjectId(req.user.id), _id: { $ne: req.key } };
    if (id !== "others") filter.publicId = new ObjectId(id);
    const keys = (
      await sessions.find(filter, { projection: { _id: 1 } }).toArray()
    ).map((s) => s._id);
    if (!keys.length && id !== "others")
      return reject(res, 404, "Session unavailable.");
    const result = await sessions.deleteMany({
      userId: filter.userId,
      _id: { $in: keys },
    });
    live.publish("account", (peer) => keys.includes(peer.key));
    live.publish("devices", (peer) => peer.user.id === req.user.id);
    res.json({ revoked: result.deletedCount });
  });
  app.post("/api/password", limit, async (req, res) => {
    const { current, password } = req.body || {};
    if (
      [current, password].some(
        (p) => typeof p !== "string" || p.length < 15 || p.length > 128,
      ) ||
      current === password
    )
      return reject(
        res,
        400,
        "Choose a different password of 15–128 characters.",
      );
    return hashSlot(res, async () => {
      const user = await users.findOne({
        _id: new ObjectId(req.user.id),
        disabled: false,
      });
      if (
        !user ||
        !timingSafeEqual(
          await passwordHash(current, user.salt),
          Buffer.from(user.hash, "hex"),
        )
      )
        return reject(res, 403, "Current password is incorrect.");
      const salt = token();
      const hash = (await passwordHash(password, salt)).toString("hex");
      const updated = await users.findOneAndUpdate(
        { _id: user._id, hash: user.hash, disabled: false },
        { $set: { salt, hash }, $inc: { revision: 1 } },
        { returnDocument: "after" },
      );
      if (!updated)
        return reject(res, 409, "Account changed. Please sign in again.");
      await sessions.deleteMany({ userId: user._id });
      live.publish(
        "account",
        (peer) => peer.user.id === req.user.id && peer.key !== req.key,
      );
      await signIn(req, res, updated);
    });
  });
  app.use("/api/team", (req, res, next) =>
    req.user.role === "admin"
      ? next()
      : reject(res, 403, "Administrator access required."),
  );
  app.get("/api/team", async (req, res) =>
    res.json(
      await users
        .find({}, { projection: { username: 1, role: 1, disabled: 1 } })
        .sort({ username: 1 })
        .toArray(),
    ),
  );
  app.post("/api/team/invite", async (req, res) => {
    if (!roles.includes(req.body?.role))
      return reject(res, 400, "Choose analyst or viewer.");
    res.json(await issueInvite(db, req.body.role));
  });
  app.post("/api/team/:id", async (req, res) => {
    const { role, disabled } = req.body || {};
    if (
      !ObjectId.isValid(req.params.id) ||
      !roles.includes(role) ||
      typeof disabled !== "boolean"
    )
      return reject(res, 400, "Invalid member settings.");
    const _id = new ObjectId(req.params.id);
    const result = await users.updateOne(
      { _id, role: { $in: roles } },
      {
        $set: { role, disabled },
        ...(disabled ? { $inc: { revision: 1 } } : {}),
      },
    );
    if (!result.matchedCount)
      return reject(res, 404, "No editable member found.");
    if (disabled) await sessions.deleteMany({ userId: _id });
    live.publish("account", (peer) => peer.user.id === String(_id));
    live.publish("team", (peer) => peer.user.role === "admin");
    res.json({ ok: true });
  });
  app.use("/api/traces", (req, res, next) =>
    req.method === "GET" || ["analyst", "admin"].includes(req.user.role)
      ? next()
      : reject(res, 403, "Read-only access."),
  );
}
