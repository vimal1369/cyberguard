import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProviders } from "@/app/providers";
import { AuthSessionProvider } from "@/app/AuthContext";
import { Layout } from "@/components/Layout";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { MitigatedPage } from "@/features/dashboard/MitigatedPage";
import { RequireAuth } from "@/features/auth/RequireAuth";

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <AuthSessionProvider>
          <Routes>
            <Route element={<RequireAuth />}>
              <Route element={<Layout />}>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/mitigated" element={<MitigatedPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </Routes>
        </AuthSessionProvider>
      </BrowserRouter>
    </AppProviders>
  );
}
