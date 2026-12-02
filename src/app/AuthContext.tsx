import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { UserIdentity } from "@/domain/models";
import { useAppServices } from "./services";
import { LocalWorkbookRepository } from "@/integrations/persistence/local-store";
import { listCompanies } from "@/integrations/identity/directory";

interface AuthContextValue {
  user: UserIdentity | null;
  ready: boolean;
  login: (email: string, password: string, remember?: boolean) => Promise<UserIdentity>;
  logout: () => Promise<void>;
  switchCompany: (companyId: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const { identity, repository } = useAppServices();
  const [user, setUser] = useState<UserIdentity | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void identity.getCurrentUser().then((next) => {
      if (cancelled) return;
      setUser(next);
      if (next && repository instanceof LocalWorkbookRepository) {
        repository.setCompanyId(next.companyId === "platform" ? "acme" : next.companyId);
      }
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [identity, repository]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      login: async (email, password, remember) => {
        let next = await identity.login(email, password, remember);
        if (next.role === "admin" && next.companyId === "platform" && identity.switchCompany) {
          next = await identity.switchCompany("acme");
        }
        if (repository instanceof LocalWorkbookRepository) {
          repository.setCompanyId(next.companyId === "platform" ? "acme" : next.companyId);
        }
        setUser(next);
        return next;
      },
      logout: async () => {
        await identity.logout();
        setUser(null);
      },
      switchCompany: async (companyId) => {
        if (!identity.switchCompany) return;
        const next = await identity.switchCompany(companyId);
        if (repository instanceof LocalWorkbookRepository) {
          repository.setCompanyId(next.companyId === "platform" ? "acme" : next.companyId);
        }
        setUser(next);
      },
    }),
    [identity, repository, ready, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("Auth session is not mounted.");
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useCompanies() {
  return listCompanies().filter((c) => c.companyId !== "platform");
}
