import { model, oid, mixed, unique } from "./core.js";
const w = { workspaceId: 1 },
  recent = { createdAt: -1 };
const leadIndex = { ...w, leadId: 1, ...recent };
export const Lead = model(
  "leads",
  {
    name: String,
    phone: String,
    email: String,
    campaign: String,
    source: String,
    stage: { type: String, default: "New" },
    verification: { type: String, default: "Unverified" },
    notes: String,
    assignedTo: oid,
    score: Number,
    calculated: Number,
    factors: [mixed],
    override: mixed,
    fit: Boolean,
    intent: Boolean,
    convertedAt: Date,
    mergedInto: oid,
    deletedAt: Date,
    test: { type: Boolean, default: false },
    revision: { type: Number, default: 0 },
  },
  [
    { ...w, stage: 1, ...recent },
    { ...w, phone: 1 },
    { ...w, email: 1 },
    { ...w, campaign: 1, ...recent },
    { ...w, name: 1 },
  ],
);
export const Submission = model(
  "leadSubmissions",
  {
    leadId: oid,
    source: String,
    account: String,
    externalId: String,
    test: Boolean,
    original: mixed,
  },
  [
    unique(
      { ...w, source: 1, account: 1, externalId: 1 },
      { externalId: { $type: "string" } },
    ),
    leadIndex,
  ],
);
export const Activity = model(
  "leadActivities",
  { leadId: oid, actorId: oid, action: String, detail: String },
  [leadIndex],
);
export const Score = model(
  "leadScores",
  {
    leadId: oid,
    score: Number,
    calculated: Number,
    override: mixed,
    factors: [mixed],
    version: String,
  },
  [leadIndex],
);
export const Verification = model(
  "verifications",
  { leadId: oid, actorId: oid, status: String, evidence: String },
  [leadIndex],
);
export const Pair = model(
  "duplicateCases",
  { a: oid, b: oid, reason: String, status: { type: String, default: "Open" } },
  [unique({ ...w, a: 1, b: 1 }), { ...w, status: 1, ...recent }],
);
export const Merge = model(
  "mergeHistory",
  {
    pairId: oid,
    primary: oid,
    secondary: oid,
    before: mixed,
    revision: Number,
    actorId: oid,
    reversedAt: Date,
  },
  [{ ...w, primary: 1, ...recent }],
);
export const Consent = model(
  "consents",
  {
    leadId: oid,
    actorId: oid,
    channel: String,
    purpose: String,
    granted: Boolean,
    evidence: String,
    contact: String,
  },
  [leadIndex],
);
export const Import = model(
  "imports",
  {
    actorId: oid,
    filename: String,
    digest: String,
    accepted: Number,
    rejected: Number,
    issues: [mixed],
  },
  [{ ...w, digest: 1 }],
);
export const Campaign = model("campaigns", { name: String, platform: String }, [
  unique({ ...w, name: 1 }),
]);
export const Metric = model(
  "campaignMetrics",
  { campaign: String, date: Date, spend: Number, currency: String },
  [unique({ ...w, campaign: 1, date: 1 })],
);
export const Run = model("reconciliationRuns", {
  source: String,
  checked: Number,
  missing: Number,
  status: String,
});
export const Delivery = model(
  "deliveryEvents",
  {
    key: String,
    kind: String,
    resourceId: oid,
    integrationId: oid,
    destinationHash: String,
    status: String,
    attempts: { type: Number, default: 0 },
    receipt: String,
    error: String,
    lockAt: Date,
    nextRetryAt: Date,
    test: Boolean,
  },
  [unique({ ...w, key: 1 }), { status: 1, nextRetryAt: 1 }],
);
export const Recovery = model(
  "recoveryTasks",
  {
    deliveryId: oid,
    reason: String,
    status: String,
    attempts: Number,
    nextRetryAt: Date,
  },
  [unique({ ...w, deliveryId: 1 }), { ...w, status: 1, ...recent }],
);
export const Alert = model(
  "alerts",
  {
    key: String,
    title: String,
    detail: String,
    link: String,
    reviewedAt: Date,
  },
  [unique({ ...w, key: 1 }), { ...w, reviewedAt: 1, ...recent }],
);
export const Integration = model(
  "integrations",
  {
    provider: String,
    account: String,
    mode: String,
    box: { type: String, select: false },
    keyVersion: Number,
    endpoint: String,
    connectionKey: String,
  },
  [
    unique({ ...w, provider: 1 }),
    unique({ provider: 1, account: 1 }, { mode: "live" }),
    unique({ connectionKey: 1 }),
  ],
);
export const Event = model(
  "webhookEvents",
  {
    integrationId: oid,
    key: String,
    kind: String,
    status: String,
    payload: mixed,
    test: Boolean,
  },
  [unique({ integrationId: 1, key: 1 })],
);
export const Conversation = model(
  "conversations",
  {
    leadId: oid,
    status: String,
    assignedTo: oid,
    lastMessageAt: Date,
    inboundAt: Date,
  },
  [unique({ ...w, leadId: 1 }), { ...w, lastMessageAt: -1 }],
);
export const Message = model(
  "messages",
  {
    conversationId: oid,
    leadId: oid,
    direction: String,
    content: String,
    template: String,
    language: String,
    status: String,
    providerId: String,
    test: Boolean,
  },
  [
    { ...w, conversationId: 1, ...recent },
    unique({ ...w, providerId: 1 }, { providerId: { $type: "string" } }),
  ],
);
export const Automation = model(
  "automations",
  { name: String, trigger: String, action: String, enabled: Boolean },
  [{ ...w, trigger: 1, enabled: 1 }],
);
export const Execution = model(
  "automationRuns",
  {
    automationId: oid,
    leadId: oid,
    action: String,
    status: String,
    key: String,
  },
  [unique({ ...w, key: 1 }), { ...w, automationId: 1, ...recent }],
);
export const Conversion = model(
  "conversionEvents",
  {
    leadId: oid,
    eventId: String,
    eventName: String,
    eventTime: Date,
    approvedBy: oid,
    status: String,
    test: Boolean,
  },
  [unique({ ...w, eventId: 1 }), { ...w, status: 1, ...recent }],
);
