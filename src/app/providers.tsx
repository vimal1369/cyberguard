import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { LocalWorkbookRepository } from "@/integrations/persistence/local-store";
import { PowerAppsIdentityService } from "@/integrations/identity/powerAppsIdentity";
import type { Repository } from "@/integrations/persistence/repository";
import type { IdentityService } from "@/integrations/identity/types";
import { AppServicesContext } from "./services";

const identity: IdentityService = new PowerAppsIdentityService();
const repository: Repository = new LocalWorkbookRepository();

export function AppProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <AppServicesContext.Provider value={{ repository, identity }}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </AppServicesContext.Provider>
  );
}
