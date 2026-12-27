import { z } from "zod";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { email, str, scope, check, hash } from "../core.js";
import {
  Lead,
  Submission,
  Activity,
  Score,
  Pair,
  Alert,
  Automation,
  Execution,
  Delivery,
  Integration,
} from "../models.js";
import { calculate } from "./scoring.js";
const phone = str(32)
  .transform(
    (p) => parsePhoneNumberFromString(p, { extract: false })?.number || "",
  )
  .refine(Boolean, "Use an international number with country code");
export const input = {
  name: str(),
  phone: phone.or(z.literal("")).optional(),
  email: email.or(z.literal("")).optional(),
  campaign: str().or(z.literal("")).optional(),
  notes: z.string().trim().max(2000).optional(),
  fit: z.boolean().optional(),
  intent: z.boolean().optional(),
};
export const contact = z
  .strictObject(input)
  .refine((v) => v.email || v.phone, "Supply phone or email");
export const live = { deletedAt: null, mergedInto: null };
export const activity = (r, l, action, detail) =>
  Activity.create(
    scope(r, { leadId: l._id, actorId: r.user?._id, action, detail }),
  );
export const alert = (r, key, title, detail, link) =>
  Alert.updateOne(
    scope(r, { key }),
    { $setOnInsert: { title, detail, link } },
    { upsert: true },
  );
export async function score(r, l, action, detail) {
  Object.assign(l, calculate(l));
  l.revision++;
  await l.save();
  await Score.create(
    scope(r, {
      leadId: l._id,
      calculated: l.calculated,
      score: l.score,
      factors: l.factors,
      override: l.override,
      version: "rules-1",
    }),
  );
  await activity(r, l, action, detail);
}
export async function duplicates(r, l) {
  const match = ["email", "phone"]
    .filter((k) => l[k])
    .map((k) => ({ [k]: l[k] }));
  if (!match.length) return;
  for await (const other of Lead.find(
    scope(r, { ...live, test: l.test, _id: { $ne: l._id }, $or: match }),
  )
    .select("phone email")
    .cursor()) {
    const [a, b] = [other.id, l.id].sort();
    await Pair.updateOne(scope(r, { a, b, status: "Closed" }), {
      status: "Open",
    });
    const p = await Pair.updateOne(
      scope(r, { a, b }),
      {
        $setOnInsert: {
          reason:
            l.phone && l.phone === other.phone
              ? "Matching phone"
              : "Matching email",
        },
      },
      { upsert: true },
    );
    if (p.upsertedCount)
      await alert(
        r,
        "pair:" + a + b,
        "Possible duplicate",
        "Review matching contact information.",
        "duplicate-center",
      );
  }
}
export async function queue(
  r,
  kind,
  resourceId,
  test = false,
  key = kind + ":" + resourceId,
  provider = kind,
) {
  const connection = ["whatsapp", "capi", "n8n"].includes(provider)
    ? await Integration.findOne(scope(r, { provider }))
    : null;
  const binding = connection
    ? {
        integrationId: connection._id,
        destinationHash: hash(connection.endpoint || connection.account),
      }
    : {};
  return Delivery.findOneAndUpdate(
    scope(r, { key }),
    {
      $setOnInsert: {
        ...binding,
        kind,
        resourceId,
        test,
        status: "Pending",
        nextRetryAt: new Date(),
      },
    },
    { upsert: true, returnDocument: "after" },
  );
}
export async function trigger(r, l, trigger, manual) {
  const autos = manual
    ? [manual]
    : await Automation.find(scope(r, { enabled: true, trigger }));
  for (const a of autos) {
    const key = hash(
      [a.id, l.id, trigger, l.revision, manual ? Date.now() : ""].join(":"),
    );
    const run = await Execution.create(
      scope(r, {
        automationId: a._id,
        leadId: l._id,
        action: a.action,
        key,
        status: "Pending",
      }),
    );
    await queue(r, "automation", run.id, l.test, undefined, a.action);
  }
}
export async function ingest(r, data, source, meta = {}) {
  const d = contact.parse(data);
  const l = new Lead(scope(r, { ...d, source, test: !!meta.test }));
  await score(r, l, "Lead added", source);
  await Submission.create(
    scope(r, {
      leadId: l._id,
      source,
      account: meta.account,
      externalId: meta.externalId,
      test: l.test,
      original: d,
    }),
  );
  await Delivery.create(
    scope(r, {
      key: "stored:" + l.id,
      kind: "capture",
      resourceId: l._id,
      status: "Delivered",
      test: l.test,
      receipt: "Stored in LeadSense",
    }),
  );
  await duplicates(r, l);
  if (r.workspace?.notifications)
    await alert(r, "lead:" + l.id, "New lead received", source, "all-leads");
  await trigger(r, l, "Created");
  return l;
}
export function csvCell(v) {
  let s = String(v ?? "");
  if (/^[\s\uFEFF]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export const row = (values) => values.map(csvCell).join(",") + "\r\n";
export function startCsv(res, name) {
  res.type("text/csv").attachment(name + ".csv");
  res.write("\uFEFF");
}
