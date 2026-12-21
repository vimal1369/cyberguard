import type { ServerConfig } from "./config";
import { historyNotes, type HistoryStore } from "./history";
import { fetchWithRetry, probe } from "./http";
import type { Actor, ConnectionStatus, FindingEvent, TicketLink, TicketProvider } from "./types";

export interface TicketDraft {
  findingKey: string;
  title: string;
  team: string;
  priority: string;
  zeroDay: boolean;
  dueDate: string;
  summary: string;
  workbookId: string;
}

export interface CreatedTicket {
  provider: TicketProvider;
  remoteId: string;
  displayNumber: string;
  url: string;
  requestId: string;
  noteStatus: "sent" | "pending";
}

const LABELS: Record<TicketProvider, string> = {
  servicenow: "ServiceNow",
  freshservice: "Freshservice",
  serval: "Serval",
};

export function ticketConnections(config: ServerConfig): ConnectionStatus[] {
  return [
    {
      id: "servicenow",
      label: LABELS.servicenow,
      enabled: Boolean(config.serviceNowInstance && config.serviceNowUser && config.serviceNowPassword),
      reason: config.serviceNowInstance && config.serviceNowUser && config.serviceNowPassword ? "" : "ServiceNow is not configured.",
    },
    {
      id: "freshservice",
      label: LABELS.freshservice,
      enabled: Boolean(config.freshserviceDomain && config.freshserviceApiKey),
      reason: config.freshserviceDomain && config.freshserviceApiKey ? "" : "Freshservice is not configured.",
    },
    {
      id: "serval",
      label: LABELS.serval,
      enabled: Boolean(config.servalToken && config.servalTeamId),
      reason: config.servalToken && config.servalTeamId ? "" : "Serval is not configured.",
    },
  ];
}

export async function probeTicketConnections(config: ServerConfig, fetchImpl: typeof fetch = fetch): Promise<ConnectionStatus[]> {
  const base = ticketConnections(config);
  const next: ConnectionStatus[] = [];
  for (const item of base) {
    if (!item.enabled) {
      next.push(item);
      continue;
    }
    if (item.id === "servicenow") {
      const result = await probe(fetchImpl, `https://${config.serviceNowInstance}.service-now.com/api/now/table/incident?sysparm_limit=1`, {
        headers: snowHeaders(config),
      });
      next.push(result.ok ? item : { ...item, enabled: false, reason: result.reason || "ServiceNow could not be reached." });
      continue;
    }
    if (item.id === "freshservice") {
      const result = await probe(fetchImpl, `https://${config.freshserviceDomain}.freshservice.com/api/v2/tickets?per_page=1`, {
        headers: freshHeaders(config),
      });
      next.push(result.ok ? item : { ...item, enabled: false, reason: result.reason || "Freshservice could not be reached." });
      continue;
    }
    const result = await probe(fetchImpl, "https://public.api.serval.com/v2/tickets?limit=1", { headers: servalHeaders(config) });
    next.push(result.ok ? item : { ...item, enabled: false, reason: result.reason || "Serval could not be reached." });
  }
  return next;
}

export async function createTrackedTicket(input: {
  provider: TicketProvider;
  draft: TicketDraft;
  actor: Actor;
  tenantId: string;
  store: HistoryStore;
  config: ServerConfig;
  fetchImpl?: typeof fetch;
}): Promise<CreatedTicket> {
  const status = ticketConnections(input.config).find((item) => item.id === input.provider);
  if (!status?.enabled) throw new Error(status?.reason || "This ticketing tool is not configured.");
  const existing = await input.store.getTicket(input.tenantId, input.draft.workbookId, input.draft.findingKey);
  if (existing) {
    return { ...existing, noteStatus: "sent" };
  }
  const requestId = `${input.tenantId}:${input.draft.workbookId}:${input.draft.findingKey}`;
  const fetchImpl = input.fetchImpl ?? fetch;
  const pending = {
    requestId,
    tenantId: input.tenantId,
    workbookId: input.draft.workbookId,
    findingKey: input.draft.findingKey,
    provider: input.provider,
    state: "pending" as const,
    remoteId: "",
    displayNumber: "",
    url: "",
    updatedAt: new Date().toISOString(),
  };
  const claim = await input.store.claimRequest(pending);
  const prior = claim.existing ?? (claim.claimed ? undefined : await input.store.getRequest(requestId));
  if (prior?.provider && prior.provider !== input.provider && (prior.remoteId || prior.state === "pending" || prior.state === "unknown")) {
    throw new Error("This finding already has a ticket request for another tool.");
  }
  if (prior?.state === "pending" && !claim.claimed && !prior.remoteId) {
    throw new Error("A ticket request for this finding is already in progress.");
  }
  if (prior?.remoteId) {
    return link(input, prior.remoteId, prior.displayNumber, prior.url, requestId, "sent");
  }
  if (prior?.state === "unknown") {
    const recovered = await findExisting(input.provider, input.draft, input.config, fetchImpl);
    if (!recovered) {
      throw new Error("The previous ticket request did not finish. Retry after the provider result is confirmed.");
    }
    await input.store.saveRequest({ ...pending, provider: input.provider, state: "created", ...recovered, updatedAt: new Date().toISOString() });
    const events = await input.store.listEvents(input.tenantId, input.draft.workbookId, input.draft.findingKey);
    const noteStatus = await deliverNotes(input.provider, recovered.remoteId, historyNotes(events), input.config, fetchImpl);
    return link(input, recovered.remoteId, recovered.displayNumber, recovered.url, requestId, noteStatus);
  }
  let created: { remoteId: string; displayNumber: string; url: string };
  try {
    created = (await findExisting(input.provider, input.draft, input.config, fetchImpl)) ?? (await createRemote(input.provider, input.draft, input.actor, input.config, fetchImpl));
  } catch (error) {
    await input.store.saveRequest({
      ...pending,
      state: "unknown",
      updatedAt: new Date().toISOString(),
    });
    throw error;
  }
  await input.store.saveRequest({
    requestId,
    tenantId: input.tenantId,
    workbookId: input.draft.workbookId,
    findingKey: input.draft.findingKey,
    provider: input.provider,
    state: "created",
    ...created,
    updatedAt: new Date().toISOString(),
  });
  const events = await input.store.listEvents(input.tenantId, input.draft.workbookId, input.draft.findingKey);
  const noteStatus = await deliverNotes(input.provider, created.remoteId, historyNotes(events), input.config, fetchImpl);
  return link(input, created.remoteId, created.displayNumber, created.url, requestId, noteStatus);
}

