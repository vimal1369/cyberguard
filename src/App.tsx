import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppProviders } from "@/app/providers";
import { AuthSessionProvider } from "@/app/AuthContext";
import { Layout } from "@/components/Layout";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { ImportPage } from "@/features/imports/ImportPage";
import { FindingsPage } from "@/features/findings/FindingsPage";
import { FindingDetail } from "@/features/findings/FindingDetail";
import { ActivityPage } from "@/features/activity/ActivityPage";
import { AdminPage } from "@/features/admin/AdminPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { SignupCompanyPage } from "@/features/auth/SignupCompanyPage";
import { JoinCompanyPage } from "@/features/auth/JoinCompanyPage";
import { RequireAuth, RequirePermission } from "@/features/auth/RequireAuth";

export function App() {
  return (
    <AppProviders>
      <BrowserRouter>
        <AuthSessionProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupCompanyPage />} />
            <Route path="/join/:token" element={<JoinCompanyPage />} />
            <Route element={<RequireAuth />}>
              <Route element={<Layout />}>
                <Route path="/" element={<DashboardPage />} />
                <Route element={<RequirePermission permission="importScan" />}>
                  <Route path="/import" element={<ImportPage />} />
                </Route>
                <Route path="/findings" element={<FindingsPage />} />
                <Route path="/findings/:key" element={<FindingDetail />} />
                <Route path="/activity" element={<ActivityPage />} />
                <Route element={<RequirePermission permission="manageCompanyUsers" />}>
                  <Route path="/admin" element={<AdminPage />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </Routes>
        </AuthSessionProvider>
      </BrowserRouter>
    </AppProviders>
  );
}
