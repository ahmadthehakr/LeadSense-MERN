import React, { lazy, Suspense, useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from "react-router-dom";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/manrope";
import "./styles/template.css";
import "./styles/app.css";
import { groups } from "./design";
import { api, Context, useApp, Icon, Btn, Brand, Drawer } from "./ui";
const lazyPage = (file, name) =>
  lazy(() => file().then((m) => ({ default: m[name] })));
const Auth = lazy(() => import("./pages/Auth"));
const Profile = lazyPage(() => import("./pages/Auth"), "Profile");
const lead = () => import("./pages/Leads"),
  analytics = () => import("./pages/Analytics"),
  connections = () => import("./pages/Connections"),
  admin = () => import("./pages/Admin");
const pages = [
  lazyPage(analytics, "Overview"),
  lazyPage(lead, "Leads"),
  lazyPage(lead, "Verification"),
  lazyPage(analytics, "Audit"),
  lazyPage(lead, "Duplicates"),
  lazyPage(analytics, "Recovery"),
  lazyPage(lead, "Intelligence"),
  lazyPage(analytics, "Campaigns"),
  lazyPage(connections, "Conversations"),
  lazyPage(lead, "Pipeline"),
  lazyPage(connections, "Automations"),
  lazyPage(connections, "Capi"),
  lazyPage(analytics, "Reports"),
  lazyPage(analytics, "Alerts"),
  lazyPage(connections, "Integrations"),
  lazyPage(admin, "Settings"),
  lazyPage(admin, "Admin"),
];
const slug = (name) => "/" + name.toLowerCase().replaceAll(" ", "-");
const routes = groups
  .flatMap((g) => g[1])
  .map(([name], i) => [slug(name), name, pages[i]]);
function Shell() {
  const { me, open, close, version } = useApp(),
    { user, workspace } = me;
  const isAdmin = user.role === "admin",
    home = isAdmin ? "/super-admin" : "/overview";
  const [menu, setMenu] = useState(false),
    nav = useNavigate(),
    { pathname } = useLocation();
  const [counts, setCounts] = useState({});
  useEffect(() => {
    setMenu(false);
    close();
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    if (!isAdmin)
      api("/overview?days=7")
        .then(setCounts)
        .catch(() => {});
  }, [version, isAdmin]);
  const links = routes.filter((x) => isAdmin === (x[0] === "/super-admin"));
  const current = links.find((x) => x[0] === pathname);
  const go = (path) => {
    nav(path);
    setMenu(false);
  };
  const count = {
    "Smart alerts": counts.alerts,
    "Lead recovery": counts.pending,
  };
  return (
    <div className="shell">
      {menu && (
        <button
          className="shade"
          aria-label="Close menu"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={"sidebar " + (menu ? "open" : "")}>
        <Brand />
        <div className="workspace">
          <span className="workspace-icon">
            {(workspace?.name || "SA").slice(0, 2).toUpperCase()}
          </span>
          <span>
            <strong>{workspace?.name || "AEC Solutions"}</strong>
            <span className="tiny">
              {isAdmin ? "Administration" : "Client workspace"}
            </span>
          </span>
        </div>
        {groups.map(([title, items]) => {
          const visible = items.filter(
            ([n]) => isAdmin === (n === "Super admin"),
          );
          return (
            !!visible.length && (
              <div key={title}>
                <div className="nav-title">{title}</div>
                <div className="nav">
                  {visible.map(([n, icon]) => (
                    <button
                      key={n}
                      onClick={() => go(slug(n))}
                      className={pathname === slug(n) ? "active" : ""}
                    >
                      <Icon name={icon} />
                      {n}
                      {count[n] > 0 && (
                        <span className="count">{count[n]}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )
          );
        })}
        <div className="side-foot">
          <span className="status">
            <span className="dot" /> Connected
          </span>
          <small>LeadSense · by AEC Solutions</small>
        </div>
      </aside>
      <div style={{ minWidth: 0 }}>
        <header className="topbar">
          <div className="crumb">
            <button
              className="icon-btn mobile-toggle"
              aria-label="Toggle navigation"
              onClick={() => setMenu(true)}
            >
              <Icon name="menu" />
            </button>
            <span>Workspace</span>
            <span>/</span>
            <strong>{current?.[1]}</strong>
          </div>
          <div className="top-right">
            {!isAdmin && (
              <>
                <form
                  className="search"
                  onSubmit={(e) => {
                    e.preventDefault();
                    go("/all-leads?q=" + encodeURIComponent(e.target.q.value));
                  }}
                >
                  <Icon name="search" />
                  <input
                    name="q"
                    placeholder="Search leads…"
                    aria-label="Search leads"
                  />
                </form>
                <button
                  className="icon-btn"
                  aria-label="Notifications"
                  onClick={() => go("/smart-alerts")}
                >
                  <Icon name="bell" />
                  {counts.alerts > 0 && <span className="alert-dot" />}
                </button>
              </>
            )}
            <button
              className="profile"
              aria-label="Account settings"
              onClick={() => open("Your account", <Profile />)}
            >
              <span className="avatar">
                {user.name.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <strong>{user.name}</strong>
                <small>{isAdmin ? "Super Admin" : "Workspace User"}</small>
              </div>
              <Icon name="chevron" />
            </button>
          </div>
        </header>
        <main>
          <Routes>
            {links.map(([path, name, Page]) => (
              <Route key={name} path={path} element={<Page />} />
            ))}
            <Route path="*" element={<Navigate to={home} replace />} />
          </Routes>
          <p className="bottom-note">LeadSense by AEC Solutions</p>
        </main>
      </div>
    </div>
  );
}
function App() {
  const [me, setMe] = useState(),
    [drawer, setDrawer] = useState(null),
    [toast, setToast] = useState(""),
    [version, bump] = useState(0),
    timer = useRef();
  const open = (title, content) => setDrawer({ title, content }),
    close = () => setDrawer(null);
  const notify = (msg) => {
    clearTimeout(timer.current);
    setToast(msg);
    timer.current = setTimeout(() => setToast(""), 4500);
  };
  const reload = () => bump((v) => v + 1);
  const refresh = () =>
    api("/auth/me")
      .then(setMe)
      .catch(() => setMe(null));
  const signOut = () => {
    close();
    setMe(null);
    history.replaceState(null, "", "/login");
    window.dispatchEvent(new PopStateEvent("popstate"));
  };
  useEffect(() => {
    const expired = () => {
      setMe(null);
      close();
    };
    window.addEventListener("signed-out", expired);
    if (
      ["/set-password", "/reset-password", "/forgot-password"].includes(
        location.pathname,
      )
    )
      setMe(null);
    else refresh();
    return () => window.removeEventListener("signed-out", expired);
  }, []);
  const save = async (path, method, data, message = "Saved") => {
    const v = await api(path, method, data);
    reload();
    if (message) notify(message);
    return v;
  };
  const run = async (path, method, data, after) => {
    try {
      const v = await save(
        path,
        method,
        data,
        method === "GET" ? "Download ready" : "",
      );
      notify(v.message || (method === "GET" ? "Download ready" : "Updated"));
      after?.(v);
    } catch (e) {
      notify(e.message);
    }
  };
  return (
    <Context.Provider
      value={{
        me,
        open,
        close,
        toast,
        notify,
        refresh,
        signOut,
        version,
        reload,
        save,
        run,
      }}
    >
      <Suspense fallback={<p className="empty">Loading LeadSense…</p>}>
        {me === undefined ? null : me ? <Shell key={me.user.id} /> : <Auth />}
        {drawer && <Drawer drawer={drawer} close={close} />}
      </Suspense>
      {toast && !drawer && (
        <div role="status" className="toast show">
          {toast}
        </div>
      )}
    </Context.Provider>
  );
}
createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
);
