import type { ServerConfig } from "./config";
import { fetchWithRetry, probe } from "./http";
import type { ConnectionStatus, ScannerSource, ScanRun, ScanTable } from "./types";

export class IncompletePull extends Error {
  constructor(message = "The scanner pull was incomplete. No changes were applied.") {
    super(message);
  }
}

export function scannerConnections(config: ServerConfig): ConnectionStatus[] {
  const nessusEssentials = config.nessusEdition === "essentials" || config.nessusEdition === "essentials-plus";
  return [
    {
      id: "tenable",
      label: "Tenable VM",
      enabled: Boolean(config.tenableAccessKey && config.tenableSecretKey),
      reason: config.tenableAccessKey && config.tenableSecretKey ? "" : "Tenable API keys are not configured.",
    },
    {
      id: "crowdstrike",
      label: "CrowdStrike Spotlight",
      enabled: Boolean(config.crowdStrikeClientId && config.crowdStrikeClientSecret),
      reason: config.crowdStrikeClientId && config.crowdStrikeClientSecret ? "" : "CrowdStrike API credentials are not configured.",
    },
    {
      id: "nessus",
      label: "Nessus",
      enabled: Boolean(config.nessusUrl && config.nessusAccessKey && config.nessusSecretKey && !nessusEssentials),
      reason: nessusEssentials
        ? "This Nessus edition cannot export completed scan results. Import a file instead."
        : config.nessusUrl && config.nessusAccessKey && config.nessusSecretKey
          ? ""
          : "Nessus URL or API keys are not configured.",
    },
  ];
}

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new IncompletePull();
  return (await response.json()) as T;
}

