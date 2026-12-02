import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { postgresConfig } from "./env";

const { Pool, Client } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));

export let pool: pg.Pool;

const POOLER_REGIONS = [
  "ap-northeast-1",
  "ap-northeast-2",
  "ap-southeast-1",
  "ap-south-1",
  "ap-southeast-2",
  "eu-west-1",
  "us-east-1",
];

async function canConnect(config: pg.ClientConfig): Promise<boolean> {
  const client = new Client({ ...config, connectionTimeoutMillis: 6000 });
  try {
    await client.connect();
    await client.query("select 1");
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function resolveConnection(): Promise<pg.PoolConfig> {
  const cfg = postgresConfig();
  const base: pg.PoolConfig = {
    user: cfg.user,
    password: cfg.password,
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    ssl: { rejectUnauthorized: false },
    max: process.env.VERCEL ? 1 : 10,
  };
  if (await canConnect(base)) return base;

  const ref = cfg.host.match(/^db\.([^.]+)\.supabase\.co$/i)?.[1];
  if (!ref) {
    throw new Error(
      `Cannot reach ${cfg.host}. This PC has no IPv6 route; use the Supabase session pooler URI (IPv4).`,
    );
  }

  for (const region of POOLER_REGIONS) {
    const pooled: pg.PoolConfig = {
      ...base,
      user: `postgres.${ref}`,
      host: `aws-0-${region}.pooler.supabase.com`,
      port: 6543,
    };
    if (await canConnect(pooled)) {
      console.log(`Using Supabase IPv4 pooler (${region}). VITE_DATABASE_URL was not changed.`);
      return pooled;
    }
  }
  throw new Error("Cannot reach Supabase Postgres over IPv4 pooler.");
}

export async function initDb(): Promise<void> {
  pool = new Pool(await resolveConnection());
  const beside = path.join(here, "pg-schema.sql");
  const fromRoot = path.join(process.cwd(), "server", "pg-schema.sql");
  const sql = readFileSync(existsSync(beside) ? beside : fromRoot, "utf8");
  await pool.query(sql);
}
