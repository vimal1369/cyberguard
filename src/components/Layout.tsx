import { NavLink, Outlet } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { featureFlags } from "@/app/featureFlags";
import { useAuth, useCompanies } from "@/app/AuthContext";
import { can } from "@/domain/auth";
import { ROLE_LABELS } from "@/domain/models";
import { useAppServices } from "@/app/services";
import { LocalWorkbookRepository } from "@/integrations/persistence/local-store";
import { SupabaseWorkbookRepository } from "@/integrations/supabase/repository";
import { ApiWorkbookRepository } from "@/integrations/api/repository";

export function Layout() {
  const { user, logout, switchCompany } = useAuth();
  const { repository } = useAppServices();
  const queryClient = useQueryClient();
  const companies = useCompanies();

  const links = [
    { to: "/", label: "Dashboard", show: true },
    { to: "/import", label: "Import scan", show: can(user, "importScan") },
    { to: "/findings", label: "Findings", show: true },
    { to: "/activity", label: "Activity", show: can(user, "viewActivity") },
    { to: "/admin", label: "Admin", show: can(user, "manageCompanyUsers") },
  ].filter((link) => link.show);

  const dataCompany =
    user?.role === "admin" && user.companyId === "platform" ? "acme" : (user?.companyId ?? "acme");

  async function onSwitch(companyId: string) {
    await switchCompany(companyId);
    if (
      repository instanceof LocalWorkbookRepository ||
      repository instanceof SupabaseWorkbookRepository ||
      repository instanceof ApiWorkbookRepository
    ) {
      repository.setCompanyId(companyId);
    }
    await queryClient.invalidateQueries();
  }

  return (
    <div className="min-h-screen bg-[#f4f1ea] text-stone-900">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="border-b border-stone-300 bg-[#1f2a24] text-stone-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-teal-300">Infra Management Practice</p>
            <h1 className="text-xl font-semibold">CyberGuard</h1>
          </div>
          {user ? (
            <div className="text-right text-sm">
              <p>
                <span className="font-medium">{user.displayName}</span>
                <span className="text-stone-400"> · {user.email}</span>
              </p>
              <p className="mt-1 flex flex-wrap items-center justify-end gap-2">
                <span className="rounded bg-teal-800 px-2 py-0.5 text-xs">{ROLE_LABELS[user.role]}</span>
                <span className="text-stone-300">{user.companyName}</span>
                {can(user, "switchCompany") ? (
                  <label>
                    <span className="sr-only">Company</span>
                    <select
                      className="rounded bg-stone-800 p-1 text-xs"
                      value={dataCompany}
                      onChange={(e) => void onSwitch(e.target.value)}
                    >
                      {companies.map((c) => (
                        <option key={c.companyId} value={c.companyId}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <button type="button" className="rounded border border-stone-500 px-2 py-0.5 text-xs" onClick={() => void logout()}>
                  Sign out
                </button>
              </p>
            </div>
          ) : null}
        </div>
        <nav aria-label="Primary" className="mx-auto max-w-6xl px-4 pb-3">
          <ul className="flex flex-wrap gap-2">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  end={link.to === "/"}
                  className={({ isActive }) =>
                    `inline-block rounded px-3 py-1.5 text-sm ${isActive ? "bg-teal-700 text-white" : "text-stone-200 hover:bg-stone-700"}`
                  }
                >
                  {link.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      {featureFlags.phase2Ticketing || featureFlags.phase3Defender ? null : (
        <p className="mx-auto max-w-6xl px-4 pt-3 text-xs text-stone-600">
          Phase 2 (ServiceNow, reminders) and Phase 3 (Defender, Dataverse) are not implemented.
        </p>
      )}
      <main id="main" className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
