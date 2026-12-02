import { AuthError, ROLE_LABELS, type UserIdentity, type UserRole } from "@/domain/models";
import { LOGIN_LOCK_MS, MAX_LOGIN_ATTEMPTS, PLATFORM_COMPANY_ID, canManageUser, identityFromRecord } from "@/domain/auth";
import { hashPassword, randomSalt, validatePassword, verifyPassword } from "./password";

const USERS_KEY = "cyberguard.users";
const COMPANIES_KEY = "cyberguard.companies";
const INVITES_KEY = "cyberguard.invites";
const ATTEMPTS_KEY = "cyberguard.login-attempts";

export interface CompanyRecord {
  companyId: string;
  name: string;
  active: boolean;
  joinToken: string;
  employeeSignupEnabled: boolean;
}

export interface InviteRecord {
  token: string;
  companyId: string;
  role: Extract<UserRole, "company_admin" | "company_employee">;
  createdAt: string;
  revoked: boolean;
}

export interface UserRecord {
  userId: string;
  email: string;
  displayName: string;
  jobTitle: string;
  role: UserRole;
  companyId: string;
  passwordSalt: string;
  passwordHash: string;
  active: boolean;
  createdAt: string;
}

export const DEMO_PASSWORDS = {
  admin: "ChangeMe!Admin1",
  company: "ChangeMe!Company1",
  employee: "ChangeMe!Employee1",
} as const;

export type PublicUser = Omit<UserRecord, "passwordSalt" | "passwordHash">;

export interface DirectorySnapshot {
  companies: CompanyRecord[];
  users: UserRecord[];
  invites: InviteRecord[];
  attempts: Record<string, AttemptState>;
}

export interface DirectoryStore {
  load(): DirectorySnapshot;
  save(snapshot: DirectorySnapshot): void;
}

export interface AttemptState {
  count: number;
  lockedUntil: number;
}

function emptySnapshot(): DirectorySnapshot {
  return { companies: [], users: [], invites: [], attempts: {} };
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof localStorage === "undefined") return fallback;
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

const localStorageDirectoryStore: DirectoryStore = {
  load() {
    return {
      companies: readJson<CompanyRecord[]>(COMPANIES_KEY, []),
      users: readJson<UserRecord[]>(USERS_KEY, []),
      invites: readJson<InviteRecord[]>(INVITES_KEY, []),
      attempts: readJson<Record<string, AttemptState>>(ATTEMPTS_KEY, {}),
    };
  },
  save(snapshot) {
    writeJson(COMPANIES_KEY, snapshot.companies);
    writeJson(USERS_KEY, snapshot.users);
    writeJson(INVITES_KEY, snapshot.invites);
    writeJson(ATTEMPTS_KEY, snapshot.attempts);
  },
};

let directoryStore: DirectoryStore = localStorageDirectoryStore;

export function setDirectoryStore(store: DirectoryStore | null): void {
  directoryStore = store ?? localStorageDirectoryStore;
}

function snapshot(): DirectorySnapshot {
  return directoryStore.load();
}

function persist(next: DirectorySnapshot): void {
  directoryStore.save(next);
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    userId: user.userId,
    email: user.email,
    displayName: user.displayName,
    jobTitle: user.jobTitle,
    role: user.role,
    companyId: user.companyId,
    active: user.active,
    createdAt: user.createdAt,
  };
}

export function listCompanies(): CompanyRecord[] {
  return snapshot().companies;
}

export function listUsers(): UserRecord[] {
  return snapshot().users;
}

export function listInvites(): InviteRecord[] {
  return snapshot().invites;
}

export function getCompany(companyId: string): CompanyRecord | undefined {
  return listCompanies().find((c) => c.companyId === companyId);
}

function uniqueCompanyId(name: string): string {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "company";
  if (base === PLATFORM_COMPANY_ID || listCompanies().some((c) => c.companyId === base)) {
    return `${base}-${randomSalt(3)}`;
  }
  return base;
}

function persistCompany(record: CompanyRecord): CompanyRecord {
  const next = snapshot();
  next.companies = [...next.companies.filter((c) => c.companyId !== record.companyId), record];
  persist(next);
  return record;
}

