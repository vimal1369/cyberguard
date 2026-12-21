import type { Finding, Priority, Severity } from "./models";
import { calendarDate, daysOverdue, dueInDays, isOverdue } from "./sla";
import { formatDisplayDate } from "./normalize";
import { lookupGuidance, parseInstalledVersion, parseTargetVersion } from "./product-catalog";

export function deviceCount(finding: Finding): number {
  const assets = finding.AffectedAssets.trim();
  if (/^\d+$/.test(assets)) return Number(assets);
  const hostMatch = finding.Hostname.match(/^(\d+)\s+devices?$/i);
  if (hostMatch) return Number(hostMatch[1]);
  const listed = finding.IPAddress.split(",").map((part) => part.trim()).filter(Boolean);
  if (listed.length > 1) return listed.length;
  return 1;
}

export function deviceLabel(finding: Finding): string {
  const count = deviceCount(finding);
  if (count > 1 || /^\d+\s+devices?$/i.test(finding.Hostname)) return `${count} devices`;
  return finding.Hostname;
}

export function versionChip(finding: Finding): { installed: string; target: string } | null {
  const installed = parseInstalledVersion(finding.Product) || parseInstalledVersion(finding.Title);
  const target = parseTargetVersion(finding.MitigationSteps) || lookupGuidance(finding.Product, finding.Title)?.targetVersion || "";
  if (!installed && !target) return null;
  return { installed: installed || "installed", target: target || "Latest version" };
}

export function duePill(finding: Finding, today?: string): { label: string; tone: "red" | "amber" | "green" } | null {
  if (finding.Status !== "Open" || !finding.DueDate) return null;
  if (isOverdue(finding, today)) {
    const days = daysOverdue(finding, today);
    return { label: `${days} days overdue`, tone: "red" };
  }
  const remaining = dueInDays(finding, today);
  if (remaining === 0) return { label: "Due today", tone: "amber" };
  if (remaining !== null && remaining > 0 && remaining <= 7) return { label: `Due in ${remaining} days`, tone: "amber" };
  return { label: `Due ${formatDisplayDate(calendarDate(finding.DueDate))}`, tone: "green" };
}

export function priorityTone(priority: Priority): string {
  if (priority === "High") return "bg-red-100 text-red-800";
  if (priority === "Medium") return "bg-amber-100 text-amber-900";
  return "bg-zinc-200 text-zinc-700";
}

export function statusTone(status: Finding["Status"]): string {
  if (status === "Open") return "bg-blue-100 text-blue-800";
  if (status === "Mitigated") return "bg-green-100 text-green-800";
  return "bg-amber-100 text-amber-900";
}

export function severityTone(severity: Severity | "Unrated"): string {
  if (severity === "Critical") return "bg-red-700 text-white";
  if (severity === "High") return "bg-orange-500 text-white";
  if (severity === "Medium") return "bg-amber-400 text-zinc-900";
  if (severity === "Low") return "bg-zinc-400 text-white";
  return "bg-zinc-300 text-zinc-800";
}

export function severityBarColor(severity: Severity | "Unrated"): string {
  if (severity === "Critical") return "bg-red-700";
  if (severity === "High") return "bg-orange-500";
  if (severity === "Medium") return "bg-amber-400";
  if (severity === "Low") return "bg-zinc-400";
  return "bg-zinc-300";
}

export function uniqueDevices(findings: Finding[]): number {
  const hosts = new Set<string>();
  for (const finding of findings) {
    if (/^\d+$/.test(finding.AffectedAssets.trim()) || /^\d+\s+devices?$/i.test(finding.Hostname)) {
      finding.IPAddress.split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .forEach((host) => hosts.add(host.toUpperCase()));
    } else if (finding.Hostname) {
      hosts.add(finding.Hostname.toUpperCase());
    }
  }
  return hosts.size;
}
