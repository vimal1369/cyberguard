"use client";

import type { ReactNode } from "react";
import { AppProviders } from "@/app/providers";
import { AuthSessionProvider } from "@/app/AuthContext";

export function ClientRoot({ children }: { children: ReactNode }) {
  return (
    <AppProviders>
      <AuthSessionProvider>{children}</AuthSessionProvider>
    </AppProviders>
  );
}
