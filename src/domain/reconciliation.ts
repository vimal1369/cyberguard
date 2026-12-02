import type { Finding, ImportPreview, ImportPreviewBuckets, ScanImport } from "./models";
import { markScannerVerified, reopen } from "./status";

export function previewReconciliation(input: {
  incoming: Finding[];
  existing: Finding[];
  scan: ScanImport;
  closeMissing: boolean;
}): ImportPreview {
  const existingByKey = new Map(input.existing.map((f) => [f.FindingKey, f]));
  const incomingKeys = new Set(input.incoming.map((f) => f.FindingKey));
  const buckets: ImportPreviewBuckets = {
    new: [],
    reopened: [],
    scannerVerified: [],
    unchanged: [],
    potentiallyMissing: [],
    errors: [],
  };

  for (const row of input.incoming) {
    const prior = existingByKey.get(row.FindingKey);
    if (!prior) {
      buckets.new.push(row);
      continue;
    }
    if (prior.Status === "Mitigated") {
      buckets.reopened.push(
        reopen(
          {
            ...prior,
            LastSeen: row.LastSeen,
            ScanMonth: row.ScanMonth,
            Sources: mergeSources(prior.Sources, row.Sources),
            Title: row.Title || prior.Title,
            Severity: row.Severity,
            Priority: row.Priority,
            CVSS: row.CVSS || prior.CVSS,
            CVEList: row.CVEList || prior.CVEList,
            AffectedAssets: row.AffectedAssets || prior.AffectedAssets,
            Hostname: row.Hostname || prior.Hostname,
          },
          row.LastSeen,
        ),
      );
      continue;
    }
    buckets.unchanged.push({
      ...prior,
      LastSeen: row.LastSeen,
      ScanMonth: row.ScanMonth,
      Sources: mergeSources(prior.Sources, row.Sources),
      AffectedAssets: row.AffectedAssets || prior.AffectedAssets,
    });
  }

  for (const prior of input.existing) {
    if (incomingKeys.has(prior.FindingKey)) continue;
    if (prior.Status !== "Open") continue;
    buckets.potentiallyMissing.push(prior);
    if (input.closeMissing) {
      buckets.scannerVerified.push(markScannerVerified(prior));
    }
  }

  return {
    import: input.scan,
    buckets,
    closeMissing: input.closeMissing,
    counts: {
      parsed: input.incoming.length,
      invalid: 0,
      duplicates: 0,
    },
  };
}

export function applyPreview(existing: Finding[], preview: ImportPreview): Finding[] {
  const next = new Map(existing.map((f) => [f.FindingKey, f]));
  for (const row of preview.buckets.new) next.set(row.FindingKey, row);
  for (const row of preview.buckets.reopened) next.set(row.FindingKey, row);
  for (const row of preview.buckets.unchanged) next.set(row.FindingKey, row);
  if (preview.closeMissing) {
    for (const row of preview.buckets.scannerVerified) next.set(row.FindingKey, row);
  }
  return [...next.values()];
}

export function importSummary(preview: ImportPreview): string {
  const b = preview.buckets;
  return [
    `Format ${preview.import.sourceFormat}`,
    `mode ${preview.import.groupingMode}`,
    `new ${b.new.length}`,
    `reopened ${b.reopened.length}`,
    `unchanged ${b.unchanged.length}`,
    `scanner-verified ${preview.closeMissing ? b.scannerVerified.length : 0}`,
    `potentially missing ${b.potentiallyMissing.length}`,
    `close-missing ${preview.closeMissing ? "yes" : "no"}`,
    `file ${preview.import.fileName}`,
  ].join("; ");
}

function mergeSources(a: string, b: string): string {
  return [...new Set([...a.split(","), ...b.split(",")].map((s) => s.trim()).filter(Boolean))].join(", ");
}
