import { AuthError, type UserIdentity } from "@/domain/models";
import type { IdentityService } from "@/integrations/identity/types";
import { api } from "./http";

export class ApiIdentityService implements IdentityService {
  async getCurrentUser(): Promise<UserIdentity | null> {
    return api<UserIdentity | null>("/auth/me");
  }

  async login(email: string, password: string, remember = false): Promise<UserIdentity> {
    try {
      return await api<UserIdentity>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, remember }),
      });
    } catch (error) {
      throw error instanceof AuthError ? error : new AuthError(error instanceof Error ? error.message : "Sign-in failed.");
    }
  }

  async logout(): Promise<void> {
    await api("/auth/logout", { method: "POST" });
  }

  async switchCompany(companyId: string): Promise<UserIdentity> {
    return api<UserIdentity>("/auth/switch-company", {
      method: "POST",
      body: JSON.stringify({ companyId }),
    });
  }
}
