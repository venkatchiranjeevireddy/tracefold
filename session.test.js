import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import { initialize, createApp } from "./server.js";
import { issueInvite } from "./auth.js";

test("sessions stay private across users and password rotation invalidates old credentials", async (t) => {
  const client = await new MongoClient(
    process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017",
    { serverSelectionTimeoutMS: 4000 },
  ).connect();
  const db = client.db("tracefold_access_" + randomUUID());
  const app = createApp(await initialize(db));
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    app.locals.closeStreams();
    server.close();
    await db.dropDatabase();
    await client.close();
  });
  await new Promise((r) => server.once("listening", r));
  const api = (cookie, path, body) =>
    fetch("http://127.0.0.1:" + server.address().port + "/api/" + path, {
      headers: { cookie, "content-type": "application/json" },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    });
  const cookie = (res) => {
    assert.equal(res.status, 200);
    return res.headers.get("set-cookie").split(";")[0];
  };
  const login = { username: "operator", password: randomUUID() };
  const create = async (user) =>
    cookie(
      await api("", "activate", {
        ...user,
        ...(await issueInvite(db, "viewer")),
      }),
    );
  const first = await create(login);
  const second = await create({ ...login, username: "second" });
  assert.equal((await api("", "events")).status, 401);
  assert.equal((await api("", "sessions")).status, 401);
  const others = await Promise.all(
    [1, 2].map(async () => cookie(await api("", "login", login))),
  );
  const list = await (await api(first, "sessions")).json();
  assert.equal(list.length, 3);
  assert.equal(list.filter((x) => x.current).length, 1);
  assert.ok(list.every((s) => !s._id && !s.userId && s.id.length === 24));
  const target = list.find((s) => !s.current);
  assert.equal(
    (await api(second, "sessions/revoke", { id: target.id })).status,
    404,
  );
  assert.equal(
    (await api(first, "sessions/revoke", { id: target.id })).status,
    200,
  );
  assert.equal(
    (await api(first, "sessions/revoke", { id: "others" })).status,
    200,
  );
  for (const other of others)
    assert.equal((await api(other, "me")).status, 401);
  const again = cookie(await api("", "login", login));
  const password = randomUUID();
  assert.equal(
    (await api(first, "password", { current: randomUUID(), password })).status,
    403,
  );
  const rotated = cookie(
    await api(first, "password", { current: login.password, password }),
  );
  assert.notEqual(first, rotated);
  for (const other of [first, again])
    assert.equal((await api(other, "me")).status, 401);
  assert.equal((await api(rotated, "me")).status, 200);
  assert.equal((await api(second, "me")).status, 200);
  assert.equal((await api("", "login", login)).status, 401);
  assert.equal((await api("", "login", { ...login, password })).status, 200);
});
