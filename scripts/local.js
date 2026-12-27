import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
fs.mkdirSync(".local", { recursive: true, mode: 0o700 });
if (!fs.existsSync(".env"))
  fs.writeFileSync(
    ".env",
    fs
      .readFileSync(".env.example", "utf8")
      .replace("MASTER_KEY=", "MASTER_KEY=" + randomBytes(32).toString("hex")),
    { mode: 0o600, flag: "wx" },
  );
if (!fs.existsSync(".local/key.pem"))
  execFileSync("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "90",
    "-subj",
    "/CN=localhost",
    "-addext",
    "subjectAltName=DNS:localhost,IP:127.0.0.1",
    "-keyout",
    ".local/key.pem",
    "-out",
    ".local/cert.pem",
  ]);
