import type { ServerConfig } from "./config";
import type { Actor } from "./types";

export class AuthFailure extends Error {
  readonly status = 401;
}

export class Forbidden extends Error {
  readonly status = 403;
}

function roleFor(email: string, config: ServerConfig, local: boolean): Pick<Actor, "scanOwner" | "engineer"> {
  const normalized = email.toLowerCase();
  const listedOwner = config.scanOwnerEmails.includes(normalized);
  const listedEngineer = config.engineerEmails.includes(normalized);
  if (local && config.scanOwnerEmails.length === 0 && config.engineerEmails.length === 0) {
    return { scanOwner: true, engineer: true };
  }
  return {
    scanOwner: listedOwner,
    engineer: listedEngineer || (local && config.engineerEmails.length === 0),
  };
}

function decodePayload(token: string): Record<string, unknown> {
  const part = token.split(".")[1];
  if (!part) throw new AuthFailure("Sign in required.");
  const json = Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  return JSON.parse(json) as Record<string, unknown>;
}

export async function actorFromAuthorization(
  authorization: string | null,
  config: ServerConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<Actor> {
  if (!authorization?.startsWith("Bearer ")) throw new AuthFailure("Sign in required.");
  const token = authorization.slice("Bearer ".length).trim();
  if (token === "local") {
    if (!config.allowLocalAuth) throw new AuthFailure("Local sign-in is disabled.");
    const roles = roleFor("engineer@cyberguard.local", config, true);
    return {
      userId: "local-engineer",
      displayName: "Local Engineer",
      email: "engineer@cyberguard.local",
      ...roles,
    };
  }
  if (!config.allowLocalAuth && !config.tenantId) throw new AuthFailure("Sign in required.");
  const payload = decodePayload(token);
  const tenant = String(payload.tid ?? "");
  const audience = String(payload.aud ?? "");
  const expiry = Number(payload.exp ?? 0);
  if (config.tenantId && tenant !== config.tenantId) throw new AuthFailure("Sign in required.");
  if (config.audience && audience !== config.audience && audience !== `api://${config.audience}`) {
    throw new AuthFailure("Sign in required.");
  }
  if (expiry && expiry * 1000 < Date.now()) throw new AuthFailure("Sign in required.");
  if (!config.tenantId && !tenant) throw new AuthFailure("Sign in required.");
  await verifySignature(token, tenant || config.tenantId, fetchImpl);
  const email = String(payload.preferred_username ?? payload.upn ?? payload.email ?? "");
  const roles = roleFor(email, config, false);
  return {
    userId: String(payload.oid ?? payload.sub ?? email),
    displayName: String(payload.name ?? email),
    email,
    ...roles,
  };
}

async function verifySignature(token: string, tenantId: string, fetchImpl: typeof fetch): Promise<void> {
  if (!tenantId) throw new AuthFailure("Sign in required.");
  const [headerPart, payloadPart, signaturePart] = token.split(".");
  if (!headerPart || !payloadPart || !signaturePart) throw new AuthFailure("Sign in required.");
  const header = JSON.parse(Buffer.from(headerPart.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as {
    kid?: string;
  };
  const jwks = await fetchImpl(`https://login.microsoftonline.com/${tenantId}/discovery/v2.0/keys`);
  if (!jwks.ok) throw new AuthFailure("Sign in required.");
  const body = (await jwks.json()) as { keys: Array<{ kid: string; kty: string; n: string; e: string }> };
  const jwk = body.keys.find((key) => key.kid === header.kid);
  if (!jwk) throw new AuthFailure("Sign in required.");
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = Buffer.from(signaturePart.replace(/-/g, "+").replace(/_/g, "/"), "base64");
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    signature,
    new TextEncoder().encode(`${headerPart}.${payloadPart}`),
  );
  if (!valid) throw new AuthFailure("Sign in required.");
}

export async function assertWorkbookAccess(
  graphToken: string | null,
  workbookId: string,
  fetchImpl: typeof fetch = fetch,
  writeRequired = false,
): Promise<void> {
  if (!workbookId || workbookId === "local-workbook") return;
  if (!graphToken) throw new Forbidden("Couldn't load data from CyberGuard data");
  const headers = { Authorization: `Bearer ${graphToken}` };
  if (workbookId.includes(":")) {
    const [driveId, itemId] = workbookId.split(":");
    const response = await fetchImpl(
      `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId ?? "")}/items/${encodeURIComponent(itemId ?? "")}`,
      { headers },
    );
    if (!response.ok) throw new Forbidden("Couldn't load data from CyberGuard data");
    if (writeRequired) {
      const session = await fetchImpl(
        `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId ?? "")}/items/${encodeURIComponent(itemId ?? "")}/workbook/createSession`,
        { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ persistChanges: true }) },
      );
      if (!session.ok) throw new Forbidden("You need edit access to the tracker before creating a ticket.");
      const body = (await session.json()) as { id?: string };
      if (body.id) {
        await fetchImpl(
          `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId ?? "")}/items/${encodeURIComponent(itemId ?? "")}/workbook/closeSession`,
          { method: "POST", headers: { ...headers, "Content-Type": "application/json", "workbook-session-id": body.id } },
        );
      }
    }
    return;
  }
  const me = await fetchImpl("https://graph.microsoft.com/v1.0/me", { headers });
  if (!me.ok) throw new Forbidden("Couldn't load data from CyberGuard data");
}

export function requireScanOwner(actor: Actor): void {
  if (!actor.scanOwner) throw new Forbidden("Only a scan owner can sync scanner findings.");
}

export function requireEngineer(actor: Actor): void {
  if (!actor.engineer) throw new Forbidden("Only an engineer can create a ticket.");
}
