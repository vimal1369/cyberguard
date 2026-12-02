import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/app/AuthContext";
import { can, type Permission } from "@/domain/auth";

export function RequireAuth() {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <p className="p-6">Checking session…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function RequirePermission({ permission }: { permission: Permission }) {
  const { user, ready } = useAuth();
  if (!ready) return <p>Checking session…</p>;
  if (!can(user, permission)) {
    return (
      <div role="alert" className="rounded border border-amber-300 bg-amber-50 p-4">
        <h2 className="font-semibold">You do not have access to this page</h2>
        <p className="text-sm">Ask a company admin or platform admin if you need this action.</p>
      </div>
    );
  }
  return <Outlet />;
}
