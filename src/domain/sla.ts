import type { Finding } from "./models";

export function calendarDate(value: string): string {
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

export function todayDate(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${calendarDate(from)}T00:00:00`);
  const b = Date.parse(`${calendarDate(to)}T00:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

export function isOverdue(finding: Finding, today = todayDate()): boolean {
  return finding.Status === "Open" && Boolean(finding.DueDate) && calendarDate(finding.DueDate) < today;
}

export function daysOverdue(finding: Finding, today = todayDate()): number {
  if (!isOverdue(finding, today)) return 0;
  return Math.max(0, daysBetween(finding.DueDate, today));
}

export function dueInDays(finding: Finding, today = todayDate()): number | null {
  if (finding.Status !== "Open" || !finding.DueDate) return null;
  return daysBetween(today, finding.DueDate);
}

export function withinSla(finding: Finding): boolean {
  const done = calendarDate(finding.MitigatedAt || finding.MitigatedDate);
  const due = calendarDate(finding.DueDate);
  if (!done || !due) return false;
  return done <= due;
}

export function mitigationSlaRate(findings: Finding[]): { mitigated: number; within: number; percent: number } {
  const mitigated = findings.filter((f) => f.Status === "Mitigated");
  const within = mitigated.filter(withinSla).length;
  return {
    mitigated: mitigated.length,
    within,
    percent: mitigated.length === 0 ? 0 : Math.round((within / mitigated.length) * 100),
  };
}
