import type { ImportError, NormalizedScanRow, ScannerFormat } from "./models";
import type { DomainColumn } from "./scanner-maps";
import { extractCves, parseBooleanFlag, parseCvss, parseDate, severityFromSheetName } from "./normalize";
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

export function normalizeTables(tables: ParsedTable[], sourceName: string): ParseResult {
  const allHeaders = [...new Set(tables.flatMap((t) => t.headers))];
  const detected = detectScannerFormat(allHeaders);
  const { mapping } = mapHeaders(allHeaders);
  const missing = requiredMapped(mapping);
  const errors: ImportError[] = [];
  if (missing.length) {
    errors.push({ rowNumber: 0, message: `Missing required columns: ${missing.join(", ")}` });
  }

  const rows: NormalizedScanRow[] = [];
  const seen = new Map<string, number>();
  let duplicateKeys = 0;
  let rowNumber = 1;

  for (const table of tables) {
    const sheetSeverity = severityFromSheetName(table.sheetName);
    for (const raw of table.rows) {
      rowNumber += 1;
      const hostname = cell(raw, mapping.hostname).trim();
      const title = cell(raw, mapping.title).trim();
      const findingId = cell(raw, mapping.findingId).trim();
      const cveText = `${cell(raw, mapping.cve)} ${title} ${cell(raw, mapping.solution)}`;
      const cves = extractCves(cveText);
      if (!hostname && !title && !findingId && cves.length === 0) {
        continue;
      }
      if (!hostname) {
        errors.push({ rowNumber, message: "Hostname is missing", findingId });
        continue;
      }
      if (!title && !findingId && cves.length === 0) {
        errors.push({ rowNumber, message: "Title, finding ID and CVE are all missing", hostname });
        continue;
      }
      const solution = cell(raw, mapping.solution);
      const patch = parseBooleanFlag(cell(raw, mapping.patchAvailable));
      const row: NormalizedScanRow = {
        hostname,
        ipAddress: cell(raw, mapping.ipAddress).trim(),
        operatingSystem: cell(raw, mapping.operatingSystem),
        findingId,
        title: title || findingId || cves[0] || "Untitled finding",
        product: cell(raw, mapping.product).trim(),
        severityLabel: cell(raw, mapping.severity),
        cvss: parseCvss(cell(raw, mapping.cvss)),
        exploitAvailable: parseBooleanFlag(cell(raw, mapping.exploit)),
        vendorFixAvailable: patch,
        cves,
        solution,
        referenceLink: cell(raw, mapping.reference),
        reportedDate: parseDate(cell(raw, mapping.reportedDate)),
        lastSeen: parseDate(cell(raw, mapping.lastSeen)),
        source: sourceName || detected.format,
        sheetSeverity,
        dataNotes: [],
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

  return { format: detected.format, mapping, rows, errors, duplicateKeys };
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
