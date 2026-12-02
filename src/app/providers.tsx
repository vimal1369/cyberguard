import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { ApiWorkbookRepository } from "@/integrations/api/repository";
import { ApiIdentityService } from "@/integrations/api/identity";
import { ApiDirectoryService } from "@/integrations/api/directory";
import type { DirectoryService } from "@/integrations/identity/directoryService";
import type { Repository } from "@/integrations/persistence/repository";
import type { IdentityService } from "@/integrations/identity/types";
import { AppServicesContext } from "./services";

const identity: IdentityService = new ApiIdentityService();
const repository: Repository = new ApiWorkbookRepository();
const directory: DirectoryService = new ApiDirectoryService();

export function AppProviders({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <AppServicesContext.Provider value={{ repository, identity, directory }}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </AppServicesContext.Provider>
  );
}
