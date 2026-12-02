import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

function parseEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(filePath)) return out;
  for (const rawLine of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1);
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

export function loadWorkspaceEnv(): void {
  const envPath = path.resolve(here, "../../.env");
  const parsed = parseEnvFile(envPath);
  for (const [key, value] of Object.entries(parsed)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

export function postgresConfig(): {
  user: string;
  password: string;
  host: string;
  port: number;
  database: string;
} {
  loadWorkspaceEnv();
  const raw = (process.env.VITE_DATABASE_URL ?? "").trim();
  if (!raw) throw new Error("VITE_DATABASE_URL is missing.");
  const withoutScheme = raw.replace(/^postgres(?:ql)?:\/\//i, "");
  const at = withoutScheme.lastIndexOf("@");
  if (at < 0) throw new Error("VITE_DATABASE_URL is not a postgres URI.");
  const creds = withoutScheme.slice(0, at);
  const rest = withoutScheme.slice(at + 1);
  const colon = creds.indexOf(":");
  const slash = rest.indexOf("/");
  const hostPort = slash >= 0 ? rest.slice(0, slash) : rest;
  const database = slash >= 0 ? rest.slice(slash + 1).split("?")[0] : "postgres";
  const [host, portText] = hostPort.split(":");
  return {
    user: colon >= 0 ? creds.slice(0, colon) : creds,
    password: colon >= 0 ? creds.slice(colon + 1) : "",
    host: host ?? "",
    port: Number(portText || "5432"),
    database: database || "postgres",
  };
}
