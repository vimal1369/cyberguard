import type { UserIdentity } from "@/domain/models";
import { AuthError } from "@/domain/models";
import type { IdentityService } from "./types";
import { SessionAuthService } from "./session";

/**
 * Local session is required. If the Power Apps host exposes a user, login still
 * uses the CyberGuard directory so roles are assigned explicitly.
 */
export class PowerAppsIdentityService implements IdentityService {
  private readonly session: SessionAuthService;
  constructor(session = new SessionAuthService()) {
    this.session = session;
  }

  getCurrentUser(): Promise<UserIdentity | null> {
    return this.session.getCurrentUser();
  }

  login(email: string, password: string, remember?: boolean): Promise<UserIdentity> {
    return this.session.login(email, password, remember);
  }

  logout(): Promise<void> {
    return this.session.logout();
  }

  switchCompany(companyId: string): Promise<UserIdentity> {
    if (!this.session.switchCompany) throw new AuthError("Company switching is not available.");
    return this.session.switchCompany(companyId);
  }
}
