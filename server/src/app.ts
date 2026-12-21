import { actorFromAuthorization, assertWorkbookAccess, AuthFailure, Forbidden, requireEngineer, requireScanOwner } from "./auth";
import { configFromEnv, workbookScope, type ServerConfig } from "./config";
import { MemoryHistoryStore, newEvent, type HistoryStore } from "./history";
import { IncompletePull, listNessusRuns, probeScannerConnections, pullScanner } from "./scanners";
import { applySecrets, loadKeyVaultSecrets } from "./secrets";
import { createTrackedTicket, probeTicketConnections, queueFindingNote } from "./tickets";
import { SCANNER_SOURCES, TICKET_PROVIDERS, type ScannerSource, type TicketProvider } from "./types";

export interface AppDeps {
  config: ServerConfig;
  store: HistoryStore;
  fetchImpl?: typeof fetch;
}

export async function createDefaultDeps(): Promise<AppDeps> {
  const base = configFromEnv(process.env);
  const secrets = await loadKeyVaultSecrets(base);
  const config = applySecrets(base, secrets);
  const store = config.databaseUrl ? await (await import("./postgres")).createPostgresStore(config.databaseUrl) : new MemoryHistoryStore();
  return { config, store };
}

export async function handleApi(request: Request, deps: AppDeps): Promise<Response> {
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api/, "") || "/";
    if (request.method === "OPTIONS") return json({ ok: true });
    if (request.method === "GET" && path === "/health") return json({ ok: true });
    const actor = await actorFromAuthorization(request.headers.get("authorization"), deps.config, deps.fetchImpl ?? fetch);
    const scope = workbookScope(deps.config, request.headers.get("x-workbook-id") ?? undefined);
    if (process.env.NODE_ENV === "production" && !deps.config.allowLocalAuth) {
      if (!deps.config.tenantId) throw new AuthFailure("Sign in required.");
      if (!scope.workbookId || scope.workbookId === "local-workbook") {
        throw new Forbidden("Configure the production workbook before using the integration API.");
      }
    }
    const writeRequired = request.method === "POST" && path === "/tickets";
    await assertWorkbookAccess(request.headers.get("x-graph-token"), scope.workbookId, deps.fetchImpl ?? fetch, writeRequired);

    if (request.method === "GET" && path === "/connections") {
      return json({
        scanners: await probeScannerConnections(deps.config, deps.fetchImpl ?? fetch),
        tickets: await probeTicketConnections(deps.config, deps.fetchImpl ?? fetch),
        actor: { scanOwner: actor.scanOwner, engineer: actor.engineer },
      });
    }
    if (request.method === "GET" && path === "/scanners/nessus/runs") {
      requireScanOwner(actor);
      return json({ runs: await listNessusRuns(deps.config, deps.fetchImpl ?? fetch) });
    }
    if (request.method === "POST" && path === "/scanners/sync") {
      requireScanOwner(actor);
      const body = (await request.json()) as { scanner?: string; scanId?: string };
      if (!SCANNER_SOURCES.includes(body.scanner as ScannerSource)) return json({ error: "Choose Tenable VM, CrowdStrike Spotlight, or Nessus." }, 400);
      const pulled = await withTimeout(
        pullScanner(body.scanner as ScannerSource, deps.config, body.scanId, deps.fetchImpl ?? fetch),
        Number(process.env.CYBERGUARD_SYNC_TIMEOUT_MS ?? 55_000),
      );
      return json(pulled);
    }
    if (request.method === "GET" && path === "/history") {
      const findingKey = url.searchParams.get("findingKey") ?? undefined;
      return json({ events: await deps.store.listEvents(scope.tenantId, scope.workbookId, findingKey) });
    }
    if (request.method === "POST" && path === "/history/backfill") {
      const body = (await request.json()) as {
        events?: Array<{ id?: string; findingKey?: string; action?: string; details?: string; occurredAt?: string; actorName?: string; actorEmail?: string }>;
      };
      const saved = [];
      for (const row of body.events ?? []) {
        if (!row.findingKey || !row.action || row.action === "Imported scan") continue;
        saved.push(
          await deps.store.addEvent(
            newEvent({
              id: row.id,
              tenantId: scope.tenantId,
              workbookId: scope.workbookId,
              findingKey: row.findingKey,
              actorId: row.actorEmail ?? actor.userId,
              actorName: row.actorName ?? actor.displayName,
              actorEmail: row.actorEmail ?? actor.email,
              action: row.action,
              details: row.details ?? "",
              occurredAt: row.occurredAt ?? new Date().toISOString(),
              source: "excel-activity",
            }),
          ),
        );
      }
      return json({ events: saved });
    }
    if (request.method === "POST" && path === "/history") {
      const body = (await request.json()) as { findingKey?: string; action?: string; details?: string; occurredAt?: string; source?: string; id?: string };
      if (!body.findingKey || !body.action) return json({ error: "Finding and action are required." }, 400);
      const event = await deps.store.addEvent(
        newEvent({
          id: body.id,
          tenantId: scope.tenantId,
          workbookId: scope.workbookId,
          findingKey: body.findingKey,
          actorId: actor.userId,
          actorName: actor.displayName,
          actorEmail: actor.email,
          action: body.action,
          details: body.details ?? "",
          occurredAt: body.occurredAt ?? new Date().toISOString(),
          source: body.source ?? "cyberguard",
        }),
      );
      const noteStatus = await queueFindingNote(deps.store, event, deps.config, deps.fetchImpl ?? fetch);
      return json({ event, noteStatus });
    }
    if (request.method === "POST" && path === "/tickets") {
      requireEngineer(actor);
      const body = (await request.json()) as {
        provider?: string;
        findingKey?: string;
        title?: string;
        team?: string;
        priority?: string;
        zeroDay?: boolean;
        dueDate?: string;
        summary?: string;
      };
      if (!TICKET_PROVIDERS.includes(body.provider as TicketProvider) || !body.findingKey || !body.title) {
        return json({ error: "Choose a ticketing tool and an open finding." }, 400);
      }
      const ticket = await createTrackedTicket({
        provider: body.provider as TicketProvider,
        actor,
        tenantId: scope.tenantId,
        store: deps.store,
        config: deps.config,
        fetchImpl: deps.fetchImpl,
        draft: {
          findingKey: body.findingKey,
          title: body.title,
          team: body.team ?? "",
          priority: body.priority ?? "Low",
          zeroDay: Boolean(body.zeroDay),
          dueDate: body.dueDate ?? "",
          summary: body.summary ?? "",
          workbookId: scope.workbookId,
        },
      });
      await deps.store.addEvent(
        newEvent({
          tenantId: scope.tenantId,
          workbookId: scope.workbookId,
          findingKey: body.findingKey,
          actorId: actor.userId,
          actorName: actor.displayName,
          actorEmail: actor.email,
          action: "Created ticket",
          details: `${ticket.provider} ${ticket.displayNumber}`,
          occurredAt: new Date().toISOString(),
          source: "cyberguard",
        }),
      );
      return json(ticket);
    }
    if (request.method === "GET" && path.startsWith("/tickets/")) {
      const findingKey = decodeURIComponent(path.slice("/tickets/".length));
      return json({ ticket: (await deps.store.getTicket(scope.tenantId, scope.workbookId, findingKey)) ?? null });
    }
    if (request.method === "POST" && path === "/tickets/notes/flush") {
      const pending = await deps.store.listPendingNotes();
      for (const job of pending) {
        const events = await deps.store.listEvents(job.tenantId, job.workbookId, job.findingKey);
        const event = events.find((row) => row.id === job.eventId);
        if (event) await queueFindingNote(deps.store, event, deps.config, deps.fetchImpl ?? fetch);
      }
      return json({ flushed: pending.length });
    }
    return json({ error: "Not found" }, 404);
  } catch (error) {
    if (error instanceof AuthFailure || error instanceof Forbidden) return json({ error: error.message }, error.status);
    return json({ error: error instanceof Error ? error.message : "The request failed." }, 400);
  }
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new IncompletePull("The scanner pull did not finish in time. No changes were applied.")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Graph-Token, X-Workbook-Id",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    },
  });
}
