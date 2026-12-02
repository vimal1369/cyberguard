import type { Severity } from "./models";

export function collapseHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function normalizeHostname(value: string): string {
  return value.trim().toUpperCase().replace(/\.+$/, "");
}

export function normalizeOs(value: string): string {
  const raw = value.trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (lower.includes("windows 11")) return "Windows 11";
  if (lower.includes("windows 10")) return "Windows 10";
  if (lower.includes("windows server") || /\bwin(dows)?\s*20(1[269]|2[25])\b/.test(lower)) {
    return raw.replace(/\s+/g, " ");
  }
  if (lower.includes("macos") || lower.includes("mac os")) return "macOS";
  if (lower.includes("ubuntu")) return "Ubuntu";
  if (lower.includes("red hat") || lower.includes("rhel")) return "Red Hat";
  if (lower.includes("centos")) return "CentOS";
  if (lower.includes("debian")) return "Debian";
  if (lower.includes("suse")) return "SUSE";
  return raw.replace(/\s+/g, " ");
}

export function parseCvss(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(String(value).replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n)) return null;
  return Math.min(10, Math.max(0, n));
}

export function parseBooleanFlag(value: string | null | undefined): boolean | null {
  if (value === null || value === undefined || value.trim() === "") return null;
  const v = value.trim().toLowerCase();
  if (["yes", "y", "true", "1", "available", "exploitable"].includes(v)) return true;
  if (["no", "n", "false", "0", "unavailable", "none"].includes(v)) return false;
  return null;
}

export function extractCves(text: string): string[] {
  const matches = text.toUpperCase().match(/CVE-\d{4}-\d{4,7}/g) ?? [];
  return [...new Set(matches)];
}

export function parseDate(value: string | null | undefined): string | null {
  if (!value || !value.trim()) return null;
  const trimmed = value.trim();
  const iso = Date.parse(trimmed);
  if (Number.isFinite(iso)) return new Date(iso).toISOString();
  const m = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) {
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return new Date(Date.UTC(year, month - 1, day)).toISOString();
    }
  }
  return null;
}

export function productFamily(product: string): string {
  return product
    .replace(/\b\d+(\.\d+){0,4}\b/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function scanMonthFromDate(iso: string | null, fallback = new Date()): string {
  const d = iso ? new Date(iso) : fallback;
  if (Number.isNaN(d.getTime())) {
    return `${fallback.getFullYear()}-${String(fallback.getMonth() + 1).padStart(2, "0")}`;
  }
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function formatDisplayDate(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export function timestampWithOffset(date = new Date()): string {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${hh}:${mm}`;
}

export function severityFromSheetName(name: string): Severity | null {
  const n = name.toLowerCase();
  if (n.includes("critical")) return "Critical";
  if (n.includes("high")) return "High";
  if (n.includes("medium") || n.includes("moderat")) return "Medium";
  if (n.includes("low") || n.includes("info")) return "Low";
  return null;
}

export function isClientOs(os: string): boolean {
  const n = os.toLowerCase();
  return n.includes("windows 10") || n.includes("windows 11") || n.includes("macos") || n.includes("mac os");
}

export function isWindowsServerOs(os: string): boolean {
  return /windows\s*server/i.test(os) || /\bwin(dows)?\s*20(1[269]|2[25])\b/i.test(os);
}
