import type { Activity, Finding, FindingListResult } from "../src/domain/models.ts";
import { AccessError, ConflictError, PAGE_SIZE, MAX_PAGES } from "../src/domain/models.ts";
import { importSummary } from "../src/domain/reconciliation.ts";
import { nextTrackerAfterImport } from "../src/domain/import-commit.ts";
import { timestampWithOffset } from "../src/domain/normalize.ts";
import type { ImportPreview, UserIdentity } from "../src/domain/models.ts";
import { seedActivity, seedFindings } from "../src/integrations/persistence/seed.ts";
import { pool } from "./db.ts";

const LIST_LIMIT = PAGE_SIZE * MAX_PAGES;

function paginate<T>(rows: T[]): T[] {
  return rows.slice(0, LIST_LIMIT);
}

function companyId(id: string): string {
  return id === "platform" ? "acme" : id;
}

async function countFindings(id: string): Promise<number> {
  const { rows } = await pool.query(`select count(*)::int as c from findings where company_id = $1`, [id]);
  return Number(rows[0]?.c ?? 0);
}

async function fetchAllFindingsRows(id: string): Promise<Finding[]> {
  const { rows } = await pool.query(`select payload from findings where company_id = $1`, [id]);
  return rows.map((row) => row.payload as Finding);
}

export async function listFindings(cid: string): Promise<FindingListResult> {
  const id = companyId(cid);
  const total = await countFindings(id);
  const { rows } = await pool.query("select payload from findings where company_id = $1 limit $2", [id, LIST_LIMIT]);
  const findings = rows.map((row) => row.payload as Finding);
  if (findings.length === 0 && total === 0 && id === "acme") {
    const seed = seedFindings();
    await replaceFindingsTransactional(id, seed);
    for (const activity of seedActivity()) await appendActivity(id, activity);
    return { findings: paginate(seed), total: seed.length, truncated: false };
  }
  const page = paginate(findings);
  return { findings: page, total, truncated: total > page.length };
}

export async function replaceFindingsTransactional(id: string, findingRows: Finding[]): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await replaceFindingsOnClient(client, id, findingRows);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

async function replaceFindingsOnClient(client: import("pg").PoolClient, id: string, findingRows: Finding[]): Promise<void> {
  await client.query("delete from findings where company_id = $1", [id]);
  for (const row of findingRows) {
    await client.query(
      `insert into findings (company_id, finding_key, updated_on, payload) values ($1,$2,$3,$4)`,
      [id, row.FindingKey, row.UpdatedOn, row],
    );
  }
}

async function fingerprintCommitted(id: string, fingerprint: string): Promise<boolean> {
  const { rows } = await pool.query(
    `select 1 from import_ledger where company_id = $1 and fingerprint = $2 limit 1`,
    [id, fingerprint],
  );
  return rows.length > 0;
}

export async function commitImport(cid: string, preview: ImportPreview, actor: UserIdentity): Promise<Finding[]> {
  const id = companyId(cid);
  const fingerprint = preview.import.fileFingerprint;
  const existing = await fetchAllFindingsRows(id);
  if (await fingerprintCommitted(id, fingerprint)) {
    return paginate(existing);
  }

  const next = nextTrackerAfterImport(existing, preview);
  const activity: Activity = {
    Timestamp: timestampWithOffset(),
    Engineer: actor.displayName,
    EngineerEmail: actor.email,
    Action: "Imported scan",
    FindingKey: "",
    Title: "",
    Team: "",
    Severity: "",
    Devices: String(preview.counts.parsed),
    Details: importSummary(preview),
  };

  const client = await pool.connect();
  try {
    await client.query("begin");
    await replaceFindingsOnClient(client, id, next);
    await client.query(`insert into activity (company_id, timestamp, payload) values ($1,$2,$3)`, [
      id,
      activity.Timestamp,
      activity,
    ]);
    await client.query(`insert into import_ledger (company_id, fingerprint, committed_at) values ($1,$2,$3)`, [
      id,
      fingerprint,
      activity.Timestamp,
    ]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error instanceof AccessError
      ? error
      : new AccessError(error instanceof Error ? error.message : "Import failed. Nothing was written.");
  } finally {
    client.release();
  }

  return next;
}

export async function updateFinding(cid: string, next: Finding, expectedUpdatedOn: string): Promise<Finding> {
  const id = companyId(cid);
  const result = await pool.query(
    `update findings set payload = $1, updated_on = $2
     where company_id = $3 and finding_key = $4 and updated_on = $5`,
    [next, next.UpdatedOn, id, next.FindingKey, expectedUpdatedOn],
  );
  if (!result.rowCount) throw new ConflictError(next.FindingKey);
  return next;
}

export async function appendActivity(cid: string, activity: Activity): Promise<void> {
  try {
    await pool.query(`insert into activity (company_id, timestamp, payload) values ($1,$2,$3)`, [
      companyId(cid),
      activity.Timestamp,
      activity,
    ]);
  } catch {
    throw new AccessError("Activity log write failed. Treat the action as unconfirmed.");
  }
}

export async function listActivity(cid: string): Promise<Activity[]> {
  const { rows } = await pool.query(
    `select payload from activity where company_id = $1 order by timestamp desc limit $2`,
    [companyId(cid), LIST_LIMIT],
  );
  return paginate(rows.map((row) => row.payload as Activity));
}

export async function resetCompanyData(cid: string): Promise<void> {
  const id = companyId(cid);
  await pool.query("delete from findings where company_id = $1", [id]);
  await pool.query("delete from activity where company_id = $1", [id]);
  await pool.query("delete from import_ledger where company_id = $1", [id]);
}