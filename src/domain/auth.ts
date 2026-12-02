import type { UserIdentity, UserRole } from "./models";

export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCK_MS = 60_000;
export const PLATFORM_COMPANY_ID = "platform";

export type Permission =
  | "importScan"
  | "exportReport"
  | "remediate"
  | "viewActivity"
  | "manageCompanyUsers"
  | "manageCompanies"
  | "managePlatform"
  | "switchCompany"
  | "resetCompanyData";

const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: [
    "importScan",
    "exportReport",
    "remediate",
    "viewActivity",
    "manageCompanyUsers",
    "manageCompanies",
    "managePlatform",
    "switchCompany",
    "resetCompanyData",
  ],
  company_admin: [
    "importScan",
    "exportReport",
    "remediate",
    "viewActivity",
    "manageCompanyUsers",
    "resetCompanyData",
  ],
  company_employee: ["exportReport", "remediate", "viewActivity"],
};

export function can(user: UserIdentity | null | undefined, permission: Permission): boolean {
  if (!user) return false;
  return ROLE_PERMISSIONS[user.role].includes(permission);
}

export function canManageUser(actor: UserIdentity, target: { role: UserRole; companyId: string }): boolean {
  if (!can(actor, "manageCompanyUsers")) return false;
  if (actor.role === "admin") return true;
  if (target.role === "admin") return false;
  return actor.companyId === target.companyId;
}

export function sessionIsExpired(expiresAt: number, now = Date.now()): boolean {
  return now >= expiresAt;
}

export function identityFromRecord(input: {
  userId: string;
  displayName: string;
  email: string;
  jobTitle: string;
  role: UserRole;
  companyId: string;
  companyName: string;
  source?: UserIdentity["source"];
}): UserIdentity {
  return {
    userId: input.userId,
    displayName: input.displayName,
    email: input.email,
    jobTitle: input.jobTitle,
    role: input.role,
    companyId: input.companyId,
    companyName: input.companyName,
    source: input.source ?? "local",
  };
}
