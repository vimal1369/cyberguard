"use client";

import { RequireAuth } from "@/features/auth/RequireAuth";
import { Layout } from "@/components/Layout";
import { DashboardPage } from "@/features/dashboard/DashboardPage";

export default function HomePage() {
  return (
    <RequireAuth>
      <Layout>
        <DashboardPage />
      </Layout>
    </RequireAuth>
  );
}
