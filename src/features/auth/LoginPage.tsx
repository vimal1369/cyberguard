"use client";

import { useState } from "react";
import { useAuth } from "@/app/AuthContext";
import { graphConfigured } from "@/config/cyberguard.config";

export function LoginPage() {
  const { login } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
      <div className="w-full max-w-md rounded-[8px] border border-zinc-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-semibold">
          Cyber<span className="text-rose-400">Guard</span>
        </h1>
        <p className="mt-2 text-sm text-zinc-600">Sign in with your Microsoft 365 work account. No extra passwords.</p>
        {!graphConfigured() ? (
          <p className="mt-2 text-xs text-zinc-500">
            Microsoft 365 is not configured in src/config/cyberguard.config.ts. Local development uses a local engineer
            session and a browser workbook.
          </p>
        ) : null}
        <button
          type="button"
          className="mt-6 w-full rounded-[8px] bg-[oklch(0.42_0.17_25)] px-4 py-2 text-white hover:brightness-110 disabled:opacity-60"
          disabled={pending}
          onClick={() => {
            setPending(true);
            setError(null);
            void login()
              .catch((e: unknown) => setError(e instanceof Error ? e.message : "Sign-in failed."))
              .finally(() => setPending(false));
          }}
        >
          Sign in with Microsoft 365
        </button>
        {error ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
