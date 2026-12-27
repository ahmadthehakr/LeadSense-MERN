import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
if (process.env.NODE_ENV === "production")
  throw Error("Local database is for development only");
const dbPath = resolve(".local/db");
mkdirSync(dbPath, { recursive: true, mode: 0o700 });
const db = await MongoMemoryReplSet.create({
  binary: { version: process.env.MONGOMS_VERSION || "7.0.24" },
  instanceOpts: [{ port: 27017, dbPath, launchTimeout: 90000 }],
  replSet: {
    name: "rs0",
    count: 1,
    ip: "127.0.0.1",
    args: [
      "--nounixsocket",
      "--setParameter",
      "diagnosticDataCollectionEnabled=false",
    ],
    storageEngine: "wiredTiger",
  },
});
if (!db.getUri().includes(":27017/")) {
  await db.stop({ doCleanup: false });
  throw Error("Port 27017 is occupied. Use a separate local setup.");
}
console.log(
  "Local database ready. Keep this terminal open on your development computer.",
);
async function stop() {
  await db.stop({ doCleanup: false });
  process.exit(0);
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
