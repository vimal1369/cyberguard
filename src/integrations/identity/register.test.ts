import { beforeEach, describe, expect, it } from "vitest";
import { AuthError } from "@/domain/models";
import {
  DEMO_PASSWORDS,
  findInvite,
  getCompany,
  listUsers,
  registerCompany,
  registerWithInvite,
  resetDirectory,
} from "./directory";
import { SessionAuthService } from "./session";

describe("company signup and join links", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetDirectory();
  });

  it("registers a company admin and lets an employee join from the share link", async () => {
    const { user, company } = await registerCompany({
      companyName: "Northwind Security",
      displayName: "Pat Founder",
      email: "pat@northwind.example",
      password: "NorthwindAdmin1",
    });
    expect(user.role).toBe("company_admin");
    expect(company.joinToken).toMatch(/^[0-9a-f]+$/);
    expect(findInvite(company.joinToken)?.invite.role).toBe("company_employee");

    const employee = await registerWithInvite({
      token: company.joinToken,
      displayName: "Sam Engineer",
      email: "sam@northwind.example",
      password: "NorthwindUser1",
    });
    expect(employee.role).toBe("company_employee");
    expect(employee.companyId).toBe(company.companyId);
    expect(listUsers().filter((u) => u.companyId === company.companyId)).toHaveLength(2);

    const auth = new SessionAuthService();
    const signedIn = await auth.login("sam@northwind.example", "NorthwindUser1");
    expect(signedIn.companyName).toBe("Northwind Security");
  });

  it("rejects a revoked or unknown join token", async () => {
    await expect(
      registerWithInvite({
        token: "not-a-real-token",
        displayName: "X",
        email: "x@example.com",
        password: DEMO_PASSWORDS.employee,
      }),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it("does not put a join token on the platform company", async () => {
    await registerCompany({
      companyName: "Temp Co",
      displayName: "A",
      email: "a@temp.example",
      password: "TempCompany1",
    });
    expect(getCompany("platform")?.joinToken).toBe("");
  });
});
