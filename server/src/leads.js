import { Router } from "express";
import multer from "multer";
import { parse } from "csv-parse";
import { once } from "node:events";
import { z } from "zod";
import {
  scope,
  query,
  body,
  id,
  check,
  one,
  audit,
  tx,
  hash,
  str,
  page,
  limit,
  User,
} from "./core.js";
import {
  Lead,
  Import,
  Consent,
  Score,
  Activity,
  Verification,
  Pair,
  Merge,
  Conversation,
} from "./models.js";
import {
  live,
  contact,
  ingest,
  activity,
  score,
  duplicates,
  trigger,
  row,
  startCsv,
} from "./services/leads.js";
import { stages } from "./services/scoring.js";
export const leads = Router();
const byId = (r) => one(r, Lead, r.params.id, live);
const filters = {
  q: str(80).optional(),
  stage: z.enum(stages).optional(),
  verification: z.enum(["Unverified", "Verified", "Rejected"]).optional(),
  test: z.enum(["true", "false"]).optional(),
  campaign: str().optional(),
};
function where(r, d) {
  const { q, stage, verification, test, campaign } = d;
  const search = q ? new RegExp(RegExp.escape(q), "i") : null;
  return scope(r, {
    ...live,
    ...(test ? { test: test === "true" } : {}),
    ...(stage ? { stage } : {}),
    ...(verification ? { verification } : {}),
    ...(campaign ? { campaign } : {}),
    ...(search
      ? {
          $or: ["name", "email", "phone", "campaign", "source"].map((k) => ({
            [k]: search,
          })),
        }
      : {}),
  });
}
for (const path of ["/leads", "/pipeline", "/verification"])
  leads.get(path, async (r, res) => {
    const q = query(r, filters);
    res.json(await page(Lead, where(r, q), q, "-factors -notes"));
  });
