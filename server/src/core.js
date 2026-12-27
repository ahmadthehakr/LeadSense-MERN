import mongoose from "mongoose";
import { z } from "zod";
import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from "node:crypto";
export const env = z
  .object({
    NODE_ENV: z.enum(["production", "development", "test"]),
    ORIGIN: z
      .url()
      .refine((v) => v.startsWith("https://") && new URL(v).origin === v),
    MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
    MASTER_KEY: z.string().regex(/^[0-9a-f]{64}$/i),
    PORT: z.coerce.number().int().min(1).max(65535).default(3443),
    PROXY_TLS: z.enum(["true", "false"]).default("false"),
    TLS_CERT: z.string().optional(),
    TLS_KEY: z.string().optional(),
    SMTP_URL: z.string().optional(),
    MAIL_FROM: z.string().optional(),
    GRAPH_VERSION: z
      .string()
      .regex(/^v\d+\.\d+$/)
      .or(z.literal(""))
      .optional(),
    N8N_ORIGINS: z.string().default(""),
  })
  .parse(process.env);
if (env.NODE_ENV === "production" && (!env.SMTP_URL || !env.MAIL_FROM))
  throw Error("Configure SMTP before starting production");
export const token = () => randomBytes(32).toString("hex");
export const hash = (v) => createHash("sha256").update(v).digest("hex");
export const same = (a, b) =>
  typeof a === "string" &&
  typeof b === "string" &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function seal(data, scope) {
  const iv = randomBytes(12),
    c = createCipheriv("aes-256-gcm", Buffer.from(env.MASTER_KEY, "hex"), iv);
  c.setAAD(Buffer.from(scope));
  const payload = Buffer.concat([c.update(JSON.stringify(data)), c.final()]);
  return [iv, c.getAuthTag(), payload]
    .map((v) => v.toString("base64"))
    .join(".");
}
export function unseal(box, scope) {
  const [iv, tag, data] = box.split(".").map((v) => Buffer.from(v, "base64"));
  const c = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(env.MASTER_KEY, "hex"),
    iv,
  );
  c.setAAD(Buffer.from(scope));
  c.setAuthTag(tag);
  return JSON.parse(Buffer.concat([c.update(data), c.final()]).toString());
}
export function check(ok, status = 400, message = "Invalid request") {
  if (!ok) throw Object.assign(new Error(message), { http: status });
  return ok;
}
export const found = (v) => check(v, 404, "Record not found");
export const id = z.string().regex(/^[a-f0-9]{24}$/);
export const str = (max = 120) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\x00-\x08\x0b\x0c\x0e-\x1f]*$/);
export const email = z.email().max(254).toLowerCase();
export const body = (r, s) => z.strictObject(s).parse(r.body);
export const paging = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().positive().max(100).default(25),
};
export const query = (r, s = {}) =>
  z.strictObject({ ...paging, ...s }).parse(r.query);
export async function page(
  model,
  filter,
  q,
  fields = "",
  sort = { createdAt: -1, _id: -1 },
) {
  const items = await model
    .find(filter)
    .sort(sort)
    .skip((q.page - 1) * q.limit)
    .limit(q.limit)
    .select(fields)
    .lean();
  return {
    items,
    total: await model.countDocuments(filter),
    page: q.page,
    limit: q.limit,
  };
}
mongoose.set("transactionAsyncLocalStorage", true);
mongoose.set("autoIndex", env.NODE_ENV !== "production");
export const tx = (fn) => mongoose.connection.transaction(fn);
export const oid = mongoose.Schema.Types.ObjectId,
  mixed = mongoose.Schema.Types.Mixed;
export function model(name, shape, indexes = [], workspace = true) {
  const schema = new mongoose.Schema(
    {
      ...(workspace ? { workspaceId: { type: oid, required: true } } : {}),
      ...shape,
    },
    { timestamps: true, strict: "throw", versionKey: false, collection: name },
  );
  for (const spec of indexes)
    Array.isArray(spec) ? schema.index(...spec) : schema.index(spec);
  if (workspace) schema.index({ workspaceId: 1, createdAt: -1, _id: -1 });
  return mongoose.model(name, schema);
}
export const unique = (keys, partialFilterExpression) => [
  keys,
  {
    unique: true,
    ...(partialFilterExpression ? { partialFilterExpression } : {}),
  },
];
const ttl = [{ expiresAt: 1 }, { expireAfterSeconds: 0 }];
export const Workspace = model(
  "workspaces",
  {
    name: String,
    slug: String,
    status: { type: String, default: "active" },
    timezone: { type: String, default: "Asia/Karachi" },
    currency: { type: String, default: "PKR" },
    notifications: { type: Boolean, default: true },
    deletedAt: Date,
    epoch: { type: Number, default: 0 },
  },
  [unique({ slug: 1 }), { status: 1, createdAt: -1 }],
  false,
);
export const User = model(
  "users",
  {
    workspaceId: oid,
    name: String,
    email: String,
    status: String,
    role: { type: String, enum: ["admin", "user"], required: true },
    password: String,
    secret: String,
    codes: [String],
    lastStep: Number,
    epoch: { type: Number, default: 0 },
    lastLoginAt: Date,
    deletedAt: Date,
  },
  [unique({ email: 1 }), { workspaceId: 1, status: 1, createdAt: -1 }],
  false,
);
export const Session = model(
  "sessions",
  {
    userId: oid,
    workspaceId: oid,
    epoch: Number,
    workspaceEpoch: Number,
    family: String,
    access: String,
    refresh: String,
    accessUntil: Date,
    expiresAt: Date,
    revokedAt: Date,
  },
  [
    unique({ refresh: 1 }),
    unique({ access: 1 }),
    { userId: 1, revokedAt: 1 },
    { family: 1 },
    { workspaceId: 1 },
    ttl,
  ],
  false,
);
export const Ticket = model(
  "authTokens",
  {
    userId: oid,
    digest: String,
    purpose: String,
    expiresAt: Date,
    epoch: Number,
  },
  [unique({ digest: 1 }), { userId: 1, purpose: 1 }, ttl],
  false,
);
export const Rate = model(
  "rateLimits",
  { key: String, count: Number, expiresAt: Date },
  [unique({ key: 1 }), ttl],
  false,
);
export const Log = model(
  "auditLogs",
  {
    workspaceId: oid,
    actorId: oid,
    action: String,
    resourceId: String,
    result: String,
  },
  [
    { workspaceId: 1, createdAt: -1 },
    { actorId: 1, createdAt: -1 },
    { createdAt: -1 },
  ],
  false,
);
export const audit = (r, action, target, result = "ok") =>
  Log.create({
    workspaceId: r.w,
    actorId: r.user?._id,
    action,
    resourceId: target ? String(target) : undefined,
    result,
  });
export async function limit(key, n, seconds = 900) {
  const bucket = Math.floor(Date.now() / (seconds * 1000));
  const row = await Rate.findOneAndUpdate(
    { key: hash(key + ":" + bucket) },
    {
      $inc: { count: 1 },
      $setOnInsert: { expiresAt: new Date((bucket + 2) * seconds * 1000) },
    },
    { upsert: true, returnDocument: "after" },
  );
  check(row.count <= n, 429, "Please try again later");
}
export const scope = (r, filter = {}) => ({
  ...filter,
  workspaceId: check(r.w, 403, "Workspace required"),
});
export const one = async (r, M, key, extra = {}) =>
  found(await M.findOne(scope(r, { ...extra, _id: id.parse(key) })));
