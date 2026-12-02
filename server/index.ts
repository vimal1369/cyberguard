import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cookieParser from "cookie-parser";
import { AccessError, AuthError, ConflictError, ValidationError, type UserIdentity } from "../src/domain/models";
import { SESSION_TTL_MS } from "../src/domain/auth";
import {
  authenticate,
  createCompany,
  createInvite,
  createUser,
  ensureDirectorySeeded,
  findInvite,
  getCompany,
  listCompanies,
  registerCompany,
  registerWithInvite,
  setDirectoryStore,
  setUserActive,
  toPublicUser,
  listUsers,
  usersVisibleTo,
} from "../src/integrations/identity/directory";
import { initDb, pool } from "./db";
import { PostgresDirectoryStore } from "./directory-store";
import {
  appendActivity,
  commitImport,
  listActivity,
  listFindings,
  resetCompanyData,
  updateFinding,
} from "./findings";

const here = path.dirname(fileURLToPath(import.meta.url));
const store = new PostgresDirectoryStore();
const COOKIE = "cg_session";
const PORT = Number(process.env.PORT || 8787);

type Authed = express.Request & { actor?: UserIdentity };

function sendError(res: express.Response, error: unknown): void {
  if (error instanceof ValidationError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof AuthError) {
    res.status(400).json({ error: error.message });
    return;
  }
  if (error instanceof ConflictError) {
    res.status(409).json({ error: error.message, findingKey: error.findingKey });
    return;
  }
  if (error instanceof AccessError) {
    res.status(403).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: error instanceof Error ? error.message : "Server error" });
}

async function actorFrom(req: Authed): Promise<UserIdentity | null> {
  const token = req.cookies?.[COOKIE] as string | undefined;
  if (!token) return null;
  const { rows } = await pool.query("select * from sessions where token = $1", [token]);
  const session = rows[0];
  if (!session || Number(session.expires_at) <= Date.now()) {
    if (token) await pool.query("delete from sessions where token = $1", [token]);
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

async function requireActor(req: Authed, res: express.Response): Promise<UserIdentity | null> {
  const actor = await actorFrom(req);
  if (!actor) {
    res.status(401).json({ error: "Sign in required." });
    return null;
  }
  req.actor = actor;
  return actor;
}

async function writeSession(res: express.Response, user: UserIdentity, remember: boolean): Promise<void> {
  const token = randomBytes(24).toString("hex");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await pool.query("insert into sessions (token, user_id, company_id, remember, expires_at) values ($1,$2,$3,$4,$5)", [
    token,
    user.userId,
    user.companyId,
    remember,
    expiresAt,
  ]);
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: remember ? SESSION_TTL_MS : undefined,
  });
}

const app = express();
app.use(cookieParser());
app.use(express.json({ limit: "50mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, database: "supabase-postgres" });
});

app.post("/api/auth/login", async (req, res) => {
  try {
    const user = await authenticate(String(req.body.email ?? ""), String(req.body.password ?? ""));
    let next = user;
    if (next.role === "admin" && next.companyId === "platform") {
      const acme = getCompany("acme");
      if (acme) next = { ...next, companyId: acme.companyId, companyName: acme.name };
    }
    await store.ready();
    await writeSession(res, next, Boolean(req.body.remember));
    res.json(next);
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/auth/logout", async (req, res) => {
  const token = req.cookies?.[COOKIE] as string | undefined;
  if (token) await pool.query("delete from sessions where token = $1", [token]);
  res.clearCookie(COOKIE, { path: "/" });
  res.json({ ok: true });
});

app.get("/api/auth/me", async (req: Authed, res) => {
  const actor = await actorFrom(req);
  res.json(actor);
});

app.post("/api/auth/switch-company", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    if (actor.role !== "admin") throw new AuthError("Only a platform admin can switch company.");
    const company = getCompany(String(req.body.companyId ?? ""));
    if (!company) throw new AuthError("Unknown company.");
    const next = { ...actor, companyId: company.companyId, companyName: company.name };
    const token = req.cookies?.[COOKIE] as string;
    await pool.query("update sessions set company_id = $1 where token = $2", [next.companyId, token]);
    res.json(next);
  } catch (error) {
    sendError(res, error);
  }
});

