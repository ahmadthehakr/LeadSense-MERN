import React, { useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import {
  useApp,
  useData,
  List,
  Head,
  Form,
  Field,
  Btn,
  Action,
  Icon,
  Status,
  Metrics,
  stages,
  date,
} from "../ui";
export function LeadLink({ id, children }) {
  const { open } = useApp();
  return (
    <button
      className="lead-link"
      onClick={() => open("Lead details", <Detail id={id} key={id} />)}
    >
      {children || id}
    </button>
  );
}
function Stage({ l }) {
  const { run } = useApp();
  return (
    <select
      aria-label="Pipeline stage"
      className="select"
      value={l.stage}
      onChange={(e) =>
        run("/leads/" + l._id + "/stage", "PATCH", { stage: e.target.value })
      }
    >
      {stages.map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  );
}
function ContactForm({ l }) {
  const { save, open } = useApp();
  return (
    <Form
      label={l ? "Save changes" : "Add lead"}
      onSave={async (d) => {
        const data = await save(
          l ? "/leads/" + l._id : "/leads",
          l ? "PATCH" : "POST",
          { ...d, fit: !!d.fit, intent: !!d.intent },
        );
        open("Lead details", <Detail id={data._id} key={data._id} />);
      }}
    >
      <Field label="Full name" name="name" value={l?.name} />
      <p className="muted">
        Enter a phone number with country code, an email address, or both.
      </p>
      <Field
        label="Phone"
        name="phone"
        placeholder="+92…"
        type="tel"
        optional
        value={l?.phone}
      />
      <Field
        label="Email"
        name="email"
        type="email"
        optional
        value={l?.email}
      />
      <Field label="Campaign" name="campaign" optional value={l?.campaign} />
      <Field
        label="Notes"
        name="notes"
        type="textarea"
        optional
        value={l?.notes}
      />
      <Field
        label="Interest confirmed"
        name="intent"
        type="checkbox"
        value={l?.intent}
      />
      <Field
        label="Customer fits the service"
        name="fit"
        type="checkbox"
        value={l?.fit}
      />
    </Form>
  );
}
export function TeamPicker({ onSelect }) {
  return (
    <List
      url="/workspace/users"
      title="Select a team member"
      columns={{ Name: "name" }}
      actions={(x) => <Btn onClick={() => onSelect(x._id)}>Assign</Btn>}
    />
  );
}
function Detail({ id }) {
  const path = "/leads/" + id,
    { data: l, error } = useData(path),
    { save, close, open, run, notify } = useApp(),
    nav = useNavigate();
  if (!l) return <p>{error || "Loading…"}</p>;
  return (
    <div className="stack">
      <div className="card">
        <div className="row">
          <h2>{l.name}</h2>
          <Status>{l.test ? "Test" : l.verification}</Status>
        </div>
        <p>
          {l.phone} {l.email}
          <br />
          {l.campaign || "Unassigned"} · {l.source}
        </p>
        <small>Lead ID · {id}</small>
        <p>{l.notes}</p>
        <div className="actions">
          <Stage l={l} />
          <Btn onClick={() => open("Edit lead", <ContactForm l={l} />)}>
            Edit
          </Btn>
        </div>
      </div>
      <section className="card">
        <div className="row">
          <h2>Trust score</h2>
          <span className="score-big">
            {l.score}
            <small>/100</small>
          </span>
        </div>
        <p>
          Rules v1 · Calculated {l.calculated}
          {l.override
            ? " · Override by " + l.override.by + " — " + l.override.reason
            : ""}
        </p>
        {l.factors.map((f) => (
          <div key={f.name} className="factor">
            <div className="row">
              <strong>{f.name}</strong>
              <b>
                {f.points}/{f.max}
              </b>
            </div>
            <progress max={f.max} value={f.points} />
            <small>{f.reasons.join(" · ")}</small>
          </div>
        ))}
        <div className="actions">
          <Action path={path + "/rescore"}>Recalculate</Action>
          {l.override && (
            <Action path={path + "/score/override"} method="DELETE">
              Remove override
            </Action>
          )}
        </div>
        <details>
          <summary>Override score</summary>
          <Form
            label="Apply override"
            onSave={(d) =>
              save(path + "/score/override", "POST", {
                ...d,
                value: Number(d.value),
              })
            }
          >
            <Field name="value" label="Score" type="number" min={0} max={100} />
            <Field label="Reason" name="reason" />
          </Form>
        </details>
        <details>
          <summary>Score history</summary>
          <List
            url={path + "/scores"}
            columns={{
              When: "createdAt",
              Score: "score",
              Calculated: "calculated",
            }}
          />
        </details>
      </section>
      <details>
        <summary>Verification and evidence</summary>
        <Form
          label="Record evidence"
          reset
          onSave={(d) => save(path + "/verify", "POST", d)}
        >
          <Field
            label="Review outcome"
            name="status"
            options={["Verified", "Rejected", "Unverified"]}
          />
          <Field
            label="How did you verify this contact?"
            name="evidence"
            type="textarea"
          />
        </Form>
        <List
          url={path + "/verifications"}
          columns={{
            Status: "status",
            Evidence: "evidence",
            When: "createdAt",
          }}
        />
      </details>
      <details>
        <summary>Consent and withdrawals</summary>
        <p>
          Record permission for each channel separately. Contact changes require
          fresh evidence.
        </p>
        <Form
          label="Record decision"
          reset
          onSave={({ decision, ...data }) =>
            save(
              path + "/consents" + (decision === "Withdraw" ? "/revoke" : ""),
              "POST",
              data,
            )
          }
        >
          <Field
            name="channel"
            label="Channel"
            options={["WhatsApp", "Meta", "n8n"]}
          />
          <Field
            label="Decision"
            name="decision"
            options={["Grant", "Withdraw"]}
          />
          <Field
            label="Source, date and evidence"
            name="evidence"
            type="textarea"
          />
        </Form>
        <List
          url={path + "/consents"}
          columns={{
            Channel: "channel",
            Decision: (x) => (x.granted ? "Granted" : "Withdrawn"),
            Evidence: "evidence",
            Date: "createdAt",
          }}
        />
      </details>
      <details>
        <summary>Assign to a team member</summary>
        <p>{l.assignedTo ? "Assigned user · " + l.assignedTo : "Unassigned"}</p>
        <TeamPicker
          onSelect={(userId) => run(path + "/assign", "POST", { userId })}
        />
      </details>
      <div className="actions">
        <Action
          path="/conversations"
          data={{ leadId: id }}
          after={(c) => {
            close();
            nav("/conversations?thread=" + c._id);
          }}
        >
          Conversation
        </Action>
        {["Qualified", "Converted"].includes(l.stage) && (
          <Action
            path="/capi/events"
            data={{ leadId: id }}
            after={() => {
              close();
              nav("/capi-manager");
            }}
          >
            Prepare CAPI event
          </Action>
        )}
      </div>
      <Form
        label="Add note"
        reset
        onSave={(d) => save(path + "/notes", "POST", d)}
      >
        <Field label="Activity note" type="textarea" name="note" />
      </Form>
      <List
        title="Activity"
        url={path + "/activities"}
        limit={5}
        render={(x) => (
          <div className="event">
            <strong>{x.action}</strong>
            <p>{x.detail}</p>
            <small>{date(x.createdAt)}</small>
          </div>
        )}
      />
      <Action
        method="DELETE"
        path={path}
        kind="danger"
        confirmText="Delete this lead?"
        after={close}
      >
        Delete lead
      </Action>
    </div>
  );
}
function ImportCsv() {
  const { save } = useApp(),
    [result, set] = useState();
  return (
    <>
      <p>
        UTF-8 CSV · 5 MB · up to 10,000 rows. Supply name and either phone or
        email. International numbers require a country code.
      </p>
      <pre>name,phone,email,campaign,notes</pre>
      <Form
        label="Import CSV"
        onSave={async (d, fd) => set(await save("/leads/import", "POST", fd))}
      >
        <Field type="file" accept=".csv" name="file" label="Choose file" />
      </Form>
      {result && (
        <div className="info">
          {result.accepted} accepted · {result.rejected} skipped
          {result.issues.map((x) => (
            <p key={x.row}>
              Row {x.row} — {x.error}
            </p>
          ))}
        </div>
      )}
      <List
        title="Import history"
        url="/leads/imports"
        columns={{
          File: "filename",
          Accepted: "accepted",
          Skipped: "rejected",
        }}
      />
    </>
  );
}
export function Directory({
  url = "/leads",
  title = "Lead directory",
  limit = 15,
  children,
}) {
  return (
    <List
      url={url}
      title={title}
      limit={limit}
      columns={{
        "Lead name": (x) => (
          <LeadLink id={x._id}>
            <span className="name-cell">
              <span className="avatar">{x.name.slice(0, 2).toUpperCase()}</span>
              <span>
                {x.name}
                {x.test ? " · Test" : ""}
                <small>{x.phone || x.email}</small>
              </span>
            </span>
          </LeadLink>
        ),
        Campaign: (x) => x.campaign || "—",
        Source: "source",
        "Trust score": (x) => (
          <span className="score">
            {x.score}
            <span className="mini-track">
              <span className="mini-fill" style={{ width: x.score + "%" }} />
            </span>
          </span>
        ),
        Status: (x) => <Status>{x.stage}</Status>,
        Verification: "verification",
        Received: "createdAt",
      }}
      actions={(x) => <LeadLink id={x._id}>View →</LeadLink>}
    >
      {children}
    </List>
  );
}
export function Leads() {
  const [q, set] = useSearchParams(),
    { open } = useApp();
  const filter = q.toString() ? "?" + q : "";
  return (
    <>
      <Head title="All leads" sub="Manage, search and review your leads.">
        <Btn onClick={() => open("Import leads", <ImportCsv />)}>
          Import CSV
        </Btn>
        <Action path={"/leads/export" + filter} method="GET" icon="download">
          Export CSV
        </Action>
        <Btn
          kind=""
          icon="plus"
          onClick={() => open("Add lead", <ContactForm />)}
        >
          Add lead
        </Btn>
      </Head>
      <form
        key={filter}
        className="card filter-row"
        onSubmit={(e) => {
          e.preventDefault();
          set([...new FormData(e.currentTarget)].filter(([, v]) => v));
        }}
      >
        <input
          aria-label="Search directory"
          name="q"
          placeholder="Name, phone, email or campaign"
          defaultValue={q.get("q") || ""}
        />
        {Object.entries({
          stage: stages,
          verification: ["Verified", "Rejected", "Unverified"],
          test: ["false", "true"],
        }).map(([name, values]) => (
          <select
            key={name}
            aria-label={name}
            className="select"
            name={name}
            defaultValue={q.get(name) || ""}
          >
            <option value="">
              All {name === "test" ? "records" : name + "s"}
            </option>
            {values.map((v) => (
              <option key={v} value={v}>
                {v === "false" ? "Live" : v === "true" ? "Test" : v}
              </option>
            ))}
          </select>
        ))}
        <button className="btn">Filter</button>
        <Btn onClick={() => set({})}>Reset</Btn>
      </form>
      <Directory url={"/leads" + filter} />
    </>
  );
}
export function Verification() {
  const [status, set] = useState("Unverified");
  return (
    <>
      <Head
        title="Lead verification"
        sub="Open a lead to record contact ownership and supporting evidence."
      />
      {
        <Directory
          title="Verification queue"
          url={"/verification?verification=" + status}
        >
          <select
            className="select"
            value={status}
            onChange={(e) => set(e.target.value)}
          >
            {["Unverified", "Verified", "Rejected"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Directory>
      }
    </>
  );
}
export function Intelligence() {
  const { data } = useData("/intelligence");
  return (
    <>
      <Head
        title="AI intelligence"
        sub="Explainable scoring · Rules v1. Open a lead to review evidence or override a score."
      />
      <div className="grid split">
        <div className="card">
          <h2>Scoring factors</h2>
          {Object.entries({
            Authenticity: 30,
            Contactability: 25,
            Intent: 20,
            "Customer fit": 15,
            "Conversion potential": 10,
          }).map(([k, v]) => (
            <div key={k} className="insight-row">
              <strong>{k}</strong>
              <progress value={v} max={30} />
              <b>{v}%</b>
            </div>
          ))}
        </div>
        <div className="card">
          <h2>Last 30 days</h2>
          <p>Average trust score</p>
          <div className="score-big">
            {data?.summary.total ? Math.round(data.summary.average) : "—"}
          </div>
          {data?.quality.map((x) => (
            <div key={x._id} className="row">
              <p>{x._id}</p>
              <b>{x.total}</b>
            </div>
          ))}
        </div>
      </div>
      <Directory title="Scored leads" />
    </>
  );
}
export function Pipeline() {
  return (
    <>
      <Head
        title="Sales pipeline"
        sub="Change stages on each card. The verified stage requires recorded evidence."
      />
      <div className="kanban">
        {stages.map((stage) => (
          <section className="column" key={stage}>
            <h3>{stage}</h3>
            <List
              url={"/pipeline?stage=" + stage}
              limit={6}
              empty="No leads"
              render={(x) => (
                <article className="card">
                  <LeadLink id={x._id}>
                    {x.name}
                    {x.test ? " · Test" : ""}
                  </LeadLink>
                  <p>
                    {x.campaign || x.source}
                    <br />
                    Trust score · {x.score}
                  </p>
                  <Stage l={x} />
                </article>
              )}
            />
          </section>
        ))}
      </div>
    </>
  );
}
function Compare({ id }) {
  const { data, error } = useData("/duplicates/" + id),
    { close } = useApp();
  if (!data) return <p>{error || "Loading…"}</p>;
  return (
    <div className="stack">
      <p>
        Keep one primary record. Missing contact fields and notes will be
        combined. Original submissions, conversations and permissions stay with
        their original identities.
      </p>
      {[data.a, data.b].map((l) => (
        <div className="card" key={l._id}>
          <h2>{l.name}</h2>
          <p>
            {l.email}
            <br />
            {l.phone}
            <br />
            {l.source} · {l.campaign}
            <br />
            {l.notes}
          </p>
          <Action
            path={"/duplicates/" + id + "/merge"}
            data={{ primary: l._id }}
            confirmText="Merge into this lead?"
            after={close}
          >
            Keep this lead
          </Action>
        </div>
      ))}
    </div>
  );
}
export function Duplicates() {
  const { open } = useApp();
  return (
    <>
      <Head
        title="Duplicate center"
        sub="Review exact normalized phone and email matches before merging."
      >
        <Action path="/duplicates/scan" icon="refresh">
          Scan leads
        </Action>
      </Head>
      <div className="stack">
        <List
          title="Potential duplicates"
          url="/duplicates"
          columns={{ Reason: "reason", Detected: "createdAt" }}
          actions={(p) => (
            <>
              <Btn
                onClick={() => open("Compare leads", <Compare id={p._id} />)}
              >
                Compare
              </Btn>
              <Action path={"/duplicates/" + p._id + "/dismiss"}>
                Dismiss
              </Action>
            </>
          )}
        />
        <List
          title="Merge history"
          url="/merges"
          columns={{
            Primary: (x) => <LeadLink id={x.primary} />,
            Merged: "secondary",
            When: "createdAt",
          }}
          actions={(m) =>
            m.reversedAt ? (
              "Reversed"
            ) : (
              <Action
                path={"/merges/" + m._id + "/reverse"}
                confirmText="Reverse this merge?"
              >
                Reverse
              </Action>
            )
          }
        />
      </div>
    </>
  );
}
