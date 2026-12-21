import type { ScannerFormat } from "./models";

export type DomainColumn =
  | "hostname"
  | "ipAddress"
  | "operatingSystem"
  | "findingId"
  | "title"
  | "product"
  | "severity"
  | "cvss"
  | "exploit"
  | "patchAvailable"
  | "cve"
  | "solution"
  | "reference"
  | "reportedDate"
  | "lastSeen"
  | "status"
  | "fixed"
  | "fixIds"
  | "evidence"
  | "age";

const ALIASES: Record<DomainColumn, string[]> = {
  hostname: [
    "netbios name",
    "asset.hostname",
    "host_info.hostname",
    "asset names",
    "asset name",
    "hostname",
    "host name",
    "dns name",
    "computer name",
    "device name",
    "host",
  ],
  ipAddress: ["asset.ipv4", "host_info.local_ip", "asset ip address", "ip address", "ipv4", "ip"],
  operatingSystem: [
    "operating system",
    "asset.operating_system",
    "host_info.os_version",
    "asset os name",
    "asset os",
    "os name",
    "os",
    "platform",
  ],
  findingId: ["plugin.id", "plugin id", "cve.id", "finding.cve", "cve", "finding id", "cve id", "vulnerability id", "qid"],
  title: ["vulnerability title", "name", "plugin.name", "title", "plugin name", "vulnerability"],
  product: ["product", "product.name"],
  severity: ["risk", "finding.severity", "cve.severity", "severity", "risk factor"],
  cvss: ["cvss v3.0 base score", "plugin.cvss3_base_score", "cve.base_score", "cvss", "cvss score"],
  status: ["finding.state", "status", "state"],
  reportedDate: ["first discovered", "finding.first_found", "first seen", "first found"],
  lastSeen: ["last observed", "finding.last_found", "last seen", "last scan", "last found"],
  fixed: ["finding.last_fixed", "last fixed", "fixed date"],
  exploit: ["exploit available", "plugin.exploit_available", "exploit_status", "exploit"],
  patchAvailable: ["patch available", "vendor fix", "fix available"],
  fixIds: ["remediation_kb", "remediation.ids", "kb", "patch id"],
  solution: ["solution", "remediation.action", "remediation", "recommendation"],
  reference: ["see also", "references", "link", "reference"],
  cve: ["cve ids", "cve", "cves", "cve id", "finding.cve", "cve.id"],
  evidence: ["path", "proof", "plugin output"],
  age: ["days range", "age", "ageing"],
};

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function mapHeaders(headers: string[]): { mapping: Partial<Record<DomainColumn, string>>; unused: string[] } {
  const mapping: Partial<Record<DomainColumn, string>> = {};
  const unused: string[] = [];
  const remaining = new Set(Object.keys(ALIASES) as DomainColumn[]);
  for (const header of headers) {
    const normalized = normalizeHeader(header);
    let matched: DomainColumn | null = null;
    for (const field of remaining) {
      if (ALIASES[field].includes(normalized)) {
        matched = field;
        break;
      }
    }
    if (matched && !mapping[matched]) {
      mapping[matched] = header;
      remaining.delete(matched);
    } else {
      unused.push(header);
    }
  }
  return { mapping, unused };
}

export function detectScannerFormat(headers: string[]): { format: ScannerFormat; score: number } {
  const normalized = headers.map(normalizeHeader);
  const has = (...names: string[]) => names.every((name) => normalized.includes(name));
  if (has("asset.hostname", "plugin.id") || (normalized.includes("asset.hostname") && normalized.includes("plugin.id"))) {
    return { format: "tenable", score: 3 };
  }
  if (normalized.includes("host_info.hostname") && normalized.includes("cve.id")) {
    return { format: "crowdstrike", score: 3 };
  }
  if (normalized.includes("plugin id") && normalized.includes("risk")) {
    return { format: "nessus", score: 3 };
  }
  if (
    normalized.includes("vulnerability title") &&
    (normalized.includes("asset ip address") || normalized.includes("asset names") || normalized.includes("asset name"))
  ) {
    return { format: "rapid7", score: 3 };
  }
  const { mapping } = mapHeaders(headers);
  if ((mapping.hostname || mapping.ipAddress) && (mapping.title || mapping.findingId || mapping.cve)) {
    return { format: "generic", score: 1 };
  }
  return { format: "generic", score: 0 };
}

export function requiredMapped(mapping: Partial<Record<DomainColumn, string>>): string[] {
  const missing: string[] = [];
  if (!mapping.hostname && !mapping.ipAddress) missing.push("hostname or IP");
  if (!mapping.title && !mapping.findingId && !mapping.cve) missing.push("title or finding ID or CVE");
  return missing;
}
