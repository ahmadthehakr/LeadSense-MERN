# HTTP and MongoDB reference

Base path is /api/v1 on the application HTTPS origin. Validated JSON is the default. Lists support page and limit, bounded to 100. Lists return items, page, limit and total. CSV uploads use multipart field file. CSV downloads stream from authenticated routes. Browser mutations require the exact application Origin, the cookie jar and the X-CSRF-Token value from GET /auth/csrf. Error responses carry an error message.

## Roles and authentication

Account routes include public login, CSRF bootstrap, session refresh, logout and one-time invitation or reset exchanges. The remaining account routes require an active session. A Super Admin must supply an authenticator code or recovery code on the second login submission. There is no signup or HTTP administrator provisioning route. Login returns requires2FA when step two is needed. The CLI is responsible for initial enrolment.

Workspace scope comes from the active, validated session. A route ID may identify a target of an admin operation, a workspace-owned record, or an opaque integration connection. Never submit a workspaceId in a customer API request. Webhook routes require independent provider authentication.

## Registered routes

| Access | Method | Path |
| --- | --- | --- |
| Account | GET | `/auth/csrf` |
| Account | POST | `/auth/login` |
| Account | POST | `/auth/refresh` |
| Account | POST | `/auth/logout` |
| Account | POST | `/auth/forgot-password` |
| Account | POST | `/auth/set-password` |
| Account | POST | `/auth/reset-password` |
| Account | GET | `/auth/me` |
| Account | POST | `/auth/logout-all` |
| Account | GET | `/auth/sessions` |
| Account | DELETE | `/auth/sessions/:id` |
| Account | PATCH | `/profile` |
| Account | PATCH | `/profile/password` |
| Super Admin | GET | `/admin/dashboard` |
| Super Admin | GET | `/admin/system-health` |
| Super Admin | GET | `/admin/audit-logs` |
| Super Admin | GET | `/admin/workspaces` |
| Super Admin | POST | `/admin/workspaces` |
| Super Admin | GET | `/admin/workspaces/:id` |
| Super Admin | PATCH | `/admin/workspaces/:id` |
| Super Admin | GET | `/admin/users` |
| Super Admin | POST | `/admin/workspaces/:id/invitations` |
| Super Admin | POST | `/admin/users/:id/resend-invite` |
| Super Admin | PATCH | `/admin/users/:id` |
| Super Admin | POST | `/admin/workspaces/:id/suspend` |
| Super Admin | POST | `/admin/workspaces/:id/activate` |
| Super Admin | DELETE | `/admin/workspaces/:id` |
| Super Admin | POST | `/admin/users/:id/suspend` |
| Super Admin | POST | `/admin/users/:id/activate` |
| Super Admin | DELETE | `/admin/users/:id` |
| Workspace | GET | `/settings` |
| Workspace | PATCH | `/settings` |
| Workspace | GET | `/workspace/users` |
| Workspace | GET | `/leads` |
| Workspace | GET | `/pipeline` |
| Workspace | GET | `/verification` |
| Workspace | POST | `/leads` |
| Workspace | GET | `/leads/export` |
| Workspace | POST | `/leads/import` |
| Workspace | GET | `/leads/imports` |
| Workspace | GET | `/leads/imports/:id` |
| Workspace | GET | `/leads/:id` |
| Workspace | PATCH | `/leads/:id` |
| Workspace | DELETE | `/leads/:id` |
| Workspace | GET | `/leads/:id/activities` |
| Workspace | GET | `/leads/:id/consents` |
| Workspace | GET | `/leads/:id/scores` |
| Workspace | GET | `/leads/:id/verifications` |
| Workspace | POST | `/leads/:id/consents` |
| Workspace | POST | `/leads/:id/consents/revoke` |
| Workspace | POST | `/leads/:id/notes` |
| Workspace | POST | `/leads/:id/assign` |
| Workspace | PATCH | `/leads/:id/stage` |
| Workspace | POST | `/leads/:id/verify` |
| Workspace | POST | `/leads/:id/evidence` |
| Workspace | GET | `/leads/:id/score` |
| Workspace | POST | `/leads/:id/rescore` |
| Workspace | POST | `/leads/:id/score/override` |
| Workspace | DELETE | `/leads/:id/score/override` |
| Workspace | GET | `/duplicates` |
| Workspace | POST | `/duplicates/scan` |
| Workspace | GET | `/duplicates/:id` |
| Workspace | POST | `/duplicates/:id/dismiss` |
| Workspace | POST | `/duplicates/:id/merge` |
| Workspace | GET | `/merges` |
| Workspace | POST | `/merges/:id/reverse` |
| Workspace | GET | `/overview` |
| Workspace | GET | `/overview/quality` |
| Workspace | GET | `/overview/trends` |
| Workspace | GET | `/intelligence` |
| Workspace | GET | `/reports/quality` |
| Workspace | GET | `/reports/pipeline` |
| Workspace | GET | `/campaigns` |
| Workspace | POST | `/campaigns` |
| Workspace | GET | `/campaigns/analytics` |
| Workspace | GET | `/reports/campaigns` |
| Workspace | GET | `/campaigns/:id` |
| Workspace | PATCH | `/campaigns/:id` |
| Workspace | PUT | `/campaigns/:id/metrics` |
| Workspace | GET | `/lead-audit` |
| Workspace | GET | `/reports/delivery` |
| Workspace | GET | `/reports/:type/export` |
| Workspace | GET | `/lead-audit/events` |
| Workspace | GET | `/reconciliations` |
| Workspace | GET | `/reconciliations/:id` |
| Workspace | GET | `/recovery` |
| Workspace | GET | `/recovery/:id` |
| Workspace | GET | `/alerts` |
| Workspace | PATCH | `/alerts/:id/review` |
| Workspace | POST | `/alerts/review-all` |
| Workspace | POST | `/reconciliations` |
| Workspace | POST | `/recovery/:id/retry` |
| Workspace | POST | `/recovery/:id/quarantine` |
| Workspace | POST | `/recovery/:id/resolve` |
| Workspace | GET | `/integrations` |
| Workspace | PUT | `/integrations/:provider` |
| Workspace | DELETE | `/integrations/:provider` |
| Workspace | GET | `/integrations/:provider/logs` |
| Workspace | POST | `/integrations/:provider/test` |
| Workspace | GET | `/conversations` |
| Workspace | POST | `/conversations` |
| Workspace | GET | `/conversations/:id/messages` |
| Workspace | POST | `/conversations/:id/handoff` |
| Workspace | POST | `/conversations/:id/messages` |
| Workspace | GET | `/automations` |
| Workspace | POST | `/automations` |
| Workspace | PATCH | `/automations/:id` |
| Workspace | DELETE | `/automations/:id` |
| Workspace | GET | `/automations/:id/runs` |
| Workspace | POST | `/automations/:id/run` |
| Workspace | GET | `/capi/events` |
| Workspace | POST | `/capi/events` |
| Workspace | POST | `/capi/events/:id/preview` |
| Workspace | POST | `/capi/events/:id/approve` |
| Workspace | POST | `/capi/events/:id/send` |
| Workspace | POST | `/capi/events/:id/retry` |
| Provider | GET | `/webhooks/:provider/:key` |
| Provider | POST | `/webhooks/:provider/:key` |

