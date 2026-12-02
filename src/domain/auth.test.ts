import { describe, expect, it } from "vitest";
import { can, canManageUser, sessionIsExpired } from "./auth";
import type { UserIdentity } from "./models";

const admin: UserIdentity = {
  userId: "1",
  displayName: "Admin",
  email: "admin@cyberguard.local",
  jobTitle: "Admin",
  source: "local",
  role: "admin",
  companyId: "platform",
  companyName: "Platform",
};

const companyAdmin: UserIdentity = {
  ...admin,
  userId: "2",
  role: "company_admin",
  companyId: "acme",
  companyName: "Acme",
};

const employee: UserIdentity = {
  ...admin,
  userId: "3",
  role: "company_employee",
  companyId: "acme",
  companyName: "Acme",
};

describe("roles", () => {
  it("employees cannot import or manage users", () => {
    expect(can(employee, "importScan")).toBe(false);
    expect(can(employee, "manageCompanyUsers")).toBe(false);
    expect(can(employee, "remediate")).toBe(true);
  });

  it("company admins can import and manage their company only", () => {
    expect(can(companyAdmin, "importScan")).toBe(true);
    expect(canManageUser(companyAdmin, { role: "company_employee", companyId: "acme" })).toBe(true);
    expect(canManageUser(companyAdmin, { role: "company_employee", companyId: "globex" })).toBe(false);
    expect(canManageUser(companyAdmin, { role: "admin", companyId: "platform" })).toBe(false);
  });

  it("platform admins can switch company and manage anyone", () => {
    expect(can(admin, "switchCompany")).toBe(true);
    expect(canManageUser(admin, { role: "company_admin", companyId: "globex" })).toBe(true);
  });

  it("expired sessions are rejected", () => {
    expect(sessionIsExpired(Date.now() - 1, Date.now())).toBe(true);
    expect(sessionIsExpired(Date.now() + 60_000, Date.now())).toBe(false);
  });
});
