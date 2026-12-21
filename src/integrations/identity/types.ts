import type { UserIdentity } from "@/domain/models";

export interface IdentityService {
  getCurrentUser(): Promise<UserIdentity | null>;
  login(email?: string, password?: string, remember?: boolean): Promise<UserIdentity>;
  logout(): Promise<void>;
  switchCompany?(companyId: string): Promise<UserIdentity>;
  getAccessToken?(): Promise<string>;
  getApiToken?(): Promise<string>;
}
