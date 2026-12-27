import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Head,
  Btn,
  Action,
  List,
  Period,
  Metrics,
  Field,
  Form,
  Icon,
  useApp,
  useData,
  Status,
} from "../ui";
import { Directory } from "./Leads";
function Quality({ data }) {
  const colors = ["#123e37", "#9ebd76", "#e1b77c", "#d7ded7"],
    total = data?.summary.total || 0;
  let index = 0;
  const labels = [
    "High quality",
    "Good quality",
    "Needs review",
    "Low confidence",
  ].map((name, i) => {
    const count = data?.quality.find((x) => x._id === name)?.total || 0,
      start = index;
    index += total ? (100 * count) / total : 0;
    return {
      name,
      count,
      color: colors[i],
      stop: colors[i] + " " + start + "% " + index + "%",
    };
  });
  return (
    <article className="card">
      <div className="card-head">
        <div>
          <h2>Lead quality breakdown</h2>
          <p>Rule-based classification</p>
        </div>
      </div>
      <div className="quality-body">
        <div
          className="ring"
          style={{
            background: total
              ? "conic-gradient(" + labels.map((x) => x.stop).join(",") + ")"
              : "#e6ece3",
          }}
        >
          <div className="ring-center">
            <strong>{total ? Math.round(data.summary.average) : "—"}</strong>
            <small>Avg. trust</small>
          </div>
        </div>
        <div className="quality-legend">
          {labels.map((x) => (
            <div key={x.name}>
              <i style={{ background: x.color }} />
              {x.name}
              <strong>{x.count}</strong>
            </div>
          ))}
        </div>
      </div>
      <div className="quality-note">
        <Icon name="spark" /> Open a lead to review the scoring evidence.
      </div>
    </article>
  );
}
function Chart({ data }) {
  const rows = data?.trends?.slice(-7) || [],
    max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <article className="card">
      <div className="card-head">
        <div>
          <h2>Lead performance</h2>
          <p>Last seven active days in range</p>
        </div>
        <div className="legend">
          <span>
            <i /> Received
          </span>
          <span>
            <i /> Qualified
          </span>
        </div>
      </div>
      {rows.length ? (
        <div className="chart">
          <div className="axis">
            <span>{max}</span>
            <span>{max > 1 ? Math.floor(max / 2) : ""}</span>
            <span>0</span>
          </div>
          <div className="plot">
            {rows.map((x) => (
              <div
                className="bar-group"
                key={x._id}
                title={x.total + " received · " + x.qualified + " qualified"}
              >
                <div
                  className="bar"
                  style={{ height: (100 * x.total) / max + "%" }}
                />
                <div
                  className="bar light"
                  style={{ height: (100 * x.qualified) / max + "%" }}
                />
                <span>{x._id.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="empty">No live leads in this period.</p>
      )}
    </article>
  );
}
export function Overview() {
  const [days, set] = useState(7),
    nav = useNavigate(),
    { data, error } = useData("/overview?days=" + days),
    s = data?.summary;
  const trend = (k) =>
    data?.previous
      ? (s[k] - data.previous[k] >= 0 ? "+" : "") +
        (s[k] - data.previous[k]) +
        " vs. previous period"
      : "No prior data";
  return (
    <>
      <Head
        title="A clearer view of your growth."
        sub="Monitor lead quality, delivery and conversions across your campaigns."
      >
        <Period days={days} set={set} />
        <Action
          kind=""
          method="GET"
          path={"/reports/quality/export?days=" + days}
          icon="download"
        >
          Export report
        </Action>
      </Head>
      <section className="banner">
        <div>
          <div className="eyebrow">
            <span className="dot" /> Intelligence at a glance
          </div>
          <h2>Every lead counts. Every campaign smarter.</h2>
          <p>
            Review lead quality and follow each submission through delivery.
          </p>
        </div>
        <Btn kind="lime" icon="shield" onClick={() => nav("/lead-audit")}>
          Review lead audit
        </Btn>
      </section>
      {error && <p role="alert">{error}</p>}
      <Metrics
        values={[
          ["Total leads", s?.total, "users", trend("total")],
          ["Verified leads", s?.verified, "shield", trend("verified")],
          ["Qualified leads", s?.qualified, "target", trend("qualified")],
          [
            "Lead recovery",
            data?.pending,
            "refresh",
            "Awaiting review · all time",
          ],
        ]}
      />
      <div className="grid split">
        <Chart data={data} />
        <Quality data={data} />
      </div>
      <Directory title="Recent leads" url="/leads?test=false" limit={5}>
        <Btn onClick={() => nav("/all-leads")}>View all leads</Btn>
      </Directory>
      <div className="grid split">
        <div className="card">
          <h2>Delivery assurance</h2>
          <p>
            Compare original submissions against stored records and receipts.
          </p>
          <Btn onClick={() => nav("/lead-audit")}>View audit</Btn>
        </div>
        <div className="card">
          <h2>Intelligence insights</h2>
          <p>{data?.alerts ?? "—"} unreviewed alerts</p>
          <Btn onClick={() => nav("/smart-alerts")}>Review alerts</Btn>
        </div>
      </div>
    </>
  );
}
function Spend({ campaign }) {
  const { save, close } = useApp();
  return (
    <Form
      label={campaign ? "Save spend" : "Create campaign"}
      onSave={async (d) => {
        await save(
          campaign ? "/campaigns/" + campaign._id + "/metrics" : "/campaigns",
          campaign ? "PUT" : "POST",
          campaign ? { ...d, spend: Number(d.spend) } : d,
        );
        close();
      }}
    >
      {campaign ? (
        <>
          <Field
            label="Spend date"
            type="date"
            name="date"
            value={new Date().toISOString().slice(0, 10)}
          />
          <Field
            name="spend"
            label="Daily spend"
            type="number"
            step="0.01"
            min="0"
          />
        </>
      ) : (
        <>
          <Field label="Exact campaign name from leads" name="name" />
          <Field name="platform" label="Platform" value="Meta" />
        </>
      )}
    </Form>
  );
}
export function Campaigns() {
  const [days, set] = useState(30),
    { open, me } = useApp();
  return (
    <>
      <Head
        title="Campaign analytics"
        sub={
          "Costs use entered daily spend in " +
          me.workspace.currency +
          ". Missing spend is shown as a dash."
        }
      >
        <Period days={days} set={set} />
        <Btn onClick={() => open("New campaign", <Spend />)}>Add campaign</Btn>
        <Action
          path={"/reports/campaigns/export?days=" + days}
          method="GET"
          icon="download"
        >
          Export
        </Action>
      </Head>
      <div className="stack">
        <List
          title="Campaign performance"
          url={"/campaigns/analytics?days=" + days}
          columns={{
            Campaign: "campaign",
            Spend: "spend",
            Leads: "leads",
            Qualified: "qualified",
            Converted: "converted",
            "Qualified rate": (x) => (x.rate == null ? "—" : x.rate + "%"),
            CPL: "cpl",
            CPQL: "cpql",
          }}
        />
        <List
          title="Spend records"
          url="/campaigns"
          columns={{ Campaign: "name", Platform: "platform" }}
          actions={(c) => (
            <Btn onClick={() => open(c.name, <Spend campaign={c} />)}>
              Set daily spend
            </Btn>
          )}
        />
      </div>
    </>
  );
}
export function Audit() {
  const { data } = useData("/lead-audit");
  return (
    <>
      <Head
        title="Lead auditing"
        sub="Last 30 days of live intake. Recovery counts include all time and test records."
      >
        <Action
          path="/reconciliations"
          data={{ source: "Internal" }}
          icon="refresh"
        >
          Run reconciliation
        </Action>
        <Action path="/reconciliations" data={{ source: "Meta" }}>
          Compare Meta form
        </Action>
      </Head>
      <div className="stack">
        <Metrics
          values={[
            ["Webhook events", data?.events, "workflow"],
            ["Received leads", data?.received, "users"],
            ["Retry pending", data?.pending, "refresh"],
            ["Quarantined", data?.quarantined, "alert"],
          ]}
        />
        <List
          title="Reconciliation runs"
          url="/reconciliations"
          columns={{
            Source: "source",
            Checked: "checked",
            Missing: "missing",
            Status: "status",
            Time: "createdAt",
          }}
        />
        <List
          title="Delivery event log"
          url="/lead-audit/events"
          columns={{
            Step: (x) => x.kind + (x.test ? " · Test" : ""),
            Status: "status",
            Attempts: "attempts",
            Receipt: (x) => x.receipt || x.error || "—",
            Time: "createdAt",
          }}
        />
      </div>
    </>
  );
}
export function Recovery() {
  const { reload } = useApp();
  return (
    <>
      <Head
        title="Lead recovery"
        sub="Review delivery failures before replaying a step. Check remote receipts first."
      >
        <Btn onClick={reload} icon="refresh">
          Refresh
        </Btn>
      </Head>
      <List
        url="/recovery"
        title="Recovery queue"
        columns={{
          Issue: "reason",
          Attempts: "attempts",
          Status: "status",
          "Next retry": "nextRetryAt",
        }}
        actions={(x) =>
          ["Quarantined", "Pending"].includes(x.status)
            ? ["retry", "quarantine", "resolve"]
                .filter((a) => a !== "quarantine" || x.status !== "Quarantined")
                .map((a) => (
                  <Action
                    key={a}
                    path={"/recovery/" + x._id + "/" + a}
                    confirmText={"Confirm " + a + "?"}
                  >
                    {a}
                  </Action>
                ))
            : "Closed"
        }
      />
    </>
  );
}
export function Alerts() {
  const nav = useNavigate();
  return (
    <>
      <Head
        title="Smart alerts"
        sub="Review new leads, duplicate matches and delivery failures."
      >
        <Action path="/alerts/review-all">Mark all reviewed</Action>
      </Head>
      <List
        title="Workspace notifications"
        url="/alerts"
        columns={{ Alert: "title", Details: "detail", Time: "createdAt" }}
        actions={(x) => (
          <>
            <Btn onClick={() => nav("/" + x.link)}>Inspect</Btn>
            {x.reviewedAt ? (
              <Status>Reviewed</Status>
            ) : (
              <Action method="PATCH" path={"/alerts/" + x._id + "/review"}>
                Review
              </Action>
            )}
          </>
        )}
      />
    </>
  );
}
export function Reports() {
  const [days, set] = useState(30);
  const { data } = useData("/overview?days=" + days);
  return (
    <>
      <Head
        title="Reports"
        sub="Live workspace records for the selected period."
      >
        <Period days={days} set={set} />
      </Head>
      <div className="grid split">
        <Chart data={data} />
        <Quality data={data} />
      </div>
      <div className="grid module-grid">
        {Object.entries({
          quality: "Lead quality",
          campaigns: "Campaign performance",
          pipeline: "Pipeline stages",
          delivery: "Delivery assurance",
        }).map(([k, v]) => (
          <article className="card" key={k}>
            <h2>{v}</h2>
            <p>Last {days} days</p>
            <Action
              method="GET"
              path={"/reports/" + k + "/export?days=" + days}
              icon="download"
            >
              Download CSV
            </Action>
          </article>
        ))}
      </div>
    </>
  );
}
