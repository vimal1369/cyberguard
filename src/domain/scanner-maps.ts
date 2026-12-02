import type { ScannerFormat } from "./models";
import { collapseHeader } from "./normalize";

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
  | "lastSeen";

const ALIASES: Record<DomainColumn, string[]> = {
  hostname: ["hostname", "host", "assetname", "asset", "dnsname", "device", "computername", "netbiosname"],
  ipAddress: ["ipaddress", "ip", "ipv4address", "hostip"],
  operatingSystem: ["operatingsystem", "osname", "os", "platform", "osversion"],
  findingId: ["findingid", "vulnerabilityid", "pluginid", "plugin", "qid", "checkid", "id"],
  title: ["vulnerabilitytitle", "title", "name", "pluginname", "synopsis", "vulnerabilityname"],
  product: ["product", "application", "software", "affectedsoftware", "app"],
  severity: ["severity", "risk", "riskfactor"],
  cvss: ["cvssscore", "cvss", "cvssv3", "cvssv30basescore", "cvssbasescore", "cvssv3basescore"],
  exploit: ["exploit", "exploits", "exploitavailable", "exploitstatus", "exploitable"],
  patchAvailable: ["patchavailable", "vendorfix", "fixavailable"],
  cve: ["cveids", "cve", "cves", "cveid"],
  solution: ["solution", "remediation", "recommendation", "fix"],
  reference: ["reference", "seealso", "references", "url"],
  reportedDate: ["firstfound", "firstseen", "published", "reported", "pluginpublicationdate"],
  lastSeen: ["lastfound", "lastseen", "lastscan", "lastobserved"],
};

const FORMAT_HINTS: Record<Exclude<ScannerFormat, "generic">, string[]> = {
  rapid7: ["assetname", "vulnerabilitytitle", "vulnerabilityid", "proof"],
  nessus: ["pluginid", "synopsis", "riskfactor", "pluginname"],
  tenable: ["pluginid", "cvssv3basescore", "dnsname"],
  crowdstrike: ["exploitstatus", "vulnerabilityname", "aid"],
  unified: ["findingid", "assignedteam", "findingkey"],
};

export function mapHeaders(headers: string[]): { mapping: Partial<Record<DomainColumn, string>>; unused: string[] } {
  const mapping: Partial<Record<DomainColumn, string>> = {};
  const unused: string[] = [];
  const remaining = new Set(Object.keys(ALIASES) as DomainColumn[]);
  for (const header of headers) {
    const collapsed = collapseHeader(header);
    let matched: DomainColumn | null = null;
    for (const field of remaining) {
      if (ALIASES[field].includes(collapsed)) {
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
  const collapsed = headers.map(collapseHeader);
  let best: { format: ScannerFormat; score: number } = { format: "generic", score: 0 };
  for (const [format, hints] of Object.entries(FORMAT_HINTS) as Array<[ScannerFormat, string[]]>) {
    const score = hints.filter((h) => collapsed.includes(h)).length;
    if (score > best.score) best = { format, score };
  }
  if (best.score === 0) {
    const { mapping } = mapHeaders(headers);
    if (mapping.hostname && mapping.title) return { format: "unified", score: 1 };
    return { format: "generic", score: 0 };
  }
  return best;
}

export function requiredMapped(mapping: Partial<Record<DomainColumn, string>>): string[] {
  const missing: string[] = [];
  if (!mapping.hostname) missing.push("hostname");
  if (!mapping.title && !mapping.findingId && !mapping.cve) missing.push("title or finding ID or CVE");
  return missing;
}
