import { beforeAll, afterAll, test, expect } from "vitest";
import request from "supertest";
import * as OTP from "otpauth";
import { createHmac } from "node:crypto";
import { app } from "../server/src/app.js";
import { drain, startJobs } from "../server/src/jobs.js";
import { Lead, Integration, Event, Delivery } from "../server/src/models.js";
import { env, Workspace, Ticket } from "../server/src/core.js";
import { setup, stop, pass, secret } from "./fixture.js";
import { csvCell } from "../server/src/services/leads.js";
const get = (method, path) =>
  request(app)
    [method]("/api/v1" + path)
    .set("X-Forwarded-Proto", "https")
    .set("Origin", env.ORIGIN);
const cookies = (res) =>
  (res.headers["set-cookie"] || []).map((s) => s.split(";")[0]).join("; ");
async function login(name) {
  const csrf = await get("get", "/auth/csrf").expect(200);
  const base = cookies(csrf);
  function api(method, path, cookie = api.cookie) {
    return get(method, path)
      .set("Cookie", base + "; " + cookie)
      .set("x-csrf-token", csrf.body.csrf);
  }
  api.cookie = "";
  const result = await api("post", "/auth/login")
    .send({
      email: name + "@example.com",
      password: pass,
      ...(name === "admin"
        ? { code: new OTP.TOTP({ secret }).generate() }
        : {}),
    })
    .expect(200);
  expect(result.headers["set-cookie"][0]).toMatch(
    /HttpOnly; Secure; SameSite=Strict/,
  );
  api.cookie = cookies(result);
  api.update = (res) => (api.cookie = cookies(res));
  return api;
}
let u, a, b, admin, other, mine;
beforeAll(async () => {
  u = await setup();
  a = await login("alpha");
  b = await login("beta");
  admin = await login("admin");
  other = (
    await b("post", "/leads")
      .send({
        name: "Private Beta",
        email: "beta@example.com",
        phone: "+12025550129",
      })
      .expect(201)
  ).body._id;
  mine = (
    await a("post", "/leads")
      .send({
        name: "Alpha Lead",
        email: "alpha@example.com",
        phone: "+12025550128",
      })
      .expect(201)
  ).body._id;
});
afterAll(stop);
test("HTTPS, role, CSRF, origin and mandatory second factor", async () => {
  await request(app).get("/api/v1/auth/me").expect(400);
  await get("get", "/leads").expect(401);
  await a("get", "/admin/users").expect(403);
  await admin("get", "/leads").expect(403);
  await a("delete", "/leads/" + mine)
    .unset("x-csrf-token")
    .expect(403);
  await a("delete", "/leads/" + mine)
    .set("Origin", "https://untrusted.invalid")
    .expect(403);
  const res = await a("post", "/auth/login")
    .send({ email: "admin@example.com", password: pass })
    .expect(200);
  expect(res.body.requires2FA).toBe(true);
  expect(res.headers["set-cookie"]).toBeUndefined();
});
test("foreign lead read, edit, score, deletion, assignment and profile escalation blocked", async () => {
  for (const method of ["get", "delete", "patch"])
    await a(method, "/leads/" + other)
      .send({ name: "Blocked" })
      .expect(404);
  await a("get", "/leads/" + other + "/score").expect(404);
  await a("post", "/leads/" + mine + "/assign")
    .send({ userId: u.beta.id })
    .expect(404);
  await a("patch", "/profile").send({ role: "admin", name: "No" }).expect(400);
  await a("post", "/leads")
    .send({ workspaceId: String(u.beta.workspaceId), name: "No" })
    .expect(400);
  await a("post", "/leads")
    .send({ name: { $ne: "" }, phone: "+12025550128" })
    .expect(400);
  expect((await Lead.findById(other)).name).toEqual("Private Beta");
});
test("search, export, reports and conversation scope", async () => {
  expect((await a("get", "/leads?q=Beta")).body.total).toBe(0);
  expect((await a("get", "/leads/export")).text).not.toContain("Private Beta");
  expect((await a("get", "/overview").expect(200)).body.summary.total).toBe(1);
  const c = await b("post", "/conversations")
    .send({ leadId: other })
    .expect(200);
  await a("get", "/conversations/" + c.body._id + "/messages").expect(404);
  await a("post", "/capi/events").send({ leadId: other }).expect(404);
});
test("safe CSV and duplicate import", async () => {
  for (const s of ["=SUM(1)", "  +1", "@test", "-1", "\ttext"])
    expect(csvCell(s).startsWith("\"'")).toBe(true);
  const file = Buffer.from("name,email\nCSV Name,csv@example.com\nBad,broken");
  for (let n = 1; n >= 0; n--) {
    const res = await a("post", "/leads/import")
      .attach("file", file, "leads.csv")
      .expect(200);
    expect(res.body.accepted).toBe(n);
  }
  await a("post", "/leads/import")
    .attach("file", file, "leads.exe")
    .expect(400);
});
test("human score override and reversible merge stay local", async () => {
  const res = await a("post", "/leads/" + mine + "/score/override")
    .send({ value: 84, reason: "Manual review" })
    .expect(200);
  expect(res.body.score).toBe(84);
  expect(res.body.factors.reduce((n, f) => n + f.max, 0)).toBe(100);
  await a("post", "/leads")
    .send({ name: "Duplicate", email: "alpha@example.com" })
    .expect(201);
  const p = (await a("get", "/duplicates")).body.items[0];
  await b("post", "/duplicates/" + p._id + "/merge")
    .send({ primary: other })
    .expect(404);
  await a("post", "/duplicates/" + p._id + "/merge")
    .send({ primary: other })
    .expect(400);
  const m = await a("post", "/duplicates/" + p._id + "/merge")
    .send({ primary: mine })
    .expect(200);
  await a("post", "/merges/" + m.body._id + "/reverse").expect(200);
});
test("signed n8n delivery accepted once, secrets absent", async () => {
  const secret = "a".repeat(40);
  process.env.N8N_ORIGINS = "https://workflow.example.org";
  env.N8N_ORIGINS = process.env.N8N_ORIGINS;
  const conn = await a("put", "/integrations/n8n")
    .send({
      mode: "live",
      account: "client",
      endpoint: "https://workflow.example.org/webhook/leads",
      accessToken: "private-integration-token",
      secret,
    })
    .expect(200);
  expect(JSON.stringify((await a("get", "/integrations")).body)).not.toContain(
    secret,
  );
  const raw = JSON.stringify({ name: "New record", email: "new@example.com" });
  const stamp = Math.floor(Date.now() / 1000).toString(),
    eid = "exampleevent";
  const signature =
    "sha256=" +
    createHmac("sha256", secret)
      .update(stamp + "." + eid + "." + raw)
      .digest("hex");
  const send = (s) =>
    get("post", "/webhooks/n8n/" + conn.body.connectionKey)
      .set({
        "content-type": "application/json",
        "x-ls-event": eid,
        "x-ls-timestamp": stamp,
        "x-ls-signature": s,
      })
      .send(raw);
  await send("wrong").expect(403);
  expect((await send(signature).expect(200)).body.accepted).toBe(true);
  expect((await send(signature)).body.accepted).toBe(false);
  await drain();
  expect(
    await Lead.countDocuments({
      source: "n8n",
      workspaceId: u.alpha.workspaceId,
    }),
  ).toBe(1);
});
test("test WhatsApp requires consent and blocks withdrawn permission at dispatch", async () => {
  await a("put", "/integrations/whatsapp").send({ mode: "test" }).expect(200);
  await a("post", "/integrations/whatsapp/test").expect(200);
  await drain();
  const c = (await a("get", "/conversations")).body.items[0];
  const send = () =>
    a("post", "/conversations/" + c._id + "/messages").send({
      content: "Hello",
    });
  await send().expect(409);
  const path = "/leads/" + c.leadId + "/consents";
  await a("post", path).send({ evidence: "Test opt in" }).expect(200);
  await send().expect(200);
  await a("post", path + "/revoke")
    .send({ evidence: "Test withdrawal" })
    .expect(200);
  await drain();
  expect(
    await Delivery.exists({ kind: "whatsapp", status: "Quarantined" }),
  ).toBeTruthy();
});
test("rotating refresh, reuse and logout", async () => {
  const x = await login("alpha"),
    old = x.cookie;
  x.update(await x("post", "/auth/refresh").expect(200));
  await x("get", "/auth/me").expect(200);
  await x("post", "/auth/refresh", old).expect(401);
  await x("get", "/auth/me").expect(401);
  const y = await login("beta");
  await y("post", "/auth/logout").expect(200);
  await y("get", "/auth/me").expect(401);
});
test("suspension immediately revokes access and blocks queued processing", async () => {
  await b("put", "/integrations/meta").send({ mode: "test" }).expect(200);
  await b("post", "/integrations/meta/test").expect(200);
  await admin(
    "post",
    "/admin/workspaces/" + u.beta.workspaceId + "/suspend",
  ).expect(200);
  await b("get", "/leads").expect(401);
  await drain();
  expect(
    await Lead.countDocuments({ workspaceId: u.beta.workspaceId, test: true }),
  ).toBe(0);
  await a("get", "/leads").expect(200);
});
test("Agenda connects and schedules Mongo jobs", async () => {
  const agenda = await startJobs();
  await agenda.stop();
});

