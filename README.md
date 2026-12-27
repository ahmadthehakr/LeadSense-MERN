# LeadSense by AEC Solutions

LeadSense is an invite-only MERN workspace for capturing enquiries, reviewing their quality and tracking business outcomes. The original template supplies the CSS, colours, SVGs and navigation. Data comes from the API. A fresh installation contains no accounts, client information, analytics or sample leads.

This cumulative source distribution covers all seven phases. Review docs/Verification.md for tested scope and release blockers. The integration adapters require real provider acceptance tests before any customer rollout.

## Start on a development machine

Use Node 24 LTS, npm, OpenSSL 3 and a private local machine. The included database launcher downloads a MongoDB binary on the first run. Use Atlas instead if the local platform is unsupported. The server requires a replica set for transactions.

In the project directory, open terminal A and run

```sh
npm ci
npm run setup:local
npm run db:local
```

Keep this terminal open. The local database binds to loopback on port 27017 and persists in .local/db. It has no database password and is for a private development computer only. Do not expose it to a network. To use Atlas instead, skip db:local and put a database-specific replica set URI in .env. Do not reuse production data for testing.

In terminal B, from the same directory, run

```sh
npm run db:indexes
npm run seed:admin
npm run build
npm start
```

Enter the administrator email and name at the CLI. The seed prints the initial password, authenticator secret and single-use recovery codes once to the interactive terminal. Run it privately with no session recording. Add the secret to a TOTP app using six digits and a 30-second period. Store the recovery codes securely. Sign in at https://localhost:3443 and change your password from the top-right account menu. A locally generated self-signed certificate is expected only in development. Use a trusted local certificate where possible.

For later development starts, run the database in one terminal and npm run dev in another. This builds the frontend once and starts Express with Agenda. Repeat after editing the frontend. No separate Vite server or Redis is required.

## First workspace

1. In Super admin, select Create client and enter a name and unique lowercase slug. Select Invite on that workspace and enter a different email.
2. With SMTP unset in development, open the invitation URL from the corresponding .local/USER_ID.mail file in another browser profile. It is a private setup link. Delete the file after use. Production requires SMTP.
3. Choose a unique password of 12–128 characters with at least seven distinct characters. Sign in as the invited user. The admin is intentionally separated from customer lead records.
4. Open All leads and add a contact using an international number or email. Open the lead drawer to verify contact ownership, record evidence, assign an owner, change stage and review scoring.
5. For an offline demonstration, save the four connections in test mode under Integrations. Use Test on Meta, n8n or WhatsApp and allow the scheduler to run. Refresh the directory or inbox. The resulting records are marked Test and excluded from live analytics.

## Commands and acceptance checks

Run browser tests with the development server stopped so port 3443 is available. The tests use ephemeral connections and synthetic records.

```sh
npm run build
npx playwright install chromium
npm run test:security
npm run test:e2e
npm test
npm audit --omit=dev
npm run db:drill
```

The drill additionally needs Bash, MongoDB Database Tools, OpenSSL and sha256sum. Set CHROMIUM to use an installed browser and MONGOMS_SYSTEM_BINARY plus MONGOMS_VERSION to use a compatible installed mongod. Development and automated tests default to MongoDB 7.0.24. Select a current supported patched version for a real server.

## Project guide

- [Phase-by-phase files, commands and checks](docs/Phases.md)
- [API and database reference](docs/API.md)
- [Integration configuration](docs/Integrations.md)
- [Security, backup, restore and deployment](docs/Operations.md)
- [Verification and limits](docs/Verification.md)

Never publish .local, .env, backup keys, database files, test artifacts or node_modules. Production serves only client/dist. Browser requests are same-origin. All sensitive environment variables belong to the Node process.

