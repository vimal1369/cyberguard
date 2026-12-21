import ExcelJS from "exceljs";
import { cyberguardConfig } from "@/config/cyberguard.config";

export const TRACKER_COLUMNS = [
  "FindingKey",
  "ScanMonth",
  "Hostname",
  "IPAddress",
  "OperatingSystem",
  "DeviceType",
  "AssignedTeam",
  "FindingID",
  "Title",
  "Product",
  "Severity",
  "CVSS",
  "ExploitAvailable",
  "ZeroDay",
  "Priority",
  "Sources",
  "ReportedDate",
  "LastSeen",
  "DueDate",
  "Status",
  "MitigatedDate",
  "MitigatedBy",
  "AllowedDate",
  "AllowedBy",
  "AllowedReason",
  "TicketNumber",
  "MitigationSteps",
  "ReferenceLink",
  "DataNote",
  "AffectedAssets",
  "CVEList",
  "RiskTypes",
  "MitigatedAt",
  "MitigatedByEmail",
  "AllowedAt",
  "AllowedByEmail",
  "UpdatedOn",
] as const;

export const ACTIVITY_COLUMNS = [
  "Timestamp",
  "Engineer",
  "EngineerEmail",
  "Action",
  "FindingKey",
  "Title",
  "Team",
  "Severity",
  "Devices",
  "Details",
] as const;

export const RULES: Array<[string, string]> = [
  ["Team routing", "AVD-/RDS- hostnames go to Virtual Machine. Server OS goes to Server. Windows 10/11 or macOS go to Endpoint. Anything else is Unassigned."],
  ["Priority", "P1 · High for a zero-day, Critical or High severity; P2 · Medium for Medium; P3 · Low for Low."],
  ["SLA", "Reported date + 7 days (Critical), 30 (High), 90 (Medium) or 180 (Low). A zero-day is due today + 2 days."],
  ["Zero-day", "Detected when the item has a CVE, a public exploit is available, and the scanner lists no vendor fix. Engineers can flag or unflag it by hand."],
  ["Status", "Open, Mitigated or Allowed. Overdue means Open and due date before today."],
];

export async function buildWorkbookTemplate(): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const tracker = wb.addWorksheet("Tracker");
  tracker.addTable({
    name: cyberguardConfig.trackerTable,
    ref: "A1",
    headerRow: true,
    columns: TRACKER_COLUMNS.map((name) => ({ name, filterButton: true })),
    rows: [],
  });
  const activity = wb.addWorksheet("Activity Log");
  activity.addTable({
    name: cyberguardConfig.activityTable,
    ref: "A1",
    headerRow: true,
    columns: ACTIVITY_COLUMNS.map((name) => ({ name, filterButton: true })),
    rows: [],
  });
  const rules = wb.addWorksheet(cyberguardConfig.rulesSheet);
  rules.addRow(["Rule", "Definition"]);
  for (const row of RULES) rules.addRow(row);
  const support = wb.addWorksheet(cyberguardConfig.supportSheet);
  support.state = "hidden";
  support.addRow(["FindingKey", "FullAffectedAssets", "FullIPAddress", "FullCVEList", "JobTitle"]);
  const buffer = await wb.xlsx.writeBuffer();
  return buffer instanceof ArrayBuffer ? buffer : new Uint8Array(buffer as ArrayLike<number>).buffer;
}
