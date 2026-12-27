import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import {
  Workspace,
  User,
  Log,
  Session,
  Ticket,
  body,
  id,
  str,
  email,
  query,
  page,
  scope,
  found,
  check,
  audit,
  tx,
  limit,
} from "./core.js";
import { userFields, mailLink, revoke } from "./auth.js";
export const admin = Router(),
  settings = Router();
const key = (r) => id.parse(r.params.id);
const preferences = {
  name: str(),
  timezone: z
    .string()
    .max(80)
    .refine((t) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: t });
        return true;
      } catch {
        return false;
      }
    }),
  currency: z.string().regex(/^[A-Z]{3}$/),
  notifications: z.boolean(),
};
const patchPrefs = (r) => z.strictObject(preferences).partial().parse(r.body);
admin.get("/dashboard", async (r, res) =>
  res.json({
    workspaces: await Workspace.countDocuments({ status: { $ne: "deleted" } }),
    active: await Workspace.countDocuments({ status: "active" }),
    users: await User.countDocuments({ role: "user", status: "active" }),
    leads: await mongoose
      .model("leads")
      .countDocuments({ deletedAt: null, mergedInto: null, test: false }),
    sessions: await Session.countDocuments({
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }),
  }),
);
admin.get("/system-health", async (r, res) => {
  await mongoose.connection.db.admin().ping();
  res.json({
    database: "Connected",
    jobs: await mongoose.connection.db
      .collection("agendaJobs")
      .countDocuments({ nextRunAt: { $ne: null } }),
  });
});
admin.get("/audit-logs", async (r, res) =>
  res.json(await page(Log, {}, query(r))),
);
admin.get("/workspaces", async (r, res) =>
  res.json(await page(Workspace, { status: { $ne: "deleted" } }, query(r))),
);
admin.post("/workspaces", async (r, res) => {
  const d = body(r, {
    name: str(),
    slug: z.string().regex(/^[a-z0-9-]{2,60}$/),
  });
  const w = await Workspace.create(d);
  await audit(r, "workspace.create", w.id);
  res.status(201).json(w);
});
admin.get("/workspaces/:id", async (r, res) =>
  res.json(found(await Workspace.findById(key(r)))),
);
admin.patch("/workspaces/:id", async (r, res) => {
  const w = found(
    await Workspace.findOneAndUpdate(
      { _id: key(r), status: { $ne: "deleted" } },
      patchPrefs(r),
      { returnDocument: "after" },
    ),
  );
  await audit(r, "workspace.edit", w.id);
  res.json(w);
});
admin.get("/users", async (r, res) => {
  const q = query(r, { workspace: id.optional() });
  res.json(
    await page(
      User,
      {
        role: "user",
        status: { $ne: "deleted" },
        ...(q.workspace ? { workspaceId: q.workspace } : {}),
      },
      q,
      userFields,
    ),
  );
});
admin.post("/workspaces/:id/invitations", async (r, res) => {
  const d = body(r, { email, name: str() });
  await limit("invites" + r.user.id, 60);
  const w = found(await Workspace.findOne({ _id: key(r), status: "active" }));
  const u = await User.create({
    ...d,
    role: "user",
    status: "invited",
    workspaceId: w._id,
  });
  await audit(r, "permission.invite", u.id);
  await mailLink(u, "invite");
  res.status(201).json({ id: u.id });
});
admin.post("/users/:id/resend-invite", async (r, res) => {
  const u = found(
    await User.findOne({ _id: key(r), status: "invited", role: "user" }),
  );
  await limit("invite" + u.id, 5);
  await mailLink(u, "invite");
  await audit(r, "permission.reinvite", u.id);
  res.json({ ok: true });
});
admin.patch("/users/:id", async (r, res) => {
  const d = body(r, { name: str() });
  found(
    await User.findOneAndUpdate(
      { _id: key(r), role: "user", status: { $ne: "deleted" } },
      d,
    ),
  );
  await audit(r, "user.edit", key(r));
  res.json({ ok: true });
});
for (const [target, M] of [
  ["workspaces", Workspace],
  ["users", User],
]) {
  for (const [action, status] of [
    ["suspend", "suspended"],
    ["activate", "active"],
    ["delete", "deleted"],
  ]) {
    admin[action === "delete" ? "delete" : "post"](
      "/" + target + "/:id" + (action === "delete" ? "" : "/" + action),
      async (r, res) => {
        await tx(async () => {
          const item = found(
            await M.findOne({
              _id: key(r),
              status: { $ne: "deleted" },
              ...(M === User ? { role: "user" } : {}),
            }),
          );
          item.status =
            status === "active" && M === User && !item.password
              ? "invited"
              : status;
          if (status === "deleted") item.deletedAt = new Date();
          item.epoch++;
          await item.save();
          await revoke(
            M === User ? { userId: item._id } : { workspaceId: item._id },
          );
          if (M === User) await Ticket.deleteMany({ userId: item._id });
          else if (status === "deleted")
            await User.updateMany(
              { workspaceId: item._id },
              { status, deletedAt: new Date(), $inc: { epoch: 1 } },
            );
          await audit(r, "permission." + target + "." + action, item.id);
        });
        res.json({ ok: true });
      },
    );
  }
}
settings.get("/settings", (r, res) => res.json(r.workspace));
settings.patch("/settings", async (r, res) => {
  const w = found(
    await Workspace.findOneAndUpdate(
      { _id: r.w, status: "active" },
      patchPrefs(r),
      { returnDocument: "after" },
    ),
  );
  await audit(r, "settings.edit", w.id);
  res.json(w);
});
settings.get("/workspace/users", async (r, res) =>
  res.json(
    await page(User, scope(r, { status: "active" }), query(r), "name email"),
  ),
);
