import { randomUUID } from "node:crypto";
import type { FindingEvent, NoteJob, TicketLink, TicketProvider, TicketRequest } from "./types";

export interface HistoryStore {
  addEvent(event: FindingEvent): Promise<FindingEvent>;
  listEvents(tenantId: string, workbookId: string, findingKey?: string): Promise<FindingEvent[]>;
  getTicket(tenantId: string, workbookId: string, findingKey: string): Promise<TicketLink | undefined>;
  saveTicket(link: TicketLink): Promise<void>;
  getRequest(requestId: string): Promise<TicketRequest | undefined>;
  saveRequest(request: TicketRequest): Promise<void>;
  claimRequest(request: TicketRequest): Promise<{ claimed: boolean; existing?: TicketRequest }>;
  enqueueNote(job: NoteJob): Promise<NoteJob>;
  listPendingNotes(limit?: number): Promise<NoteJob[]>;
  markNote(id: string, status: NoteJob["status"]): Promise<void>;
}

export class MemoryHistoryStore implements HistoryStore {
  readonly events: FindingEvent[] = [];
  readonly tickets: TicketLink[] = [];
  readonly requests: TicketRequest[] = [];
  readonly notes: NoteJob[] = [];

  async addEvent(event: FindingEvent): Promise<FindingEvent> {
    if (this.events.some((row) => row.id === event.id)) return event;
    this.events.push(event);
    return event;
  }

  async listEvents(tenantId: string, workbookId: string, findingKey?: string): Promise<FindingEvent[]> {
    return this.events
      .filter((row) => row.tenantId === tenantId && row.workbookId === workbookId && (!findingKey || row.findingKey === findingKey))
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  }

  async getTicket(tenantId: string, workbookId: string, findingKey: string): Promise<TicketLink | undefined> {
    return this.tickets.find((row) => row.tenantId === tenantId && row.workbookId === workbookId && row.findingKey === findingKey);
  }

  async saveTicket(link: TicketLink): Promise<void> {
    const index = this.tickets.findIndex(
      (row) => row.tenantId === link.tenantId && row.workbookId === link.workbookId && row.findingKey === link.findingKey,
    );
    if (index >= 0) this.tickets[index] = link;
    else this.tickets.push(link);
  }

  async getRequest(requestId: string): Promise<TicketRequest | undefined> {
    return this.requests.find((row) => row.requestId === requestId);
  }

  async saveRequest(request: TicketRequest): Promise<void> {
    const index = this.requests.findIndex((row) => row.requestId === request.requestId);
    if (index >= 0) this.requests[index] = request;
    else this.requests.push(request);
  }

  async claimRequest(request: TicketRequest): Promise<{ claimed: boolean; existing?: TicketRequest }> {
    const existing = this.requests.find((row) => row.requestId === request.requestId);
    if (existing) return { claimed: false, existing };
    this.requests.push(request);
    return { claimed: true };
  }

  async enqueueNote(job: NoteJob): Promise<NoteJob> {
    const existing = this.notes.find((row) => row.eventId === job.eventId && row.remoteId === job.remoteId);
    if (existing) return existing;
    this.notes.push(job);
    return job;
  }

  async listPendingNotes(limit = 50): Promise<NoteJob[]> {
    return this.notes.filter((row) => row.status !== "sent").slice(0, limit);
  }

  async markNote(id: string, status: NoteJob["status"]): Promise<void> {
    const note = this.notes.find((row) => row.id === id);
    if (note) note.status = status;
  }
}

export function newEvent(input: Omit<FindingEvent, "id"> & { id?: string }): FindingEvent {
  return { ...input, id: input.id || randomUUID() };
}

export function historyNotes(events: FindingEvent[], max = 3000): string[] {
  const lines = events.map(
    (event) => `${event.occurredAt} · ${event.actorName} <${event.actorEmail}> · ${event.action}${event.details ? ` · ${event.details}` : ""}`,
  );
  const chunks: string[] = [];
  let current = "CyberGuard action history";
  for (const line of lines) {
    const next = `${current}\n${line}`;
    if (next.length > max) {
      chunks.push(current);
      current = `CyberGuard action history (continued)\n${line}`;
    } else {
      current = next;
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

export function noteJobId(eventId: string, remoteId: string, part: number): string {
  return `${eventId}:${remoteId}:${part}`;
}

export type { TicketProvider };
