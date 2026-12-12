"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getToken, setToken } from "./client";

export default function SignIn() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Already signed in on this device: go straight to the editor.
    if (getToken()) router.replace("/edit");
    else setReady(true);
  }, [router]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    }).catch(() => null);
    const data = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok && data.token) {
      setToken(data.token);
      router.push("/edit");
      return;
    }
    setError(data.error || "Could not reach the server. Check the internet connection and try again.");
    setBusy(false);
  }

  if (!ready) return null;

  return (
    <main className="signin">
      <div className="signin__card">
        <div className="signin__brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-mark.svg" alt="" width={52} height={50} />
          <div>
            <b>WWIAG</b>
            <span>Weston-Wayland Interfaith Action Group</span>
          </div>
        </div>
        <h1>Update the website</h1>
        <p>For the Planning Group: add events and keep the Planning Group list current.</p>
        <form onSubmit={signIn}>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              autoFocus
              aria-invalid={error ? true : undefined}
            />
          </label>
          {error && <p className="err" role="alert">{error}</p>}
          <button type="submit" className="btn btn--solid btn--wide" disabled={busy || !password}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="signin__foot">
          Need the password? Ask the Planning Group, or write to{" "}
          <a href="mailto:wwiagweb@gmail.com">wwiagweb@gmail.com</a>.
        </p>
      </div>
    </main>
  );
}