async function link(
  input: { provider: TicketProvider; draft: TicketDraft; tenantId: string; store: HistoryStore },
  remoteId: string,
  displayNumber: string,
  url: string,
  requestId: string,
  noteStatus: "sent" | "pending",
): Promise<CreatedTicket> {
  const ticket: TicketLink = {
    tenantId: input.tenantId,
    workbookId: input.draft.workbookId,
    findingKey: input.draft.findingKey,
    provider: input.provider,
    remoteId,
    displayNumber,
    url,
    requestId,
  };
  await input.store.saveTicket(ticket);
  return { provider: input.provider, remoteId, displayNumber, url, requestId, noteStatus };
}

export async function queueFindingNote(store: HistoryStore, event: FindingEvent, config: ServerConfig, fetchImpl: typeof fetch = fetch): Promise<"sent" | "pending" | "none"> {
  const ticket = await store.getTicket(event.tenantId, event.workbookId, event.findingKey);
  if (!ticket) return "none";
  const job = await store.enqueueNote({
    id: `${event.id}:${ticket.remoteId}`,
    tenantId: event.tenantId,
    workbookId: event.workbookId,
    findingKey: event.findingKey,
    eventId: event.id,
    provider: ticket.provider,
    remoteId: ticket.remoteId,
    body: historyNotes([event])[0] ?? "",
    status: "pending",
  });
  if (job.status === "sent") return "sent";
  const status = await deliverNotes(ticket.provider, ticket.remoteId, [job.body], config, fetchImpl);
  await store.markNote(job.id, status === "sent" ? "sent" : "pending");
  return status;
}

async function deliverNotes(
  provider: TicketProvider,
  remoteId: string,
  notes: string[],
  config: ServerConfig,
  fetchImpl: typeof fetch,
): Promise<"sent" | "pending"> {
  try {
    for (const note of notes) await addInternalNote(provider, remoteId, note, config, fetchImpl);
    return "sent";
  } catch {
    return "pending";
  }
}

function marker(draft: TicketDraft): string {
  return `CyberGuard finding ${draft.findingKey}`;
}

function priorityValue(draft: TicketDraft): { snow: string; fresh: number; serval: string } {
  const high = draft.zeroDay || draft.priority === "High";
  return { snow: high ? "1" : draft.priority === "Medium" ? "2" : "3", fresh: high ? 3 : draft.priority === "Medium" ? 2 : 1, serval: high ? "high" : "normal" };
}

async function createRemote(provider: TicketProvider, draft: TicketDraft, actor: Actor, config: ServerConfig, fetchImpl: typeof fetch) {
  const subject = `[CyberGuard] ${draft.title} (${draft.findingKey})`;
  const description = `${marker(draft)}\nTeam: ${draft.team}\nDue: ${draft.dueDate}\nRequested by: ${actor.displayName} <${actor.email}>\n\n${draft.summary}`;
  const priority = priorityValue(draft);
  if (provider === "servicenow") {
    const response = await fetchWithRetry(fetchImpl, `https://${config.serviceNowInstance}.service-now.com/api/now/table/incident`, {
      method: "POST",
      headers: snowHeaders(config),
      body: JSON.stringify({ short_description: subject, description, urgency: priority.snow, impact: priority.snow, caller_id: actor.email }),
    });
    const body = await json<{ result: { sys_id: string; number: string } }>(response);
    return { remoteId: body.result.sys_id, displayNumber: body.result.number, url: `https://${config.serviceNowInstance}.service-now.com/nav_to.do?uri=incident.do?sys_id=${body.result.sys_id}` };
  }
  if (provider === "freshservice") {
    const response = await fetchWithRetry(fetchImpl, `https://${config.freshserviceDomain}.freshservice.com/api/v2/tickets`, {
      method: "POST",
      headers: freshHeaders(config),
      body: JSON.stringify({ subject, description, email: actor.email, priority: priority.fresh, status: 2, source: 2 }),
    });
    const body = await json<{ ticket: { id: number } }>(response);
    return { remoteId: String(body.ticket.id), displayNumber: String(body.ticket.id), url: `https://${config.freshserviceDomain}.freshservice.com/helpdesk/tickets/${body.ticket.id}` };
  }
  const response = await fetchWithRetry(fetchImpl, "https://public.api.serval.com/v2/tickets", {
    method: "POST",
    headers: servalHeaders(config),
    body: JSON.stringify({ teamId: config.servalTeamId, name: subject, description, aiActive: false }),
  });
  const body = await json<{ data?: { id?: string; ticketId?: string; number?: string }; id?: string }>(response);
  const remoteId = body.data?.id || body.data?.ticketId || body.id || "";
  return { remoteId, displayNumber: body.data?.number || remoteId, url: `https://app.serval.com/tickets/${remoteId}` };
}

