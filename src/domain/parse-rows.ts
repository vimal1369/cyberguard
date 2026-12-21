import type { ImportError, NormalizedScanRow, ScannerFormat } from "./models";
import type { DomainColumn } from "./scanner-maps";
import {
  extractCves,
  installedProductFromEvidence,
  isMacHostname,
  parseBooleanFlag,
  parseCvss,
  parseDate,
  severityFromSheetName,
} from "./normalize";
import { detectScannerFormat, mapHeaders, requiredMapped } from "./scanner-maps";

export interface ParsedTable {
  sheetName: string;
  headers: string[];
  rows: Record<string, string>[];
}

export interface ParseResult {
  format: ScannerFormat;
  mapping: Partial<Record<DomainColumn, string>>;
  rows: NormalizedScanRow[];
  errors: ImportError[];
  duplicateKeys: number;
}

function cell(row: Record<string, string>, header: string | undefined): string {
  if (!header) return "";
  return row[header] ?? "";
}

function scannerReportsFixed(status: string, fixedDate: string): boolean {
  const value = status.trim().toLowerCase();
  if (["fixed", "closed", "remediated", "resolved"].includes(value)) return true;
  return Boolean(fixedDate.trim());
}

export function normalizeTables(tables: ParsedTable[], sourceName: string): ParseResult {
  const errors: ImportError[] = [];
  const rows: NormalizedScanRow[] = [];
  const seen = new Map<string, number>();
  let duplicateKeys = 0;
  let rowNumber = 1;
  let format: ScannerFormat = "generic";
  let mapping: Partial<Record<DomainColumn, string>> = {};

  for (const table of tables) {
    const detected = detectScannerFormat(table.headers);
    const mapped = mapHeaders(table.headers);
    if (detected.score >= (format === "generic" ? 0 : 1) || !mapping.hostname) {
      format = detected.format;
      mapping = mapped.mapping;
    }
    const missing = requiredMapped(mapped.mapping);
    if (missing.length) {
      errors.push({
        rowNumber: 0,
        message: `Sheet ${table.sheetName}: missing required columns: ${missing.join(", ")}`,
      });
    }
    const sheetSeverity = severityFromSheetName(table.sheetName);
    for (const raw of table.rows) {
      rowNumber += 1;
      let hostname = cell(raw, mapped.mapping.hostname).trim();
      const ipAddress = cell(raw, mapped.mapping.ipAddress).trim();
      const title = cell(raw, mapped.mapping.title).trim();
      const findingId = cell(raw, mapped.mapping.findingId).trim();
      const cveText = `${cell(raw, mapped.mapping.cve)} ${title} ${cell(raw, mapped.mapping.solution)}`;
      const cves = extractCves(cveText);
      if (!hostname && !ipAddress && !title && !findingId && cves.length === 0) continue;
      const dataNotes: string[] = [];
      if (hostname && isMacHostname(hostname)) continue;
      if (!hostname && ipAddress) {
        hostname = ipAddress;
        dataNotes.push("Hostname missing in scan - IP used as hostname");
      }
      if (!hostname) {
        errors.push({ rowNumber, message: "Hostname is missing", findingId });
        continue;
      }
      if (!title && !findingId && cves.length === 0) {
        errors.push({ rowNumber, message: "Title, finding ID and CVE are all missing", hostname });
        continue;
      }
      const solution = cell(raw, mapped.mapping.solution);
      const evidence = cell(raw, mapped.mapping.evidence);
      const productFromEvidence = installedProductFromEvidence(evidence);
      const patch = parseBooleanFlag(cell(raw, mapped.mapping.patchAvailable));
      const status = cell(raw, mapped.mapping.status);
      const fixedDate = cell(raw, mapped.mapping.fixed);
      const row: NormalizedScanRow = {
        hostname,
        ipAddress,
        operatingSystem: cell(raw, mapped.mapping.operatingSystem),
        findingId,
        title: title || findingId || cves[0] || "Untitled finding",
        product: cell(raw, mapped.mapping.product).trim() || productFromEvidence,
        severityLabel: cell(raw, mapped.mapping.severity),
        cvss: parseCvss(cell(raw, mapped.mapping.cvss)),
        exploitAvailable: parseBooleanFlag(cell(raw, mapped.mapping.exploit)),
        vendorFixAvailable: patch,
        scannerFixed: scannerReportsFixed(status, fixedDate),
        cves,
        solution,
        referenceLink: cell(raw, mapped.mapping.reference),
        reportedDate: parseDate(cell(raw, mapped.mapping.reportedDate)),
        lastSeen: parseDate(cell(raw, mapped.mapping.lastSeen)),
        source: sourceName || detected.format,
        sheetSeverity,
        dataNotes,
        raw,
      };
      const dupKey = `${hostname.toUpperCase()}|${findingId}|${title}|${cves.join(",")}`;
      const prev = seen.get(dupKey);
      if (prev) {
        duplicateKeys += 1;
        row.dataNotes.push(`Duplicate of row ${prev}`);
      } else {
        seen.set(dupKey, rowNumber);
      }
      rows.push(row);
    }
  }

  return { format, mapping, rows, errors, duplicateKeys };
}

export function fingerprintText(parts: string[]): string {
  const joined = parts.join("|");
  let hash = 2166136261;
  for (let i = 0; i < joined.length; i += 1) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
