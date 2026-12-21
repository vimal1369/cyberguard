import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import type { HistoryStore } from "./history";
import type { FindingEvent, NoteJob, TicketLink, TicketRequest } from "./types";

export async function createPostgresStore(databaseUrl: string): Promise<HistoryStore> {
  const pg = await import("pg");
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const migration = await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), "../db/migrations/001_history.sql"), "utf8");
  await pool.query(migration);
  return {
    async addEvent(event) {
      await pool.query(
        `INSERT INTO finding_events (id, tenant_id, workbook_id, finding_key, actor_id, actor_name, actor_email, action, details, occurred_at, source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
        [event.id, event.tenantId, event.workbookId, event.findingKey, event.actorId, event.actorName, event.actorEmail, event.action, event.details, event.occurredAt, event.source],
      );
      return event;
    },
    async listEvents(tenantId, workbookId, findingKey) {
      const result = findingKey
        ? await pool.query(`SELECT * FROM finding_events WHERE tenant_id=$1 AND workbook_id=$2 AND finding_key=$3 ORDER BY occurred_at`, [tenantId, workbookId, findingKey])
        : await pool.query(`SELECT * FROM finding_events WHERE tenant_id=$1 AND workbook_id=$2 ORDER BY occurred_at`, [tenantId, workbookId]);
      return result.rows.map(rowEvent);
    },
    async getTicket(tenantId, workbookId, findingKey) {
      const result = await pool.query(`SELECT * FROM ticket_links WHERE tenant_id=$1 AND workbook_id=$2 AND finding_key=$3`, [tenantId, workbookId, findingKey]);
      return result.rows[0] ? rowTicket(result.rows[0]) : undefined;
    },
    async saveTicket(link) {
      await pool.query(
        `INSERT INTO ticket_links (tenant_id, workbook_id, finding_key, provider, remote_id, display_number, url, request_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT (tenant_id, workbook_id, finding_key) DO UPDATE SET provider=EXCLUDED.provider, remote_id=EXCLUDED.remote_id, display_number=EXCLUDED.display_number, url=EXCLUDED.url`,
        [link.tenantId, link.workbookId, link.findingKey, link.provider, link.remoteId, link.displayNumber, link.url, link.requestId],
      );
    },
    async getRequest(requestId) {
      const result = await pool.query(`SELECT * FROM ticket_requests WHERE request_id=$1`, [requestId]);
      return result.rows[0] ? rowRequest(result.rows[0]) : undefined;
    },
    async saveRequest(request) {
      await pool.query(
        `INSERT INTO ticket_requests (request_id, tenant_id, workbook_id, finding_key, provider, state, remote_id, display_number, url, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (request_id) DO UPDATE SET state=EXCLUDED.state, remote_id=EXCLUDED.remote_id, display_number=EXCLUDED.display_number, url=EXCLUDED.url, updated_at=EXCLUDED.updated_at`,
        [request.requestId, request.tenantId, request.workbookId, request.findingKey, request.provider, request.state, request.remoteId, request.displayNumber, request.url, request.updatedAt],
      );
    },
    async claimRequest(request) {
      const inserted = await pool.query(
        `INSERT INTO ticket_requests (request_id, tenant_id, workbook_id, finding_key, provider, state, remote_id, display_number, url, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (request_id) DO NOTHING
         RETURNING *`,
        [request.requestId, request.tenantId, request.workbookId, request.findingKey, request.provider, request.state, request.remoteId, request.displayNumber, request.url, request.updatedAt],
      );
      if (inserted.rows[0]) return { claimed: true };
      const existing = await pool.query(`SELECT * FROM ticket_requests WHERE request_id=$1`, [request.requestId]);
      return { claimed: false, existing: existing.rows[0] ? rowRequest(existing.rows[0]) : undefined };
    },
    async enqueueNote(job) {
      await pool.query(
        `INSERT INTO ticket_note_outbox (id, tenant_id, workbook_id, finding_key, event_id, provider, remote_id, body, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (event_id, remote_id) DO NOTHING`,
        [job.id, job.tenantId, job.workbookId, job.findingKey, job.eventId, job.provider, job.remoteId, job.body, job.status],
      );
      const result = await pool.query(`SELECT * FROM ticket_note_outbox WHERE event_id=$1 AND remote_id=$2`, [job.eventId, job.remoteId]);
      return rowNote(result.rows[0]);
    },
    async listPendingNotes(limit = 50) {
      const result = await pool.query(`SELECT * FROM ticket_note_outbox WHERE status <> 'sent' ORDER BY id LIMIT $1`, [limit]);
      return result.rows.map(rowNote);
    },
    async markNote(id, status) {
      await pool.query(`UPDATE ticket_note_outbox SET status=$2 WHERE id=$1`, [id, status]);
    },
  };
}

function rowEvent(row: Record<string, string>): FindingEvent {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    workbookId: row.workbook_id,
    findingKey: row.finding_key,
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorEmail: row.actor_email,
    action: row.action,
    details: row.details,
    occurredAt: row.occurred_at,
    source: row.source,
  };
}

function rowTicket(row: Record<string, string>): TicketLink {
  return {
    tenantId: row.tenant_id,
    workbookId: row.workbook_id,
    findingKey: row.finding_key,
    provider: row.provider as TicketLink["provider"],
    remoteId: row.remote_id,
    displayNumber: row.display_number,
    url: row.url,
    requestId: row.request_id,
  };
}

function rowRequest(row: Record<string, string>): TicketRequest {
  return {
    requestId: row.request_id,
    tenantId: row.tenant_id,
    workbookId: row.workbook_id,
    findingKey: row.finding_key,
    provider: row.provider as TicketRequest["provider"],
    state: row.state as TicketRequest["state"],
    remoteId: row.remote_id,
    displayNumber: row.display_number,
    url: row.url,
    updatedAt: row.updated_at,
  };
}

function rowNote(row: Record<string, string>): NoteJob {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    workbookId: row.workbook_id,
    findingKey: row.finding_key,
    eventId: row.event_id,
    provider: row.provider as NoteJob["provider"],
    remoteId: row.remote_id,
    body: row.body,
    status: row.status as NoteJob["status"],
  };
}
