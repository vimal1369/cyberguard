import { NavLink, Outlet } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { useAuth } from "@/app/AuthContext";

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900">
      <a className="skip-link" href="#vulnerabilities">
        Skip to vulnerabilities
      </a>
      <header className="bg-zinc-950 text-white">
        <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] bg-rose-500 text-white">
                <ShieldCheck aria-hidden className="h-5 w-5" />
              </span>
              <span className="text-lg font-semibold">
                Cyber<span className="text-rose-400">Guard</span>
              </span>
            </div>
            <nav aria-label="Primary" className="flex gap-3 text-sm">
              <NavLink
                to="/"
                end
                className={({ isActive }) => (isActive ? "text-white" : "text-zinc-300 hover:text-white")}
              >
                Vulnerability report
              </NavLink>
              <NavLink
                to="/mitigated"
                className={({ isActive }) => (isActive ? "text-white" : "text-zinc-300 hover:text-white")}
              >
                Mitigated vulnerabilities
              </NavLink>
            </nav>
          </div>
          {user ? (
            <div className="flex items-center gap-3 text-sm">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-zinc-700 text-xs">
                {user.displayName
                  .split(" ")
                  .map((part) => part[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <button type="button" className="text-zinc-300 hover:text-white" onClick={() => void logout()}>
                Sign out
              </button>
            </div>
          ) : null}
        </div>
      </header>
      <main className="mx-auto max-w-[1500px] px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
