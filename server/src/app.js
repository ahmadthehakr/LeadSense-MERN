import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import path from "node:path";
import { env, check, same, limit } from "./core.js";
import { auth, role } from "./auth.js";
import { admin, settings } from "./admin.js";
import { leads } from "./leads.js";
import { reports } from "./reports.js";
import { hooks } from "./integrations/providers.js";
import { integrations } from "./integrations/routes.js";
export const app = express();
app.disable("x-powered-by");
if (env.PROXY_TLS === "true") app.set("trust proxy", "loopback");
app.use(
  helmet({
    referrerPolicy: { policy: "no-referrer" },
    contentSecurityPolicy: {
      directives: {
        "default-src": ["'self'"],
        "script-src": ["'self'"],
        "style-src": ["'self'", "'unsafe-inline'"],
        "font-src": ["'self'"],
        "frame-ancestors": ["'none'"],
        "form-action": ["'self'"],
        "object-src": ["'none'"],
      },
    },
  }),
);
app.use((r, res, next) => {
  check(r.secure, 400, "HTTPS required");
  next();
});
const api = express.Router();
app.use("/api/v1", api);
api.use((r, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
api.use(
  "/webhooks",
  express.raw({ type: "application/json", limit: "1mb", inflate: false }),
  hooks,
  (r, res) => res.sendStatus(404),
);
api.use(
  cookieParser(),
  (r, res, next) => {
    const origin = r.get("Origin");
    check(!origin || origin === env.ORIGIN, 403, "Untrusted origin");
    if (!["GET", "HEAD"].includes(r.method)) {
      check(
        origin === env.ORIGIN &&
          same(r.cookies["__Host-lsCsrf"], r.get("x-csrf-token")) &&
          r.get("x-csrf-token")?.length === 64,
        403,
        "Reload this page to continue",
      );
    }
    next();
  },
  express.json({ limit: "64kb", strict: true }),
  async (r, res, next) => {
    await limit("api" + r.ip, 600, 60);
    if (
      Object.hasOwn(r.query, "workspaceId") ||
      (r.body && Object.hasOwn(r.body, "workspaceId"))
    )
      check(false);
    next();
  },
);
api.use(auth);
api.use("/admin", role("admin"), admin, (r, res) => res.sendStatus(404));
api.use(role("user"), settings, leads, reports, integrations);
app.use("/api", (r, res) =>
  res.status(404).json({ error: "Unknown endpoint" }),
);
const root = path.resolve("client/dist");
app.use(express.static(root, { index: false }));
app.get("/{*rest}", (r, res) => {
  res.set("Cache-Control", "no-cache");
  res.sendFile(path.join(root, "index.html"));
});
app.use((err, r, res, next) => {
  if (res.headersSent) return res.destroy();
  const invalid = [
    "ZodError",
    "CastError",
    "ValidationError",
    "MulterError",
    "CsvError",
    "SyntaxError",
  ].includes(err.name);
  const status =
    err.http ||
    (err.code === 11000 ? 409 : err.status === 413 ? 413 : invalid ? 400 : 500);
  if (status === 500)
    console.error(
      "Request failed",
      err.name === "MongoServerError" ? "database" : "internal",
    );
  res
    .status(status)
    .json({
      error: err.http
        ? err.message
        : status === 409
          ? "Record already exists"
          : status === 413
            ? "Upload too large"
            : status === 400
              ? "Check the submitted fields and formats."
              : "Request failed. Please try again.",
    });
});
