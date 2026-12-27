import mongoose from "mongoose";
import { writeFileSync } from "node:fs";
import { auth } from "../server/src/auth.js";
import { admin, settings } from "../server/src/admin.js";
import { leads } from "../server/src/leads.js";
import { reports } from "../server/src/reports.js";
import { integrations } from "../server/src/integrations/routes.js";
import { hooks } from "../server/src/integrations/providers.js";
const lines = [
  "# HTTP and MongoDB reference",
  "",
  "Base path is /api/v1 on the application HTTPS origin. Validated JSON is the default. Lists support page and limit, bounded to 100. Lists return items, page, limit and total. CSV uploads use multipart field file. CSV downloads stream from authenticated routes. Browser mutations require the exact application Origin, the cookie jar and the X-CSRF-Token value from GET /auth/csrf. Error responses carry an error message.",
  "",
  "## Roles and authentication",
  "",
  "Account routes include public login, CSRF bootstrap, session refresh, logout and one-time invitation or reset exchanges. The remaining account routes require an active session. A Super Admin must supply an authenticator code or recovery code on the second login submission. There is no signup or HTTP administrator provisioning route. Login returns requires2FA when step two is needed. The CLI is responsible for initial enrolment.",
  "",
  "Workspace scope comes from the active, validated session. A route ID may identify a target of an admin operation, a workspace-owned record, or an opaque integration connection. Never submit a workspaceId in a customer API request. Webhook routes require independent provider authentication.",
  "",
  "## Registered routes",
  "",
  "| Access | Method | Path |",
  "| --- | --- | --- |",
];
for (const [access, router, prefix] of [
  ["Account", auth, ""],
  ["Super Admin", admin, "/admin"],
  ["Workspace", settings, ""],
  ["Workspace", leads, ""],
  ["Workspace", reports, ""],
  ["Workspace", integrations, ""],
  ["Provider", hooks, "/webhooks"],
]) {
  for (const { route } of router.stack)
    if (route)
      lines.push(
        "| " +
          access +
          " | " +
          Object.keys(route.methods).join(", ").toUpperCase() +
          " | `" +
          prefix +
          route.path +
          "` |",
      );
}
lines.push(
  "",
  "## Common request shapes",
  "",
  "- POST /auth/login requires email and password. Repeat both with code when prompted.",
  "- POST /admin/workspaces takes name and slug. Invitations take name and email.",
  "- POST /leads and PATCH /leads/:id take name, email or phone, and optional campaign, notes, fit and intent. Send the complete editable record on an edit.",
  "- GET /leads accepts q, stage, verification, test and campaign. Sort order is newest first.",
  "- POST /leads/:id/verify takes status and evidence. Score overrides take integer value and reason.",
  "- POST /leads/:id/consents and its revoke route take channel and evidence. Channel is WhatsApp, Meta or n8n.",
  "- PATCH /leads/:id/stage takes stage. POST /duplicates/:id/merge takes primary.",
  "- GET /overview and report routes accept days from 1 to 365. Reports use delivery, quality, campaigns and pipeline.",
  "- POST /conversations takes leadId. POST /conversations/:id/messages accepts content or template plus language.",
  "- POST /capi/events takes leadId. Preview, approve and send use the event ID. Delivery failures use the recovery queue.",
  "- Provider callback paths use a connection key. See Integrations.md.",
  "",
  "## MongoDB collections and indexes",
  "",
  "All collections have MongoDB’s default unique _id index. Additional schema indexes below were exported directly from the models. Workspace collections have mandatory workspaceId references. Expiry is also checked synchronously at authentication time.",
  "",
  "| Collection | Fields | Additional indexes |",
  "| --- | --- | --- |",
);
for (const [name, model] of Object.entries(mongoose.models)) {
  const fields = Object.keys(model.schema.paths).filter((k) => k !== "_id");
  const indexes = model.schema.indexes().map(
    ([keys, opt]) =>
      Object.entries(keys)
        .map(([k, v]) => k + (v === -1 ? " ↓" : ""))
        .join(" + ") +
      (opt.unique ? " (unique)" : "") +
      (opt.partialFilterExpression
        ? " (partial " + JSON.stringify(opt.partialFilterExpression) + ")"
        : "") +
      (opt.expireAfterSeconds === 0 ? " (TTL)" : ""),
  );
  lines.push(
    "| " +
      name +
      " | " +
      fields.join(", ") +
      " | " +
      indexes.join("<br>") +
      " |",
  );
}
lines.push(
  "| agendaJobs | Execution locks, schedule, job state | Managed by Agenda MongoBackend |",
  "",
  "See server/src/core.js and server/src/models.js for types and index definitions. Run npm run db:indexes before promotion. Existing obsolete indexes are not silently dropped.",
);
writeFileSync("docs/API.md", lines.join("\n") + "\n");
