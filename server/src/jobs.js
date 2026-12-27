import mongoose from "mongoose";
import { Agenda } from "agenda";
import { MongoBackend } from "@agendajs/mongo-backend";
import { scope, one, check, Workspace, tx, hash } from "./core.js";
import {
  Delivery,
  Recovery,
  Automation,
  Execution,
  Conversion,
  Lead,
  Submission,
  Message,
  Conversation,
  Integration,
} from "./models.js";
import { score, live, alert } from "./services/leads.js";
import {
  receive,
  graph,
  remote,
  config,
  permitted,
  credentials,
  safeEndpoint,
  messagePayload,
  conversionPayload,
} from "./integrations/providers.js";
import { reconcile } from "./reports.js";
async function dispatch(r, d) {
  const key = String(d.resourceId);
  if (d.kind === "webhook") return receive(r, d);
  if (d.kind === "capture") {
    await one(r, Lead, key);
    return "Receipt recovered";
  }
  if (d.kind === "restore") {
    const s = await one(r, Submission, key);
    await tx(async () => {
      if (!(await Lead.exists(scope(r, { _id: s.leadId })))) {
        const l = new Lead(
          scope(r, {
            ...s.original,
            _id: s.leadId,
            source: s.source,
            test: d.test,
          }),
        );
        await score(r, l, "Restored from original submission");
      }
    });
    return "Restored";
  }
  let p = d.kind,
    item,
    l;
  if (p === "automation") {
    item = await one(r, Execution, key);
    const a = await one(r, Automation, String(item.automationId), {
      enabled: true,
      action: item.action,
    });
    l = await one(r, Lead, String(item.leadId), live);
    if (a.action === "Notify")
      await alert(
        r,
        "workflow:" + key,
        a.name,
        "A lead needs review.",
        "all-leads",
      );
    if (a.action === "Rescore")
      await tx(() => score(r, l, "Automation rescore"));
    if (a.action !== "n8n") {
      item.status = "Complete";
      await item.save();
      return "Complete";
    }
    p = "n8n";
  } else {
    item = await one(r, p === "capi" ? Conversion : Message, key);
    l = await one(r, Lead, String(item.leadId), live);
  }
  const i = await config(r, p);
  check(
    i &&
      i.id === String(d.integrationId) &&
      d.destinationHash === hash(i.endpoint || i.account) &&
      i.mode === (l.test ? "test" : "live") &&
      l.test === d.test,
    409,
    "Connection mode mismatch",
  );
  await permitted(r, l, { n8n: "n8n", capi: "Meta", whatsapp: "WhatsApp" }[p]);
  if (p === "n8n") {
    if (!d.test)
      await remote(
        safeEndpoint(i.endpoint),
        {
          Authorization: "Bearer " + credentials(i).accessToken,
          "Idempotency-Key": item.key,
        },
        {
          eventId: item.key,
          lead: {
            name: l.name,
            phone: l.phone,
            email: l.email,
            score: l.score,
            stage: l.stage,
          },
        },
      );
    item.status = "Complete";
  } else if (p === "whatsapp") {
    const c = await one(r, Conversation, String(item.conversationId));
    const payload = messagePayload(item, l, c);
    if (!d.test) {
      const result = await graph(i, i.account + "/messages", payload);
      if (!result.messages?.[0]?.id)
        throw Object.assign(Error("Missing receipt"), { uncertain: true });
      item.providerId = result.messages[0].id;
    }
    item.status = d.test ? "Simulated" : "Accepted";
  } else {
    check(
      item.approvedBy &&
        l.stage + "Lead" === item.eventName &&
        Date.now() - item.eventTime < 604800000,
      409,
    );
    const payload = conversionPayload(item, l);
    if (!d.test) {
      const result = await graph(i, i.account + "/events", payload);
      check(result.events_received === 1, 409, "No acknowledgement");
    }
    item.status = d.test ? "Simulated" : "Accepted";
  }
  try {
    await item.save();
  } catch {
    throw Object.assign(Error("Receipt could not be saved"), {
      uncertain: true,
    });
  }
  return item.status;
}
const delays = [60000, 300000, 1800000, 7200000, 43200000];
export async function drain() {
  const stale = await Delivery.find({
    status: "Running",
    lockAt: { $lt: new Date(Date.now() - 300000) },
  }).limit(20);
  for (const d of stale) {
    const r = { w: d.workspaceId };
    await Delivery.updateOne(scope(r, { _id: d._id, status: "Running" }), {
      status: "Quarantined",
    });
    await Recovery.updateOne(
      scope(r, { deliveryId: d._id }),
      {
        status: "Quarantined",
        reason: "Interrupted. Verify receipt before retry.",
      },
      { upsert: true },
    );
  }
  for (let n = 0; n < 30; n++) {
    const d = await Delivery.findOneAndUpdate(
      { status: "Pending", nextRetryAt: { $lte: new Date() } },
      { status: "Running", lockAt: new Date(), $inc: { attempts: 1 } },
      { returnDocument: "after", sort: { nextRetryAt: 1 } },
    );
    if (!d) break;
    const r = {
      w: d.workspaceId,
      workspace: await Workspace.findOne({
        _id: d.workspaceId,
        status: "active",
      }),
    };
    const filter = scope(r, { deliveryId: d._id });
    try {
      check(r.workspace, 403);
      d.receipt = await dispatch(r, d);
      d.status = "Delivered";
      d.error = undefined;
      await Recovery.updateOne(filter, { status: "Recovered" });
    } catch (e) {
      const stop =
        e.http ||
        e.permanent ||
        e.uncertain ||
        e.name === "ZodError" ||
        d.attempts > delays.length;
      d.status = stop ? "Quarantined" : "Pending";
      d.error = e.uncertain
        ? "Verify remote receipt before retry"
        : e.http
          ? "Check connection, consent, account and record status"
          : e.permanent
            ? "Provider rejected request"
            : "Processing failed";
      d.nextRetryAt = stop
        ? undefined
        : new Date(Date.now() + delays[d.attempts - 1]);
      await Recovery.updateOne(
        filter,
        {
          status: d.status,
          reason: d.error,
          attempts: d.attempts,
          nextRetryAt: d.nextRetryAt || null,
        },
        { upsert: true },
      );
      await alert(
        r,
        "failure:" + d.id,
        "Delivery needs attention",
        d.error,
        "lead-recovery",
      );
    }
    await d.save();
  }
}
export async function startJobs() {
  const agenda = new Agenda({
    backend: new MongoBackend({
      mongo: mongoose.connection.db,
      collection: "agendaJobs",
    }),
    processEvery: "3 seconds",
  });
  agenda.on("error", () => console.error("Scheduler error"));
  agenda.define("delivery", drain, { concurrency: 1 });
  agenda.define("reconcile", async () => {
    for await (const workspace of Workspace.find({
      status: "active",
    }).cursor()) {
      const r = { workspace, w: workspace._id };
      await reconcile(r, "Internal");
      if (
        await Integration.exists(scope(r, { provider: "meta", mode: "live" }))
      )
        try {
          await reconcile(r, "Meta");
        } catch {
          await alert(
            r,
            "meta:" + new Date().toISOString().slice(0, 10),
            "Meta comparison failed",
            "Check form and page permissions.",
            "integrations",
          );
        }
    }
  });
  await agenda.start();
  await agenda.every("5 seconds", "delivery");
  await agenda.every("1 day", "reconcile");
  return agenda;
}
