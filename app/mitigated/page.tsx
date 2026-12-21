"use client";

import { RequireAuth } from "@/features/auth/RequireAuth";
import { Layout } from "@/components/Layout";
import { MitigatedPage } from "@/features/dashboard/MitigatedPage";

export default function MitigatedRoute() {
  return (
    <RequireAuth>
      <Layout>
        <MitigatedPage />
      </Layout>
    </RequireAuth>
  );
}
