export const TICKET_PROVIDERS = ["servicenow", "freshservice", "serval"] as const;
export type TicketProvider = (typeof TICKET_PROVIDERS)[number];

export const SCANNER_SOURCES = ["tenable", "crowdstrike", "nessus"] as const;
export type ScannerSource = (typeof SCANNER_SOURCES)[number];

export interface Actor {
  userId: string;
  displayName: string;
  email: string;
  scanOwner: boolean;
  engineer: boolean;
}

export interface ConnectionStatus {
  id: string;
  label: string;
  enabled: boolean;
  reason: string;
}

export interface FindingEvent {
  id: string;
  tenantId: string;
  workbookId: string;
  findingKey: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  action: string;
  details: string;
  occurredAt: string;
  source: string;
}

export interface TicketLink {
  tenantId: string;
  workbookId: string;
  findingKey: string;
  provider: TicketProvider;
  remoteId: string;
  displayNumber: string;
  url: string;
  requestId: string;
}

export interface TicketRequest {
  requestId: string;
  tenantId: string;
  workbookId: string;
  findingKey: string;
  provider: TicketProvider;
  state: "pending" | "created" | "unknown";
  remoteId: string;
  displayNumber: string;
  url: string;
  updatedAt: string;
}

export interface NoteJob {
  id: string;
  tenantId: string;
  workbookId: string;
  findingKey: string;
  eventId: string;
  provider: TicketProvider;
  remoteId: string;
  body: string;
  status: "pending" | "sent" | "failed";
}

export interface ScanTable {
  sheetName: string;
  headers: string[];
  rows: Record<string, string>[];
}

export interface ScanRun {
  id: string;
  name: string;
  completedAt: string;
}
