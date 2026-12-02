import type { UserIdentity, UserRole } from "@/domain/models";
import type { CompanyRecord, InviteRecord, PublicUser } from "@/integrations/identity/directory";
import type { DirectoryService, InviteLookup } from "@/integrations/identity/directoryService";
import { api } from "./http";

export class ApiDirectoryService implements DirectoryService {
  listCompanies(): Promise<CompanyRecord[]> {
    return api("/companies");
  }

  listVisibleUsers(actor: UserIdentity): Promise<PublicUser[]> {
    void actor;
    return api("/users");
  }

  createUser(
    actor: UserIdentity,
    input: { email: string; displayName: string; password: string; role: UserRole; companyId: string },
  ): Promise<UserIdentity> {
    void actor;
    return api("/users", { method: "POST", body: JSON.stringify(input) });
  }

  async setUserActive(actor: UserIdentity, userId: string, active: boolean): Promise<void> {
    void actor;
    await api(`/users/${encodeURIComponent(userId)}`, { method: "PATCH", body: JSON.stringify({ active }) });
  }

  createCompany(actor: UserIdentity, name: string): Promise<CompanyRecord> {
    void actor;
    return api("/companies", { method: "POST", body: JSON.stringify({ name }) });
  }

  createInvite(actor: UserIdentity, role: InviteRecord["role"], companyId?: string): Promise<InviteRecord> {
    void actor;
    return api("/invites", { method: "POST", body: JSON.stringify({ role, companyId }) });
  }

  lookupInvite(token: string): Promise<InviteLookup | null> {
    return api(`/invites/${encodeURIComponent(token)}`);
  }

  registerCompany(input: {
    companyName: string;
    displayName: string;
    email: string;
    password: string;
  }): Promise<{ user: UserIdentity; company: CompanyRecord }> {
    return api("/auth/signup-company", { method: "POST", body: JSON.stringify(input) });
  }

  registerWithInvite(input: {
    token: string;
    displayName: string;
    email: string;
    password: string;
  }): Promise<UserIdentity> {
    return api("/auth/join", { method: "POST", body: JSON.stringify(input) });
  }

  async resetCompanyData(companyId: string): Promise<void> {
    void companyId;
    await api("/workbook/reset", { method: "POST" });
  }
}
