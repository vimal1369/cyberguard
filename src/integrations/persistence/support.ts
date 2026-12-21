import { truncateCell } from "@/domain/cells";
import type { Finding } from "@/domain/models";

export const SUPPORT_COLUMNS = ["FindingKey", "FullAffectedAssets", "FullIPAddress", "FullCVEList", "JobTitle"] as const;

export interface SupportRecord {
  FindingKey: string;
  FullAffectedAssets: string;
  FullIPAddress: string;
  FullCVEList: string;
  JobTitle: string;
}

export function supportFromFinding(finding: Finding): SupportRecord | null {
  if (finding.IPAddress.includes("… +") || finding.CVEList.includes("… +") || finding.AffectedAssets.includes("… +")) {
    return null;
  }
  const needsSupport =
    finding.IPAddress !== truncateCell(finding.IPAddress) ||
    finding.CVEList !== truncateCell(finding.CVEList) ||
    finding.AffectedAssets !== truncateCell(finding.AffectedAssets);
  if (!needsSupport) return null;
  return {
    FindingKey: finding.FindingKey,
    FullAffectedAssets: finding.AffectedAssets,
    FullIPAddress: finding.IPAddress,
    FullCVEList: finding.CVEList,
    JobTitle: "",
  };
}

export function trackerFinding(finding: Finding): Finding {
  return {
    ...finding,
    IPAddress: truncateCell(finding.IPAddress),
    CVEList: truncateCell(finding.CVEList),
    AffectedAssets: truncateCell(finding.AffectedAssets),
    MitigationSteps: truncateCell(finding.MitigationSteps),
    DataNote: truncateCell(finding.DataNote),
  };
}

export function auditSupportKey(timestamp: string, email: string): string {
  return `AUDIT:${timestamp}:${email}`;
}

export function ticketSupportKey(findingKey: string): string {
  return `TICKET:${findingKey}`;
}

export interface TicketSupportLink {
  findingKey: string;
  provider: string;
  remoteId: string;
  displayNumber: string;
  url: string;
}

export function ticketSupportRecord(link: TicketSupportLink): SupportRecord {
  return {
    FindingKey: ticketSupportKey(link.findingKey),
    FullAffectedAssets: link.provider,
    FullIPAddress: link.remoteId,
    FullCVEList: link.url,
    JobTitle: link.displayNumber,
  };
}

export function ticketFromSupport(rows: SupportRecord[], findingKey: string): TicketSupportLink | null {
  const row = rows.find((item) => item.FindingKey === ticketSupportKey(findingKey));
  if (!row) return null;
  return {
    findingKey,
    provider: row.FullAffectedAssets,
    remoteId: row.FullIPAddress,
    displayNumber: row.JobTitle,
    url: row.FullCVEList,
  };
}

export function upsertSupport(rows: SupportRecord[], next: SupportRecord): SupportRecord[] {
  const index = rows.findIndex((row) => row.FindingKey === next.FindingKey);
  if (index < 0) return [...rows, next];
  const copy = [...rows];
  copy[index] = next;
  return copy;
}
