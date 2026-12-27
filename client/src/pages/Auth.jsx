import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Brand, Form, Field, Action, List, api, useApp } from "../ui";
export default function Auth() {
  const { pathname, hash } = useLocation(),
    nav = useNavigate(),
    { refresh, notify } = useApp();
  const [code, show] = useState(false);
  const reset = ["/set-password", "/reset-password"].includes(pathname),
    forgot = pathname === "/forgot-password";
  const title = forgot
    ? "Forgot password"
    : reset
      ? "Set your password"
      : "Sign in";
  async function submit(data) {
    if (reset || forgot) {
      await api(
        "/auth" + pathname,
        "POST",
        reset ? { ...data, token: hash.slice(1) } : data,
      );
      nav("/login", { replace: true });
      notify(
        reset
          ? "Password saved. Please sign in."
          : "If eligible, you’ll receive a reset link.",
      );
      return;
    }
    const result = await api("/auth/login", "POST", data);
    if (result.requires2FA) {
      show(true);
      return;
    }
    await refresh();
  }
  return (
    <div className="auth">
      <div className="authPanel">
        <Brand />
        <div>
          <div className="eyebrow">Lead intelligence platform</div>
          <h1>
            Every lead counts.
            <br />
            <em>Every campaign smarter.</em>
          </h1>
          <p>
            Review lead quality, follow up with prospects and track conversions
            in one workspace.
          </p>
        </div>
        <span>LeadSense by AEC Solutions</span>
      </div>
      <main>
        <div className="mobileBrand">
          <Brand />
        </div>
        <section className="card">
          <h1>{title}</h1>
          <p>
            {reset
              ? "Choose 12–128 characters and avoid predictable phrases."
              : forgot
                ? "Enter the email address on your account."
                : "Access your LeadSense workspace."}
          </p>
          <Form
            key={pathname}
            label={forgot ? "Send reset link" : title}
            onSave={submit}
          >
            {!reset && (
              <Field
                label="Email address"
                name="email"
                type="email"
                autoComplete="username"
              />
            )}
            {!forgot && (
              <Field
                label={reset ? "New password" : "Password"}
                name="password"
                type="password"
                minLength={reset ? 12 : 1}
                autoComplete={reset ? "new-password" : "current-password"}
              />
            )}
            {!forgot && !reset && code && (
              <Field
                label="Authenticator or recovery code"
                name="code"
                autoComplete="one-time-code"
              />
            )}
          </Form>
          <Link
            className="link"
            to={reset || forgot ? "/login" : "/forgot-password"}
          >
            {reset || forgot ? "Return to sign in" : "Forgot password?"}
          </Link>
        </section>
      </main>
    </div>
  );
}
export function Profile() {
  const { me, save, refresh, signOut } = useApp();
  return (
    <>
      <p>{me.user.email}</p>
      <Form
        onSave={async (d) => {
          await save("/profile", "PATCH", d);
          await refresh();
        }}
      >
        <Field label="Full name" name="name" value={me.user.name} />
      </Form>
      <h3>Change password</h3>
      <Form
        label="Update and sign out"
        onSave={async (d) => {
          await save("/profile/password", "PATCH", d);
          signOut();
        }}
      >
        <Field type="password" label="Current password" name="current" />
        <Field
          type="password"
          minLength={12}
          label="New password · 12+ characters"
          name="password"
        />
      </Form>
      <div className="actions">
        <Action path="/auth/logout" after={signOut}>
          Sign out
        </Action>
        <Action path="/auth/logout-all" after={signOut}>
          Sign out everywhere
        </Action>
      </div>
      <List
        title="Sessions"
        url="/auth/sessions"
        columns={{ Started: "createdAt", Expires: "expiresAt" }}
        actions={(x) => (
          <Action method="DELETE" path={"/auth/sessions/" + x._id}>
            Revoke
          </Action>
        )}
      />
    </>
  );
}
