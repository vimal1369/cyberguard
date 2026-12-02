import { createContext, useContext } from "react";
import type { Repository } from "@/integrations/persistence/repository";
import type { IdentityService } from "@/integrations/identity/types";
import type { DirectoryService } from "@/integrations/identity/directoryService";

export interface AppServices {
  repository: Repository;
  identity: IdentityService;
  directory: DirectoryService;
}

export const AppServicesContext = createContext<AppServices | null>(null);

export function useAppServices(): AppServices {
  const ctx = useContext(AppServicesContext);
  if (!ctx) throw new Error("App services are not mounted.");
  return ctx;
}
