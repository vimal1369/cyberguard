import { PublicClientApplication, type AccountInfo } from "@azure/msal-browser";
import { cyberguardConfig, graphConfigured } from "@/config/cyberguard.config";
import { AuthError, type UserIdentity } from "@/domain/models";
import type { IdentityService } from "./types";

const LOCAL_KEY = "cyberguard.local-session";

const LOCAL_USER: UserIdentity = {
  userId: "local-engineer",
  displayName: "Local Engineer",
  email: "engineer@cyberguard.local",
  jobTitle: "Engineer",
  source: "local",
  role: "company_employee",
  companyId: "cyberguard",
  companyName: "CyberGuard",
};

function identityFromAccount(account: AccountInfo, profile?: { displayName?: string; mail?: string; userPrincipalName?: string; jobTitle?: string }): UserIdentity {
  return {
    userId: account.localAccountId,
    displayName: profile?.displayName || account.name || account.username,
    email: profile?.mail || profile?.userPrincipalName || account.username,
    jobTitle: profile?.jobTitle ?? "",
    source: "microsoft365",
    role: "company_employee",
    companyId: "cyberguard",
    companyName: "CyberGuard",
  };
}

export class MicrosoftIdentityService implements IdentityService {
  private client: PublicClientApplication | null = null;

  private async pca(): Promise<PublicClientApplication> {
    if (this.client) return this.client;
    this.client = new PublicClientApplication({
      auth: {
        clientId: cyberguardConfig.clientId,
        authority: `https://login.microsoftonline.com/${cyberguardConfig.tenantId || "organizations"}`,
        redirectUri: cyberguardConfig.redirectUri || window.location.origin,
      },
      cache: { cacheLocation: "sessionStorage" },
    });
    await this.client.initialize();
    await this.client.handleRedirectPromise();
    return this.client;
  }

  async getAccessToken(): Promise<string> {
    if (!graphConfigured()) throw new AuthError("Microsoft 365 is not configured.");
    const client = await this.pca();
    const account = client.getAllAccounts()[0];
    if (!account) throw new AuthError("Sign in required.");
    const result = await client.acquireTokenSilent({
      account,
      scopes: ["User.Read", "Files.ReadWrite.All", "Sites.Read.All"],
    });
    return result.accessToken;
  }

  async getApiToken(): Promise<string> {
    if (!graphConfigured()) {
      if (!localStorage.getItem(LOCAL_KEY)) throw new AuthError("Sign in required.");
      return "local";
    }
    const client = await this.pca();
    const account = client.getAllAccounts()[0];
    if (!account) throw new AuthError("Sign in required.");
    const scopes = cyberguardConfig.apiScope ? [cyberguardConfig.apiScope] : ["User.Read"];
    const result = await client.acquireTokenSilent({ account, scopes });
    return result.accessToken;
  }

  async getCurrentUser(): Promise<UserIdentity | null> {
    if (!graphConfigured()) {
      return localStorage.getItem(LOCAL_KEY) ? LOCAL_USER : null;
    }
    const client = await this.pca();
    const account = client.getAllAccounts()[0];
    if (!account) return null;
    try {
      const token = await this.getAccessToken();
      const response = await fetch("https://graph.microsoft.com/v1.0/me?$select=displayName,mail,userPrincipalName,jobTitle", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return identityFromAccount(account);
      const profile = (await response.json()) as {
        displayName?: string;
        mail?: string;
        userPrincipalName?: string;
        jobTitle?: string;
      };
      return identityFromAccount(account, profile);
    } catch {
      return identityFromAccount(account);
    }
  }

  async login(): Promise<UserIdentity> {
    if (!graphConfigured()) {
      localStorage.setItem(LOCAL_KEY, "1");
      return LOCAL_USER;
    }
    const client = await this.pca();
    await client.loginPopup({
      scopes: ["User.Read", "Files.ReadWrite.All", "Sites.Read.All", ...(cyberguardConfig.apiScope ? [cyberguardConfig.apiScope] : [])],
    });
    const user = await this.getCurrentUser();
    if (!user) throw new AuthError("Sign in required.");
    return user;
  }

  async logout(): Promise<void> {
    localStorage.removeItem(LOCAL_KEY);
    if (!graphConfigured() || !this.client) return;
    const account = this.client.getAllAccounts()[0];
    if (account) await this.client.logoutPopup({ account });
  }
}

export { LOCAL_USER };