test("invitation-only activation, one-time link and password change revocation", async () => {
  const fs = await import("node:fs/promises");
  const invited = await admin(
    "post",
    "/admin/workspaces/" + u.alpha.workspaceId + "/invitations",
  )
    .send({ name: "Invited", email: "join@example.com" })
    .expect(201);
  const file = ".local/" + invited.body.id + ".mail";
  const link = await fs.readFile(file, "utf8");
  await fs.unlink(file);
  const payload = { token: link.split("#")[1], password: pass };
  await a("post", "/auth/set-password").send(payload).expect(200);
  await a("post", "/auth/set-password").send(payload).expect(400);
  const client = await login("join");
  await client("patch", "/profile/password")
    .send({ current: pass, password: "Updated-Test-Password!1" })
    .expect(400);
  await client("patch", "/profile/password")
    .send({ current: pass, password: "Updated-Secure-6391!" })
    .expect(200);
  await client("get", "/auth/me").expect(401);
});
test("campaign spend is scoped and CAPI test mode requires explicit approval", async () => {
  const c = await a("post", "/campaigns")
    .send({ name: "QA audit", platform: "Meta" })
    .expect(201);
  await a("put", "/campaigns/" + c.body._id + "/metrics")
    .send({ date: new Date().toISOString().slice(0, 10), spend: 400 })
    .expect(200);
  const lead = await a("post", "/leads")
    .send({
      name: "Reporting Test",
      email: "report@example.com",
      campaign: "QA audit",
    })
    .expect(201);
  await a("patch", "/leads/" + lead.body._id + "/stage")
    .send({ stage: "Qualified" })
    .expect(200);
  const results = await a("get", "/campaigns/analytics").expect(200);
  expect(results.body.items.find((x) => x.campaign === "QA audit").cpql).toBe(
    400,
  );
  await a("get", "/reports/campaigns/export").expect(200);
  await a("post", "/reconciliations").send({ source: "Internal" }).expect(200);
  const testLead = await Lead.findOne({
    workspaceId: u.alpha.workspaceId,
    test: true,
  });
  await a("patch", "/leads/" + testLead.id + "/stage")
    .send({ stage: "Qualified" })
    .expect(200);
  await a("put", "/integrations/capi").send({ mode: "test" }).expect(200);
  const ev = await a("post", "/capi/events")
    .send({ leadId: testLead.id })
    .expect(201);
  const path = "/capi/events/" + ev.body._id;
  await a("post", path + "/preview").expect(200);
  await a("post", path + "/approve").expect(409);
  await a("post", "/leads/" + testLead.id + "/consents")
    .send({ channel: "Meta", evidence: "Test opt-in" })
    .expect(200);
  await a("post", path + "/send").expect(409);
  await a("post", path + "/approve").expect(200);
  await a("post", path + "/send").expect(200);
  await drain();
  expect((await a("get", "/capi/events")).body.items[0].status).toBe(
    "Simulated",
  );
});
test("Meta signature and account mapping reject incorrect or repeated events", async () => {
  const secret = "generated-for-local-qa-only";
  const i = await a("put", "/integrations/meta")
    .send({
      mode: "live",
      account: "112233",
      formId: "445566",
      accessToken: "local-placeholder",
      secret,
      verifyToken: "test-verification-value",
    })
    .expect(200);
  const path = "/webhooks/meta/" + i.body.connectionKey;
  const send = (account, valid = true) => {
    const raw = JSON.stringify({
      entry: [
        {
          id: account,
          changes: [
            {
              field: "leadgen",
              value: { page_id: account, leadgen_id: "333444" },
            },
          ],
        },
      ],
    });
    return get("post", path)
      .set("Content-Type", "application/json")
      .set(
        "X-Hub-Signature-256",
        valid
          ? "sha256=" + createHmac("sha256", secret).update(raw).digest("hex")
          : "invalid",
      )
      .send(raw);
  };
  await send("112233", false).expect(403);
  await send("999111").expect(403);
  await send("112233").expect(200);
  await send("112233").expect(200);
  expect(
    await Event.countDocuments({
      workspaceId: u.alpha.workspaceId,
      kind: "meta",
    }),
  ).toBe(1);
});
