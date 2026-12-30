
import { Router } from "express";
import { z } from "zod";
import argon2 from "argon2";
import * as OTP from "otpauth";
import nodemailer from "nodemailer";
import fs from "node:fs/promises";
import {
  env,
  hash,
  token,
  unseal,
  check,
  found,
  body,
  str,
  email,
  id,
  audit,
  limit,
  tx,
  User,
  Workspace,
  Ticket,
  Session,
  page,
  query,
} from "./core.js";

export const auth = Router();

const hex = z.string().regex(/^[a-f0-9]{64}$/);

export const password = z
  .string()
  .min(12)
  .max(128)
  .refine(
    (p) =>
      !/(?:password|12345678|qwerty|letmein|(.)\1{6})/i.test(p) &&
      new Set(p).size >= 7,
    "Choose a less predictable password",
  );

export const digest = (p) =>
  argon2.hash(p, {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 1,
  });

const fallback = await digest(token());

export const userFields =
  "name email role workspaceId status lastLoginAt createdAt";

export const cookie = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/",
};

const week = 7 * 86400000,
  minute = 60000;

const access = "__Host-lsAccess",
  refresh = "__Host-lsRefresh";

const clear = (res) => {
  for (const name of [access, refresh]) res.clearCookie(name, cookie);
};

async function valid(s) {
  check(s && s.expiresAt > Date.now() && !s.revokedAt, 401, "Session expired");

  const u = await User.findById(s.userId);

  check(u?.status === "active" && u.epoch === s.epoch, 401, "Session expired");

  const w = u.role === "user" ? await Workspace.findById(u.workspaceId) : null;

  check(
    (u.role === "admin" && !u.workspaceId) ||
      (w?.status === "active" &&
        String(w._id) === String(s.workspaceId) &&
        w.epoch === s.workspaceEpoch),
    403,
    "Access suspended",
  );

  return { user: u, workspace: w, w: w?._id, session: s };
}

async function issue(res, u, w, prev) {
  const a = token(),
    b = token(),
    expiresAt = prev?.expiresAt ?? new Date(Date.now() + week);

  await Session.create({
    userId: u._id,
    workspaceId: w?._id,
    epoch: u.epoch,
    workspaceEpoch: w?.epoch,
    family: prev?.family ?? token(),
    access: hash(a),
    refresh: hash(b),
    accessUntil: new Date(Date.now() + 10 * minute),
    expiresAt,
  });

  return () => {
    res.cookie(access, a, { ...cookie, maxAge: 10 * minute });
    res.cookie(refresh, b, { ...cookie, maxAge: expiresAt - Date.now() });
    res.json({ ok: true });
  };
}

export async function authenticate(r, res, next) {
  const s = await Session.findOne({
    access: hash(r.cookies[access] || ""),
    accessUntil: { $gt: new Date() },
  });

  Object.assign(r, await valid(s));
  next();
}

export const role = (name) => (r, res, next) => {
  check(r.user?.role === name, 403, "Forbidden");
  next();
};

export const revoke = (filter) =>
  Session.updateMany({ ...filter, revokedAt: null }, { revokedAt: new Date() });

export async function mailLink(u, purpose) {
  const key = token();

  await Ticket.deleteMany({ userId: u._id, purpose });

  await Ticket.create({
    userId: u._id,
    purpose,
    epoch: u.epoch,
    digest: hash(key),
    expiresAt: new Date(
      Date.now() + (purpose === "invite" ? 1440 : 15) * minute,
    ),
  });

  const text =
    env.ORIGIN +
    "/" +
    (purpose === "invite" ? "set" : "reset") +
    "-password#" +
    key;

  if (env.NODE_ENV !== "production" && !env.SMTP_URL) {
    await fs.mkdir(".local", { recursive: true, mode: 0o700 });
    await fs.writeFile(".local/" + u._id + ".mail", text, { mode: 0o600 });
    return;
  }

  await nodemailer
    .createTransport(env.SMTP_URL, { requireTLS: true })
    .sendMail({
      to: u.email,
      from: env.MAIL_FROM,
      subject:
        purpose === "invite"
          ? "Join LeadSense"
          : "Reset your LeadSense password",
      text,
    });
}

auth.get("/auth/csrf", (r, res) => {
  const csrf = hex.safeParse(r.cookies["__Host-lsCsrf"]).success
    ? r.cookies["__Host-lsCsrf"]
    : token();

  res.cookie("__Host-lsCsrf", csrf, cookie).json({ csrf });
});

auth.post("/auth/login", async (r, res) => {
  const data = body(r, {
    email,
    password: z.string().min(1).max(128),
    code: z.string().max(64).optional(),
  });

  await limit("ip" + r.ip, 30);
  await limit("login" + data.email, 10);

  const u = await User.findOne({ email: data.email }),
    w = u?.workspaceId ? await Workspace.findById(u.workspaceId) : null;

  const verified = await argon2.verify(u?.password || fallback, data.password);

  if (
    !verified ||
    u?.status !== "active" ||
    (u.role === "user" && w?.status !== "active")
  ) {
    await audit({ user: u, w: w?._id }, "login", null, "failed");
    check(false, 401, "Invalid credentials or inactive account");
  }

  if (u.role === "admin" || u.secret) {
    if (!data.code) return res.json({ requires2FA: true });

    check(u.secret, 403, "Contact your administrator");

    const otp = new OTP.TOTP({ secret: unseal(u.secret, String(u._id)) });

    const delta = otp.validate({ token: data.code, window: 1 }),
      step = Math.floor(Date.now() / 30000) + (delta ?? 0);

    const accepted =
      delta !== null
        ? await User.updateOne(
            {
              _id: u._id,
              $or: [{ lastStep: { $lt: step } }, { lastStep: null }],
            },
            { lastStep: step },
          )
        : await User.updateOne(
            { _id: u._id, codes: hash(data.code) },
            { $pull: { codes: hash(data.code) } },
          );

    if (!accepted.modifiedCount) {
      await audit({ user: u }, "login.2fa", null, "failed");
      check(false, 401, "Invalid or used code");
    }
  }

  u.lastLoginAt = new Date();
  await u.save();

  await audit({ user: u, w: w?._id }, "login");

  const send = await issue(res, u, w);
  send();
});

