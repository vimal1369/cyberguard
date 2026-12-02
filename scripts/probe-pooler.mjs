import pg from "pg";
import { postgresConfig } from "../server/env.ts";

const cfg = postgresConfig();
const ref = cfg.host.match(/^db\.([^.]+)\.supabase\.co$/i)?.[1];
if (!ref) {
  console.error("Host is not db.<ref>.supabase.co");
  process.exit(1);
}
const regions = [
  "ap-northeast-1",
  "ap-northeast-2",
  "ap-southeast-1",
  "ap-south-1",
  "ap-southeast-2",
  "eu-west-1",
  "us-east-1",
];
for (const region of regions) {
  const client = new pg.Client({
    user: `postgres.${ref}`,
    password: cfg.password,
    host: `aws-0-${region}.pooler.supabase.com`,
    port: 6543,
    database: cfg.database,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 6000,
  });
  try {
    await client.connect();
    await client.query("select 1");
    console.log("connected", region);
    await client.end();
    process.exit(0);
  } catch (error) {
    console.log("fail", region, error instanceof Error ? error.message.split("\n")[0] : error);
    await client.end().catch(() => undefined);
  }
}
console.log("none");
process.exit(1);
