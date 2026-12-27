# Release verification

Test environment on 27 December 2026 used Node 24.24.0, MongoDB 7.0.24 in a disposable single-member replica set, headless Chromium 158, OpenSSL 3.5 and MongoDB Database Tools 100.12.2. The supplied tests create synthetic data and never require a customer database. Live provider delivery was intentionally disabled.

## Results

| Check | Outcome |
| --- | --- |
| Clean dependency installation from package-lock.json | Passed using npm ci and a populated npm cache |
| Vite production build | Passed. React Router emitted non-fatal module directive warnings. |
| Index creation and CLI administrator enrolment | Passed with an isolated clean installation and disposable account |
| Express HTTPS startup with the development launcher | Passed. Served the production HTML and a CSRF token. |
| Vitest API and security tests | 13 passed |
| Vitest browser tests with Playwright | 2 passed |
| npm audit --omit=dev | Reported zero known production dependency vulnerabilities at test time |
| MongoDB scheduling | Agenda started with its Mongo backend and registered recurring jobs |
| Logical backup and isolated restore | Passed with a generated key pair, one encrypted test snapshot and a verified restored record |

The combined automated run passed 15 of 15 tests. This is a targeted regression suite. Run npm test again on the deployment host or CI runner and expand the suite as the application changes.

## Coverage

- Authentication, second-factor challenge and required HTTPS, Origin and CSRF checks.
- Access denial for another workspace's read, edit, delete, score, user assignment and conversation operations. An account cannot promote itself.
- Scoped search, export, dashboard and conversion creation.
- CSV formula protection, type checks, invalid data handling and duplicate imports.
- Human scoring override, factor caps, duplicate comparison, merge scope and reversal.
- n8n signature verification, replay deduplication, persistent processing and credential redaction.
- Simulated WhatsApp inbox and denial after consent withdrawal before dispatch.
- Rotating refresh tokens, reuse detection, logout and suspension with queued work.
- One-time invitation activation, password policy, session revocation after password change.
- Campaign cost calculation, reconciliation, API events, consent, approval and simulated conversion submission.
- Invalid Meta signatures, account mismatch and duplicate notifications.
- Browser sign-in, lead creation, detail drawer, navigation through all workspace screens and a 390-pixel mobile overview without horizontal document overflow.
- Super Admin browser login with a generated authenticator code and workspace creation.

## Boundaries before real client use

1. No public deployment, production domain change, live SMTP, external messaging, Meta permission review or live account connection was performed. Test-mode events only prove the local flows. Verify webhook ownership, current Graph version, actual response formats, Page and form fields, callback routing and API permissions with authorized staging assets.
2. One workspace per invited account and one connection per provider per workspace are supported. Super Admin enrolment is CLI-based. Workspace-user TOTP enrolment is not exposed. The login password policy applies local checks and has no external compromised-password feed.
3. The first scoring engine is deterministic. The inbox supports human replies, templates without parameters and handoff. AI-generated WhatsApp replies and native third-party CRM connectors are not included. n8n provides the workflow destination. Campaign spend is manually entered. No ad-spend sync runs in the background.
4. Deduplication is by normalized phone and email. Similar names alone do not trigger a merge. Earlier submissions remain attached to the source identity. Search uses escaped matching and bounded pagination. Benchmark indexes and query plans at your expected volumes.
5. The importer processes rows sequentially and checks the whole file against a size limit. Performance at the maximum import size, large exports, reconciliation throughput, concurrency and failure recovery under production load have not been benchmarked. The automated drill is a small synthetic restore, not a recovery time guarantee.
6. Workspace, account and lead deletion hides records and revokes relevant access. No automated permanent erasure job is enabled. Define retention and secure data destruction before live use. The application does not automatically rotate the master encryption key. Keep a separately protected recovery copy.
7. Browser tests exercise the main journeys, not every button or device. Provider receipt accuracy, complete SMTP reset delivery, infrastructure hardening, monitoring and an independent security review remain production acceptance tasks.

The current app is suitable for a controlled project demonstration and staging acceptance. These checks do not certify a production system.

