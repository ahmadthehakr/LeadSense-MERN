import { createHmac } from "node:crypto";
import { z } from "zod";
import { Router } from "express";
import {
  Workspace,
  env,
  check,
  hash,
  scope,
  one,
  unseal,
  tx,
  same,
  str,
  limit,
} from "../core.js";
import {
  Integration,
  Consent,
  Event,
  Lead,
  Submission,
  Message,
  Conversation,
  Delivery,
} from "../models.js";
import { contact, ingest, queue, live, alert } from "../services/leads.js";
export const hooks = Router();
export const provider = z.enum(["meta", "whatsapp", "n8n", "capi"]);
export const digits = z.string().regex(/^\d{3,32}$/);
export const config = async (r, p) =>
  Integration.findOne(scope(r, { provider: p })).select("+box");
export function credentials(i) {
  return unseal(i.box, i.workspaceId + ":" + i.provider);
}
export async function permitted(r, l, channel) {
  const c = await Consent.findOne(scope(r, { leadId: l._id, channel })).sort({
    createdAt: -1,
    _id: -1,
  });
  check(
    c?.granted && c.contact === hash([l.phone, l.email].join("|")),
    409,
    "Record current " + channel + " consent first",
  );
}
export function safeEndpoint(endpoint) {
  const u = new URL(endpoint);
  check(
    u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      env.N8N_ORIGINS.split(",").includes(u.origin) &&
      /^\/webhook\/[a-zA-Z0-9_/-]+$/.test(u.pathname),
    400,
    "Unapproved workflow URL",
  );
  return u;
}
export async function remote(url, headers, body) {
  let res;
  try {
    res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...headers },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw Object.assign(Error("Transport failed"), { uncertain: !!body });
  }
  if (!res.ok)
    throw Object.assign(Error("Provider rejected request"), {
      permanent: res.status < 500 && res.status !== 429,
    });
  return res.json().catch(() => ({}));
}
export function graph(i, route, body) {
  check(
    env.GRAPH_VERSION && i.mode === "live",
    409,
    "Graph API version or live configuration missing",
  );
  return remote(
    "https://graph.facebook.com/" + env.GRAPH_VERSION + "/" + route,
    { Authorization: "Bearer " + credentials(i).accessToken },
    body,
  );
}
export async function record(r, i, key, kind, payload) {
  try {
    await tx(async () => {
      const e = await Event.create(
        scope(r, {
          integrationId: i._id,
          key,
          kind,
          payload,
          status: "Received",
          test: i.mode === "test",
        }),
      );
      await queue(r, "webhook", e.id, e.test);
    });
    return true;
  } catch (e) {
    if (
      e.code === 11000 &&
      (await Event.exists(scope(r, { integrationId: i._id, key })))
    )
      return false;
    throw e;
  }
}
const getIntegration = async (r) => {
  const p = z.enum(["meta", "whatsapp", "n8n"]).parse(r.params.provider);
  const i = await Integration.findOne({
    provider: p,
    connectionKey: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(r.params.key),
    mode: "live",
  }).select("+box");
  check(i, 404, "Unknown connection");
  r.workspace = await Workspace.findOne({
    _id: i.workspaceId,
    status: "active",
  });
  check(r.workspace, 403, "Inactive connection");
  r.w = i.workspaceId;
  return i;
};
hooks.get("/:provider/:key", async (r, res) => {
  const i = await getIntegration(r),
    d = z
      .strictObject({
        "hub.mode": z.literal("subscribe"),
        "hub.verify_token": str(256),
        "hub.challenge": str(512),
      })
      .parse(r.query);
  check(
    i.provider !== "n8n" &&
      same(d["hub.verify_token"], credentials(i).verifyToken),
    403,
    "Invalid token",
  );
  res.type("text/plain").send(d["hub.challenge"]);
});
const waMessage = z.object({
  id: str(512),
  from: digits,
  timestamp: digits,
  text: z.object({ body: str(4096) }).optional(),
  type: str(40),
});
const waStatus = z.object({
  id: str(512),
  status: z.enum(["sent", "delivered", "read", "failed", "deleted"]),
  timestamp: digits,
});
const metaBody = z.object({
  entry: z
    .array(
      z.object({
        id: digits,
        changes: z
          .array(z.object({ field: str(64), value: z.unknown() }))
          .max(100),
      }),
    )
    .max(100),
});
hooks.post("/:provider/:key", async (r, res) => {
  await limit("hook" + r.ip, 600, 60);
  const i = await getIntegration(r),
    secret = credentials(i).secret;
  const isN = i.provider === "n8n",
    stamp = r.get("x-ls-timestamp"),
    eid = r.get("x-ls-event");
  const mac = createHmac("sha256", secret);
  if (isN) {
    check(
      /^\d{10}$/.test(stamp) &&
        Math.abs(Date.now() / 1000 - Number(stamp)) <= 300 &&
        /^[\w-]{8,100}$/.test(eid || ""),
      403,
      "Expired event",
    );
    mac.update(stamp + "." + eid + ".");
  }
  const sig = "sha256=" + mac.update(r.body).digest("hex");
  check(
    same(sig, r.get(isN ? "x-ls-signature" : "x-hub-signature-256")),
    403,
    "Invalid signature",
  );
  let payload;
  try {
    payload = JSON.parse(r.body);
  } catch {
    check(false);
  }
  if (isN) {
    const created = await record(r, i, eid, "n8n", contact.parse(payload));
    return res.json({ accepted: created });
  }
  for (const entry of metaBody.parse(payload).entry)
    for (const change of entry.changes) {
      if (i.provider === "meta") {
        const lead = z
          .object({ leadgen_id: digits, page_id: digits })
          .parse(change.value);
        check(
          change.field === "leadgen" &&
            lead.page_id === i.account &&
            entry.id === i.account,
          403,
        );
        await record(r, i, lead.leadgen_id, "meta", lead);
      } else {
        const v = z
          .object({
            metadata: z.object({ phone_number_id: digits }),
            messages: z.array(waMessage).max(100).optional(),
            statuses: z.array(waStatus).max(100).optional(),
          })
          .parse(change.value);
        check(v.metadata.phone_number_id === i.account, 403);
        for (const m of v.messages || [])
          await record(r, i, m.id, "message", m);
        for (const s of v.statuses || [])
          await record(r, i, s.id + ":" + s.status, "status", s);
      }
    }
  res.json({ ok: true });
});
export async function reconcileMeta(r) {
  const i = await config(r, "meta");
  check(i?.mode === "live", 409, "Configure live Meta first");
  const form = digits.parse(credentials(i).formId);
  const info = await graph(i, form + "?fields=page");
  check(
    info.page?.id === i.account,
    409,
    "Form does not belong to configured Page",
  );
  let checked = 0,
    missing = 0,
    after = "";
  for (let n = 0; n < 100; n++) {
    const result = await graph(i, form + "/leads?fields=id&limit=100" + after);
    for (const d of z.array(z.object({ id: digits })).parse(result.data)) {
      checked++;
      if (
        !(await Submission.exists(
          scope(r, { source: "Meta", account: i.account, externalId: d.id }),
        ))
      ) {
        missing++;
        await record(r, i, d.id, "meta", {
          leadgen_id: d.id,
          page_id: i.account,
        });
      }
    }
    if (!result.paging?.next) break;
    check(
      n < 99 && result.paging?.cursors?.after,
      409,
      "Source comparison exceeded 10,000 entries",
    );
    after = "&after=" + encodeURIComponent(result.paging.cursors.after);
  }
  return { checked, missing };
}
export async function receive(r, delivery) {
  const e = await one(r, Event, String(delivery.resourceId));
  if (e.status === "Processed") return "Already captured";
  const i = await one(r, Integration, String(e.integrationId)),
    p = e.payload;
  check(e.test === (i.mode === "test"), 409);
  let data = p;
  if (e.kind === "meta") {
    const result = await graph(
      await config(r, "meta"),
      digits.parse(p.leadgen_id) + "?fields=field_data,campaign_name",
    );
    const values = Object.fromEntries(
      result.field_data.map((x) => [x.name, x.values[0]]),
    );
    data = {
      name:
        values.full_name ||
        [values.first_name, values.last_name].filter(Boolean).join(" "),
      phone: values.phone_number,
      email: values.email,
      campaign: result.campaign_name,
    };
  }
  await tx(async () => {
    if (e.kind === "message") {
      const candidates = await Lead.find(
        scope(r, { ...live, phone: "+" + p.from, test: e.test }),
      ).limit(2);
      check(candidates.length < 2, 409, "Resolve duplicate phone match first");
      let l = candidates[0];
      if (!l)
        l = await ingest(
          r,
          { phone: "+" + p.from, name: "WhatsApp contact" },
          "WhatsApp",
          { test: e.test },
        );
      const c = await Conversation.findOneAndUpdate(
        scope(r, { leadId: l._id }),
        {
          $max: {
            inboundAt: new Date(Number(p.timestamp) * 1000),
            lastMessageAt: new Date(),
          },
          $setOnInsert: { status: "Open" },
        },
        { upsert: true, returnDocument: "after" },
      );
      await Message.create(
        scope(r, {
          leadId: l._id,
          conversationId: c._id,
          content: p.text?.body || "[" + p.type + "]",
          direction: "Inbound",
          providerId: p.id,
          status: "Received",
          test: e.test,
        }),
      );
      if (/^(stop|unsubscribe|opt out)$/i.test(p.text?.body?.trim() || ""))
        await Consent.create(
          scope(r, {
            leadId: l._id,
            channel: "WhatsApp",
            purpose: "Messaging",
            granted: false,
            evidence: "Inbound opt-out",
          }),
        );
    } else if (e.kind === "status") {
      const result = await Message.updateOne(scope(r, { providerId: p.id }), {
        status: p.status,
      });
      if (!result.matchedCount) throw Error("Awaiting provider receipt");
    } else {
      const source =
        e.kind === "meta" ? "Meta" : e.kind === "n8n" ? "n8n" : "Test";
      if (
        !(await Submission.exists(
          scope(r, { source, account: i.account, externalId: e.key }),
        ))
      )
        await ingest(r, data, source, {
          test: e.test,
          account: i.account,
          externalId: e.key,
        });
    }
    e.status = "Processed";
    e.payload = undefined;
    await e.save();
  });
  return "Processed";
}
export function conversionPayload(c, l) {
  const user_data = {};
  if (l.phone) user_data.ph = [hash(l.phone.replace(/\D/g, ""))];
  if (l.email) user_data.em = [hash(l.email.trim().toLowerCase())];
  return {
    data: [
      {
        event_name: c.eventName,
        event_time: Math.floor(c.eventTime.getTime() / 1000),
        event_id: c.eventId,
        action_source: "system_generated",
        user_data,
      },
    ],
  };
}
export function messagePayload(m, l, c) {
  check(l.phone, 409, "Missing phone number");
  const base = { messaging_product: "whatsapp", to: l.phone.slice(1) };
  if (m.template)
    return {
      ...base,
      type: "template",
      template: { name: m.template, language: { code: m.language } },
    };
  check(
    c.inboundAt && Date.now() - c.inboundAt.getTime() < 86400000,
    409,
    "Use an approved template outside the service window",
  );
  return { ...base, type: "text", text: { body: m.content } };
}
