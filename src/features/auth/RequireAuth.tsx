"use client";

import type { ReactNode } from "react";
import { useAuth } from "@/app/AuthContext";
import { LoginPage } from "./LoginPage";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <p className="p-6">Checking session…</p>;
  if (!user) return <LoginPage />;
  return children;
}
