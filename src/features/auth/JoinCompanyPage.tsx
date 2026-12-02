import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";
import { useAppServices } from "@/app/services";
import { AuthError, ROLE_LABELS } from "@/domain/models";
import type { InviteLookup } from "@/integrations/identity/directoryService";
import { AuthShell } from "./AuthShell";

export function JoinCompanyPage() {
  const { token = "" } = useParams();
  const { user, ready, login } = useAuth();
  const { directory } = useAppServices();
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [found, setFound] = useState<InviteLookup | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    void directory.lookupInvite(token).then((next) => {
      if (!cancelled) setFound(next);
    });
    return () => {
      cancelled = true;
    };
  }, [directory, token]);

  if (ready && user) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await directory.registerWithInvite({ token, displayName, email, password });
      await login(email, password);
    } catch (e) {
      setError(e instanceof AuthError || e instanceof Error ? e.message : "Could not join this company.");
    } finally {
      setPending(false);
    }
  }

  if (found === null) {
    return (
      <AuthShell title="Invite link not valid">
        <p className="mt-3 text-sm text-stone-700">This company link is invalid or has been revoked. Ask a company admin for a new link or to add you as a user.</p>
        <p className="mt-4 text-sm">
          <Link className="text-teal-800 underline" to="/login">
            Sign in
          </Link>
          {" · "}
          <Link className="text-teal-800 underline" to="/signup">
            Create a company
          </Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={found ? `Join ${found.company.name}` : "Join company"}>
      <p className="mt-2 text-sm text-stone-600">
        {found ? `You will join as ${ROLE_LABELS[found.invite.role].toLowerCase()}.` : "Checking invite…"}
      </p>
      <form className="mt-6 space-y-3" onSubmit={(e) => void onSubmit(e)}>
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
        <button type="submit" className="w-full rounded bg-teal-800 px-3 py-2 text-white disabled:bg-stone-400" disabled={pending || !found}>
          {pending ? "Joining…" : "Create account and join"}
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
