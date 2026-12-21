import { describe, expect, it } from "vitest";
import { handleApi, type AppDeps } from "./app";
import { configFromEnv } from "./config";
import { MemoryHistoryStore } from "./history";
import type { ServerConfig } from "./config";

function deps(over: Partial<ServerConfig> = {}, fetchImpl?: typeof fetch): AppDeps {
  return {
    config: {
      ...configFromEnv({ CYBERGUARD_ALLOW_LOCAL_AUTH: "1" }),
      tenableAccessKey: "ak",
      tenableSecretKey: "sk",
      crowdStrikeClientId: "cid",
      crowdStrikeClientSecret: "csec",
      nessusUrl: "https://nessus.local",
      nessusAccessKey: "nak",
      nessusSecretKey: "nsk",
      nessusEdition: "professional",
      serviceNowInstance: "example",
      serviceNowUser: "user",
      serviceNowPassword: "pass",
      freshserviceDomain: "example",
      freshserviceApiKey: "fkey",
      servalToken: "stok",
      servalTeamId: "team",
      ...over,
    },
    store: new MemoryHistoryStore(),
    fetchImpl,
  };
}

function request(path: string, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (!headers.has("Authorization")) headers.set("Authorization", "Bearer local");
  headers.set("X-Workbook-Id", "local-workbook");
  return new Request(`http://127.0.0.1/api${path}`, { ...init, headers });
}

