import type { ImportMode, ImportPreview, ScanImport } from "@/domain/models";
import { DEVICE_FINDING_LIMIT } from "@/domain/models";
import { fingerprintText, normalizeTables, type ParsedTable } from "@/domain/parse-rows";
import { groupRows, recommendedImportMode, toFinding } from "@/domain/grouping";
import { previewReconciliation } from "@/domain/reconciliation";
import { reuseEstablishedKeys } from "@/domain/matching";
import { scanMonthFromDate } from "@/domain/normalize";
import type { Finding } from "@/domain/models";

export async function buildImportPreview(input: {
  tables: ParsedTable[];
  fileName: string;
  fileSize: number;
  existing: Finding[];
  mode?: ImportMode;
  closeMissing: boolean;
  sourceName?: string;
  scanMonth?: string;
}): Promise<ImportPreview> {
  const parsed = normalizeTables(input.tables, input.sourceName ?? input.fileName);
  const mode = input.mode ?? recommendedImportMode(parsed.rows.length);
  const lastSeen = parsed.rows.map((r) => r.lastSeen).find(Boolean) ?? null;
  const scanMonth = input.scanMonth || scanMonthFromDate(lastSeen);
  const grouped = groupRows(parsed.rows, mode, new Date(), scanMonth);
  const matched = reuseEstablishedKeys(grouped, input.existing, mode);
  const incoming = matched.findings;
  const scannerFixedKeys = new Set<string>();
  if (mode === "PER_DEVICE") {
    parsed.rows.forEach((row) => {
      if (!row.scannerFixed) return;
      const generated = toFinding(row, mode, new Date(), scanMonth);
      const matchedRow =
        incoming.find((item) => item.FindingKey === generated.FindingKey) ??
        incoming.find((item) => item.FindingID === generated.FindingID && item.Hostname === generated.Hostname);
      if (matchedRow) scannerFixedKeys.add(matchedRow.FindingKey);
    });
  }
  const scan: ScanImport = {
    sourceFormat: parsed.format,
    scanMonth,
    fileFingerprint: fingerprintText([input.fileName, String(input.fileSize), String(parsed.rows.length)]),
    fileName: input.fileName,
    rowCount: parsed.rows.length,
    groupingMode: mode,
    mapping: Object.fromEntries(
      Object.entries(parsed.mapping).filter(([, v]) => Boolean(v)) as Array<[string, string]>,
    ),
  };
  const preview = previewReconciliation({
    incoming,
    existing: input.existing,
    scan,
    closeMissing: input.closeMissing,
    scannerFixedKeys,
  });
  preview.counts.invalid = parsed.errors.length + matched.ambiguous.length;
  preview.counts.duplicates = parsed.duplicateKeys;
  preview.buckets.errors = [
    ...parsed.errors,
    ...matched.ambiguous.map((item) => ({
      rowNumber: 0,
      message: `Ambiguous match for ${item.title}: ${item.candidates.join(", ")}. No row was created.`,
      findingId: item.incomingKey,
    })),
  ];
  if (parsed.rows.length > DEVICE_FINDING_LIMIT && mode === "PER_DEVICE") {
    preview.buckets.errors.push({
      rowNumber: 0,
      message: "Too many rows to track one by one",
    });
  }
  return preview;
}

export function errorsCsv(preview: ImportPreview): string {
  const lines = ["row,hostname,findingId,message"];
  for (const err of preview.buckets.errors) {
    lines.push(
      [err.rowNumber, csv(err.hostname ?? ""), csv(err.findingId ?? ""), csv(err.message)].join(","),
    );
  }
  return lines.join("\n");
}

function csv(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}