leads.post("/leads", async (r, res) =>
  res.status(201).json(await tx(() => ingest(r, r.body, "Manual"))),
);
leads.get("/leads/export", async (r, res) => {
  const filter = where(r, query(r, filters));
  await audit(r, "leads.export");
  startCsv(res, "leads");
  const keys = [
    "name",
    "phone",
    "email",
    "campaign",
    "source",
    "stage",
    "verification",
    "score",
    "test",
  ];
  res.write(row(keys));
  for await (const l of Lead.find(filter).lean().cursor()) {
    if (res.destroyed) break;
    if (!res.write(row(keys.map((k) => l[k])))) await once(res, "drain");
  }
  res.end();
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5242880, files: 1, fields: 0 },
  fileFilter: (r, f, cb) =>
    cb(
      null,
      /\.csv$/i.test(f.originalname) &&
        [
          "text/csv",
          "application/csv",
          "application/vnd.ms-excel",
          "text/plain",
        ].includes(f.mimetype),
    ),
});
leads.post("/leads/import", upload.single("file"), async (r, res) => {
  await limit("csv" + r.user.id, 10);
  check(r.file, 400, "Choose a UTF-8 CSV file");
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(r.file.buffer);
  } catch {
    check(false, 400, "Invalid UTF-8");
  }
  check(!text.includes("\0"));
  const rows = [],
    errors = [];
  let header;
  const parser = parse(text, {
    skip_empty_lines: true,
    trim: true,
    max_record_size: 10000,
    columns: (cols) => {
      header = cols.map((s) => s.toLowerCase());
      check(
        new Set(header).size === header.length &&
          header.includes("name") &&
          (header.includes("phone") || header.includes("email")) &&
          header.every((s) =>
            ["name", "phone", "email", "campaign", "notes"].includes(s),
          ),
        400,
        "Expected name and phone or email. Optional campaign and notes.",
      );
      return header;
    },
  });
  for await (const d of parser) {
    check(rows.length + errors.length < 10000, 413, "Maximum 10,000 rows");
    if (d.phone?.startsWith("'+")) d.phone = d.phone.slice(1);
    const result = contact.safeParse(d);
    if (result.success) rows.push(result.data);
    else
      errors.push({
        row: rows.length + errors.length + 2,
        error: "Invalid name, contact or field length",
      });
  }
  check(header && rows.length + errors.length);
  const digest = hash(r.file.buffer);
  const record = await Import.create(
    scope(r, {
      actorId: r.user._id,
      digest,
      filename: r.file.originalname.slice(0, 150),
      accepted: 0,
      rejected: errors.length,
      issues: errors.slice(0, 100),
    }),
  );
  for (const [i, data] of rows.entries()) {
    try {
      await tx(async () => {
        await ingest(r, data, "CSV", {
          account: "csv",
          externalId: digest + ":" + i,
        });
        await Import.updateOne(scope(r, { _id: record.id }), {
          $inc: { accepted: 1 },
        });
      });
    } catch (e) {
      if (e.code !== 11000) throw e;
      await Import.updateOne(scope(r, { _id: record.id }), {
        $inc: { rejected: 1 },
      });
    }
  }
  await audit(r, "leads.import", record.id);
  res.json(await one(r, Import, record.id));
});
leads.get("/leads/imports", async (r, res) =>
  res.json(await page(Import, scope(r), query(r), "-issues")),
);
leads.get("/leads/imports/:id", async (r, res) =>
  res.json(await one(r, Import, r.params.id)),
);
leads.get("/leads/:id", async (r, res) => res.json(await byId(r)));
leads.patch("/leads/:id", async (r, res) =>
  res.json(
    await tx(async () => {
      const l = await byId(r),
        d = contact.parse(r.body);
      if (
        (d.phone !== undefined && l.phone !== d.phone) ||
        (d.email !== undefined && l.email !== d.email)
      ) {
        l.verification = "Unverified";
        l.override = undefined;
      }
      Object.assign(l, d);
      await score(r, l, "Lead edited");
      for (const pair of await Pair.find(
        scope(r, { status: "Open", $or: [{ a: l._id }, { b: l._id }] }),
      )) {
        const other = await Lead.findOne(
          scope(r, { _id: String(pair.a) === l.id ? pair.b : pair.a, ...live }),
        );
        if (
          !other ||
          !(
            (l.phone && l.phone === other.phone) ||
            (l.email && l.email === other.email)
          )
        ) {
          pair.status = "Closed";
          await pair.save();
        }
      }
      await duplicates(r, l);
      return l;
    }),
  ),
);
leads.delete("/leads/:id", async (r, res) => {
  await tx(async () => {
    const l = await byId(r);
    l.deletedAt = new Date();
    await l.save();
    await audit(r, "lead.delete", l.id);
    await Pair.updateMany(
      scope(r, { status: "Open", $or: [{ a: l._id }, { b: l._id }] }),
      { status: "Closed" },
    );
  });
  res.json({ ok: true });
});
for (const [path, M] of Object.entries({
  activities: Activity,
  consents: Consent,
  scores: Score,
  verifications: Verification,
})) {
  leads.get("/leads/:id/" + path, async (r, res) =>
    res.json(
      await page(M, scope(r, { leadId: (await byId(r))._id }), query(r)),
    ),
  );
}
for (const granted of [true, false])
  leads.post(
    "/leads/:id/consents" + (granted ? "" : "/revoke"),
    async (r, res) => {
      const l = await byId(r),
        d = body(r, {
          evidence: str(500),
          channel: z.enum(["WhatsApp", "Meta", "n8n"]).default("WhatsApp"),
        });
      check(
        l.phone || d.channel !== "WhatsApp",
        400,
        "A phone number is required",
      );
      const c = await Consent.create(
        scope(r, {
          leadId: l._id,
          actorId: r.user._id,
          ...d,
          granted,
          purpose: d.channel === "WhatsApp" ? "Messaging" : "Sharing",
          contact: hash([l.phone, l.email].join("|")),
        }),
      );
      await audit(r, "consent." + (granted ? "grant" : "withdraw"), l.id);
      res.json(c);
    },
  );
leads.post("/leads/:id/notes", async (r, res) =>
  res.json(
    await activity(r, await byId(r), "Note", body(r, { note: str(2000) }).note),
  ),
);
leads.post("/leads/:id/assign", async (r, res) => {
  const l = await byId(r),
    user = await one(r, User, body(r, { userId: id }).userId, {
      status: "active",
    });
  l.assignedTo = user._id;
  await l.save();
  await activity(r, l, "Assigned", user.name);
  res.json(l);
});
leads.patch("/leads/:id/stage", async (r, res) =>
  res.json(
    await tx(async () => {
      const l = await byId(r),
        { stage } = body(r, { stage: z.enum(stages) });
      check(
        stage !== "Verified" || l.verification === "Verified",
        400,
        "Record verification evidence first",
      );
      if (stage === l.stage) return l;
      l.stage = stage;
      l.convertedAt = stage === "Converted" ? new Date() : undefined;
      await score(r, l, "Stage changed", stage);
      await trigger(r, l, "Stage changed");
      return l;
    }),
  ),
);
for (const path of ["verify", "evidence"])
  leads.post("/leads/:id/" + path, async (r, res) =>
    res.json(
      await tx(async () => {
        const l = await byId(r),
          d = body(r, {
            status: z.enum(["Verified", "Rejected", "Unverified"]),
            evidence: str(500),
          });
        await Verification.create(
          scope(r, { ...d, leadId: l._id, actorId: r.user._id }),
        );
        l.verification = d.status;
        if (l.stage === "Verified" && d.status !== "Verified")
          l.stage = "Review";
        await score(r, l, "Verification recorded", d.status);
        return l;
      }),
    ),
  );
