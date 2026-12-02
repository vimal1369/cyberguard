import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";
import { DEMO_PASSWORDS } from "@/integrations/identity/directory";
import { AuthError } from "@/domain/models";
import { AuthShell } from "./AuthShell";

export function LoginPage() {
  const { user, ready, login } = useAuth();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const [email, setEmail] = useState("engineer@acme.example");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (ready && user) return <Navigate to={from} replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await login(email, password, remember);
    } catch (e) {
      setError(e instanceof AuthError || e instanceof Error ? e.message : "Sign-in failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="CyberGuard sign in">
        <p className="mt-2 text-sm text-stone-600">
          Sessions last 8 hours. Tracker data is scoped to your company. This local directory is not Microsoft 365.
        </p>
        <form className="mt-6 space-y-3" onSubmit={(e) => void onSubmit(e)}>
          <label className="block text-sm">
            Email
            <input
              className="mt-1 w-full rounded border border-stone-400 bg-white p-2"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            Password
            <input
              className="mt-1 w-full rounded border border-stone-400 bg-white p-2"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            Keep me signed in on this browser
          </label>
          {error ? (
            <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-sm">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            className="w-full rounded bg-teal-800 px-3 py-2 text-white disabled:bg-stone-400"
            disabled={pending}
          >
            {pending ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="mt-4 text-sm">
          New company?{" "}
          <Link className="text-teal-800 underline" to="/signup">
            Sign up as a company
          </Link>
        </p>
        <section className="mt-6 rounded border border-stone-300 bg-white p-3 text-xs text-stone-700">
          <h2 className="font-semibold text-sm">Local demo accounts</h2>
          <ul className="mt-2 space-y-1">
            <li>Admin: admin@cyberguard.local · {DEMO_PASSWORDS.admin}</li>
            <li>Company admin: admin@acme.example · {DEMO_PASSWORDS.company}</li>
            <li>Employee: engineer@acme.example · {DEMO_PASSWORDS.employee}</li>
            <li>Other company: admin@globex.example · {DEMO_PASSWORDS.company}</li>
          </ul>
        </section>
    </AuthShell>
  );
}
