import type { UserIdentity } from "@/domain/models";
import { SessionAuthService } from "./session";
import type { IdentityService } from "./types";

/** @deprecated Use SessionAuthService. Kept so older imports compile. */
export class LocalIdentityService extends SessionAuthService implements IdentityService {
  override async getCurrentUser(): Promise<UserIdentity | null> {
    return super.getCurrentUser();
  }
}

export function saveLocalIdentity(): void {
  /* identity is now session-based */
}
