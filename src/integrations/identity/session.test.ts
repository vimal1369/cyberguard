import { beforeEach, describe, expect, it } from "vitest";
import { MicrosoftIdentityService } from "./microsoftIdentity";

describe("Microsoft 365 session", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("signs in locally when Microsoft 365 is not configured", async () => {
    const auth = new MicrosoftIdentityService();
    expect(await auth.getCurrentUser()).toBeNull();
    const user = await auth.login();
    expect(user.email).toBe("engineer@cyberguard.local");
    expect((await auth.getCurrentUser())?.displayName).toBe("Local Engineer");
  });

  it("logs out and clears the session", async () => {
    const auth = new MicrosoftIdentityService();
    await auth.login();
    await auth.logout();
    expect(await auth.getCurrentUser()).toBeNull();
  });
});
