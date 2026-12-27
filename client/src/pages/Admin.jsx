import React, { useState } from "react";
import {
  useApp,
  useData,
  List,
  Head,
  Form,
  Field,
  Btn,
  Action,
  Metrics,
  Status,
} from "../ui";
function Preferences({ w, admin = false }) {
  const { save, refresh } = useApp();
  return (
    <Form
      onSave={async (d) => {
        await save(
          admin ? "/admin/workspaces/" + w._id : "/settings",
          "PATCH",
          { ...d, notifications: !!d.notifications },
        );
        if (!admin) await refresh();
      }}
    >
      <Field label="Workspace name" name="name" value={w.name} />
      <Field label="Timezone" name="timezone" value={w.timezone} />
      <Field
        label="Currency code"
        name="currency"
        pattern="[A-Z]{3}"
        value={w.currency}
      />
      <Field
        label="New lead alerts"
        name="notifications"
        type="checkbox"
        value={w.notifications}
      />
      <p className="info">Messaging consent is always required.</p>
    </Form>
  );
}
export function Settings() {
  const { me } = useApp();
  return (
    <>
      <Head title="Workspace settings" sub="Manage workspace preferences." />
      <div className="card" style={{ maxWidth: 650 }}>
        <h2>General settings</h2>
        <Preferences w={me.workspace} />
      </div>
    </>
  );
}
function Manage({ item: x, type }) {
  const { save, close } = useApp(),
    path = "/admin/" + type + "/" + x._id;
  return (
    <>
      {type === "workspaces" ? (
        <Preferences w={x} admin />
      ) : (
        <Form
          onSave={async (d) => {
            await save(path, "PATCH", d);
            close();
          }}
        >
          <Field label="Name" name="name" value={x.name} />
        </Form>
      )}
      <div className="actions">
        {x.status === "invited" && (
          <Action path={path + "/resend-invite"}>Resend invite</Action>
        )}
        <Action
          path={path + (x.status === "suspended" ? "/activate" : "/suspend")}
          confirmText="Change access for this account?"
          after={close}
        >
          {x.status === "suspended" ? "Activate" : "Suspend"}
        </Action>
        <Action
          path={path}
          method="DELETE"
          kind="danger"
          confirmText={"Delete " + x.name + " and revoke access?"}
          after={close}
        >
          Delete
        </Action>
      </div>
    </>
  );
}
function New({ w }) {
  const { save, close } = useApp();
  return (
    <Form
      label={w ? "Invite user" : "Create workspace"}
      onSave={async (d) => {
        await save(
          w
            ? "/admin/workspaces/" + w._id + "/invitations"
            : "/admin/workspaces",
          "POST",
          d,
        );
        close();
      }}
    >
      <Field name="name" label={w ? "Full name" : "Client name"} />
      {w ? (
        <Field label="Email address" name="email" type="email" />
      ) : (
        <Field
          name="slug"
          label="Unique slug"
          placeholder="client-name"
          pattern="[a-z0-9\-]{2,60}"
        />
      )}
    </Form>
  );
}
export function Admin() {
  const { open } = useApp(),
    { data: s } = useData("/admin/dashboard"),
    { data: h } = useData("/admin/system-health"),
    [filter, set] = useState(null);
  return (
    <>
      <Head
        title="Super admin"
        sub="Manage client workspaces and agency access."
      >
        <Btn icon="plus" kind="" onClick={() => open("Create client", <New />)}>
          Create client
        </Btn>
      </Head>
      <div className="stack">
        <Metrics
          values={[
            ["Workspaces", s?.workspaces, "building"],
            ["Active clients", s?.active, "shield"],
            ["Active users", s?.users, "users"],
            ["Live leads", s?.leads, "chart"],
          ]}
        />
        <List
          url="/admin/workspaces"
          title="Client workspaces"
          columns={{
            Name: "name",
            Slug: "slug",
            Status: (x) => <Status>{x.status}</Status>,
            Created: "createdAt",
          }}
          actions={(w) => (
            <>
              <Btn
                onClick={() =>
                  open(w.name, <Manage item={w} type="workspaces" />)
                }
              >
                Manage
              </Btn>
              <Btn onClick={() => set(w)}>View users</Btn>
              {w.status === "active" && (
                <Btn onClick={() => open("Invite to " + w.name, <New w={w} />)}>
                  Invite
                </Btn>
              )}
            </>
          )}
        />
        <List
          url={"/admin/users" + (filter ? "?workspace=" + filter._id : "")}
          title={filter ? filter.name + " · Users" : "Workspace users"}
          columns={{
            Name: "name",
            Email: "email",
            Workspace: "workspaceId",
            Status: "status",
            "Last login": "lastLoginAt",
          }}
          actions={(x) => (
            <Btn onClick={() => open(x.name, <Manage item={x} type="users" />)}>
              Manage
            </Btn>
          )}
        >
          {filter && <Btn onClick={() => set(null)}>All users</Btn>}
        </List>
        <List
          title="Audit log"
          url="/admin/audit-logs"
          columns={{
            Action: "action",
            Result: "result",
            Actor: "actorId",
            Resource: "resourceId",
            Time: "createdAt",
          }}
        />
        <p>
          Database · {h?.database} &nbsp; Scheduled jobs · {h?.jobs} &nbsp;
          Sessions · {s?.sessions}
        </p>
      </div>
    </>
  );
}
