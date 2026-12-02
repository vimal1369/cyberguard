import { AccessError } from "@/domain/models";
import type { Repository } from "./repository";

/** Phase 3 placeholder. Do not use until Dataverse migration is approved. */
export class DataverseRepository implements Partial<Repository> {
  async listFindings(): Promise<never> {
    throw new AccessError("Dataverse persistence is not implemented (Phase 3).");
  }
}
