import { createLiveUpdates } from "./live.js";
import helmet from "helmet";
import { access, initAccess } from "./auth.js";
import express from "express";
import { MongoClient, ObjectId } from "mongodb";
import { pathToFileURL } from "node:url";
import { parseTrace } from "./otlp.js";
import { examples } from "./examples.js";

export async function initialize(db) {
  await initAccess(db);
  const traces = db.collection("traces");
  await traces.createIndex({ createdAt: -1 });
  for (const [i, sample] of examples.entries()) {
    await traces.updateOne(
      { _id: new ObjectId((i + 1).toString().padStart(24, "0")) },
      {
        $setOnInsert: {
          ...sample,
          sample: true,
          createdAt: new Date(i * -1000),
          notes: [],
          version: 0,
          state: "Unreviewed",
        },
      },
      { upsert: true },
    );
  }
  return { traces, db };
}
export function createApp({ traces, db }) {
  const app = express();
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          upgradeInsecureRequests:
            process.env.NODE_ENV === "production" ? [] : null,
          scriptSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );
  app.disable("x-powered-by");
  app.use("/api", express.json({ limit: "128kb" }), (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "POST" && !req.is("application/json"))
      return res.status(415).json({ error: "Expected application/json." });
    next();
  });
  const live = createLiveUpdates();
  app.locals.closeStreams = live.close;
  access(app, db, live);
  const route = "/api/traces";
  app.get(route, async (req, res) =>
    res.json(await traces.find().sort({ createdAt: -1 }).toArray()),
  );
  app.post(route, async (req, res) => {
    const trace = {
      ...parseTrace(req.body),
      importedBy: req.user.username,
      createdAt: new Date(),
      version: 0,
      state: "Unreviewed",
      notes: [],
      _id: new ObjectId(),
    };
    await traces.insertOne(trace);
    live.publish("traces");
    res.status(201).json(trace);
  });
  app.post(route + "/:id/notes", async (req, res) => {
    const { state, text, spanId, version } = req.body || {};
    if (
      !/^[a-f0-9]{24}$/i.test(req.params.id) ||
      !Number.isSafeInteger(version) ||
      version < 0 ||
      typeof spanId !== "string" ||
      !["Investigating", "Resolved"].includes(state) ||
      typeof text !== "string" ||
      text.trim().length < 4 ||
      text.length > 800
    )
      return res
        .status(400)
        .json({ error: "Select a span and enter a note of 4–800 characters." });
    const _id = new ObjectId(req.params.id);
    const current = await traces.findOne({ _id });
    if (!current) return res.status(404).json({ error: "Trace not found." });
    if (!current.spans.some((s) => s.id === spanId))
      return res.status(400).json({ error: "Unknown span." });
    const note = {
      author: req.user.username,
      spanId,
      state,
      text: text.trim(),
      at: new Date(),
    };
    const result = await traces.findOneAndUpdate(
      { _id, version },
      { $push: { notes: note }, $inc: { version: 1 }, $set: { state } },
      { returnDocument: "after" },
    );
    if (!result)
      return res.status(409).json({
        error:
          "Someone saved a finding. Review the latest notes and submit again.",
        latest: await traces.findOne({ _id }),
      });
    live.publish("traces");
    res.json(result);
  });
  app.use("/api", (req, res) =>
    res.status(404).json({ error: "Unknown route." }),
  );
  app.use(express.static("dist"));
  app.use((err, req, res, next) => {
    if (err.status === 413)
      return res.status(413).json({ error: "File exceeds 128 KB." });
    if (err.status === 400 || err.status === 415)
      return res.status(err.status).json({
        error: err.type ? "Check JSON syntax and encoding." : err.message,
      });
    console.error(err.name);
    res.status(503).json({ error: "Storage is unavailable. Try again." });
  });
  return app;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const client = new MongoClient(
    process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/tracefold",
    { serverSelectionTimeoutMS: 4000 },
  );
  try {
    await client.connect();
    const app = createApp(await initialize(client.db()));
    const server = app.listen(
      Number(process.env.PORT || 3000),
      process.env.HOST || "127.0.0.1",
      () =>
        console.log(
          "Tracefold running at http://127.0.0.1:" + server.address().port,
        ),
    );
    for (const sig of ["SIGINT", "SIGTERM"])
      process.once(sig, () => {
        app.locals.closeStreams();
        server.close(() => client.close());
      });
  } catch {
    await client.close();
    console.error("Check MongoDB, MONGODB_URI and APP_ORIGIN.");
    process.exitCode = 1;
  }
}