auth.post("/auth/refresh", async (r, res) => {
  await limit("refresh" + r.ip, 180, 60);

  const raw = r.cookies[refresh];

  check(raw, 401, "Sign in required");

  const finish = await tx(async () => {
    const prev = await Session.findOneAndUpdate(
      { refresh: hash(raw), revokedAt: null, expiresAt: { $gt: new Date() } },
      { revokedAt: new Date() },
      { returnDocument: "before" },
    );

    if (!prev) {
      const prior = await Session.findOne({ refresh: hash(raw) });

      if (prior) {
        await revoke({ family: prior.family });

        await audit(
          { w: prior.workspaceId },
          "session.reuse",
          prior.userId,
          "blocked",
        );
      }

      return null;
    }

    const { user, workspace } = await valid(prev);
    return issue(res, user, workspace, prev);
  });

  if (!finish) {
    clear(res);
    check(false, 401, "Sign in required");
  }

  finish();
});

auth.post("/auth/logout", async (r, res) => {
  const s = await Session.findOne({
    $or: [
      { refresh: hash(r.cookies[refresh] || "") },
      { access: hash(r.cookies[access] || "") },
    ],
  });

  if (s) {
    await revoke({ family: s.family });
    await audit({ w: s.workspaceId, user: { _id: s.userId } }, "logout");
  }

  clear(res);
  res.json({ ok: true });
});

auth.post("/auth/forgot-password", async (r, res) => {
  const data = body(r, { email });

  await limit("reset" + r.ip, 10);
  await limit("mail" + data.email, 3);

  const u = await User.findOne({ email: data.email, status: "active" });

  if (u)
    mailLink(u, "reset").catch(() =>
      audit({ user: u }, "mail", null, "failed").catch(() => {}),
    );

  res.json({ ok: true });
});

for (const purpose of ["invite", "reset"])
  auth.post(
    "/auth/" + (purpose === "invite" ? "set" : "reset") + "-password",
    async (r, res) => {
      await limit("ticket" + r.ip, 15);

      const d = body(r, { token: hex, password });

      const t = await Ticket.findOne({
        digest: hash(d.token),
        purpose,
        expiresAt: { $gt: new Date() },
      });

      check(t, 400, "Invalid or expired link");

      const encoded = await digest(d.password);

      await tx(async () => {
        const u = found(
          await User.findOneAndUpdate(
            {
              _id: t.userId,
              epoch: t.epoch,
              status: purpose === "invite" ? "invited" : "active",
            },
            { password: encoded, status: "active", $inc: { epoch: 1 } },
          ),
        );

        found(
          await Ticket.findOneAndDelete({
            _id: t._id,
            expiresAt: { $gt: new Date() },
          }),
        );

        await revoke({ userId: u._id });
        await audit({ user: u, w: u.workspaceId }, "password." + purpose);
      });

      clear(res);
      res.json({ ok: true });
    },
  );

auth.use(authenticate);

auth.get("/auth/me", (r, res) =>
  res.json({
    user: {
      id: r.user.id,
      role: r.user.role,
      name: r.user.name,
      email: r.user.email,
    },
    workspace: r.workspace,
  }),
);

auth.post("/auth/logout-all", async (r, res) => {
  await User.updateOne({ _id: r.user._id }, { $inc: { epoch: 1 } });

  await revoke({ userId: r.user._id });

  clear(res);
  res.json({ ok: true });
});

auth.get("/auth/sessions", async (r, res) =>
  res.json(
    await page(
      Session,
      { userId: r.user._id, revokedAt: null, expiresAt: { $gt: new Date() } },
      query(r),
      "createdAt expiresAt",
    ),
  ),
);

auth.delete("/auth/sessions/:id", async (r, res) => {
  const s = found(
    await Session.findOne({ _id: id.parse(r.params.id), userId: r.user._id }),
  );

  await revoke({ family: s.family });
  res.json({ ok: true });
});

auth.patch("/profile", async (r, res) => {
  r.user.name = body(r, { name: str() }).name;

  await r.user.save();
  res.json({ ok: true });
});

auth.patch("/profile/password", async (r, res) => {
  const d = body(r, { current: z.string().max(128), password });

  await limit("change" + r.user.id, 6);

  check(
    await argon2.verify(r.user.password, d.current),
    400,
    "Incorrect current password",
  );

  await User.updateOne(
    { _id: r.user._id },
    { password: await digest(d.password), $inc: { epoch: 1 } },
  );

  await revoke({ userId: r.user._id });
  await audit(r, "password.changed");

  clear(res);
  res.json({ ok: true });
});
