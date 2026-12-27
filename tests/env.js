import { randomBytes } from "node:crypto";
Object.assign(process.env, {
  NODE_ENV: "test",
  MONGODB_URI: "mongodb://127.0.0.1/test",
  ORIGIN: "https://localhost:3443",
  PROXY_TLS: "true",
  MASTER_KEY: randomBytes(32).toString("hex"),
  SMTP_URL: "",
  GRAPH_VERSION: "v25.0",
});
