import { cyberguardConfig, graphConfigured, workbookScopeId } from "@/config/cyberguard.config";
import type { IdentityService } from "@/integrations/identity/types";
import type { ParsedTable } from "@/domain/parse-rows";

export interface ConnectionStatus {
  id: string;
  label: string;
  enabled: boolean;
  reason: string;
}

export interface ConnectionsResponse {
  scanners: ConnectionStatus[];
  tickets: ConnectionStatus[];
  actor: { scanOwner: boolean; engineer: boolean };
}

export interface ScanRun {
  id: string;
  name: string;
  completedAt: string;
}

export interface CreatedTicket {
  provider: string;
  remoteId: string;
  displayNumber: string;
  url: string;
  requestId: string;
  noteStatus: "sent" | "pending";
}

export class IntegrationApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export class IntegrationClient {
  private readonly identity: IdentityService;

  constructor(identity: IdentityService) {
    this.identity = identity;
  }

  async connections(): Promise<ConnectionsResponse> {
    return this.request<ConnectionsResponse>("/connections");
  }

  async nessusRuns(): Promise<ScanRun[]> {
    const body = await this.request<{ runs: ScanRun[] }>("/scanners/nessus/runs");
    return body.runs;
  }

  async syncScanner(scanner: string, scanId?: string): Promise<{ tables: ParsedTable[]; fileName: string }> {
    return this.request("/scanners/sync", { method: "POST", body: JSON.stringify({ scanner, scanId }) });
  }

  async createTicket(input: {
    provider: string;
    findingKey: string;
    title: string;
    team: string;
    priority: string;
    zeroDay: boolean;
    dueDate: string;
    summary: string;
  }): Promise<CreatedTicket> {
    return this.request("/tickets", { method: "POST", body: JSON.stringify(input) });
  }

  async getTicket(findingKey: string): Promise<CreatedTicket | null> {
    const body = await this.request<{ ticket: CreatedTicket | null }>(`/tickets/${encodeURIComponent(findingKey)}`);
    return body.ticket;
  }

  async recordHistory(input: { findingKey: string; action: string; details?: string; occurredAt?: string; id?: string }): Promise<void> {
    await this.request("/history", { method: "POST", body: JSON.stringify(input) });
  }

  async backfillHistory(
    events: Array<{ id: string; findingKey: string; action: string; details: string; occurredAt: string; actorName: string; actorEmail: string }>,
  ): Promise<void> {
    if (!events.length) return;
    await this.request("/history/backfill", { method: "POST", body: JSON.stringify({ events }) });
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!this.identity.getApiToken) throw new IntegrationApiError("The integration API is not available.", 503);
    const token = await this.identity.getApiToken();
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("Content-Type", "application/json");
    headers.set("X-Workbook-Id", workbookScopeId());
    if (graphConfigured() && this.identity.getAccessToken) {
      headers.set("X-Graph-Token", await this.identity.getAccessToken());
    }
    const base = import.meta.env.VITE_API_BASE || cyberguardConfig.apiBaseUrl || "/api";
    let response: Response;
    try {
      response = await fetch(`${base}${path}`, { ...init, headers });
    } catch {
      throw new IntegrationApiError("The integration API is not running.", 503);
    }
    const body = (await response.json().catch(() => ({}))) as { error?: string } & T;
    if (!response.ok) throw new IntegrationApiError(body.error || "The integration request failed.", response.status);
    return body;
  }
}
