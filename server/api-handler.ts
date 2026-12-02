import { randomBytes } from "node:crypto";
import { AccessError, AuthError, ConflictError, ValidationError, type UserIdentity } from "../src/domain/models";
import { SESSION_TTL_MS } from "../src/domain/auth";
import {
  authenticate,
  createCompany,
  createInvite,
  createUser,
  findInvite,
  getCompany,
  listCompanies,
  registerCompany,
  registerWithInvite,
  setUserActive,
  toPublicUser,
  listUsers,
  usersVisibleTo,
} from "../src/integrations/identity/directory";
import { pool } from "./db";
import { ensureReady } from "./ready";
import {
  appendActivity,
  commitImport,
  listActivity,
  listFindings,
  resetCompanyData,
  updateFinding,
} from "./findings";

const COOKIE = "cg_session";

function json(data: unknown, status = 200, headers = new Headers()): Response {
  headers.set("content-type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { status, headers });
}

function errorResponse(error: unknown): Response {
  if (error instanceof ValidationError || error instanceof AuthError) {
    return json({ error: error.message }, 400);
  }
  if (error instanceof ConflictError) {
    return json({ error: error.message, findingKey: error.findingKey }, 409);
  }
  if (error instanceof AccessError) {
    return json({ error: error.message }, 403);
  }
  return json({ error: error instanceof Error ? error.message : "Server error" }, 500);
}

function readCookie(request: Request, name: string): string | undefined {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

function sessionCookie(token: string, remember: boolean): string {
  const parts = [`${COOKIE}=${encodeURIComponent(token)}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (remember) parts.push(`Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`);
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  return parts.join("; ");
}

async function actorFrom(request: Request): Promise<UserIdentity | null> {
  const token = readCookie(request, COOKIE);
  if (!token) return null;
  const { rows } = await pool.query("select * from sessions where token = $1", [token]);
  const session = rows[0];
  if (!session || Number(session.expires_at) <= Date.now()) {
    await pool.query("delete from sessions where token = $1", [token]);
    return null;
  }
  const record = listUsers().find((row) => row.userId === session.user_id);
  if (!record || !record.active) return null;
  const viewing = getCompany(session.company_id as string) ?? getCompany(record.companyId);
  return {
    userId: record.userId,
    displayName: record.displayName,
    email: record.email,
    jobTitle: record.jobTitle,
    source: "local",
    role: record.role,
    companyId: (session.company_id as string) || record.companyId,
    companyName: viewing?.name ?? record.companyId,
  };
}

async function requireActor(request: Request): Promise<UserIdentity | Response> {
  const actor = await actorFrom(request);
  if (!actor) return json({ error: "Sign in required." }, 401);
  return actor;
}

async function writeSession(body: unknown, user: UserIdentity, remember: boolean): Promise<Response> {
  const token = randomBytes(24).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await pool.query("insert into sessions (token, user_id, company_id, remember, expires_at) values ($1,$2,$3,$4,$5)", [
    token,
    user.userId,
    user.companyId,
    remember,
    expiresAt,
  ]);
  const headers = new Headers();
  headers.append("set-cookie", sessionCookie(token, remember));
  return json(body, 200, headers);
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (request.method === "GET" || request.method === "HEAD") return {};
  const text = await request.text();
  if (!text) return {};
  return JSON.parse(text) as Record<string, unknown>;
}

export async function handleApi(request: Request): Promise<Response> {
  try {
    await ensureReady();
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    const method = request.method.toUpperCase();
    const body = await readJson(request);
    const route = parts.slice(1).join("/");

    if (method === "GET" && route === "health") {
      return json({ ok: true, database: "supabase-postgres" });
    }

    if (method === "POST" && route === "auth/login") {
      const user = await authenticate(String(body.email ?? ""), String(body.password ?? ""));
      let next = user;
      if (next.role === "admin" && next.companyId === "platform") {
        const acme = getCompany("acme");
        if (acme) next = { ...next, companyId: acme.companyId, companyName: acme.name };
      }
      return writeSession(next, next, Boolean(body.remember));
    }

    if (method === "POST" && route === "auth/logout") {
      const token = readCookie(request, COOKIE);
      if (token) await pool.query("delete from sessions where token = $1", [token]);
      const headers = new Headers();
      headers.append("set-cookie", `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
      return json({ ok: true }, 200, headers);
    }

    if (method === "GET" && route === "auth/me") {
      return json(await actorFrom(request));
    }

    if (method === "POST" && route === "auth/switch-company") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      if (actor.role !== "admin") throw new AuthError("Only a platform admin can switch company.");
      const company = getCompany(String(body.companyId ?? ""));
      if (!company) throw new AuthError("Unknown company.");
      const next = { ...actor, companyId: company.companyId, companyName: company.name };
      const token = readCookie(request, COOKIE);
      await pool.query("update sessions set company_id = $1 where token = $2", [next.companyId, token]);
      return json(next);
    }

    if (method === "GET" && parts[1] === "invites" && parts.length === 3) {
      return json(findInvite(parts[2] ?? ""));
    }

    if (method === "POST" && route === "auth/signup-company") {
      const result = await registerCompany({
        companyName: String(body.companyName ?? ""),
        displayName: String(body.displayName ?? ""),
        email: String(body.email ?? ""),
        password: String(body.password ?? ""),
      });
      return writeSession(result, result.user, false);
    }

    if (method === "POST" && route === "auth/join") {
      const user = await registerWithInvite({
        token: String(body.token ?? ""),
        displayName: String(body.displayName ?? ""),
        email: String(body.email ?? ""),
        password: String(body.password ?? ""),
      });
      return writeSession(user, user, false);
    }

    if (method === "GET" && route === "companies") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      return json(listCompanies());
    }

    if (method === "POST" && route === "companies") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      return json(createCompany(actor, String(body.name ?? "")));
    }

    if (method === "GET" && route === "users") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      return json(usersVisibleTo(actor).map(toPublicUser));
    }

    if (method === "POST" && route === "users") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      const user = await createUser(actor, {
        email: String(body.email ?? ""),
        displayName: String(body.displayName ?? ""),
        password: String(body.password ?? ""),
        role: body.role as "company_admin" | "company_employee",
        companyId: String(body.companyId ?? ""),
      });
      return json(user);
    }

    if (method === "PATCH" && parts[1] === "users" && parts.length === 3) {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      setUserActive(actor, parts[2] ?? "", Boolean(body.active));
      return json({ ok: true });
    }

    if (method === "POST" && route === "invites") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      return json(createInvite(actor, body.role as "company_admin" | "company_employee", body.companyId as string | undefined));
    }

    if (method === "GET" && route === "findings") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      return json(await listFindings(actor.companyId));
    }

    if (method === "POST" && route === "imports/commit") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      return json(await commitImport(actor.companyId, body.preview as never, actor));
    }

    if (method === "PUT" && parts[1] === "findings" && parts.length === 3) {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      return json(await updateFinding(actor.companyId, body.finding as never, String(body.expectedUpdatedOn ?? "")));
    }

    if (method === "GET" && route === "activity") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      return json(await listActivity(actor.companyId));
    }

    if (method === "POST" && route === "activity") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      await appendActivity(actor.companyId, body.activity as never);
      return json({ ok: true });
    }

    if (method === "POST" && route === "workbook/reset") {
      const actor = await requireActor(request);
      if (actor instanceof Response) return actor;
      await resetCompanyData(actor.companyId);
      return json({ ok: true });
    }

    return json({ error: "Not found." }, 404);
  } catch (error) {
    return errorResponse(error);
  }
}
