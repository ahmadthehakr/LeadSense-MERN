import mongoose from "mongoose";
import fs from "node:fs";
import https from "node:https";
import http from "node:http";
import { app } from "./app.js";
import { env } from "./core.js";
import { startJobs } from "./jobs.js";
try {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!hello.setName && hello.msg !== "isdbgrid")
    throw Error("Replica set required");
  for (const m of Object.values(mongoose.models)) await m.createIndexes();
  const agenda = await startJobs();
  const server =
    env.PROXY_TLS === "true"
      ? http.createServer(app)
      : https.createServer(
          {
            cert: fs.readFileSync(env.TLS_CERT),
            key: fs.readFileSync(env.TLS_KEY),
          },
          app,
        );
  server.listen(env.PORT, "127.0.0.1", () =>
    console.log("LeadSense ready", env.ORIGIN),
  );
  const stop = () =>
    server.close(async () => {
      await agenda.stop();
      await mongoose.disconnect();
      process.exit(0);
    });
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
} catch {
  console.error(
    "Startup failed. Verify MongoDB replica set, permissions, indexes and TLS settings.",
  );
  process.exit(1);
}