async function findExisting(provider: TicketProvider, draft: TicketDraft, config: ServerConfig, fetchImpl: typeof fetch) {
  const key = draft.findingKey;
  if (provider === "servicenow") {
    const response = await fetchWithRetry(fetchImpl, `https://${config.serviceNowInstance}.service-now.com/api/now/table/incident?sysparm_query=${encodeURIComponent(`short_descriptionLIKE${key}`)}&sysparm_limit=1`, { headers: snowHeaders(config) });
    const body = await json<{ result: Array<{ sys_id: string; number: string }> }>(response);
    const row = body.result[0];
    return row ? { remoteId: row.sys_id, displayNumber: row.number, url: `https://${config.serviceNowInstance}.service-now.com/nav_to.do?uri=incident.do?sys_id=${row.sys_id}` } : null;
  }
  if (provider === "freshservice") {
    const response = await fetchWithRetry(fetchImpl, `https://${config.freshserviceDomain}.freshservice.com/api/v2/tickets?query=${encodeURIComponent(`"${key}"`)}`, { headers: freshHeaders(config) });
    if (!response.ok) return null;
    const body = (await response.json()) as { tickets?: Array<{ id: number }> };
    const row = body.tickets?.[0];
    return row ? { remoteId: String(row.id), displayNumber: String(row.id), url: `https://${config.freshserviceDomain}.freshservice.com/helpdesk/tickets/${row.id}` } : null;
  }
  const response = await fetchWithRetry(fetchImpl, `https://public.api.serval.com/v2/tickets?search=${encodeURIComponent(key)}`, { headers: servalHeaders(config) });
  if (!response.ok) return null;
  const body = (await response.json()) as { data?: Array<{ id?: string; ticketId?: string; number?: string; name?: string }> };
  const row = (body.data ?? []).find((item) => `${item.name ?? ""} ${item.id ?? ""}`.includes(key));
  const remoteId = row?.id || row?.ticketId || "";
  return remoteId ? { remoteId, displayNumber: row?.number || remoteId, url: `https://app.serval.com/tickets/${remoteId}` } : null;
}

async function addInternalNote(provider: TicketProvider, remoteId: string, note: string, config: ServerConfig, fetchImpl: typeof fetch): Promise<void> {
  if (provider === "servicenow") {
    const response = await fetchWithRetry(fetchImpl, `https://${config.serviceNowInstance}.service-now.com/api/now/table/incident/${remoteId}`, {
      method: "PATCH",
      headers: snowHeaders(config),
      body: JSON.stringify({ work_notes: note }),
    });
    await json(response);
    return;
  }
  if (provider === "freshservice") {
    const response = await fetchWithRetry(fetchImpl, `https://${config.freshserviceDomain}.freshservice.com/api/v2/tickets/${remoteId}/notes`, {
      method: "POST",
      headers: freshHeaders(config),
      body: JSON.stringify({ body: note, private: true }),
    });
    await json(response);
    return;
  }
  const response = await fetchWithRetry(fetchImpl, `https://public.api.serval.com/v2/tickets/${remoteId}/messages`, {
    method: "POST",
    headers: servalHeaders(config),
    body: JSON.stringify({ message: note, isInternalNote: true, triggerHelpAgent: false }),
  });
  await json(response);
}

function snowHeaders(config: ServerConfig): Record<string, string> {
  return { Authorization: `Basic ${Buffer.from(`${config.serviceNowUser}:${config.serviceNowPassword}`).toString("base64")}`, "Content-Type": "application/json", Accept: "application/json" };
}

function freshHeaders(config: ServerConfig): Record<string, string> {
  return { Authorization: `Basic ${Buffer.from(`${config.freshserviceApiKey}:X`).toString("base64")}`, "Content-Type": "application/json" };
}

function servalHeaders(config: ServerConfig): Record<string, string> {
  return { Authorization: `Bearer ${config.servalToken}`, "Content-Type": "application/json" };
}

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error("The ticketing service did not accept the request.");
  return (await response.json()) as T;
}