app.get("/api/invites/:token", async (req, res) => {
  try {
    await ensureDirectorySeeded();
    await store.ready();
    res.json(findInvite(req.params.token ?? ""));
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/auth/signup-company", async (req, res) => {
  try {
    const result = await registerCompany({
      companyName: String(req.body.companyName ?? ""),
      displayName: String(req.body.displayName ?? ""),
      email: String(req.body.email ?? ""),
      password: String(req.body.password ?? ""),
    });
    await store.ready();
    await writeSession(res, result.user, false);
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/auth/join", async (req, res) => {
  try {
    const user = await registerWithInvite({
      token: String(req.body.token ?? ""),
      displayName: String(req.body.displayName ?? ""),
      email: String(req.body.email ?? ""),
      password: String(req.body.password ?? ""),
    });
    await store.ready();
    await writeSession(res, user, false);
    res.json(user);
  } catch (error) {
    sendError(res, error);
  }
});

app.get("/api/companies", async (req: Authed, res) => {
  try {
    if (!(await requireActor(req, res))) return;
    res.json(listCompanies());
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/companies", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    const company = createCompany(actor, String(req.body.name ?? ""));
    await store.ready();
    res.json(company);
  } catch (error) {
    sendError(res, error);
  }
});

app.get("/api/users", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    res.json(usersVisibleTo(actor).map(toPublicUser));
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/users", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    const user = await createUser(actor, {
      email: String(req.body.email ?? ""),
      displayName: String(req.body.displayName ?? ""),
      password: String(req.body.password ?? ""),
      role: req.body.role,
      companyId: String(req.body.companyId ?? ""),
    });
    await store.ready();
    res.json(user);
  } catch (error) {
    sendError(res, error);
  }
});

app.patch("/api/users/:id", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    const userId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    setUserActive(actor, userId ?? "", Boolean(req.body.active));
    await store.ready();
    res.json({ ok: true });
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/invites", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    const invite = createInvite(actor, req.body.role, req.body.companyId);
    await store.ready();
    res.json(invite);
  } catch (error) {
    sendError(res, error);
  }
});

app.get("/api/findings", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    res.json(await listFindings(actor.companyId));
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/imports/commit", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    res.json(await commitImport(actor.companyId, req.body.preview, actor));
  } catch (error) {
    sendError(res, error);
  }
});

app.put("/api/findings/:key", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    res.json(await updateFinding(actor.companyId, req.body.finding, String(req.body.expectedUpdatedOn ?? "")));
  } catch (error) {
    sendError(res, error);
  }
});

app.get("/api/activity", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    res.json(await listActivity(actor.companyId));
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/activity", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    await appendActivity(actor.companyId, req.body.activity);
    res.json({ ok: true });
  } catch (error) {
    sendError(res, error);
  }
});

app.post("/api/workbook/reset", async (req: Authed, res) => {
  try {
    const actor = await requireActor(req, res);
    if (!actor) return;
    await resetCompanyData(actor.companyId);
    res.json({ ok: true });
  } catch (error) {
    sendError(res, error);
  }
});

const dist = path.resolve(here, "../dist");
app.use(express.static(dist));
app.get(/^(?!\/api).*/, (_req, res, next) => {
  res.sendFile(path.join(dist, "index.html"), (err) => {
    if (err) next();
  });
});

setDirectoryStore(store);
await initDb();
await store.hydrate();
await ensureDirectorySeeded();
await store.ready();

app.listen(PORT, "0.0.0.0", () => {
  console.log(`CyberGuard API on http://127.0.0.1:${PORT}`);
});
