import ExcelJS from "exceljs";
import type { Activity, Finding } from "@/domain/models";
import { formatDisplayDate, timestampWithOffset } from "@/domain/normalize";
import { priorityLabel } from "@/domain/severity";

function sanitizeCell(value: string): string {
  const text = value ?? "";
  if (/^[=+\-@\t\r]/.test(text)) return `'${text}`;
  return text;
}

function findingRow(f: Finding) {
  return [
    f.FindingKey,
    f.Hostname,
    f.AssignedTeam,
    f.Severity,
    priorityLabel(f.Priority),
    f.Status,
    f.Title,
    f.Product,
    f.CVEList,
    formatDisplayDate(f.DueDate),
    f.MitigatedBy,
    formatDisplayDate(f.MitigatedAt || f.MitigatedDate),
    f.AllowedBy,
    f.AllowedReason,
    f.ZeroDay,
    f.AffectedAssets,
  ];
}

const HEADERS = [
  "Finding key",
  "Hostname / grouping",
  "Team",
  "Severity",
  "Priority",
  "Status",
  "Title",
  "Product",
  "CVEs",
  "Due date",
  "Mitigated by",
  "Mitigated at",
  "Allowed by",
  "Risk acceptance reason",
  "Zero-day",
  "Devices",
];

async function addSheet(wb: ExcelJS.Workbook, name: string, headers: string[], rows: string[][]) {
  const sheet = wb.addWorksheet(name);
  sheet.addRow(headers.map(sanitizeCell));
  for (const row of rows) sheet.addRow(row.map(sanitizeCell));
  sheet.views = [{ state: "frozen", ySplit: 1 }];
}

export async function buildReportBuffer(findings: Finding[], activity: Activity[]): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  const exported = timestampWithOffset();
  const open = findings.filter((f) => f.Status === "Open");
  const mitigated = findings.filter((f) => f.Status === "Mitigated");
  const allowed = findings.filter((f) => f.Status === "Allowed");

  await addSheet(wb, "Summary", ["Metric", "Value"], [
    ["Export date", exported],
    ["Total tracked items", String(findings.length)],
    ["Open", String(open.length)],
    ["Mitigated", String(mitigated.length)],
    ["Allowed", String(allowed.length)],
    ["Server open", String(open.filter((f) => f.AssignedTeam === "Server").length)],
    ["Endpoint open", String(open.filter((f) => f.AssignedTeam === "Endpoint").length)],
    ["Virtual Machine open", String(open.filter((f) => f.AssignedTeam === "Virtual Machine").length)],
    ["Unassigned open", String(open.filter((f) => f.AssignedTeam === "Unassigned").length)],
    ["Zero-day open", String(open.filter((f) => f.ZeroDay === "Yes").length)],
    ["P1 open", String(open.filter((f) => f.Priority === "High").length)],
  ]);
  await addSheet(wb, "Mitigated", HEADERS, mitigated.map(findingRow));
  await addSheet(wb, "Allowed", HEADERS, allowed.map(findingRow));
  await addSheet(wb, "Open", HEADERS, open.map(findingRow));
  await addSheet(
    wb,
    "Activity log",
    ["Timestamp", "Engineer", "Engineer email", "Action", "Finding key", "Title", "Team", "Severity", "Devices", "Details"],
    activity.map((a) => [
      a.Timestamp,
      a.Engineer,
      a.EngineerEmail,
      a.Action,
      a.FindingKey,
      a.Title,
      a.Team,
      a.Severity,
      a.Devices,
      a.Details,
    ]),
  );

  const buffer = await wb.xlsx.writeBuffer();
  if (buffer instanceof ArrayBuffer) return buffer;
  const copy = new Uint8Array(buffer as ArrayLike<number>);
  return copy.buffer;
}

export async function buildReportWorkbook(findings: Finding[], activity: Activity[]): Promise<Blob> {
  const buffer = await buildReportBuffer(findings, activity);
  const bytes = buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : new Uint8Array(buffer);
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function reportFileName(at = new Date()): string {
  const day = formatDisplayDate(at.toISOString()).replace(/ /g, "-");
  return `CyberGuard Vulnerability Report ${day}.xlsx`;
}
