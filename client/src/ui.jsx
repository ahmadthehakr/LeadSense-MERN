import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
} from "react";
import { icons } from "./design";
export const Context = createContext();
export const useApp = () => useContext(Context);
let csrf, refreshing;
export async function api(path, method = "GET", data, retry = true) {
  const headers = {};
  if (method !== "GET") {
    csrf ??= fetch("/api/v1/auth/csrf")
      .then((r) => r.json())
      .then((x) => x.csrf);
    headers["x-csrf-token"] = await csrf;
  }
  if (data && !(data instanceof FormData))
    headers["Content-Type"] = "application/json";
  const res = await fetch("/api/v1" + path, {
    method,
    headers,
    body: data instanceof FormData ? data : JSON.stringify(data),
  });
  if (
    res.status === 401 &&
    retry &&
    !["/auth/login", "/auth/refresh", "/auth/logout"].includes(path)
  ) {
    try {
      refreshing ??= api("/auth/refresh", "POST", undefined, false).finally(
        () => (refreshing = null),
      );
      await refreshing;
    } catch {
      window.dispatchEvent(new Event("signed-out"));
      throw Error("Please sign in again");
    }
    return api(path, method, data, false);
  }
  if (res.ok && res.headers.get("content-type")?.includes("text/csv")) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = "LeadSense-" + new Date().toISOString().slice(0, 10) + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return {};
  }
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw Error(payload.error || "Could not complete this request.");
  return payload;
}
export function useData(url) {
  const { version } = useApp();
  const [state, set] = useState({});
  useEffect(() => {
    let active = true;
    if (url)
      api(url)
        .then((data) => {
          if (active) set({ url, data });
        })
        .catch((e) => {
          if (active) set({ url, error: e.message });
        });
    return () => {
      active = false;
    };
  }, [url, version]);
  return state.url === url ? state : {};
}
export function Icon({ name }) {
  return (
    <span className="icon">
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        dangerouslySetInnerHTML={{ __html: icons[name] || icons.grid }}
      />
    </span>
  );
}
export function Btn({ children, icon, kind = "light", onClick, ...props }) {
  return (
    <button
      type="button"
      className={"btn " + kind}
      onClick={onClick}
      {...props}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}
export const date = (v) => (v ? new Date(v).toLocaleString() : "—");
export function Head({ title, sub, children }) {
  return (
    <div className="page-head">
      <div>
        <div className="eyebrow">
          <span className="dot" /> Lead intelligence platform
        </div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}
export function Metrics({ values }) {
  return (
    <div className="grid metrics">
      {values.map(([name, value, icon, note]) => (
        <article key={name} className="card metric">
          <div className="row">
            <span className="label">{name}</span>
            <span className="metric-icon">
              <Icon name={icon} />
            </span>
          </div>
          <div className="number">{value ?? "—"}</div>
          {note && <small>{note}</small>}
        </article>
      ))}
    </div>
  );
}
export function Field({
  label,
  name,
  type = "text",
  options,
  optional = false,
  value,
  placeholder,
  ...props
}) {
  const common = {
    name,
    required: !optional && type !== "checkbox",
    defaultValue: value ?? "",
    placeholder,
    ...props,
  };
  return (
    <div className="field">
      <label>
        {label}
        {type === "checkbox" ? (
          <input name={name} type="checkbox" defaultChecked={!!value} />
        ) : options ? (
          <select {...common}>
            {options.map((x) => (
              <option key={x.value ?? x} value={x.value ?? x}>
                {x.label ?? x}
              </option>
            ))}
          </select>
        ) : type === "textarea" ? (
          <textarea {...common} />
        ) : (
          <input type={type} {...common} />
        )}
      </label>
    </div>
  );
}
export function Form({ children, onSave, label = "Save", reset = false }) {
  const [error, set] = useState(""),
    [busy, wait] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget;
        set("");
        wait(true);
        try {
          const data = new FormData(form);
          await onSave(Object.fromEntries(data), data);
          if (reset) form.reset();
        } catch (e) {
          set(e.message);
        } finally {
          wait(false);
        }
      }}
    >
      {children}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="btn">
        {busy ? "Working…" : label}
      </button>
    </form>
  );
}
export function Status({ children }) {
  return (
    <span
      className={
        "status " +
        (["Rejected", "Quarantined", "Lost", "suspended", "failed"].includes(
          children,
        )
          ? "bad"
          : ["Review", "Pending", "invited", "Draft"].includes(children)
            ? "warn"
            : "")
      }
    >
      {children}
    </span>
  );
}
export function Pager({ data, setPage }) {
  if (!data) return null;
  const { page, limit, total } = data;
  return (
    <div className="table-foot">
      <span>
        {total} records · Page {page} of {Math.max(1, Math.ceil(total / limit))}
      </span>
      <div className="actions">
        <Btn
          kind="small light"
          disabled={page === 1}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </Btn>
        <Btn
          kind="small light"
          disabled={page * limit >= total}
          onClick={() => setPage(page + 1)}
        >
          Next
        </Btn>
      </div>
    </div>
  );
}
export function List({
  url,
  title,
  columns,
  actions,
  children,
  limit = 15,
  empty = "No records yet.",
  render,
}) {
  const [n, setN] = useState(1);
  useEffect(() => setN(1), [url]);
  const { data, error } = useData(
    url + (url.includes("?") ? "&" : "?") + "page=" + n + "&limit=" + limit,
  );
  const display = (x, v) =>
    typeof v === "function"
      ? v(x)
      : v.endsWith("At")
        ? date(x[v])
        : (x[v] ?? "—");
  return (
    <section className="card table-card">
      {(title || children) && (
        <div className="card-head">
          <h2>{title}</h2>
          <div className="actions">{children}</div>
        </div>
      )}
      {!data?.items?.length ? (
        <p className="empty">{error || (!data ? "Loading…" : empty)}</p>
      ) : render ? (
        data.items.map((x, i) => (
          <React.Fragment key={x._id || i}>{render(x)}</React.Fragment>
        ))
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {Object.keys(columns).map((k) => (
                  <th key={k}>{k}</th>
                ))}
                {actions && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {data.items.map((x, i) => (
                <tr key={x._id || i}>
                  {Object.entries(columns).map(([k, v]) => (
                    <td key={k}>{display(x, v)}</td>
                  ))}
                  {actions && (
                    <td>
                      <div className="actions">{actions(x)}</div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (data.total > limit || n > 1) && (
        <Pager data={data} setPage={setN} />
      )}
    </section>
  );
}
export function Action({
  path,
  method = "POST",
  data,
  confirmText,
  children,
  after,
  ...props
}) {
  const { run } = useApp();
  return (
    <Btn
      {...props}
      onClick={() => {
        if (!confirmText || confirm(confirmText))
          run(path, method, data, after);
      }}
    >
      {children}
    </Btn>
  );
}
export function Drawer({ drawer, close }) {
  const ref = useRef(),
    { toast } = useApp();
  useEffect(() => {
    const el = ref.current;
    if (!el.open) el.showModal();
    el.scrollTop = 0;
  }, [drawer]);
  return (
    <dialog
      ref={ref}
      className="drawer"
      onCancel={close}
      onClick={(e) => {
        if (
          e.target === ref.current &&
          e.clientX < ref.current.getBoundingClientRect().left
        )
          close();
      }}
    >
      <div className="drawer-head">
        <h2>{drawer.title}</h2>
        <button className="icon-btn" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      {drawer.content}
      {toast && (
        <div role="status" className="toast show">
          {toast}
        </div>
      )}
    </dialog>
  );
}
export function Period({ days, set }) {
  return (
    <select
      aria-label="Date range"
      className="select"
      value={days}
      onChange={(e) => set(e.target.value)}
    >
      {[7, 30, 90].map((n) => (
        <option key={n} value={n}>
          Last {n} days
        </option>
      ))}
    </select>
  );
}
export const stages = [
  "New",
  "Review",
  "Verified",
  "Qualified",
  "Converted",
  "Lost",
];
export function Brand() {
  return (
    <div className="brand">
      <span className="mark" />
      LeadSense<sup>®</sup>
    </div>
  );
}
