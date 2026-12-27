# Deployment and recovery

## Production checklist

The included deployment targets a dedicated Linux host with one continuously running Node service. Shared hosting without persistent jobs, HTTPS and trusted proxy controls is unsuitable. No live infrastructure is provisioned by the package.

1. Prepare a supported MongoDB replica set, a database-specific connection string, TLS, restricted network access and a least-privileged application user. Grant the required collection and index permissions on that application database. Separate backup credentials from interactive accounts.
2. Create a non-login OS service user named leadsense. Place the project in /srv/leadsense, readable by that account. Keep secrets outside the release. Set the current supported Node 24 LTS executable path in scripts/leadsense.service.
3. Create /etc/leadsense.env with mode 0600. Use .env.example for names only. Set NODE_ENV=production, ORIGIN to the exact HTTPS origin without trailing slash, PROXY_TLS=true, PORT=3443, MONGODB_URI to the database URI, SMTP_URL to a TLS-enabled SMTP service and MAIL_FROM to an authorized sender. Generate the master key using openssl rand -hex 32 in a private terminal. Back it up in a separate protected secret store. Changing it blindly makes credentials and TOTP enrolments unreadable. Test a controlled re-encryption migration before rotating the key.
4. Configure GRAPH_VERSION and approved N8N_ORIGINS as described in Integrations.md. Keep integrations in test mode while checking the deployment. Disable proxy request body logging and redact authorization headers, cookies, query strings, webhook secrets and contact data from app monitoring.
5. Build and test on a trusted build host. Use npm ci, npm run build, npm audit --omit=dev and npm test. If distributing the built bundle to a server, install runtime dependencies there with npm ci --omit=dev. Never expose the repository root as a static document directory.
6. In a private deployment terminal with access to /etc/leadsense.env run the following from /srv/leadsense. Run the seed only once for each intended administrator. Do not capture its terminal output.

```sh
node --env-file=/etc/leadsense.env scripts/indexes.js
node --env-file=/etc/leadsense.env scripts/seed-super-admin.js
```

7. Have the host administrator adapt scripts/nginx.conf to the actual DNS and certificate location. Use a valid TLS certificate, redirect HTTP, pass the original HTTPS scheme and overwrite client-supplied forwarding headers. The application binds 127.0.0.1. Allow only the trusted local reverse proxy on that path. Do not proxy the API from another public origin. Validate the configuration before applying it.

```sh
sudo install -m 0644 scripts/leadsense.service /etc/systemd/system/leadsense.service
sudo systemctl daemon-reload
sudo systemctl enable --now leadsense
sudo systemctl status leadsense
sudo nginx -t
sudo systemctl reload nginx
```

8. Check the actual HTTPS login page, Secure cookie flags, admin TOTP, invitation email, password reset, logout, isolation between two trial workspaces and a simulated retry. Confirm the admin health view shows scheduled jobs. Verify all four providers using authorized test assets and monitor delivery receipts before onboarding real contacts.
9. For rollback keep the previous release, configuration and a verified snapshot. Stop new traffic, stop workers, review schema compatibility and restore the previous bundle. Do not replay pending deliveries without comparing external receipts.

## Controls to maintain

- Authenticated requests check the session, current user status, access expiry, user epoch, tenant membership, workspace status and workspace epoch. Refresh secrets and access handles are random opaque values with hashes in MongoDB. Refresh rotation uses a transaction and revokes a reused family. Avoid refreshing the same session from multiple tabs concurrently.
- Passwords use Argon2id. The Super Admin secret and connection credentials use authenticated encryption with independently generated nonces. The master key stays on the server. Configure mail and callback redaction in your infrastructure too.
- The strict same-origin API accepts no cross-site browser mutations. The only cookie-independent ingress is the separately authenticated provider router. Use rate limits at your proxy as well as application limits. A denied workspace resource returns 404. User and workspace deletion is a soft delete. Account identifiers remain reserved. Define and implement a retention and erasure schedule before processing customer information.
- Delivery attempts use MongoDB scheduling, a persistent queue and atomic claims. Retry delays are one minute, five minutes, 30 minutes, two hours and 12 hours. Interrupted jobs and uncertain outcomes go to quarantine. Verify the destination before manual retry. Alert operators on application exits, storage pressure, high queue age, undelivered mail and unexpected job errors.
- Contact data and original submissions are sensitive. Use storage encryption, strict database credentials, restricted admin access and retention rules. Do not put secrets in lead notes. Audit logs are ordinary application records. Use an independent append-only destination if required.

## Backup

For production, prefer managed point-in-time backups with separate recovery credentials when available. The supplied scripts perform a logical export of one database. Pause all writers and Agenda for a consistent snapshot. Use a dedicated RSA encryption certificate and keep its private key offline. Generate the key on a recovery machine. Follow your key escrow procedures.

```sh
umask 077
openssl req -x509 -newkey rsa:3072 -days 730 -subj /CN=LeadSense-Backup -keyout backup-key.pem -out backup-cert.pem
```

Copy only the public backup certificate to the backup host. The scripts require Bash, OpenSSL 3, sha256sum and MongoDB Database Tools. Inject MONGODB_URI securely or use a private .env containing the database-specific URI. Run with a dedicated low-privilege identity.

```sh
export BACKUP_CERT=/secure/backup-cert.pem
export BACKUP_DIR=/secure/snapshots
npm run db:backup
```

An encrypted .archive.gz.cms file and checksum are created. Store both off-host with access controls and immutable backups. Keep the application MASTER_KEY separately and maintain a protected record of which key belongs to each backup. Schedule daily with a tested retention policy, proposed 30 days. Scheduling and offsite replication must be configured by the operator.

## Restore

Use an isolated recovery host with encrypted temporary storage, no web traffic and no provider egress. The restore target must have no database path. Supply the URI through a secret manager. The script creates a fresh database with a restore_ prefix. It never drops the live database.

```sh
export ARCHIVE=/secure/snapshots/your-snapshot.archive.gz.cms
export BACKUP_CERT=/secure/backup-cert.pem
export BACKUP_KEY=/secure/backup-key.pem
export SOURCE_DB=leadsense
# Set RESTORE_URI securely before continuing.
npm run db:restore
```

Check document counts, indexes and sampled workspace isolation. Check decryption with the matching master key in an isolated process. Invalidate sessions and unused invitation/reset tokens in the isolated copy before promotion. Inspect pending delivery jobs against provider receipts and hold unresolved sends. Keep a rollback copy, change MONGODB_URI to the reviewed database only after validation, then restart the application and repeat the acceptance checks.

Run npm run db:drill to create an ephemeral replica set, write one synthetic record, generate a temporary certificate, exercise both scripts and verify that record in the new namespace. This checks the mechanics without using an existing database.