## Common request shapes

- POST /auth/login requires email and password. Repeat both with code when prompted.
- POST /admin/workspaces takes name and slug. Invitations take name and email.
- POST /leads and PATCH /leads/:id take name, email or phone, and optional campaign, notes, fit and intent. Send the complete editable record on an edit.
- GET /leads accepts q, stage, verification, test and campaign. Sort order is newest first.
- POST /leads/:id/verify takes status and evidence. Score overrides take integer value and reason.
- POST /leads/:id/consents and its revoke route take channel and evidence. Channel is WhatsApp, Meta or n8n.
- PATCH /leads/:id/stage takes stage. POST /duplicates/:id/merge takes primary.
- GET /overview and report routes accept days from 1 to 365. Reports use delivery, quality, campaigns and pipeline.
- POST /conversations takes leadId. POST /conversations/:id/messages accepts content or template plus language.
- POST /capi/events takes leadId. Preview, approve and send use the event ID. Delivery failures use the recovery queue.
- Provider callback paths use a connection key. See Integrations.md.

## MongoDB collections and indexes

All collections have MongoDB’s default unique _id index. Additional schema indexes below were exported directly from the models. Workspace collections have mandatory workspaceId references. Expiry is also checked synchronously at authentication time.

| Collection | Fields | Additional indexes |
| --- | --- | --- |
| workspaces | name, slug, status, timezone, currency, notifications, deletedAt, epoch, createdAt, updatedAt | slug (unique)<br>status + createdAt ↓ |
| users | workspaceId, name, email, status, role, password, secret, codes, lastStep, epoch, lastLoginAt, deletedAt, createdAt, updatedAt | email (unique)<br>workspaceId + status + createdAt ↓ |
| sessions | userId, workspaceId, epoch, workspaceEpoch, family, access, refresh, accessUntil, expiresAt, revokedAt, createdAt, updatedAt | refresh (unique)<br>access (unique)<br>userId + revokedAt<br>family<br>workspaceId<br>expiresAt (TTL) |
| authTokens | userId, digest, purpose, expiresAt, epoch, createdAt, updatedAt | digest (unique)<br>userId + purpose<br>expiresAt (TTL) |
| rateLimits | key, count, expiresAt, createdAt, updatedAt | key (unique)<br>expiresAt (TTL) |
| auditLogs | workspaceId, actorId, action, resourceId, result, createdAt, updatedAt | workspaceId + createdAt ↓<br>actorId + createdAt ↓<br>createdAt ↓ |
| leads | workspaceId, name, phone, email, campaign, source, stage, verification, notes, assignedTo, score, calculated, factors, override, fit, intent, convertedAt, mergedInto, deletedAt, test, revision, createdAt, updatedAt | workspaceId + stage + createdAt ↓<br>workspaceId + phone<br>workspaceId + email<br>workspaceId + campaign + createdAt ↓<br>workspaceId + name<br>workspaceId + createdAt ↓ + _id ↓ |
| leadSubmissions | workspaceId, leadId, source, account, externalId, test, original, createdAt, updatedAt | workspaceId + source + account + externalId (unique) (partial {"externalId":{"$type":"string"}})<br>workspaceId + leadId + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| leadActivities | workspaceId, leadId, actorId, action, detail, createdAt, updatedAt | workspaceId + leadId + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| leadScores | workspaceId, leadId, score, calculated, override, factors, version, createdAt, updatedAt | workspaceId + leadId + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| verifications | workspaceId, leadId, actorId, status, evidence, createdAt, updatedAt | workspaceId + leadId + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| duplicateCases | workspaceId, a, b, reason, status, createdAt, updatedAt | workspaceId + a + b (unique)<br>workspaceId + status + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| mergeHistory | workspaceId, pairId, primary, secondary, before, revision, actorId, reversedAt, createdAt, updatedAt | workspaceId + primary + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| consents | workspaceId, leadId, actorId, channel, purpose, granted, evidence, contact, createdAt, updatedAt | workspaceId + leadId + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| imports | workspaceId, actorId, filename, digest, accepted, rejected, issues, createdAt, updatedAt | workspaceId + digest<br>workspaceId + createdAt ↓ + _id ↓ |
| campaigns | workspaceId, name, platform, createdAt, updatedAt | workspaceId + name (unique)<br>workspaceId + createdAt ↓ + _id ↓ |
| campaignMetrics | workspaceId, campaign, date, spend, currency, createdAt, updatedAt | workspaceId + campaign + date (unique)<br>workspaceId + createdAt ↓ + _id ↓ |
| reconciliationRuns | workspaceId, source, checked, missing, status, createdAt, updatedAt | workspaceId + createdAt ↓ + _id ↓ |
| deliveryEvents | workspaceId, key, kind, resourceId, integrationId, destinationHash, status, attempts, receipt, error, lockAt, nextRetryAt, test, createdAt, updatedAt | workspaceId + key (unique)<br>status + nextRetryAt<br>workspaceId + createdAt ↓ + _id ↓ |
| recoveryTasks | workspaceId, deliveryId, reason, status, attempts, nextRetryAt, createdAt, updatedAt | workspaceId + deliveryId (unique)<br>workspaceId + status + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| alerts | workspaceId, key, title, detail, link, reviewedAt, createdAt, updatedAt | workspaceId + key (unique)<br>workspaceId + reviewedAt + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| integrations | workspaceId, provider, account, mode, box, keyVersion, endpoint, connectionKey, createdAt, updatedAt | workspaceId + provider (unique)<br>provider + account (unique) (partial {"mode":"live"})<br>connectionKey (unique)<br>workspaceId + createdAt ↓ + _id ↓ |
| webhookEvents | workspaceId, integrationId, key, kind, status, payload, test, createdAt, updatedAt | integrationId + key (unique)<br>workspaceId + createdAt ↓ + _id ↓ |
| conversations | workspaceId, leadId, status, assignedTo, lastMessageAt, inboundAt, createdAt, updatedAt | workspaceId + leadId (unique)<br>workspaceId + lastMessageAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| messages | workspaceId, conversationId, leadId, direction, content, template, language, status, providerId, test, createdAt, updatedAt | workspaceId + conversationId + createdAt ↓<br>workspaceId + providerId (unique) (partial {"providerId":{"$type":"string"}})<br>workspaceId + createdAt ↓ + _id ↓ |
| automations | workspaceId, name, trigger, action, enabled, createdAt, updatedAt | workspaceId + trigger + enabled<br>workspaceId + createdAt ↓ + _id ↓ |
| automationRuns | workspaceId, automationId, leadId, action, status, key, createdAt, updatedAt | workspaceId + key (unique)<br>workspaceId + automationId + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| conversionEvents | workspaceId, leadId, eventId, eventName, eventTime, approvedBy, status, test, createdAt, updatedAt | workspaceId + eventId (unique)<br>workspaceId + status + createdAt ↓<br>workspaceId + createdAt ↓ + _id ↓ |
| agendaJobs | Execution locks, schedule, job state | Managed by Agenda MongoBackend |

See server/src/core.js and server/src/models.js for types and index definitions. Run npm run db:indexes before promotion. Existing obsolete indexes are not silently dropped.
