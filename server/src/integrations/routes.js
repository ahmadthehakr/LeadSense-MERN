import { Router } from "express";
import { z } from "zod";
import {
  scope,
  env,
  hash,
  seal,
  token,
  id,
  query,
  page,
  one,
  body,
  check,
  str,
  audit,
  tx,
  User,
  limit,
} from "../core.js";
import {
  Lead,
  Event,
  Integration,
  Conversation,
  Message,
  Automation,
  Execution,
  Conversion,
  Delivery,
} from "../models.js";
import { queue, live, trigger } from "../services/leads.js";
import {
  provider,
  config,
  permitted,
  record,
  digits,
  safeEndpoint,
  graph,
  conversionPayload,
  messagePayload,
} from "./providers.js";
export const integrations = Router();
const api = integrations;
api.get("/integrations", async (r, res) =>
  res.json(await page(Integration, scope(r), query(r), "-box")),
);
api.put("/integrations/:provider", async (r, res) => {
  const p = provider.parse(r.params.provider);
  const d = body(r, {
    mode: z.enum(["test", "live"]),
    account: str(64).optional(),
    endpoint: z.url().max(500).optional(),
    accessToken: str(4096).optional(),
    secret: str(256).optional(),
    verifyToken: str(256).optional(),
    formId: digits.optional(),
  });
  if (d.mode === "live") {
    check(d.account, 400, "Account ID required");
    if (p === "n8n") {
      check(
        d.endpoint && d.secret?.length >= 32 && d.accessToken,
        400,
        "Webhook URL, token and signing secret required",
      );
      safeEndpoint(d.endpoint);
    } else {
      digits.parse(d.account);
      check(
        env.GRAPH_VERSION && d.accessToken,
        400,
        "Set Graph version and access token",
      );
      if (p !== "capi")
        check(
          d.secret?.length >= 16 && d.verifyToken?.length >= 16,
          400,
          "App secret and verify token required",
        );
      if (p === "meta") check(d.formId, 400, "Meta form ID required");
    }
  }
  const old = await config(r, p);
  if (old)
    check(
      old.mode === d.mode && old.account === (d.account || "test"),
      409,
      "Disconnect before changing account or mode",
    );
  const data = {
    account: d.account || "test",
    mode: d.mode,
    endpoint: d.endpoint,
    box: seal(d.mode === "test" ? {} : d, r.w + ":" + p),
    keyVersion: 1,
    connectionKey: old?.connectionKey || token(),
  };
  const i = await Integration.findOneAndUpdate(
    scope(r, { provider: p }),
    data,
    { upsert: true, returnDocument: "after" },
  );
  await audit(r, "integration.configure", i.id);
  res.json({ provider: p, mode: i.mode, connectionKey: i.connectionKey });
});
api.delete("/integrations/:provider", async (r, res) => {
  const p = provider.parse(r.params.provider);
  await Integration.deleteOne(scope(r, { provider: p }));
  await audit(r, "integration.delete", p);
  res.json({ ok: true });
});
api.get("/integrations/:provider/logs", async (r, res) => {
  const i = await config(r, provider.parse(r.params.provider));
  check(i, 404);
  res.json(
    await page(Event, scope(r, { integrationId: i._id }), query(r), "-payload"),
  );
});
api.post("/integrations/:provider/test", async (r, res) => {
  const p = provider.parse(r.params.provider),
    i = await config(r, p);
  check(i, 409, "Save a connection first");
  await limit("testing" + r.w, 30);
  if (i.mode === "test") {
    if (["meta", "n8n"].includes(p))
      await record(r, i, token(), "test", {
        name: "Test contact",
        email: "check@example.invalid",
        phone: "+12025550123",
        campaign: "Integration check",
      });
    if (p === "whatsapp")
      await record(r, i, token(), "message", {
        id: token(),
        from: "12025550123",
        timestamp: String(Math.floor(Date.now() / 1000)),
        type: "text",
        text: { body: "Test conversation" },
      });
    return res.json({
      message:
        p === "capi"
          ? "Test mode ready. Preview an eligible event in CAPI manager."
          : "Test event queued. Check the delivery log.",
    });
  }
  if (p === "n8n") {
    safeEndpoint(i.endpoint);
    return res.json({
      message:
        "URL validated locally. Run a consented automation to verify delivery.",
    });
  }
  const result = await graph(i, i.account + "?fields=id");
  check(result.id === i.account, 409, "Account could not be read");
  res.json({
    message: "Account readable. Delivery permissions require a separate test.",
  });
});
api.get("/conversations", async (r, res) =>
  res.json(
    await page(Conversation, scope(r), query(r), "", {
      lastMessageAt: -1,
      _id: -1,
    }),
  ),
);
api.post("/conversations", async (r, res) => {
  const l = await one(r, Lead, body(r, { leadId: id }).leadId, live);
  check(l.phone, 400, "Phone number required");
  res.json(
    await Conversation.findOneAndUpdate(
      scope(r, { leadId: l._id }),
      { $setOnInsert: { status: "Open", lastMessageAt: new Date() } },
      { upsert: true, returnDocument: "after" },
    ),
  );
});
api.get("/conversations/:id/messages", async (r, res) =>
  res.json(
    await page(
      Message,
      scope(r, {
        conversationId: (await one(r, Conversation, r.params.id))._id,
      }),
      query(r),
    ),
  ),
);
api.post("/conversations/:id/handoff", async (r, res) => {
  const c = await one(r, Conversation, r.params.id);
  const u = await one(r, User, body(r, { userId: id }).userId, {
    status: "active",
  });
  c.assignedTo = u._id;
  c.status = "Human";
  await c.save();
  res.json(c);
});
api.post("/conversations/:id/messages", async (r, res) => {
  const c = await one(r, Conversation, r.params.id),
    l = await one(r, Lead, String(c.leadId), live);
  const i = await config(r, "whatsapp");
  check(
    i && l.test === (i.mode === "test"),
    409,
    "Use a matching WhatsApp connection",
  );
  await limit("message" + r.user.id, 30, 60);
  await permitted(r, l, "WhatsApp");
  const d = body(r, {
    content: str(4096).optional(),
    template: z
      .string()
      .regex(/^[a-z0-9_]{1,100}$/)
      .optional(),
    language: z
      .string()
      .regex(/^[A-Za-z_]{2,10}$/)
      .default("en_US"),
  });
  check(!!d.content !== !!d.template);
  messagePayload(d, l, c);
  res.json(
    await tx(async () => {
      const m = await Message.create(
        scope(r, {
          ...d,
          leadId: l._id,
          conversationId: c._id,
          direction: "Outbound",
          test: l.test,
          status: "Queued",
        }),
      );
      c.lastMessageAt = new Date();
      await c.save();
      await queue(r, "whatsapp", m.id, l.test);
      return m;
    }),
  );
});
const auto = {
  name: str(),
  trigger: z.enum(["Created", "Stage changed", "Manual"]),
  action: z.enum(["Notify", "n8n", "Rescore"]),
  enabled: z.boolean(),
};
api.get("/automations", async (r, res) =>
  res.json(await page(Automation, scope(r), query(r))),
);
api.post("/automations", async (r, res) =>
  res.status(201).json(await Automation.create(scope(r, body(r, auto)))),
);
api.patch("/automations/:id", async (r, res) => {
  const a = await one(r, Automation, r.params.id);
  Object.assign(a, z.strictObject(auto).partial().parse(r.body));
  await a.save();
  res.json(a);
});
api.delete("/automations/:id", async (r, res) => {
  const a = await one(r, Automation, r.params.id);
  await a.deleteOne();
  await audit(r, "automation.delete", a.id);
  res.json({ ok: true });
});
api.get("/automations/:id/runs", async (r, res) =>
  res.json(
    await page(
      Execution,
      scope(r, { automationId: (await one(r, Automation, r.params.id))._id }),
      query(r),
    ),
  ),
);
api.post("/automations/:id/run", async (r, res) => {
  const a = await one(r, Automation, r.params.id, { enabled: true }),
    l = await one(r, Lead, body(r, { leadId: id }).leadId, live);
  await trigger(r, l, "Manual", a);
  res.json({ ok: true });
});
api.get("/capi/events", async (r, res) =>
  res.json(await page(Conversion, scope(r), query(r))),
);
api.post("/capi/events", async (r, res) => {
  const l = await one(r, Lead, body(r, { leadId: id }).leadId, live);
  check(
    ["Qualified", "Converted"].includes(l.stage),
    409,
    "Use a qualified or converted lead",
  );
  const eventName = l.stage === "Converted" ? "ConvertedLead" : "QualifiedLead";
  res
    .status(201)
    .json(
      await Conversion.create(
        scope(r, {
          leadId: l._id,
          eventName,
          eventId: hash(l.id + ":" + eventName),
          eventTime: new Date(),
          status: "Draft",
          test: l.test,
        }),
      ),
    );
});
for (const action of ["preview", "approve", "send", "retry"])
  api.post("/capi/events/:id/" + action, async (r, res) => {
    const c = await one(r, Conversion, r.params.id),
      l = await one(r, Lead, String(c.leadId), live);
    if (action === "preview") return res.json(conversionPayload(c, l));
    await permitted(r, l, "Meta");
    check(
      l.stage + "Lead" === c.eventName &&
        Date.now() - c.eventTime < 7 * 86400000,
      409,
      "Outcome changed or expired",
    );
    if (action === "approve") {
      check(c.status === "Draft", 409);
      c.status = "Approved";
      c.approvedBy = r.user._id;
      await c.save();
    } else {
      const i = await config(r, "capi");
      check(
        i && l.test === (i.mode === "test"),
        409,
        "A matching CAPI connection is required",
      );
      check(
        c.approvedBy && c.status === "Approved",
        409,
        "Approve this event first or use recovery for failed deliveries",
      );
      await tx(async () => {
        c.status = "Queued";
        await c.save();
        await queue(r, "capi", c.id, l.test);
      });
    }
    await audit(r, "capi." + action, c.id);
    res.json(c);
  });
