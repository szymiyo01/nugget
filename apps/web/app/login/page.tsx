"use client";
import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export default function Login() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState("sending");
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: `${location.origin}/auth/callback` } });
    if (error) { setState("error"); setMsg(error.message); } else setState("sent");
  }

  return (
    <main className="auth">
      <div className="card">
        <a className="logo" href="/"><img className="lm" src="/logo.svg" alt="" />nugget</a>
        {state === "sent" ? (
          <>
            <h1>Check your email</h1>
            <p>We sent a sign-in link to <b>{email}</b>. Open it on this device.</p>
          </>
        ) : (
          <>
            <h1>Sign in to Nugget</h1>
            <p>We'll email you a link. No password.</p>
            <form onSubmit={send}>
              <label htmlFor="email" className="small muted">Work email</label>
              <input id="email" className="in" type="email" required autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
              <button className="btn pri" disabled={state === "sending"}>{state === "sending" ? "Sending" : "Email me a link"}</button>
              {state === "error" && <p className="err">{msg}</p>}
            </form>
          </>
        )}
      </div>
    </main>
  );
}
