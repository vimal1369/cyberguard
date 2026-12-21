import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to apply the history migration.");
}

const pg = await import("pg");
const pool = new pg.Pool({ connectionString: databaseUrl });
const migration = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "db/migrations/001_history.sql"), "utf8");
await pool.query(migration);
await pool.end();
console.log("Applied server/db/migrations/001_history.sql");
