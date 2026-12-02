import { beforeEach, describe, expect, it } from "vitest";
import { AuthError } from "@/domain/models";
import { DEMO_PASSWORDS, createUser, ensureDirectorySeeded, resetDirectory } from "./directory";
import { SessionAuthService } from "./session";
import { LocalWorkbookRepository, resetLocalWorkbook } from "@/integrations/persistence/local-store";

describe("login and session", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetDirectory();
    resetLocalWorkbook("acme");
    resetLocalWorkbook("globex");
  });

  it("signs in a company employee and keeps an 8-hour session", async () => {
    const auth = new SessionAuthService();
    const user = await auth.login("engineer@acme.example", DEMO_PASSWORDS.employee);
    expect(user.role).toBe("company_employee");
    expect(user.companyId).toBe("acme");
    const again = await auth.getCurrentUser();
    expect(again?.email).toBe("engineer@acme.example");
  });

  it("rejects a bad password", async () => {
    const auth = new SessionAuthService();
    await expect(auth.login("engineer@acme.example", "wrong-password")).rejects.toBeInstanceOf(AuthError);
    expect(await auth.getCurrentUser()).toBeNull();
  });

  it("logs out and clears the session", async () => {
    const auth = new SessionAuthService();
    await auth.login("admin@acme.example", DEMO_PASSWORDS.company);
    await auth.logout();
    expect(await auth.getCurrentUser()).toBeNull();
  });

  it("isolates tracker rows by company", async () => {
    await ensureDirectorySeeded();
    const acme = new LocalWorkbookRepository(false, "acme");
    const globex = new LocalWorkbookRepository(false, "globex");
    const acmeRows = await acme.listFindings();
    const globexRows = await globex.listFindings();
    expect(acmeRows.findings.length).toBeGreaterThan(0);
    expect(globexRows.findings).toHaveLength(0);
  });

  it("company admin cannot create a platform admin", async () => {
    await ensureDirectorySeeded();
    const auth = new SessionAuthService();
    const actor = await auth.login("admin@acme.example", DEMO_PASSWORDS.company);
    await expect(
      createUser(actor, {
        email: "evil@cyberguard.local",
        displayName: "No",
        password: DEMO_PASSWORDS.admin,
        role: "admin",
        companyId: "platform",
      }),
    ).rejects.toBeInstanceOf(AuthError);
  });
});
