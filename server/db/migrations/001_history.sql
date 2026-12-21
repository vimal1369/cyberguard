CREATE TABLE IF NOT EXISTS finding_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workbook_id TEXT NOT NULL,
  finding_key TEXT NOT NULL,
  actor_id TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  occurred_at TEXT NOT NULL,
  source TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS finding_events_lookup
  ON finding_events (tenant_id, workbook_id, finding_key, occurred_at);

CREATE TABLE IF NOT EXISTS ticket_links (
  tenant_id TEXT NOT NULL,
  workbook_id TEXT NOT NULL,
  finding_key TEXT NOT NULL,
  provider TEXT NOT NULL,
  remote_id TEXT NOT NULL,
  display_number TEXT NOT NULL,
  url TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  PRIMARY KEY (tenant_id, workbook_id, finding_key)
);

CREATE TABLE IF NOT EXISTS ticket_requests (
  request_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workbook_id TEXT NOT NULL,
  finding_key TEXT NOT NULL,
  provider TEXT NOT NULL,
  state TEXT NOT NULL,
  remote_id TEXT NOT NULL DEFAULT '',
  display_number TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ticket_note_outbox (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  workbook_id TEXT NOT NULL,
  finding_key TEXT NOT NULL,
  event_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  remote_id TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL,
  UNIQUE (event_id, remote_id)
);
