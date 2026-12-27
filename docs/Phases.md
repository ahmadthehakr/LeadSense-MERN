# Phase guide

All paths are relative to the extracted leadsense directory. The seven phases share a lockfile, database layer, router, authentication middleware and test fixtures. Run the root commands with the checkout intact. This is the integrated version of each phase.

| Phase | Primary complete files | Run | Check |
| --- | --- | --- | --- |
| 1 · Setup and authentication | package.json, .env.example, scripts/local.js, scripts/local-db.js, scripts/seed-super-admin.js, server/src/core.js, server/src/auth.js, server/src/app.js, server/src/server.js, client/index.html, client/src/main.jsx, client/src/ui.jsx, client/src/design.js, client/src/pages/Auth.jsx, client/src/styles/template.css, client/src/styles/app.css | Follow both terminals in README.md, then npm run test:security | Admin needs a valid code. Use an invitation once. Request password reset. Try signing in with the old password after changing it. |
| 2 · Workspaces | server/src/admin.js, client/src/pages/Admin.jsx, scripts/indexes.js, tests/fixture.js | npm run db:indexes and npm run test:security | Invite two clients. Suspend one and confirm the other still works. Check audit logs. |
| 3 · Leads and CSV | server/src/models.js, server/src/leads.js, server/src/services/leads.js, client/src/pages/Leads.jsx | npm run test:security | Import the CSV below twice. The first run accepts one and rejects one. The second skips the repeated valid row. Search, filter and export. |
| 4 · Intelligence and pipeline | server/src/services/scoring.js, server/src/leads.js, client/src/pages/Leads.jsx | npm run test:security | Open a lead, review its reasons, override and remove the override. Create an exact phone match, merge and immediately reverse. Verify a contact and change stages. |
| 5 · Reporting and recovery | server/src/reports.js, server/src/jobs.js, client/src/pages/Analytics.jsx | npm start and npm run test:security | Create a campaign matching the lead campaign name, enter daily spend, qualify a lead, verify costs and download reports. Run internal reconciliation. |
| 6 · Integrations | server/src/integrations/providers.js, server/src/integrations/routes.js, server/src/jobs.js, client/src/pages/Connections.jsx | npm run test:security and the test-mode walkthrough in Integrations.md | Check signed fixture replay, consent withdrawal, a test conversation and approved simulated conversion. |
| 7 · Verification and deployment | tests/security.test.js, tests/browser.test.js, tests/env.js, vitest.config.js, scripts/backup.sh, scripts/restore.sh, scripts/tool-config.js, scripts/drill.js, scripts/nginx.conf, scripts/leadsense.service | npm run build, npm test, npm audit --omit=dev, npm run db:drill | Verify isolation, mobile layout, production bundle, encrypted restore and the deployment checklist. |

## CSV input example

```csv
name,phone,email,campaign,notes
Test Contact,+12025550123,contact@example.invalid,December,Asked for a call
Incomplete,,bad-address,December,Invalid email
```

Supply only name, phone, email, campaign and notes. Name plus one contact field is mandatory. Export adds derived status fields so remove those extra columns before reimporting. The importer has a 5 MiB file limit, a 10,000 row limit and a 100-error detail cap. Invalid rows are skipped. Imports commit per accepted row, so reusing the same file can resume after an interruption. A changed file is new input. Review duplicates separately.

## Scoring policy

| Factor | Points | Rule |
| --- | ---: | --- |
| Authenticity | 30 | 10 for a multi-part name, 20 for reviewed ownership evidence |
| Contactability | 25 | 12 for a valid international phone format, 8 for syntactically valid email, 5 for verification |
| Intent | 20 | Explicit staff confirmation |
| Customer fit | 15 | Explicit staff confirmation |
| Conversion potential | 10 | Qualified or converted stage |

Scores 80+, 60–79, 40–59 and below 40 map to High quality, Good quality, Needs review and Low confidence. A single-part name can be legitimate. Treat this first rule as a review heuristic. Staff should review local naming conventions and monitor outcomes before relying on the score. A score never auto-deletes, messages or rejects a person. Overrides record actor, date and reason. Existing history is retained.

A merge retains both source records and does not transfer messaging permissions. The secondary lead is hidden. Reversal requires an unchanged primary revision. Historic conversations remain attached to their original records. A human must review overlapping merges and subsequent edits.

