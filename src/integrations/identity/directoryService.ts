import type { UserIdentity, UserRole } from "@/domain/models";
import {
  createCompany,
  createInvite,
  createUser,
  ensureDirectorySeeded,
  findInvite,
  listCompanies,
  registerCompany,
  registerWithInvite,
  setUserActive,
  toPublicUser,
  usersVisibleTo,
  type CompanyRecord,
  type InviteRecord,
  type PublicUser,
} from "./directory";
import { resetLocalWorkbook } from "@/integrations/persistence/local-store";

export interface InviteLookup {
  invite: InviteRecord;
  company: CompanyRecord;
}

export interface DirectoryService {
  listCompanies(): Promise<CompanyRecord[]>;
  listVisibleUsers(actor: UserIdentity): Promise<PublicUser[]>;
  createUser(
    actor: UserIdentity,
    input: { email: string; displayName: string; password: string; role: UserRole; companyId: string },
  ): Promise<UserIdentity>;
  setUserActive(actor: UserIdentity, userId: string, active: boolean): Promise<void>;
  createCompany(actor: UserIdentity, name: string): Promise<CompanyRecord>;
  createInvite(actor: UserIdentity, role: InviteRecord["role"], companyId?: string): Promise<InviteRecord>;
  lookupInvite(token: string): Promise<InviteLookup | null>;
  registerCompany(input: {
    companyName: string;
    displayName: string;
    email: string;
    password: string;
  }): Promise<{ user: UserIdentity; company: CompanyRecord }>;
  registerWithInvite(input: { token: string; displayName: string; email: string; password: string }): Promise<UserIdentity>;
  resetCompanyData(companyId: string): Promise<void>;
}

export class LocalDirectoryService implements DirectoryService {
  async listCompanies(): Promise<CompanyRecord[]> {
    await ensureDirectorySeeded();
    return listCompanies();
  }

  async listVisibleUsers(actor: UserIdentity): Promise<PublicUser[]> {
    await ensureDirectorySeeded();
    return usersVisibleTo(actor).map(toPublicUser);
  }

  createUser(
    actor: UserIdentity,
    input: { email: string; displayName: string; password: string; role: UserRole; companyId: string },
  ): Promise<UserIdentity> {
    return createUser(actor, input);
  }

  async setUserActive(actor: UserIdentity, userId: string, active: boolean): Promise<void> {
    setUserActive(actor, userId, active);
  }

  async createCompany(actor: UserIdentity, name: string): Promise<CompanyRecord> {
    return createCompany(actor, name);
  }

  async createInvite(actor: UserIdentity, role: InviteRecord["role"], companyId?: string): Promise<InviteRecord> {
    return createInvite(actor, role, companyId);
  }

  async lookupInvite(token: string): Promise<InviteLookup | null> {
    await ensureDirectorySeeded();
    return findInvite(token);
  }

  registerCompany(input: {
    companyName: string;
    displayName: string;
    email: string;
    password: string;
  }): Promise<{ user: UserIdentity; company: CompanyRecord }> {
    return registerCompany(input);
  }

  registerWithInvite(input: {
    token: string;
    displayName: string;
    email: string;
    password: string;
  }): Promise<UserIdentity> {
    return registerWithInvite(input);
  }

  async resetCompanyData(companyId: string): Promise<void> {
    resetLocalWorkbook(companyId === "platform" ? "acme" : companyId);
  }
}
