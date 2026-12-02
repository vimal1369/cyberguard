import { featureFlags } from "@/app/featureFlags";

export async function fetchDefenderFeed(): Promise<never> {
  if (!featureFlags.phase3Defender) {
    throw new Error("Microsoft Defender Vulnerability Management is Phase 3 and is not enabled.");
  }
  throw new Error("Defender feed is not implemented. DLP exception and read-only app permissions are required.");
}
