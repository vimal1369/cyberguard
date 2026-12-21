import type { Priority, Severity } from "./models";

export const SLA_DAYS = {
  zeroDay: 2,
  Critical: 7,
  High: 30,
  Medium: 90,
  Low: 180,
} as const;

export function severityFromCvss(cvss: number | null): Severity | null {
  if (cvss === null) return null;
  if (cvss >= 9) return "Critical";
  if (cvss >= 7) return "High";
  if (cvss >= 4) return "Medium";
  return "Low";
}

export function parseSeverityLabel(label: string): Severity | null {
  const n = label.trim().toLowerCase();
  if (!n) return null;
  if (n.startsWith("crit") || n === "4" || n.includes("critical")) return "Critical";
  if (n.startsWith("high") || n === "3") return "High";
  if (n.startsWith("med") || n === "2" || n.includes("moderate")) return "Medium";
  if (n.startsWith("low") || n === "1" || n.includes("info") || n.includes("none")) return "Low";
  return null;
}

export function resolveSeverity(input: {
  sheetSeverity: Severity | null;
  scannerLabel: string;
  cvss: number | null;
}): { severity: Severity; basis: "sheet" | "scanner" | "cvss" | "default" } {
  if (input.sheetSeverity) return { severity: input.sheetSeverity, basis: "sheet" };
  const fromLabel = parseSeverityLabel(input.scannerLabel);
  if (fromLabel) return { severity: fromLabel, basis: "scanner" };
  const fromCvss = severityFromCvss(input.cvss);
  if (fromCvss) return { severity: fromCvss, basis: "cvss" };
  return { severity: "Low", basis: "default" };
}

export function priorityFor(severity: Severity, zeroDay: boolean): Priority {
  if (zeroDay) return "High";
  if (severity === "Critical" || severity === "High") return "High";
  if (severity === "Medium") return "Medium";
  return "Low";
}

export function slaDaysFor(severity: Severity, zeroDay: boolean): number {
  if (zeroDay) return SLA_DAYS.zeroDay;
  return SLA_DAYS[severity];
}

export function addCalendarDays(isoStart: string, days: number): string {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(isoStart) ? `${isoStart}T00:00:00` : isoStart;
  const d = new Date(dateOnly);
  const source = Number.isNaN(d.getTime()) ? new Date() : d;
  const copy = new Date(source.getFullYear(), source.getMonth(), source.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${copy.getFullYear()}-${pad(copy.getMonth() + 1)}-${pad(copy.getDate())}`;
}

export function priorityLabel(priority: Priority): string {
  if (priority === "High") return "P1 · High";
  if (priority === "Medium") return "P2 · Medium";
  return "P3 · Low";
}