function persistInvite(record: InviteRecord): void {
  const next = snapshot();
  next.invites = [...next.invites.filter((i) => i.token !== record.token), record];
  persist(next);
}

function defaultEmployeeInvite(company: CompanyRecord): InviteRecord {
  return {
    token: company.joinToken,
    companyId: company.companyId,
    role: "company_employee",
    createdAt: new Date().toISOString(),
    revoked: false,
  };
}

export function findInvite(token: string): { invite: InviteRecord; company: CompanyRecord } | null {
  const trimmed = token.trim();
  if (!trimmed) return null;
  const invite = listInvites().find((i) => i.token === trimmed && !i.revoked);
  if (invite) {
    const company = getCompany(invite.companyId);
    if (!company?.active) return null;
    return { invite, company };
  }
  const company = listCompanies().find((c) => c.joinToken === trimmed && c.active && c.employeeSignupEnabled);
  if (!company) return null;
  return { invite: defaultEmployeeInvite(company), company };
}

function toIdentity(user: UserRecord): UserIdentity {
  const company = getCompany(user.companyId);
  return identityFromRecord({
    userId: user.userId,
    displayName: user.displayName,
    email: user.email,
    jobTitle: user.jobTitle || ROLE_LABELS[user.role],
    role: user.role,
    companyId: user.companyId,
    companyName: company?.name ?? user.companyId,
    source: "local",
  });
}

async function createSeedUser(input: {
  userId: string;
  email: string;
  displayName: string;
  role: UserRole;
  companyId: string;
  password: string;
}): Promise<UserRecord> {
  const passwordSalt = randomSalt();
  return {
    userId: input.userId,
    email: input.email.toLowerCase(),
    displayName: input.displayName,
    jobTitle: ROLE_LABELS[input.role],
    role: input.role,
    companyId: input.companyId,
    passwordSalt,
    passwordHash: await hashPassword(input.password, passwordSalt),
    active: true,
    createdAt: new Date().toISOString(),
  };
}

function migrateCompanyJoinLinks(): void {
  const companies = listCompanies();
  if (!companies.length) return;
  let changed = false;
  const next = companies.map((c) => {
    if (c.companyId === PLATFORM_COMPANY_ID) {
      return { ...c, joinToken: c.joinToken ?? "", employeeSignupEnabled: false };
    }
    if (c.joinToken) {
      if (!listInvites().some((i) => i.token === c.joinToken && !i.revoked)) {
        persistInvite(defaultEmployeeInvite({ ...c, employeeSignupEnabled: true }));
      }
      return { ...c, employeeSignupEnabled: c.employeeSignupEnabled ?? true };
    }
    const updated: CompanyRecord = {
      ...c,
      joinToken: randomSalt(16),
      employeeSignupEnabled: true,
    };
    persistInvite(defaultEmployeeInvite(updated));
    changed = true;
    return updated;
  });
  if (changed) {
    const snap = snapshot();
    snap.companies = next;
    persist(snap);
  }
}

export async function ensureDirectorySeeded(): Promise<void> {
  if (listCompanies().length && listUsers().length) {
    migrateCompanyJoinLinks();
    return;
  }
  const acme: CompanyRecord = {
    companyId: "acme",
    name: "Acme Infrastructure",
    active: true,
    joinToken: randomSalt(16),
    employeeSignupEnabled: true,
  };
  const globex: CompanyRecord = {
    companyId: "globex",
    name: "Globex Operations",
    active: true,
    joinToken: randomSalt(16),
    employeeSignupEnabled: true,
  };
  const companies: CompanyRecord[] = [
    {
      companyId: PLATFORM_COMPANY_ID,
      name: "CyberGuard platform",
      active: true,
      joinToken: "",
      employeeSignupEnabled: false,
    },
    acme,
    globex,
  ];
  persist({
    companies,
    invites: [defaultEmployeeInvite(acme), defaultEmployeeInvite(globex)],
    attempts: {},
    users: [
    await createSeedUser({
      userId: "user-admin",
      email: "admin@cyberguard.local",
      displayName: "Platform Admin",
      role: "admin",
      companyId: PLATFORM_COMPANY_ID,
      password: DEMO_PASSWORDS.admin,
    }),
    await createSeedUser({
      userId: "user-acme-admin",
      email: "admin@acme.example",
      displayName: "Priya Acme",
      role: "company_admin",
      companyId: "acme",
      password: DEMO_PASSWORDS.company,
    }),
    await createSeedUser({
      userId: "user-acme-emp",
      email: "engineer@acme.example",
      displayName: "Ravi Engineer",
      role: "company_employee",
      companyId: "acme",
      password: DEMO_PASSWORDS.employee,
    }),
    await createSeedUser({
      userId: "user-globex-admin",
      email: "admin@globex.example",
      displayName: "Lee Globex",
      role: "company_admin",
      companyId: "globex",
      password: DEMO_PASSWORDS.company,
    }),
    ],
  });
}

