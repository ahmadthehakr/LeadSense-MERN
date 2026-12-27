import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import https from "node:https";
import { test, beforeAll, afterAll, expect } from "vitest";
import { chromium } from "playwright";
import { TOTP } from "otpauth";
import { app } from "../server/src/app.js";
import { setup, stop, pass, secret } from "./fixture.js";
let server, browser, dir;
const snap = async (page, name) => {
  if (process.env.SNAP_DIR)
    await page.screenshot({
      path: path.join(process.env.SNAP_DIR, name + ".png"),
    });
};
beforeAll(async () => {
  await setup();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "ls-test-"));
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
      "/CN=localhost",
      "-keyout",
      dir + "/key",
      "-out",
      dir + "/cert",
    ],
    { stdio: "ignore" },
  );
  server = https.createServer(
    {
      key: fs.readFileSync(dir + "/key"),
      cert: fs.readFileSync(dir + "/cert"),
    },
    app,
  );
  await new Promise((resolve, reject) =>
    server.on("error", reject).listen(3443, "127.0.0.1", resolve),
  );
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
  });
});
afterAll(async () => {
  await browser?.close();
  server?.close();
  if (dir) fs.rmSync(dir, { recursive: true });
  await stop();
});
async function signIn(name) {
  const page = await browser.newPage({
    ignoreHTTPSErrors: true,
    viewport: { width: 1380, height: 940 },
  });
  page.setDefaultTimeout(25000);
  page.on("pageerror", (e) => console.error(e.message));
  await page.goto("https://localhost:3443/login");
  await page.getByLabel("Email address").fill(name + "@example.com");
  await page.getByLabel("Password", { exact: true }).fill(pass);
  await snap(page, "signin");
  await page.getByRole("button", { name: "Sign in" }).click();
  if (name === "admin") {
    await page
      .getByLabel("Authenticator or recovery code")
      .fill(new TOTP({ secret }).generate());
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  return page;
}
test("browser signs in, creates a lead and navigates all workspace pages", async () => {
  const p = await signIn("alpha");
  try {
    await p.getByText("A clearer view of your growth.").waitFor();
    await p.getByRole("button", { name: "All leads", exact: true }).click();
    await p.getByRole("button", { name: "Add lead" }).click();
    const drawer = p.getByRole("dialog");
    await drawer.getByLabel("Full name").fill("Test Contact");
    await drawer.getByLabel("Phone").fill("+12025550124");
    await drawer.getByRole("button", { name: "Add lead" }).click();
    await drawer.getByText("Trust score", { exact: true }).waitFor();
    await drawer.getByLabel("Close").click();
    await p.getByText("Test Contact").first().waitFor();
    await p.getByRole("button", { name: "Overview" }).click();
    await p.getByText("Test Contact").first().waitFor();
    await snap(p, "overview");
    const errors = [];
    p.on("response", (res) => {
      if (res.status() >= 400) errors.push([res.url(), res.status()]);
    });
    for (const b of await p.locator(".nav button").all()) {
      await b.click();
      await p.locator("main h1").waitFor();
      expect(await b.getAttribute("class")).toContain("active");
      await p
        .locator("main")
        .getByText("Loading…", { exact: true })
        .first()
        .waitFor({ state: "hidden" });
    }
    expect(errors).toEqual([]);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.getByLabel("Toggle navigation").click();
    await p.getByRole("button", { name: "Overview" }).click();
    await p.getByText("Test Contact").first().waitFor();
    await snap(p, "mobile");
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    expect(await p.evaluate(() => localStorage.length)).toBe(0);
  } finally {
    await snap(p, "end");
    await p.close();
  }
}, 120000);
test("admin authenticator and create workspace flow", async () => {
  const p = await signIn("admin");
  try {
    await p.getByRole("button", { name: "Create client" }).click();
    await p.getByLabel("Client name").fill("New Client");
    await p.getByLabel("Unique slug").fill("client-new");
    await p.getByRole("button", { name: "Create workspace" }).click();
    await p.getByText("New Client", { exact: true }).waitFor();
    await snap(p, "admin");
  } finally {
    await snap(p, "admin-end");
    await p.close();
  }
});
