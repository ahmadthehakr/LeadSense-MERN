# Integrations

## Offline acceptance test

1. Configure Meta, n8n, WhatsApp and CAPI individually with mode test. Save and choose Test for the first three. Each click creates an explicit test event. The scheduler processes the queue. Open Lead audit and refresh.
2. Find Test records under All leads. Mark a test contact Qualified. Record a separate Meta grant in Consent and withdrawals, then choose Prepare CAPI event. Preview, approve and send. Refresh CAPI manager. The final status should be Simulated.
3. Open the simulated WhatsApp conversation. Record a WhatsApp grant on that exact test contact. Reply inside the service window and refresh the inbox. Withdraw permission and confirm the next send fails.
4. Make an automation with Manual trigger and Rescore or Notify action. Use Run, choose a lead and check History. For an n8n action, record a separate sharing grant. The outbound adapter requires the lead and connection to have matching modes.
5. Test records stay visible for review. Live lead totals and campaign metrics omit test leads. The inbox, directory, operational alerts and recovery queue may contain test activity.

## Live configuration

Use a publicly reachable trusted HTTPS origin and current approved provider credentials. Set GRAPH_VERSION to a supported version for the Meta application, in vNN.N format. No version is assumed for production. Only one account per provider per workspace is supported. Connecting a different account requires disconnecting first. Drain pending work and review queued deliveries before changing connections.

For every inbound connection the UI displays its own callback under /api/v1/webhooks/PROVIDER/CONNECTION_KEY. The opaque connection key selects the encrypted integration record. It never authorizes an event on its own. Separate Meta apps or callback overrides may be necessary when several tenants must share one Meta application. Do not reuse an app callback for multiple pages without a routing design.

### Meta Lead Ads

Use a Page ID, form ID, Page access token, Meta application secret and a distinct verification token. Configure the displayed callback, verify it and subscribe to leadgen. Provision the required Page permissions, lead retrieval access, app review and Leads Access Manager rights. A lead notification contains an ID. The worker fetches field_data and campaign_name. Standard full_name, first_name, last_name, phone_number and email fields are mapped. Custom field names require mapping in providers.js before activation.

Lead audit can compare one configured form against stored submissions, up to 10,000 source IDs per run. A daily Agenda job also performs this comparison. Internal reconciliation checks retained submissions and local receipts. It cannot discover a lead absent from every connected source.

### n8n

Set N8N_ORIGINS to comma-separated exact HTTPS origins of administrator-controlled n8n hosts. No wildcards, trailing slashes or redirects. Protect those hosts with egress controls and trusted DNS. Enter the production /webhook/ path, bearer token, workflow name and separate random signing secret of at least 32 characters. Configure the receiving n8n Webhook node to validate the Authorization header. The outgoing event contains eventId and lead fields. Deduplicate with the Idempotency-Key header. A successful HTTP response is an acknowledgement. Add explicit downstream verification to the workflow if CRM acceptance matters.

To send a lead into LeadSense, POST UTF-8 application/json using the exact signed bytes. Send x-ls-timestamp as Unix seconds, x-ls-event as a stable 8–100 character unique identifier containing letters, digits, underscores or hyphens, and x-ls-signature as sha256= followed by the lowercase hexadecimal HMAC-SHA256 of timestamp + "." + eventId + "." + rawBody using the connection signing secret. Compute it in the trusted workflow using the n8n Crypto node or a server-side signing step. This is a LeadSense contract. It is not automatic n8n behaviour. Requests expire after five minutes. Preserve event IDs on retries. Acceptable body fields are name, phone, email, campaign, notes, fit and intent. Never include a tenant or database identifier.

### WhatsApp Cloud

Enter the business phone number ID, token, app secret and verify token. Subscribe to messages and delivery statuses. Text requires an inbound message in the last 24 hours. Outside the window select an approved template with no variables and its language code. The consent ledger is checked both when queueing and when dispatching. STOP, UNSUBSCRIBE and OPT OUT record a withdrawal. A user can also record a withdrawal manually. Hand off to an active workspace user. The inbox stores text and placeholder type labels for non-text messages. Media downloads and generative replies are outside this release.

### Conversions API

Configure a dataset ID and access token. Use actual confirmed stages only. Inspect event names, action source, time, matching data, grant evidence and your approved dataset settings before live operation. The adapter normalizes and hashes phone and email, and sends stable event IDs for the two outcomes. The preview stays local. The application requires a human approval and a separate Meta grant. A response with events_received equal to one is marked Accepted. This does not measure advertising attribution.

### Operational boundaries

Live connection tests for Meta adapters issue a read-only account lookup. n8n Test checks configuration only. Verify actual provider receipts separately with authorized test accounts. If a transport result is uncertain, compare provider receipts before choosing Retry in recovery. Do not assume exactly-once delivery across external systems. Credential rotation requires replacing all connection secrets. Never put API tokens in client environment variables, URLs, public examples or logs.

## Provider references

- [Meta webhook verification and signatures](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)
- [Lead Ads webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-leadgen)
- [Lead retrieval](https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving/)
- [n8n Webhook node](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/)
- [WhatsApp messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages)
- [WhatsApp messaging policy](https://business.whatsapp.com/policy)
- [Conversions API server events](https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/server-event/)