leads.get("/leads/:id/score", async (r, res) => res.json(await byId(r)));
for (const [method, path] of [
  ["post", "rescore"],
  ["post", "score/override"],
  ["delete", "score/override"],
])
  leads[method]("/leads/:id/" + path, async (r, res) =>
    res.json(
      await tx(async () => {
        const l = await byId(r);
        if (path !== "rescore") {
          l.override =
            method === "delete"
              ? undefined
              : {
                  ...body(r, {
                    value: z.number().int().min(0).max(100),
                    reason: str(300),
                  }),
                  by: r.user.id,
                  date: new Date(),
                };
          await audit(r, "score.override." + method, l.id);
        }
        await score(r, l, "Score updated", l.override?.reason);
        return l;
      }),
    ),
  );
leads.get("/duplicates", async (r, res) => {
  const q = query(r, {
    status: z.enum(["Open", "Dismissed", "Merged"]).default("Open"),
  });
  res.json(await page(Pair, scope(r, { status: q.status }), q));
});
leads.post("/duplicates/scan", async (r, res) => {
  await limit("scan" + r.w, 4);
  for await (const l of Lead.find(scope(r, live)).cursor())
    await duplicates(r, l);
  res.json({ ok: true });
});
leads.get("/duplicates/:id", async (r, res) => {
  const p = await one(r, Pair, r.params.id);
  res.json({
    pair: p,
    a: await one(r, Lead, String(p.a), live),
    b: await one(r, Lead, String(p.b), live),
  });
});
leads.post("/duplicates/:id/dismiss", async (r, res) => {
  const p = await one(r, Pair, r.params.id, { status: "Open" });
  p.status = "Dismissed";
  await p.save();
  res.json(p);
});
leads.post("/duplicates/:id/merge", async (r, res) =>
  res.json(
    await tx(async () => {
      const p = await one(r, Pair, r.params.id, { status: "Open" }),
        { primary } = body(r, { primary: id });
      check([String(p.a), String(p.b)].includes(primary));
      const a = await one(r, Lead, primary, live),
        b = await one(
          r,
          Lead,
          String(primary === String(p.a) ? p.b : p.a),
          live,
        );
      check(
        a.test === b.test &&
          ((a.email && a.email === b.email) ||
            (a.phone && a.phone === b.phone)),
        409,
        "Contacts have changed",
      );
      const before = { phone: a.phone, email: a.email, notes: a.notes };
      a.phone ||= b.phone;
      a.email ||= b.email;
      a.notes = [a.notes, b.notes].filter(Boolean).join("\n").slice(0, 2000);
      b.mergedInto = a._id;
      await b.save();
      await score(r, a, "Merged duplicate", b.id);
      p.status = "Merged";
      await p.save();
      await Pair.updateMany(
        scope(r, { status: "Open", $or: [{ a: b._id }, { b: b._id }] }),
        { status: "Closed" },
      );
      const m = await Merge.create(
        scope(r, {
          pairId: p._id,
          primary: a._id,
          secondary: b._id,
          before,
          revision: a.revision,
          actorId: r.user._id,
        }),
      );
      await audit(r, "lead.merge", m.id);
      return m;
    }),
  ),
);
leads.get("/merges", async (r, res) =>
  res.json(await page(Merge, scope(r), query(r), "-before")),
);
leads.post("/merges/:id/reverse", async (r, res) =>
  res.json(
    await tx(async () => {
      const m = await one(r, Merge, r.params.id, { reversedAt: null }),
        a = await one(r, Lead, String(m.primary), live),
        b = await one(r, Lead, String(m.secondary), { mergedInto: a._id });
      check(
        a.revision === m.revision,
        409,
        "Primary lead changed. Manual review required.",
      );
      for (const k of ["phone", "email", "notes"]) a[k] = m.before[k];
      b.mergedInto = undefined;
      await b.save();
      await score(r, a, "Merge reversed");
      m.reversedAt = new Date();
      await m.save();
      await Pair.updateOne(scope(r, { _id: m.pairId }), { status: "Open" });
      await audit(r, "merge.reverse", m.id);
      return m;
    }),
  ),
);