function attempts(): Record<string, AttemptState> {
  return snapshot().attempts;
}

function setAttempts(map: Record<string, AttemptState>): void {
  persist({ ...snapshot(), attempts: map });
}

export async function authenticate(email: string, password: string, now = Date.now()): Promise<UserIdentity> {
  await ensureDirectorySeeded();
  const key = email.trim().toLowerCase();
  const map = attempts();
  const state = map[key] ?? { count: 0, lockedUntil: 0 };
  if (state.lockedUntil > now) {
    throw new AuthError("Too many failed sign-ins. Try again in a minute.");
  }
  const user = listUsers().find((u) => u.email === key);
  const ok = user ? await verifyPassword(password, user.passwordSalt, user.passwordHash) : false;
  if (!user || !ok || !user.active) {
    const nextCount = state.count + 1;
    map[key] = {
      count: nextCount,
      lockedUntil: nextCount >= MAX_LOGIN_ATTEMPTS ? now + LOGIN_LOCK_MS : 0,
    };
    setAttempts(map);
    if (!user?.active && user && ok) throw new AuthError("This account is disabled. Ask an admin to restore access.");
    throw new AuthError("Email or password is incorrect.");
  }
  const company = getCompany(user.companyId);
  if (company && !company.active && user.role !== "admin") {
    throw new AuthError("This company is disabled.");
  }
  delete map[key];
  setAttempts(map);
  return toIdentity(user);
}

export async function createUser(
  actor: UserIdentity,
  input: {
    email: string;
    displayName: string;
    password: string;
    role: UserRole;
    companyId: string;
  },
): Promise<UserIdentity> {
  await ensureDirectorySeeded();
  if (!canManageUser(actor, { role: input.role, companyId: input.companyId })) {
    throw new AuthError("You do not have permission to create this user.");
  }
  if (actor.role === "company_admin" && input.companyId !== actor.companyId) {
    throw new AuthError("Company admins can only add users in their own company.");
  }
  if (actor.role !== "admin" && input.role === "admin") {
    throw new AuthError("Only a platform admin can create another platform admin.");
  }
  const companyId = actor.role === "admin" ? input.companyId : actor.companyId;
  return persistNewUser({
    email: input.email,
    displayName: input.displayName,
    password: input.password,
    role: input.role,
    companyId,
  });
}

export function setUserActive(actor: UserIdentity, userId: string, active: boolean): void {
  const users = listUsers();
  const target = users.find((u) => u.userId === userId);
  if (!target) throw new AuthError("User was not found.");
  if (!canManageUser(actor, target)) throw new AuthError("You cannot change this user.");
  if (target.userId === actor.userId && !active) throw new AuthError("You cannot disable your own account.");
  target.active = active;
  persist({ ...snapshot(), users });
}

function makeCompany(name: string): CompanyRecord {
  const trimmed = name.trim();
  if (!trimmed) throw new AuthError("Company name is required.");
  const record: CompanyRecord = {
    companyId: uniqueCompanyId(trimmed),
    name: trimmed,
    active: true,
    joinToken: randomSalt(16),
    employeeSignupEnabled: true,
  };
  persistCompany(record);
  persistInvite(defaultEmployeeInvite(record));
  return record;
}

export function createCompany(actor: UserIdentity, name: string): CompanyRecord {
  if (actor.role !== "admin") throw new AuthError("Only a platform admin can create companies.");
  return makeCompany(name);
}

