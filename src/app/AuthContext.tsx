import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { UserIdentity } from "@/domain/models";
import { useAppServices } from "./services";

interface AuthContextValue {
  user: UserIdentity | null;
  ready: boolean;
  login: () => Promise<UserIdentity>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const { identity } = useAppServices();
  const [user, setUser] = useState<UserIdentity | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void identity.getCurrentUser().then((next) => {
      if (cancelled) return;
      setUser(next);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [identity]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      login: async () => {
        const next = await identity.login();
        setUser(next);
        return next;
      },
      logout: async () => {
        await identity.logout();
        setUser(null);
      },
    }),
    [identity, ready, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("Auth session is not mounted.");
  return ctx;
}
