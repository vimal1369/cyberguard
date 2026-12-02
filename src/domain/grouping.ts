import type { Finding, ImportMode, NormalizedScanRow } from "./models";
import { DEVICE_FINDING_LIMIT } from "./models";
import { groupedFindingKey, deviceFindingKey } from "./keys";
import { routeDevice } from "./routing";
import { addCalendarDays, priorityFor, resolveSeverity, slaDaysFor } from "./severity";
import { autoFlagZeroDay, parseVendorFixAvailable } from "./zero-day";
import { buildFixGuidance } from "./product-catalog";
import { classifyRisks, formatRiskTypes } from "./risk";
import { normalizeHostname, normalizeOs, scanMonthFromDate, timestampWithOffset } from "./normalize";
import { sanitizeReferenceUrl } from "./trusted-links";

export function recommendedImportMode(deviceFindingCount: number): ImportMode {
  return deviceFindingCount > DEVICE_FINDING_LIMIT ? "GROUPED_BY_FIX" : "PER_DEVICE";
}

export async function toFinding(row: NormalizedScanRow, mode: ImportMode, now = new Date()): Promise<Finding> {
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
  const reported = row.reportedDate ?? now.toISOString();
  const lastSeen = row.lastSeen ?? reported;
  const due = addCalendarDays(zeroDay ? now.toISOString() : reported, slaDaysFor(severity, zeroDay));
  const guidance = buildFixGuidance({
    product: row.product,
    title: row.title,
    scannerSolution: row.solution,
    cves: row.cves,
  });
  if (guidance.uncertainty) {
    notes.push("Fix catalog has no exact product match; scanner solution and trusted CVE links only. Target version is not asserted.");
  }
  const trusted = sanitizeReferenceUrl(row.referenceLink) ?? guidance.referenceLink;
  const key =
    mode === "PER_DEVICE"
      ? deviceFindingKey(host, row.findingId || row.cves[0] || row.title)
      : await groupedFindingKey({
          team: routing.team,
          product: row.product,
          findingId: row.findingId,
          cves: row.cves,
          title: row.title,
        });

  const hostnameDisplay =
    mode === "PER_DEVICE" ? host : `${routing.team} grouped fix (${normalizeHostname(host) || "device"})`;

  return {
    FindingKey: key,
    ScanMonth: scanMonthFromDate(lastSeen, now),
    Hostname: hostnameDisplay,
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
    MitigationSteps: guidance.steps,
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

export async function groupRows(rows: NormalizedScanRow[], mode: ImportMode, now = new Date()): Promise<Finding[]> {
  if (mode === "PER_DEVICE") {
    const findings: Finding[] = [];
    for (const row of rows) {
      findings.push(await toFinding(row, mode, now));
    }
    return findings;
  }

  const buckets = new Map<string, { finding: Finding; hosts: Set<string>; cves: Set<string>; risk: Map<string, number> }>();
  for (const row of rows) {
    const finding = await toFinding(row, "GROUPED_BY_FIX", now);
    const existing = buckets.get(finding.FindingKey);
    const host = row.hostname.trim();
    if (!existing) {
      const risk = new Map<string, number>();
      for (const part of finding.RiskTypes.split(";")) {
        const [id, count] = part.split(":");
        if (id) risk.set(id, Number(count ?? 1) || 1);
      }
      buckets.set(finding.FindingKey, {
        finding: { ...finding, Hostname: `${finding.AssignedTeam}: 1 device` },
        hosts: new Set(host ? [host] : []),
        cves: new Set(row.cves),
        risk,
      });
    } else {
      if (host) existing.hosts.add(host);
      row.cves.forEach((c) => existing.cves.add(c));
      for (const part of finding.RiskTypes.split(";")) {
        const [id, count] = part.split(":");
        if (id) existing.risk.set(id, (existing.risk.get(id) ?? 0) + (Number(count ?? 1) || 1));
      }
      const firstSeen = Date.parse(finding.ReportedDate);
      const existingSeen = Date.parse(existing.finding.ReportedDate);
      if (Number.isFinite(firstSeen) && firstSeen < existingSeen) {
        existing.finding.ReportedDate = finding.ReportedDate;
      }
      const last = Date.parse(finding.LastSeen);
      const existingLast = Date.parse(existing.finding.LastSeen);
      if (Number.isFinite(last) && last > existingLast) {
        existing.finding.LastSeen = finding.LastSeen;
      }
    }
  }

  return [...buckets.values()].map((bucket) => {
    const count = bucket.hosts.size;
    const risk = [...bucket.risk.entries()].map(([id, n]) => `${id}:${n}`).join(";");
    return {
      ...bucket.finding,
      Hostname: `${bucket.finding.AssignedTeam}: ${count} device${count === 1 ? "" : "s"}`,
      AffectedAssets: [...bucket.hosts].sort().join(", "),
      CVEList: [...bucket.cves].sort().join(", "),
      RiskTypes: risk,
    };
  });
}
