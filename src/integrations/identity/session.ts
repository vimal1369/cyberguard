import { AuthError, type UserIdentity } from "@/domain/models";
import { SESSION_TTL_MS, sessionIsExpired } from "@/domain/auth";
import { authenticate, ensureDirectorySeeded, getCompany } from "./directory";
import type { IdentityService } from "./types";

const SESSION_KEY = "cyberguard.session";

export interface StoredSession {
  user: UserIdentity;
  expiresAt: number;
  remember: boolean;
}

function storage(remember: boolean): Storage {
  return remember ? localStorage : sessionStorage;
}

function readSession(): StoredSession | null {
  const raw = sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredSession;
  } catch {
    return null;
  }
}

function writeSession(session: StoredSession): void {
  clearSession();
  storage(session.remember).setItem(SESSION_KEY, JSON.stringify(session));
}

function clearSession(): void {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
}

export class SessionAuthService implements IdentityService {
  async getCurrentUser(): Promise<UserIdentity | null> {
    await ensureDirectorySeeded();
    const session = readSession();
    if (!session) return null;
    if (sessionIsExpired(session.expiresAt)) {
      clearSession();
      return null;
    }
    const company = getCompany(session.user.companyId);
    return {
      ...session.user,
      companyName: company?.name ?? session.user.companyName,
    };
  }

  async login(email: string, password: string, remember = false): Promise<UserIdentity> {
    const user = await authenticate(email, password);
    writeSession({
      user,
      expiresAt: Date.now() + SESSION_TTL_MS,
      remember,
    });
    return user;
  }

  async logout(): Promise<void> {
    clearSession();
  }

  async switchCompany(companyId: string): Promise<UserIdentity> {
    const current = await this.getCurrentUser();
    if (!current) throw new AuthError("Sign in required.");
    if (current.role !== "admin") throw new AuthError("Only a platform admin can switch company.");
    const company = getCompany(companyId);
    if (!company) throw new AuthError("Unknown company.");
    const next: UserIdentity = { ...current, companyId: company.companyId, companyName: company.name };
    const previous = readSession();
    writeSession({
      user: next,
      expiresAt: previous?.expiresAt ?? Date.now() + SESSION_TTL_MS,
      remember: previous?.remember ?? false,
    });
    return next;
  }
}

export function peekSession(): StoredSession | null {
  const session = readSession();
  if (!session || sessionIsExpired(session.expiresAt)) return null;
  return session;
}
