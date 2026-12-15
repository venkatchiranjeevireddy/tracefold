import { MongoClient } from "mongodb";
import { initAccess, issueInvite } from "./auth.js";
const client = new MongoClient(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/tracefold",
  { serverSelectionTimeoutMS: 4000 },
);
try {
  await client.connect();
  const db = client.db();
  await initAccess(db);
  if (await db.collection("users").findOne({ role: "admin" }))
    throw Error("Administrator already exists.");
  await db.collection("invites").deleteMany({ role: "admin" });
  const invitation = await issueInvite(db, "admin");
  console.log(
    "Private admin code (one use, expires in 30 minutes). Enter under Activate account.\n" +
      invitation.code,
  );
} finally {
  await client.close();
}
