"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { WorkspaceShell } from "./workspace";

type Session = { authenticated: boolean; accountExists: boolean; setupAllowed: boolean };

export function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    function refresh() {
      void fetch("/api/auth/session", { cache: "no-store", signal: controller.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error("Could not check your session. Reload to try again.");
          setSession(await response.json() as Session);
        })
        .catch((error: Error) => { if (!controller.signal.aborted) setMessage(error.message); });
    }
    refresh();
    window.addEventListener("whisperer:session-expired", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("whisperer:session-expired", refresh);
    };
  }, []);

  async function authenticate(action: "sign-up" | "sign-in" | "sign-out", form?: FormData) {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/auth/" + action, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: form ? JSON.stringify({ email: form.get("email"), password: form.get("password") }) : undefined,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (action === "sign-up" && response.status === 409) {
          setSession({ authenticated: false, accountExists: true, setupAllowed: false });
        }
        throw new Error(result.message ?? "Request failed. Try again.");
      }
      setSession({ authenticated: result.authenticated === true, accountExists: true, setupAllowed: false });
    } catch (error) { setMessage((error as Error).message); }
    finally { setBusy(false); }
  }

  if (session?.authenticated) return <WorkspaceShell onSignOut={() => void authenticate("sign-out")}
    signingOut={busy} authMessage={message}>{children}</WorkspaceShell>;

  return <main className="auth-layout">
    <section className="panel auth-panel" aria-labelledby="auth-title">
      <div className="brand auth-brand"><Image src="/mark.svg" width={36} height={36} alt="" priority />
        <span>Code <b>Opt</b></span></div>
      <h1 id="auth-title">{session?.setupAllowed ? "Create your account" : "Sign in"}</h1>
      {!session && !message && <p role="status" className="muted">Checking your session…</p>}
      {session && !session.accountExists && !session.setupAllowed &&
        <p className="muted">Open the local workspace to create the owner account before signing in here.</p>}
      {session && (session.accountExists || session.setupAllowed) &&
        <form key={session.setupAllowed ? "sign-up" : "sign-in"} className="stack" onSubmit={(event) => {
          event.preventDefault();
          void authenticate(session.setupAllowed ? "sign-up" : "sign-in", new FormData(event.currentTarget));
        }}>
          {session.setupAllowed && <p className="muted">Create the owner account for this local workspace.</p>}
          <label className="field">Email<input name="email" type="email" autoComplete="username" maxLength={254} required /></label>
          <label className="field">Password<input name="password" type="password" minLength={12} maxLength={128}
            autoComplete={session.setupAllowed ? "new-password" : "current-password"} required /></label>
          {session.setupAllowed && <p className="muted small">Use at least 12 characters.</p>}
          <button className="button primary" type="submit" disabled={busy}>
            {busy ? "Please wait…" : session.setupAllowed ? "Sign up" : "Sign in"}
          </button>
        </form>}
      {message && <p role="alert" className="auth-error">{message}</p>}
    </section>
  </main>;
}
