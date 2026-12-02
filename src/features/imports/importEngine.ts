import type { ImportMode, ImportPreview, ScanImport } from "@/domain/models";
import { DEVICE_FINDING_LIMIT } from "@/domain/models";
import { fingerprintText, normalizeTables, type ParsedTable } from "@/domain/parse-rows";
import { groupRows, recommendedImportMode } from "@/domain/grouping";
import { previewReconciliation } from "@/domain/reconciliation";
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
}): Promise<ImportPreview> {
  const parsed = normalizeTables(input.tables, input.sourceName ?? input.fileName);
  const mode = input.mode ?? recommendedImportMode(parsed.rows.length);
  const incoming = await groupRows(parsed.rows, mode);
  const lastSeen = parsed.rows.map((r) => r.lastSeen).find(Boolean) ?? null;
  const scan: ScanImport = {
    sourceFormat: parsed.format,
    scanMonth: scanMonthFromDate(lastSeen),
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
  });
  preview.counts.invalid = parsed.errors.length;
  preview.counts.duplicates = parsed.duplicateKeys;
  preview.buckets.errors = parsed.errors;
  if (parsed.rows.length > DEVICE_FINDING_LIMIT && mode === "PER_DEVICE") {
    preview.buckets.errors.push({
      rowNumber: 0,
      message: `This file has ${parsed.rows.length} device findings. Per-device tracking is intended up to ${DEVICE_FINDING_LIMIT}. Consider grouped-by-fix mode.`,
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