async function persistNewUser(input: {
  email: string;
  displayName: string;
  password: string;
  role: UserRole;
  companyId: string;
}): Promise<UserIdentity> {
  const passwordError = validatePassword(input.password);
  if (passwordError) throw new AuthError(passwordError);
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@")) throw new AuthError("Enter a valid work email.");
  if (listUsers().some((u) => u.email === email)) throw new AuthError("That email is already registered.");
  if (!input.displayName.trim()) throw new AuthError("Name is required.");
  if (!getCompany(input.companyId)) throw new AuthError("Unknown company.");
  const salt = randomSalt();
  const record: UserRecord = {
    userId: `user-${crypto.randomUUID()}`,
    email,
    displayName: input.displayName.trim(),
    jobTitle: ROLE_LABELS[input.role],
    role: input.role,
    companyId: input.companyId,
    passwordSalt: salt,
    passwordHash: await hashPassword(input.password, salt),
    active: true,
    createdAt: new Date().toISOString(),
  };
  persist({ ...snapshot(), users: [...listUsers(), record] });
  return toIdentity(record);
}

export async function registerCompany(input: {
  companyName: string;
  displayName: string;
  email: string;
  password: string;
}): Promise<{ user: UserIdentity; company: CompanyRecord }> {
  await ensureDirectorySeeded();
  const company = makeCompany(input.companyName);
  const user = await persistNewUser({
    email: input.email,
    displayName: input.displayName,
    password: input.password,
    role: "company_admin",
    companyId: company.companyId,
  });
  return { user, company };
}

export async function registerWithInvite(input: {
  token: string;
  displayName: string;
  email: string;
  password: string;
}): Promise<UserIdentity> {
  await ensureDirectorySeeded();
  const found = findInvite(input.token);
  if (!found) throw new AuthError("This company link is invalid or has been revoked.");
  if (found.invite.role === "company_employee" && !found.company.employeeSignupEnabled) {
    throw new AuthError("This company is not accepting employee sign-ups. Ask an admin to add you.");
  }
  return persistNewUser({
    email: input.email,
    displayName: input.displayName,
    password: input.password,
    role: found.invite.role,
    companyId: found.company.companyId,
  });
}

export function createInvite(
  actor: UserIdentity,
  role: InviteRecord["role"],
  companyId?: string,
): InviteRecord {
  const targetCompanyId = actor.role === "admin" ? (companyId ?? actor.companyId) : actor.companyId;
  if (actor.role !== "admin" && actor.role !== "company_admin") {
    throw new AuthError("You cannot create a company join link.");
  }
  if (actor.role === "company_admin" && targetCompanyId !== actor.companyId) {
    throw new AuthError("Company admins can only share links for their own company.");
  }
  const company = getCompany(targetCompanyId);
  if (!company || targetCompanyId === PLATFORM_COMPANY_ID) throw new AuthError("Choose a company.");
  const invite: InviteRecord = {
    token: randomSalt(16),
    companyId: targetCompanyId,
    role,
    createdAt: new Date().toISOString(),
    revoked: false,
  };
  persistInvite(invite);
  if (role === "company_employee") {
    persistCompany({ ...company, joinToken: invite.token, employeeSignupEnabled: true });
  }
  return invite;
}

export function rotateEmployeeJoinLink(actor: UserIdentity): InviteRecord {
  return createInvite(actor, "company_employee");
}

export function companyJoinPath(token: string): string {
  return `/join/${encodeURIComponent(token)}`;
}

export function joinUrlForToken(token: string, origin = globalThis.location?.origin ?? ""): string {
  return `${origin}${companyJoinPath(token)}`;
}

export function usersVisibleTo(actor: UserIdentity): UserRecord[] {
  const users = listUsers();
  if (actor.role === "admin") return users;
  if (actor.role === "company_admin") return users.filter((u) => u.companyId === actor.companyId);
  return users.filter((u) => u.userId === actor.userId);
}

export function resetDirectory(): void {
  persist(emptySnapshot());
  if (typeof localStorage === "undefined") return;
  localStorage.removeItem(USERS_KEY);
  localStorage.removeItem(COMPANIES_KEY);
  localStorage.removeItem(INVITES_KEY);
  localStorage.removeItem(ATTEMPTS_KEY);
}
