import { Router } from "express";
import { z } from "zod";
import {
  check,
  scope,
  body,
  query,
  page,
  str,
  audit,
  one,
  limit,
} from "./core.js";
import {
  Lead,
  Campaign,
  Metric,
  Alert,
  Run,
  Delivery,
  Recovery,
  Submission,
  Event,
} from "./models.js";
import { live, row, startCsv, alert, queue } from "./services/leads.js";
import { reconcileMeta } from "./integrations/providers.js";
export const reports = Router();
const days = { days: z.coerce.number().int().min(1).max(365).default(30) };
const from = (d) => new Date(Date.now() - d * 86400000);
const count = (cond) => ({ $sum: { $cond: [cond, 1, 0] } });
const qualified = { $in: ["$stage", ["Qualified", "Converted"]] };
const group = {
  total: { $sum: 1 },
  qualified: count(qualified),
  verified: count({ $eq: ["$verification", "Verified"] }),
  converted: count({ $eq: ["$stage", "Converted"] }),
  average: { $avg: "$score" },
};
const match = (r, d) =>
  scope(r, { ...live, test: false, createdAt: { $gte: from(d) } });
async function overview(r, d) {
  const bucket = {
    $switch: {
      branches: [80, 60, 40].map((x, i) => ({
        case: { $gte: ["$score", x] },
        then: ["High quality", "Good quality", "Needs review"][i],
      })),
      default: "Low confidence",
    },
  };
  const [data] = await Lead.aggregate([
    { $match: match(r, d) },
    {
      $facet: {
        summary: [{ $group: { _id: null, ...group } }],
        quality: [{ $group: { _id: bucket, total: { $sum: 1 } } }],
        stages: [{ $group: { _id: "$stage", total: { $sum: 1 } } }],
        trends: [
          {
            $group: {
              _id: {
                $dateToString: {
                  date: "$createdAt",
                  format: "%Y-%m-%d",
                  timezone: r.workspace.timezone,
                },
              },
              total: { $sum: 1 },
              qualified: count(qualified),
            },
          },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);
  const [previous] = await Lead.aggregate([
    {
      $match: {
        ...match(r, d),
        createdAt: { $gte: from(d * 2), $lt: from(d) },
      },
    },
    { $group: { _id: null, ...group } },
  ]);
  return {
    ...data,
    summary: data.summary[0] || {
      total: 0,
      qualified: 0,
      verified: 0,
      converted: 0,
      average: 0,
    },
    previous,
    pending: await Recovery.countDocuments(
      scope(r, { status: { $in: ["Pending", "Quarantined"] } }),
    ),
    alerts: await Alert.countDocuments(scope(r, { reviewedAt: null })),
  };
}
async function campaigns(r, q, all = false) {
  const rows = await Lead.aggregate([
    { $match: match(r, q.days) },
    { $group: { _id: "$campaign", ...group } },
  ]);
  const spend = await Metric.aggregate([
    {
      $match: scope(r, {
        currency: r.workspace.currency,
        date: { $gte: from(q.days), $lte: new Date() },
      }),
    },
    { $group: { _id: "$campaign", spend: { $sum: "$spend" } } },
  ]);
  const amounts = new Map(spend.map((s) => [s._id, s.spend]));
  const names = new Set(rows.map((x) => x._id));
  for (const m of spend)
    if (!names.has(m._id))
      rows.push({ _id: m._id, total: 0, qualified: 0, converted: 0 });
  const items = rows
    .sort((a, b) => b.total - a.total)
    .map((c) => {
      const spend = amounts.get(c._id);
      return {
        campaign: c._id || "Unassigned",
        leads: c.total,
        qualified: c.qualified,
        converted: c.converted,
        rate: c.total ? Math.round((c.qualified / c.total) * 100) : null,
        spend: spend ?? null,
        cpl: c.total && spend != null ? +(spend / c.total).toFixed(2) : null,
        cpql:
          c.qualified && spend != null
            ? +(spend / c.qualified).toFixed(2)
            : null,
      };
    });
  return {
    items: all ? items : items.slice((q.page - 1) * q.limit, q.page * q.limit),
    total: items.length,
    page: q.page,
    limit: q.limit,
    currency: r.workspace.currency,
  };
}
for (const route of [
  "overview",
  "overview/quality",
  "overview/trends",
  "intelligence",
  "reports/quality",
  "reports/pipeline",
])
  reports.get("/" + route, async (r, res) =>
    res.json(await overview(r, query(r, days).days)),
  );
reports.get("/campaigns", async (r, res) =>
  res.json(await page(Campaign, scope(r), query(r))),
);
reports.post("/campaigns", async (r, res) =>
  res
    .status(201)
    .json(
      await Campaign.create(
        scope(r, body(r, { name: str(), platform: str() })),
      ),
    ),
);
for (const route of ["campaigns/analytics", "reports/campaigns"])
  reports.get("/" + route, async (r, res) =>
    res.json(await campaigns(r, query(r, days))),
  );
reports.get("/campaigns/:id", async (r, res) =>
  res.json(await one(r, Campaign, r.params.id)),
);
reports.patch("/campaigns/:id", async (r, res) => {
  const c = await one(r, Campaign, r.params.id);
  c.platform = body(r, { platform: str() }).platform;
  await c.save();
  res.json(c);
});
reports.put("/campaigns/:id/metrics", async (r, res) => {
  const c = await one(r, Campaign, r.params.id),
    d = body(r, { date: z.iso.date(), spend: z.number().min(0).max(1e10) });
  res.json(
    await Metric.findOneAndUpdate(
      scope(r, { campaign: c.name, date: new Date(d.date) }),
      { spend: d.spend, currency: r.workspace.currency },
      { upsert: true, returnDocument: "after" },
    ),
  );
});
async function assurance(r, d) {
  const base = scope(r, { createdAt: { $gte: from(d) }, test: false });
  const states = await Delivery.aggregate([
    { $match: base },
    { $group: { _id: "$status", total: { $sum: 1 } } },
  ]);
  return {
    states,
    received: await Lead.countDocuments(base),
    events: await Event.countDocuments(base),
    pending: await Recovery.countDocuments(scope(r, { status: "Pending" })),
    quarantined: await Recovery.countDocuments(
      scope(r, { status: "Quarantined" }),
    ),
  };
}
for (const route of ["lead-audit", "reports/delivery"])
  reports.get("/" + route, async (r, res) =>
    res.json(await assurance(r, query(r, days).days)),
  );
reports.get("/reports/:type/export", async (r, res) => {
  const q = query(r, days),
    type = z
      .enum(["delivery", "campaigns", "quality", "pipeline"])
      .parse(r.params.type);
  let data;
  if (type === "campaigns") data = (await campaigns(r, q, true)).items;
  else if (type === "delivery") data = (await assurance(r, q.days)).states;
  else
    data = (await overview(r, q.days))[
      type === "quality" ? "quality" : "stages"
    ];
  await audit(r, "report.export." + type);
  startCsv(res, type);
  res.write(row(Object.keys(data[0] || { category: "", total: 0 })));
  for (const entry of data) res.write(row(Object.values(entry)));
  res.end();
});
for (const [path, M] of Object.entries({
  "lead-audit/events": Delivery,
  reconciliations: Run,
  recovery: Recovery,
  alerts: Alert,
})) {
  reports.get("/" + path, async (r, res) =>
    res.json(await page(M, scope(r), query(r))),
  );
  if (M === Run || M === Recovery)
    reports.get("/" + path + "/:id", async (r, res) =>
      res.json(await one(r, M, r.params.id)),
    );
}
reports.patch("/alerts/:id/review", async (r, res) => {
  const a = await one(r, Alert, r.params.id);
  a.reviewedAt = new Date();
  await a.save();
  res.json(a);
});
reports.post("/alerts/review-all", async (r, res) => {
  await Alert.updateMany(scope(r, { reviewedAt: null }), {
    reviewedAt: new Date(),
  });
  res.json({ ok: true });
});
export async function reconcile(r, source) {
  let checked = 0,
    missing = 0;
  if (source === "Meta") ({ checked, missing } = await reconcileMeta(r));
  else
    for await (const s of Submission.find(scope(r)).cursor()) {
      checked++;
      const l = await Lead.findOne(scope(r, { _id: s.leadId }));
      if (!l) {
        missing++;
        await queue(r, "restore", s.id, s.test);
      } else if (
        !(await Delivery.exists(scope(r, { key: "stored:" + s.leadId })))
      ) {
        missing++;
        await queue(r, "capture", s.leadId, l.test, "stored:" + s.leadId);
      }
    }
  if (missing)
    await alert(
      r,
      "reconcile:" + Date.now(),
      "Missing records detected",
      missing + " recovery tasks identified.",
      "lead-recovery",
    );
  return Run.create(scope(r, { source, checked, missing, status: "Complete" }));
}
reports.post("/reconciliations", async (r, res) => {
  await limit("reconcile" + r.w, 5);
  res.json(
    await reconcile(
      r,
      body(r, { source: z.enum(["Internal", "Meta"]) }).source,
    ),
  );
});
for (const action of ["retry", "quarantine", "resolve"])
  reports.post("/recovery/:id/" + action, async (r, res) => {
    const task = await one(r, Recovery, r.params.id);
    const status = {
      retry: "Pending",
      quarantine: "Quarantined",
      resolve: "Resolved",
    }[action];
    const result = await Delivery.updateOne(
      scope(r, {
        _id: task.deliveryId,
        status: { $in: ["Pending", "Quarantined"] },
      }),
      { status, nextRetryAt: new Date() },
    );
    check(result.modifiedCount, 409, "Delivery is already running or closed");
    task.status = status;
    await task.save();
    await audit(r, "recovery." + action, task.id);
    res.json(task);
  });
