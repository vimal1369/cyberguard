"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { graphConfigured } from "@/config/cyberguard.config";
import { LocalWorkbookRepository } from "@/integrations/persistence/local-store";
import { ExcelOnlineRepository } from "@/integrations/persistence/excel-online";
import { FetchGraphClient } from "@/integrations/microsoft/graph";
import { MicrosoftIdentityService } from "@/integrations/identity/microsoftIdentity";
import type { Repository } from "@/integrations/persistence/repository";
import type { IdentityService } from "@/integrations/identity/types";
import { IntegrationClient } from "@/integrations/api/client";
import { AppServicesContext } from "./services";

function createServices(): { repository: Repository; identity: IdentityService; api: IntegrationClient } {
  const identity: IdentityService = new MicrosoftIdentityService();
  const repository: Repository = graphConfigured()
    ? new ExcelOnlineRepository(
        new FetchGraphClient(async () => {
          if (!identity.getAccessToken) throw new Error("Microsoft 365 token is unavailable.");
          return identity.getAccessToken();
        }),
      )
    : new LocalWorkbookRepository();
  return { repository, identity, api: new IntegrationClient(identity) };
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [services] = useState(createServices);
  const { repository, identity, api } = services;
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
      }),
  );
  return (
    <AppServicesContext.Provider value={{ repository, identity, api }}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </AppServicesContext.Provider>
  );
}
