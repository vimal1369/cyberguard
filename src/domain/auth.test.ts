import { describe, expect, it } from "vitest";
import { can } from "./auth";
import type { UserIdentity } from "./models";

const engineer: UserIdentity = {
  userId: "3",
  displayName: "Engineer",
  email: "engineer@cyberguard.local",
  jobTitle: "Engineer",
  source: "microsoft365",
  role: "company_employee",
  companyId: "cyberguard",
  companyName: "CyberGuard",
};

describe("roles", () => {
  it("signed-in engineers can remediate and export", () => {
    expect(can(engineer, "remediate")).toBe(true);
    expect(can(engineer, "exportReport")).toBe(true);
  });
});
