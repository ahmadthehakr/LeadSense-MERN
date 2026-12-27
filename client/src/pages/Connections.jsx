import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  useApp,
  useData,
  List,
  Head,
  Form,
  Field,
  Btn,
  Action,
  Status,
  Icon,
  date,
} from "../ui";
import { LeadLink, TeamPicker } from "./Leads";
const providers = {
  meta: [
    "Meta Lead Ads",
    "target",
    "Capture submissions from a connected Page and reconcile a form.",
  ],
  n8n: [
    "n8n automation",
    "workflow",
    "Route events through a signed workflow.",
  ],
  whatsapp: [
    "WhatsApp Business",
    "chat",
    "Receive messages and send consented replies.",
  ],
  capi: [
    "Meta Conversions API",
    "target",
    "Review conversion events before delivery.",
  ],
};
function Configure({ p, i }) {
  const [mode, set] = useState(i?.mode || "test"),
    { save, close } = useApp();
  return (
    <Form
      label="Save connection"
      onSave={async (d) => {
        await save("/integrations/" + p, "PUT", d);
        close();
      }}
    >
      <Field
        name="mode"
        label="Mode"
        options={["test", "live"]}
        value={mode}
        onChange={(e) => set(e.target.value)}
      />
      {mode === "test" ? (
        <p className="info">
          Local test mode. No data is sent to external services.
        </p>
      ) : (
        <>
          <p className="info">
            Credentials are write-only. To change accounts or switch modes,
            disconnect the old connection first.
          </p>
          <Field
            label={
              {
                meta: "Page ID",
                whatsapp: "Phone number ID",
                capi: "Dataset ID",
                n8n: "Workflow name",
              }[p]
            }
            name="account"
            value={i?.mode === "live" ? i.account : ""}
          />
          {p === "meta" && (
            <Field name="formId" label="Form ID for reconciliation" />
          )}
          {p === "n8n" && (
            <Field
              name="endpoint"
              type="url"
              label="Approved HTTPS webhook URL"
            />
          )}
          <Field
            label={p === "n8n" ? "Bearer token" : "Access token"}
            type="password"
            name="accessToken"
            autoComplete="new-password"
          />
          {p !== "capi" && (
            <Field
              label={
                p === "n8n"
                  ? "Callback secret · 32+ characters"
                  : "Meta app secret"
              }
              type="password"
              autoComplete="new-password"
              name="secret"
            />
          )}
          {["meta", "whatsapp"].includes(p) && (
            <Field
              name="verifyToken"
              label="Verification token · 16+ characters"
              autoComplete="new-password"
              type="password"
            />
          )}
        </>
      )}
    </Form>
  );
}
export function Integrations() {
  const { data } = useData("/integrations"),
    { open } = useApp();
  return (
    <>
      <Head
        title="Integrations"
        sub="Connect lead sources and destinations. Test mode makes no external calls."
      />
      <div className="grid module-grid">
        {Object.entries(providers).map(([p, [name, icon, desc]]) => {
          const i = data?.items.find((x) => x.provider === p);
          return (
            <article className="card" key={p}>
              <div className="row">
                <span className="metric-icon">
                  <Icon name={icon} />
                </span>
                <Status>{i?.mode || "Disconnected"}</Status>
              </div>
              <h3>{name}</h3>
              <p>{desc}</p>
              {i?.mode === "live" && p !== "capi" && (
                <details>
                  <summary>Callback URL</summary>
                  <code>
                    {location.origin +
                      "/api/v1/webhooks/" +
                      p +
                      "/" +
                      i.connectionKey}
                  </code>
                </details>
              )}
              <div className="actions">
                <Btn onClick={() => open(name, <Configure p={p} i={i} />)}>
                  Configure
                </Btn>
                {i && (
                  <>
                    <Action path={"/integrations/" + p + "/test"}>Test</Action>
                    <Action
                      path={"/integrations/" + p}
                      method="DELETE"
                      confirmText="Disconnect this integration? Queued jobs may fail."
                    >
                      Disconnect
                    </Action>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
function Thread({ c }) {
  const { save, run } = useApp(),
    [kind, set] = useState("Text");
  return (
    <div className="stack">
      <LeadLink id={c.leadId}>View lead and consent →</LeadLink>
      <p>Last inbound · {date(c.inboundAt)}</p>
      <Form
        label="Queue message"
        reset
        onSave={(d) =>
          save(
            "/conversations/" + c._id + "/messages",
            "POST",
            d,
            "Message queued",
          )
        }
      >
        <select
          aria-label="Message type"
          className="select"
          value={kind}
          onChange={(e) => set(e.target.value)}
        >
          <option>Text</option>
          <option>Template</option>
        </select>
        {kind === "Text" ? (
          <Field
            label="Message within the service window"
            type="textarea"
            name="content"
          />
        ) : (
          <>
            <Field
              name="template"
              label="Approved template name · no variables"
            />
            <Field name="language" label="Language" value="en_US" />
          </>
        )}
      </Form>
      <details>
        <summary>Human handoff</summary>
        <TeamPicker
          onSelect={(userId) =>
            run("/conversations/" + c._id + "/handoff", "POST", { userId })
          }
        />
      </details>
      <List
        url={"/conversations/" + c._id + "/messages"}
        title="Latest messages"
        render={(m) => (
          <article className="event">
            <strong>
              {m.direction} · {m.status}
            </strong>
            <p>{m.content || m.template}</p>
            <small>{date(m.createdAt)}</small>
          </article>
        )}
      />
    </div>
  );
}
export function Conversations() {
  const [q, set] = useSearchParams(),
    { open, reload } = useApp();
  return (
    <>
      <Head
        title="Conversations"
        sub="Open a conversation from a lead record. Consent is required before sending."
      >
        <Btn icon="refresh" onClick={reload}>
          Refresh
        </Btn>
      </Head>
      <List
        title="WhatsApp inbox"
        url="/conversations"
        columns={{
          Lead: (x) => <LeadLink id={x.leadId} />,
          Status: "status",
          "Last activity": "lastMessageAt",
          Assigned: "assignedTo",
        }}
        actions={(x) => (
          <Btn
            kind={q.get("thread") === x._id ? "" : "light"}
            onClick={() => {
              set({ thread: x._id });
              open("WhatsApp", <Thread c={x} />);
            }}
          >
            Open conversation
          </Btn>
        )}
      />
    </>
  );
}
function NewAutomation() {
  const { save, close } = useApp();
  return (
    <Form
      label="Create automation"
      onSave={async (d) => {
        await save("/automations", "POST", { ...d, enabled: true });
        close();
      }}
    >
      <Field label="Workflow name" name="name" />
      <Field
        label="Trigger"
        name="trigger"
        options={["Manual", "Created", "Stage changed"]}
      />
      <Field
        label="Action"
        name="action"
        options={["Notify", "Rescore", "n8n"]}
      />
    </Form>
  );
}
export function Automations() {
  const { open } = useApp();
  return (
    <>
      <Head
        title="Automations"
        sub="Use lead creation, stage changes or a manual run to start a workflow."
      >
        <Btn
          kind=""
          icon="plus"
          onClick={() => open("New workflow", <NewAutomation />)}
        >
          New workflow
        </Btn>
      </Head>
      <List
        title="Workflows"
        url="/automations"
        columns={{
          Name: "name",
          Trigger: "trigger",
          Action: "action",
          State: (x) => (x.enabled ? "Enabled" : "Paused"),
        }}
        actions={(x) => {
          const path = "/automations/" + x._id;
          return (
            <>
              <Action method="PATCH" path={path} data={{ enabled: !x.enabled }}>
                {x.enabled ? "Pause" : "Enable"}
              </Action>
              {x.enabled && (
                <Btn
                  onClick={() =>
                    open(
                      "Choose a lead",
                      <List
                        url="/leads"
                        columns={{ Lead: "name" }}
                        actions={(l) => (
                          <Action path={path + "/run"} data={{ leadId: l._id }}>
                            Run
                          </Action>
                        )}
                      />,
                    )
                  }
                >
                  Run
                </Btn>
              )}
              <Btn
                onClick={() =>
                  open(
                    "Execution history",
                    <List
                      url={path + "/runs"}
                      columns={{ Status: "status", When: "createdAt" }}
                    />,
                  )
                }
              >
                History
              </Btn>
              <Action
                method="DELETE"
                path={path}
                confirmText="Delete workflow?"
              >
                Delete
              </Action>
            </>
          );
        }}
      />
    </>
  );
}
export function Capi() {
  const { open, reload } = useApp();
  return (
    <>
      <Head
        title="CAPI manager"
        sub="Prepare an event from a qualified or converted lead. Acceptance does not establish attribution."
      >
        <Btn onClick={reload} icon="refresh">
          Refresh
        </Btn>
      </Head>
      <List
        title="Conversion events"
        url="/capi/events"
        columns={{
          Lead: (x) => <LeadLink id={x.leadId} />,
          Outcome: "eventName",
          Mode: (x) => (x.test ? "Test" : "Live"),
          Status: "status",
          Time: "createdAt",
        }}
        actions={(x) => {
          const p = "/capi/events/" + x._id;
          return (
            <>
              <Action
                path={p + "/preview"}
                after={(v) =>
                  open(
                    "Dry-run payload",
                    <pre>{JSON.stringify(v, null, 2)}</pre>,
                  )
                }
              >
                Preview
              </Action>
              {x.status === "Draft" && (
                <Action
                  path={p + "/approve"}
                  confirmText="Confirm this business outcome?"
                >
                  Approve
                </Action>
              )}
              {x.status === "Approved" && (
                <Action
                  path={p + "/send"}
                  confirmText={
                    x.test
                      ? "Simulate this conversion?"
                      : "Send this event to Meta?"
                  }
                >
                  Send
                </Action>
              )}
            </>
          );
        }}
      />
    </>
  );
}
