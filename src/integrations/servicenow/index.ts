import { featureFlags } from "@/app/featureFlags";

export interface TicketingService {
  createOrUpdateTicket(findingKey: string): Promise<string>;
}

export class DisabledTicketingService implements TicketingService {
  async createOrUpdateTicket(): Promise<string> {
    if (!featureFlags.phase2Ticketing) {
      throw new Error("ServiceNow ticketing is Phase 2 and is not enabled.");
    }
    throw new Error("ServiceNow connector is not implemented. DLP exception and approval are required.");
  }
}