describe("integration API", () => {
  it("rejects unsigned requests", async () => {
    const response = await handleApi(new Request("http://127.0.0.1/api/connections"), deps());
    expect(response.status).toBe(401);
  });

  it("explains disabled scanner and ticket connections", async () => {
    const response = await handleApi(
      request("/connections"),
      deps({
        tenableAccessKey: "",
        tenableSecretKey: "",
        crowdStrikeClientId: "",
        crowdStrikeClientSecret: "",
        nessusUrl: "",
        nessusAccessKey: "",
        nessusSecretKey: "",
        serviceNowInstance: "",
        serviceNowUser: "",
        serviceNowPassword: "",
        freshserviceDomain: "",
        freshserviceApiKey: "",
        servalToken: "",
        servalTeamId: "",
      }),
    );
    const body = (await response.json()) as { scanners: Array<{ enabled: boolean; reason: string }>; tickets: Array<{ enabled: boolean }> };
    expect(body.scanners.every((item) => !item.enabled && item.reason)).toBe(true);
    expect(body.tickets.every((item) => !item.enabled)).toBe(true);
  });

  it("does not apply a scanner pull that exceeds the host time limit", async () => {
    const previous = process.env.CYBERGUARD_SYNC_TIMEOUT_MS;
    process.env.CYBERGUARD_SYNC_TIMEOUT_MS = "20";
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/oauth2/token")) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        return Response.json({ access_token: "tok" });
      }
      return Response.json({ resources: [], meta: { pagination: {} } });
    };
    try {
      const response = await handleApi(request("/scanners/sync", { method: "POST", body: JSON.stringify({ scanner: "crowdstrike" }) }), deps({}, fetchImpl));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: expect.stringMatching(/did not finish in time/i) });
    } finally {
      if (previous === undefined) delete process.env.CYBERGUARD_SYNC_TIMEOUT_MS;
      else process.env.CYBERGUARD_SYNC_TIMEOUT_MS = previous;
    }
  });

  it("does not apply a partial CrowdStrike pull", async () => {
    let page = 0;
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/oauth2/token")) return Response.json({ access_token: "tok" });
      page += 1;
      return Response.json({ resources: [{ cve: { id: "CVE-1" } }], meta: { pagination: { after: `page-${page}` } } });
    };
    const response = await handleApi(request("/scanners/sync", { method: "POST", body: JSON.stringify({ scanner: "crowdstrike" }) }), deps({}, fetchImpl));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: expect.stringMatching(/incomplete/i) });
  });

  it("creates one ticket per finding and reuses it on retry", async () => {
    let creates = 0;
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/api/now/table/incident") && (!init?.method || init.method === "GET")) {
        return Response.json({ result: [] });
      }
      if (url.endsWith("/api/now/table/incident") && init?.method === "POST") {
        creates += 1;
        return Response.json({ result: { sys_id: "abc", number: "INC001" } });
      }
      if (url.includes("/api/now/table/incident/abc")) return Response.json({ result: {} });
      return Response.json({ result: [] });
    };
    const shared = deps({}, fetchImpl);
    const payload = {
      method: "POST",
      body: JSON.stringify({
        provider: "servicenow",
        findingKey: "HOST__1",
        title: "Issue",
        team: "Server",
        priority: "High",
        zeroDay: true,
        dueDate: "2026-12-01",
        summary: "Patch",
      }),
    };
    const first = await handleApi(request("/tickets", payload), shared);
    const second = await handleApi(request("/tickets", payload), shared);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(creates).toBe(1);
    expect(((await first.json()) as { displayNumber: string }).displayNumber).toBe("INC001");
  });

  it("creates Freshservice and Serval tickets", async () => {
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("freshservice.com/api/v2/tickets") && init?.method === "POST") {
        return Response.json({ ticket: { id: 44 } });
      }
      if (url.includes("freshservice.com/api/v2/tickets")) return Response.json({ tickets: [] });
      if (url.includes("serval.com/v2/tickets") && init?.method === "POST" && !url.includes("/messages")) {
        return Response.json({ data: { id: "sv1", number: "SV-1" } });
      }
      if (url.includes("/messages")) return Response.json({ ok: true });
      if (url.includes("/notes")) return Response.json({ ok: true });
      return Response.json({ data: [] });
    };
    const shared = deps({}, fetchImpl);
    const fresh = await handleApi(
      request("/tickets", {
        method: "POST",
        body: JSON.stringify({ provider: "freshservice", findingKey: "A__1", title: "A", team: "Server", priority: "Low", summary: "Fix" }),
      }),
      shared,
    );
    const serval = await handleApi(
      request("/tickets", {
        method: "POST",
        body: JSON.stringify({ provider: "serval", findingKey: "B__1", title: "B", team: "Server", priority: "High", zeroDay: true, summary: "Fix" }),
      }),
      shared,
    );
    expect(((await fresh.json()) as { displayNumber: string }).displayNumber).toBe("44");
    expect(((await serval.json()) as { displayNumber: string }).displayNumber).toBe("SV-1");
  });

  it("blocks ticket creation for a non-engineer", async () => {
    const response = await handleApi(
      request("/tickets", {
        method: "POST",
        body: JSON.stringify({ provider: "servicenow", findingKey: "HOST__1", title: "Issue" }),
      }),
      deps({ engineerEmails: ["other@example.com"] }),
    );
    expect(response.status).toBe(403);
  });

  it("records finding history and backfills Excel actions without inventing import totals", async () => {
    const shared = deps();
    await handleApi(
      request("/history", {
        method: "POST",
        body: JSON.stringify({ findingKey: "HOST__1", action: "Marked mitigated", details: "done" }),
      }),
      shared,
    );
    await handleApi(
      request("/history/backfill", {
        method: "POST",
        body: JSON.stringify({
          events: [
            { id: "excel:1", findingKey: "", action: "Imported scan", details: "10 added" },
            { id: "excel:2", findingKey: "HOST__1", action: "Allowed", details: "reason", actorName: "Ada", actorEmail: "ada@example.com" },
          ],
        }),
      }),
      shared,
    );
    const history = await handleApi(request("/history?findingKey=HOST__1"), shared);
    const body = (await history.json()) as { events: Array<{ action: string }> };
    expect(body.events.map((event) => event.action)).toEqual(["Marked mitigated", "Allowed"]);
  });
});
