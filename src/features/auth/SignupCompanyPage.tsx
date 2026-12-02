import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";
import { useAppServices } from "@/app/services";
import { AuthError } from "@/domain/models";
import { AuthShell } from "./AuthShell";

export function SignupCompanyPage() {
  const { user, ready, login } = useAuth();
  const { directory } = useAppServices();
  const [companyName, setCompanyName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (ready && user) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await directory.registerCompany({ companyName, displayName, email, password });
      await login(email, password);
    } catch (e) {
      setError(e instanceof AuthError || e instanceof Error ? e.message : "Could not create the company.");
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthShell title="Create a company">
      <p className="mt-2 text-sm text-stone-600">
        You become the company admin. After that you can share a join link so employees can sign up, or add users
        yourself with a role.
      </p>
      <form className="mt-6 space-y-3" onSubmit={(e) => void onSubmit(e)}>
        <label className="block text-sm">
          Company name
          <input className="mt-1 w-full rounded border border-stone-400 bg-white p-2" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required />
        </label>
        <label className="block text-sm">
          Your name
          <input className="mt-1 w-full rounded border border-stone-400 bg-white p-2" value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>
        <label className="block text-sm">
          Work email
          <input className="mt-1 w-full rounded border border-stone-400 bg-white p-2" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block text-sm">
          Password
          <input className="mt-1 w-full rounded border border-stone-400 bg-white p-2" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error ? (
          <p role="alert" className="rounded border border-red-300 bg-red-50 p-2 text-sm">
            {error}
          </p>
        ) : null}
        <button type="submit" className="w-full rounded bg-teal-800 px-3 py-2 text-white disabled:bg-stone-400" disabled={pending}>
          {pending ? "Creating company…" : "Create company and sign in"}
        </button>
      </form>
      <p className="mt-4 text-sm">
        Already have an account?{" "}
        <Link className="text-teal-800 underline" to="/login">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
