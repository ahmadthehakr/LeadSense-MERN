import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import mongoose from "mongoose";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "ls-restore-"));
let db;
try {
  db = await MongoMemoryReplSet.create({
    instanceOpts: [{ launchTimeout: 90000 }],
    binary: { version: process.env.MONGOMS_VERSION || "7.0.24" },
    replSet: {
      args: [
        "--nounixsocket",
        "--setParameter",
        "diagnosticDataCollectionEnabled=false",
      ],
      count: 1,
    },
  });
  const uri = db.getUri("leadsense");
  await mongoose.connect(uri);
  await mongoose.connection.db
    .collection("checks")
    .insertOne({ value: "restore-check" });
  const env = {
    ...process.env,
    BACKUP_DIR: dir,
    BACKUP_CERT: dir + "/cert.pem",
    BACKUP_KEY: dir + "/key.pem",
    MONGODB_URI: uri,
    RESTORE_URI: db.getUri(),
    SOURCE_DB: "leadsense",
  };
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=drill",
      "-keyout",
      env.BACKUP_KEY,
      "-out",
      env.BACKUP_CERT,
    ],
    { stdio: "ignore" },
  );
  execFileSync("bash", ["scripts/backup.sh"], { env, stdio: "inherit" });
  env.ARCHIVE = join(
    dir,
    readdirSync(dir).find((s) => s.endsWith(".archive.gz.cms")),
  );
  execFileSync("bash", ["scripts/restore.sh"], { env, stdio: "inherit" });
  const target = (
    await mongoose.connection.db.admin().listDatabases()
  ).databases.find((x) => x.name.startsWith("restore_")).name;
  assert.equal(
    await mongoose.connection.client
      .db(target)
      .collection("checks")
      .countDocuments({ value: "restore-check" }),
    1,
  );
  console.log("Encrypted restore drill passed");
} finally {
  await mongoose.disconnect();
  await db?.stop();
  rmSync(dir, { recursive: true, force: true });
}