export async function probeScannerConnections(config: ServerConfig, fetchImpl: typeof fetch = fetch): Promise<ConnectionStatus[]> {
  const base = scannerConnections(config);
  const next: ConnectionStatus[] = [];
  for (const item of base) {
    if (!item.enabled) {
      next.push(item);
      continue;
    }
    if (item.id === "tenable") {
      const result = await probe(fetchImpl, "https://cloud.tenable.com/server/status", {
        headers: { "X-ApiKeys": `accessKey=${config.tenableAccessKey};secretKey=${config.tenableSecretKey}` },
      });
      next.push(result.ok ? item : { ...item, enabled: false, reason: result.reason || "Tenable VM could not be reached." });
      continue;
    }
    if (item.id === "crowdstrike") {
      const result = await probe(fetchImpl, `${config.crowdStrikeBaseUrl}/oauth2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: config.crowdStrikeClientId, client_secret: config.crowdStrikeClientSecret }),
      });
      next.push(result.ok ? item : { ...item, enabled: false, reason: result.reason || "CrowdStrike Spotlight could not be reached." });
      continue;
    }
    const properties = await probe(fetchImpl, `${config.nessusUrl.replace(/\/$/, "")}/server/properties`, { headers: nessusHeaders(config) });
    if (!properties.ok) {
      next.push({ ...item, enabled: false, reason: properties.reason || "The Nessus instance could not be reached." });
      continue;
    }
    try {
      const response = await fetchWithRetry(fetchImpl, `${config.nessusUrl.replace(/\/$/, "")}/server/properties`, { headers: nessusHeaders(config) });
      const body = (await response.json()) as { nessus_type?: string; license?: { type?: string } };
      const edition = `${body.nessus_type ?? ""} ${body.license?.type ?? ""} ${config.nessusEdition}`.toLowerCase();
      if (edition.includes("essential") || edition.includes("home")) {
        next.push({
          ...item,
          enabled: false,
          reason: "This Nessus edition cannot export completed scan results. Import a file instead.",
        });
        continue;
      }
    } catch {
      next.push({ ...item, enabled: false, reason: "Nessus edition could not be confirmed. Import a file instead." });
      continue;
    }
    next.push(item);
  }
  return next;
}

export async function pullScanner(
  source: ScannerSource,
  config: ServerConfig,
  scanId: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<{ tables: ScanTable[]; fileName: string }> {
  const status = scannerConnections(config).find((item) => item.id === source);
  if (!status?.enabled) throw new Error(status?.reason || "Sync is not available.");
  if (source === "tenable") return pullTenable(config, fetchImpl);
  if (source === "crowdstrike") return pullCrowdStrike(config, fetchImpl);
  return pullNessus(config, scanId, fetchImpl);
}

export async function listNessusRuns(config: ServerConfig, fetchImpl: typeof fetch = fetch): Promise<ScanRun[]> {
  const status = scannerConnections(config).find((item) => item.id === "nessus");
  if (!status?.enabled) return [];
  const response = await fetchWithRetry(fetchImpl, `${config.nessusUrl.replace(/\/$/, "")}/scans`, { headers: nessusHeaders(config) });
  const body = await readJson<{ scans?: Array<{ id: number; name: string; status: string; last_modification_date?: number }> }>(response);
  return (body.scans ?? [])
    .filter((scan) => scan.status === "completed")
    .map((scan) => ({
      id: String(scan.id),
      name: scan.name,
      completedAt: scan.last_modification_date ? new Date(scan.last_modification_date * 1000).toISOString() : "",
    }));
}

async function pullTenable(config: ServerConfig, fetchImpl: typeof fetch): Promise<{ tables: ScanTable[]; fileName: string }> {
  const headers = {
    "X-ApiKeys": `accessKey=${config.tenableAccessKey};secretKey=${config.tenableSecretKey}`,
    "Content-Type": "application/json",
  };
  const created = await readJson<{ export_uuid: string }>(
    await fetchWithRetry(fetchImpl, "https://cloud.tenable.com/vulns/export", {
      method: "POST",
      headers,
      body: JSON.stringify({ num_assets: 500, filters: { state: ["OPEN", "REOPENED", "FIXED"] } }),
    }),
  );
  let chunks: number[] | null = null;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const status = await readJson<{ status: string; chunks_available?: number[] }>(
      await fetchWithRetry(fetchImpl, `https://cloud.tenable.com/vulns/export/${created.export_uuid}/status`, { headers }),
    );
    if (status.status === "FINISHED") {
      chunks = status.chunks_available ?? [];
      break;
    }
    if (status.status === "ERROR" || status.status === "CANCELLED") throw new IncompletePull();
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!chunks) throw new IncompletePull();
  const rows: Record<string, string>[] = [];
  for (const chunk of chunks) {
    const findings = await readJson<Array<Record<string, unknown>>>(
      await fetchWithRetry(fetchImpl, `https://cloud.tenable.com/vulns/export/${created.export_uuid}/chunks/${chunk}`, { headers }),
    );
    for (const finding of findings) rows.push(flattenTenable(finding));
  }
  return { fileName: `Tenable VM sync ${stamp()}`, tables: [table("Tenable VM", rows)] };
}

function flattenTenable(finding: Record<string, unknown>): Record<string, string> {
  const asset = (finding.asset ?? {}) as Record<string, unknown>;
  const plugin = (finding.plugin ?? {}) as Record<string, unknown>;
  return {
    "asset.hostname": text(asset.hostname ?? asset.fqdn),
    "asset.ipv4": text(asset.ipv4),
    "plugin.id": text(plugin.id),
    "plugin.name": text(plugin.name),
    "plugin.cvss3_base_score": text(plugin.cvss3_base_score),
    severity: text(finding.severity),
    "plugin.exploit_available": text(plugin.exploit_available),
    "finding.state": text(finding.state),
    "finding.first_found": text(finding.first_found),
    "finding.last_found": text(finding.last_found),
    "finding.last_fixed": text(finding.last_fixed),
    solution: text(plugin.solution),
    cve: Array.isArray(plugin.cve) ? plugin.cve.map(String).join(", ") : text(plugin.cve),
  };
}

async function pullCrowdStrike(config: ServerConfig, fetchImpl: typeof fetch): Promise<{ tables: ScanTable[]; fileName: string }> {
  const tokenResponse = await readJson<{ access_token: string }>(
    await fetchWithRetry(fetchImpl, `${config.crowdStrikeBaseUrl}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: config.crowdStrikeClientId, client_secret: config.crowdStrikeClientSecret }),
    }),
  );
  const headers = { Authorization: `Bearer ${tokenResponse.access_token}` };
  const rows: Record<string, string>[] = [];
  let after = "";
  for (let page = 0; page < 40; page += 1) {
    const url = new URL(`${config.crowdStrikeBaseUrl}/spotlight/combined/vulnerabilities/v1`);
    url.searchParams.set("limit", "400");
    url.searchParams.set("facet", "host_info,cve,remediation");
    if (after) url.searchParams.set("after", after);
    const body = await readJson<{
      resources?: Array<Record<string, unknown>>;
      meta?: { pagination?: { after?: string } };
    }>(await fetchWithRetry(fetchImpl, url, { headers }));
    for (const item of body.resources ?? []) rows.push(flattenCrowdStrike(item));
    const next = body.meta?.pagination?.after ?? "";
    if (!next || next === after) {
      after = "";
      break;
    }
    after = next;
  }
  if (after) throw new IncompletePull();
  return { fileName: `CrowdStrike Spotlight sync ${stamp()}`, tables: [table("CrowdStrike Spotlight", rows)] };
}

function flattenCrowdStrike(item: Record<string, unknown>): Record<string, string> {
  const host = (item.host_info ?? {}) as Record<string, unknown>;
  const cve = (item.cve ?? {}) as Record<string, unknown>;
  const remediation = (item.remediation ?? {}) as Record<string, unknown>;
  return {
    "host_info.hostname": text(host.hostname),
    "host_info.local_ip": text(host.local_ip),
    "host_info.os_version": text(host.os_version),
    "cve.id": text(cve.id),
    title: text(cve.description ?? cve.id),
    "cve.severity": text(cve.severity),
    "cve.base_score": text(cve.base_score),
    status: text(item.status),
    "remediation.action": text(remediation.action ?? item.remediation),
  };
}

function nessusHeaders(config: ServerConfig): Record<string, string> {
  return { "X-ApiKeys": `accessKey=${config.nessusAccessKey};secretKey=${config.nessusSecretKey}` };
}

async function pullNessus(config: ServerConfig, scanId: string | undefined, fetchImpl: typeof fetch): Promise<{ tables: ScanTable[]; fileName: string }> {
  if (!scanId) throw new Error("Choose a completed Nessus scan.");
  const base = config.nessusUrl.replace(/\/$/, "");
  const headers = nessusHeaders(config);
  const details = await readJson<{
    info?: { name?: string };
    hosts?: Array<{ host_id: number; hostname?: string }>;
    vulnerabilities?: Array<Record<string, unknown>>;
  }>(await fetchWithRetry(fetchImpl, `${base}/scans/${scanId}`, { headers }));
  const rows: Record<string, string>[] = [];
  for (const host of details.hosts ?? []) {
    const hostDetails = await readJson<{
      info?: { host_ip?: string; operating_system?: string };
      vulnerabilities?: Array<{ plugin_id: number; plugin_name: string; severity: number }>;
    }>(await fetchWithRetry(fetchImpl, `${base}/scans/${scanId}/hosts/${host.host_id}`, { headers }));
    for (const vulnerability of hostDetails.vulnerabilities ?? []) {
      const plugin = await readJson<{
        info?: { plugindescription?: { pluginattributes?: { cve?: string; solution?: string; risk_information?: { cvss3_base_score?: string } } } };
      }>(await fetchWithRetry(fetchImpl, `${base}/scans/${scanId}/hosts/${host.host_id}/plugins/${vulnerability.plugin_id}`, { headers }));
      const attributes = plugin.info?.plugindescription?.pluginattributes;
      rows.push({
        Host: host.hostname ?? "",
        "IP Address": hostDetails.info?.host_ip ?? "",
        "Operating System": hostDetails.info?.operating_system ?? "",
        "Plugin ID": String(vulnerability.plugin_id),
        Name: vulnerability.plugin_name,
        Risk: nessusRisk(vulnerability.severity),
        "CVSS v3.0 Base Score": attributes?.risk_information?.cvss3_base_score ?? "",
        CVE: attributes?.cve ?? "",
        Solution: attributes?.solution ?? "",
      });
    }
  }
  if (!rows.length && (details.vulnerabilities ?? []).length) throw new IncompletePull();
  return { fileName: `Nessus sync ${details.info?.name ?? scanId} ${stamp()}`, tables: [table("Nessus", rows)] };
}

function nessusRisk(severity: number): string {
  if (severity >= 4) return "Critical";
  if (severity === 3) return "High";
  if (severity === 2) return "Medium";
  return "Low";
}

function table(name: string, rows: Record<string, string>[]): ScanTable {
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  return { sheetName: name, headers, rows };
}

function text(value: unknown): string {
  return value == null ? "" : String(value);
}

function stamp(): string {
  return new Date().toISOString().slice(0, 10);
}
