import type { Finding, ImportMode, NormalizedScanRow, Priority, Severity } from "./models";
import { DEVICE_FINDING_LIMIT } from "./models";
import { groupedFindingKey, deviceFindingKey } from "./keys";
import { routeDevice } from "./routing";
import { addCalendarDays, priorityFor, resolveSeverity, slaDaysFor } from "./severity";
import { autoFlagZeroDay, parseVendorFixAvailable } from "./zero-day";
import { buildFixGuidance } from "./product-catalog";
import { classifyRisks, formatRiskTypes } from "./risk";
import { normalizeOs, scanMonthFromDate, timestampWithOffset } from "./normalize";
import { sanitizeReferenceUrl } from "./trusted-links";
import { truncateCell } from "./cells";
import { todayDate } from "./sla";

const SEVERITY_RANK: Record<Severity, number> = { Critical: 4, High: 3, Medium: 2, Low: 1 };

export function recommendedImportMode(deviceFindingCount: number): ImportMode {
  return deviceFindingCount > DEVICE_FINDING_LIMIT ? "GROUPED_BY_FIX" : "PER_DEVICE";
}

export function titleFamily(title: string): string {
  return title
    .replace(/CVE-\d{4}-\d{4,7}/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function fixIdentity(row: NormalizedScanRow): string {
  const solution = row.solution.trim().toLowerCase();
  if (solution) return `sol:${solution}`;
  return `title:${titleFamily(row.title)}`;
}

function commonPrefix(titles: string[]): string {
  if (titles.length === 0) return "Grouped vulnerabilities";
  let prefix = titles[0] ?? "";
  for (const title of titles.slice(1)) {
    let i = 0;
    while (i < prefix.length && i < title.length && prefix[i] === title[i]) i += 1;
    prefix = prefix.slice(0, i);
  }
  return prefix.replace(/[\s:–-]+$/, "").trim() || titles[0] || "Grouped vulnerabilities";
}

export function toFinding(row: NormalizedScanRow, mode: ImportMode, now = new Date(), scanMonth?: string): Finding {
  const os = normalizeOs(row.operatingSystem);
  const host = row.hostname.trim();
  const routing = routeDevice(host, os);
  const notes = [...row.dataNotes, ...routing.notes];
  const vendorFix = parseVendorFixAvailable(row.solution, row.vendorFixAvailable);
  const zeroDay = autoFlagZeroDay({
    cves: row.cves,
    exploitAvailable: row.exploitAvailable,
    vendorFixAvailable: vendorFix,
  });
  const { severity } = resolveSeverity({
    sheetSeverity: row.sheetSeverity,
    scannerLabel: row.severityLabel,
    cvss: row.cvss,
  });
  const priority = priorityFor(severity, zeroDay);
  const reported = row.reportedDate ?? todayDate(now);
  const lastSeen = row.lastSeen ?? reported;
  const due = addCalendarDays(zeroDay ? todayDate(now) : reported, slaDaysFor(severity, zeroDay));
  const guidance = buildFixGuidance({
    product: row.product,
    title: row.title,
    scannerSolution: row.solution,
    cves: row.cves,
    os,
    referenceLink: row.referenceLink,
  });
  const trusted = sanitizeReferenceUrl(row.referenceLink) ?? guidance.referenceLink;
  const key = mode === "PER_DEVICE" ? deviceFindingKey(host, row.findingId || row.cves[0] || row.title) : groupedFindingKey({
    team: routing.team,
    fixIdentity: fixIdentity(row),
  });

  return {
    FindingKey: key,
    ScanMonth: scanMonth || scanMonthFromDate(lastSeen, now),
    Hostname: host,
    IPAddress: row.ipAddress,
    OperatingSystem: os,
    DeviceType: routing.deviceType,
    AssignedTeam: routing.team,
    FindingID: row.findingId,
    Title: row.title,
    Product: row.product,
    Severity: severity,
    CVSS: row.cvss === null ? "" : String(row.cvss),
    ExploitAvailable: row.exploitAvailable ? "Yes" : "No",
    ZeroDay: zeroDay ? "Yes" : "No",
    Priority: priority,
    Sources: row.source,
    ReportedDate: reported,
    LastSeen: lastSeen,
    DueDate: due,
    Status: "Open",
    MitigatedDate: "",
    MitigatedBy: "",
    AllowedDate: "",
    AllowedBy: "",
    AllowedReason: "",
    TicketNumber: "",
    MitigationSteps: truncateCell(guidance.steps),
    ReferenceLink: trusted,
    DataNote: notes.join(" "),
    AffectedAssets: host,
    CVEList: row.cves.join(", "),
    RiskTypes: formatRiskTypes(classifyRisks(row.title)),
    MitigatedAt: "",
    MitigatedByEmail: "",
    AllowedAt: "",
    AllowedByEmail: "",
    UpdatedOn: timestampWithOffset(now),
  };
}

export function groupRows(rows: NormalizedScanRow[], mode: ImportMode, now = new Date(), scanMonth?: string): Finding[] {
  if (mode === "PER_DEVICE") {
    return rows.map((row) => toFinding(row, mode, now, scanMonth));
  }

  const buckets = new Map<
    string,
    {
      finding: Finding;
      hosts: Set<string>;
      ips: Set<string>;
      cves: Set<string>;
      titles: string[];
      risk: Map<string, number>;
      os: Set<string>;
    }
  >();

  for (const row of rows) {
    const finding = toFinding(row, "GROUPED_BY_FIX", now, scanMonth);
    const existing = buckets.get(finding.FindingKey);
    const host = row.hostname.trim();
    if (!existing) {
      const risk = new Map<string, number>();
      for (const part of finding.RiskTypes.split(";")) {
        const [id, count] = part.split(":");
        if (id) risk.set(id, Number(count ?? 1) || 1);
      }
      buckets.set(finding.FindingKey, {
        finding,
        hosts: new Set(host ? [host] : []),
        ips: new Set(row.ipAddress ? [row.ipAddress] : host ? [host] : []),
        cves: new Set(row.cves),
        titles: [row.title],
        risk,
        os: new Set(finding.OperatingSystem ? [finding.OperatingSystem] : []),
      });
      continue;
    }
    if (host) existing.hosts.add(host);
    if (row.ipAddress) existing.ips.add(row.ipAddress);
    else if (host) existing.ips.add(host);
    row.cves.forEach((cve) => existing.cves.add(cve));
    existing.titles.push(row.title);
    if (finding.OperatingSystem) existing.os.add(finding.OperatingSystem);
    for (const part of finding.RiskTypes.split(";")) {
      const [id, count] = part.split(":");
      if (id) existing.risk.set(id, (existing.risk.get(id) ?? 0) + (Number(count ?? 1) || 1));
    }
    if (SEVERITY_RANK[finding.Severity] > SEVERITY_RANK[existing.finding.Severity]) {
      existing.finding.Severity = finding.Severity;
      existing.finding.Priority = finding.Priority;
    }
    if (Number(finding.CVSS || 0) > Number(existing.finding.CVSS || 0)) existing.finding.CVSS = finding.CVSS;
    if (finding.ZeroDay === "Yes") {
      existing.finding.ZeroDay = "Yes";
      existing.finding.Priority = "High" satisfies Priority;
    }
    if (finding.ReportedDate < existing.finding.ReportedDate) existing.finding.ReportedDate = finding.ReportedDate;
    if (finding.LastSeen > existing.finding.LastSeen) existing.finding.LastSeen = finding.LastSeen;
    if (finding.DueDate < existing.finding.DueDate) existing.finding.DueDate = finding.DueDate;
  }

  return [...buckets.values()].map((bucket) => {
    const count = bucket.hosts.size;
    const titles = [...new Set(bucket.titles)];
    const title = titles.length > 1 ? `${commonPrefix(titles)} (${titles.length} vulnerabilities)` : (titles[0] ?? bucket.finding.Title);
    return {
      ...bucket.finding,
      Title: title,
      Hostname: `${count} devices`,
      IPAddress: [...bucket.ips].sort().join(", "),
      AffectedAssets: String(count),
      CVEList: [...bucket.cves].sort().join(", "),
      OperatingSystem: [...bucket.os].sort().join(", "),
      RiskTypes: [...bucket.risk.entries()].map(([id, n]) => `${id}:${n}`).join(";"),
    };
  });
}
