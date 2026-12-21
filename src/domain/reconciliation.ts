import type { Finding, ImportPreview, ImportPreviewBuckets, ScanImport } from "./models";
import { isGroupedKey } from "./keys";
import { markScannerVerified, reopen } from "./status";

function sameMode(finding: Finding, mode: ScanImport["groupingMode"]): boolean {
  return mode === "GROUPED_BY_FIX" ? isGroupedKey(finding.FindingKey) : !isGroupedKey(finding.FindingKey);
}

export function previewReconciliation(input: {
  incoming: Finding[];
  existing: Finding[];
  scan: ScanImport;
  closeMissing: boolean;
  scannerFixedKeys?: Set<string>;
}): ImportPreview {
  const existingByKey = new Map(input.existing.map((f) => [f.FindingKey, f]));
  const incomingKeys = new Set(input.incoming.map((f) => f.FindingKey));
  const incomingTeams = new Set(input.incoming.map((f) => f.AssignedTeam));
  const buckets: ImportPreviewBuckets = {
    new: [],
    reopened: [],
    scannerVerified: [],
    seenAgain: [],
    unchanged: [],
    potentiallyMissing: [],
    newZeroDays: [],
    errors: [],
  };

  for (const row of input.incoming) {
    const prior = existingByKey.get(row.FindingKey);
    if (!prior) {
      buckets.new.push(row);
      if (row.ZeroDay === "Yes") buckets.newZeroDays.push(row);
      continue;
    }
    if (input.scannerFixedKeys?.has(row.FindingKey) && prior.Status === "Open") {
      buckets.scannerVerified.push({
        ...markScannerVerified({ ...prior, LastSeen: row.LastSeen, ScanMonth: row.ScanMonth }),
        UpdatedOn: prior.UpdatedOn,
      });
      continue;
    }
    if (prior.Status === "Mitigated") {
      const newer = row.ScanMonth > prior.ScanMonth || row.LastSeen > prior.LastSeen;
      if (newer) {
        const reopened = reopen(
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
            IPAddress: row.IPAddress || prior.IPAddress,
            DataNote: `Reopened: still detected in ${row.ScanMonth} scan`,
          },
          row.LastSeen,
        );
        buckets.reopened.push({ ...reopened, UpdatedOn: prior.UpdatedOn });
        continue;
      }
    }
    const seenAgain =
      row.LastSeen > prior.LastSeen ||
      row.AffectedAssets !== prior.AffectedAssets ||
      row.CVEList !== prior.CVEList ||
      row.ScanMonth !== prior.ScanMonth;
    if (seenAgain && prior.Status === "Open") {
      buckets.seenAgain.push({
        ...prior,
        LastSeen: row.LastSeen,
        ScanMonth: row.ScanMonth,
        Sources: mergeSources(prior.Sources, row.Sources),
        AffectedAssets: row.AffectedAssets || prior.AffectedAssets,
        CVEList: row.CVEList || prior.CVEList,
        Hostname: row.Hostname || prior.Hostname,
        IPAddress: row.IPAddress || prior.IPAddress,
        Severity: row.Severity,
        CVSS: row.CVSS || prior.CVSS,
        Priority: row.Priority,
      });
      continue;
    }
    buckets.unchanged.push(prior);
  }

  for (const prior of input.existing) {
    if (incomingKeys.has(prior.FindingKey)) continue;
    if (prior.Status !== "Open") continue;
    if (!sameMode(prior, input.scan.groupingMode)) continue;
    if (incomingTeams.size > 0 && !incomingTeams.has(prior.AssignedTeam)) continue;
    buckets.potentiallyMissing.push(prior);
    if (input.closeMissing) {
      buckets.scannerVerified.push({
        ...markScannerVerified(prior),
        DataNote: `Not detected in ${input.scan.scanMonth} scan`,
        UpdatedOn: prior.UpdatedOn,
      });
    }
  }

  if (input.closeMissing) {
    buckets.scannerVerified = buckets.scannerVerified.filter((row) => {
      if (!buckets.potentiallyMissing.some((missing) => missing.FindingKey === row.FindingKey)) return true;
      return sameMode(row, input.scan.groupingMode);
    });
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
  for (const row of preview.buckets.seenAgain) next.set(row.FindingKey, row);
  for (const row of preview.buckets.unchanged) next.set(row.FindingKey, row);
  if (preview.closeMissing) {
    for (const row of preview.buckets.scannerVerified) next.set(row.FindingKey, row);
  } else {
    for (const row of preview.buckets.scannerVerified) next.set(row.FindingKey, row);
  }
  return [...next.values()];
}

export function importChangeCount(preview: ImportPreview): number {
  return (
    preview.buckets.new.length +
    preview.buckets.reopened.length +
    preview.buckets.seenAgain.length +
    preview.buckets.scannerVerified.length
  );
}

export function importSummary(preview: ImportPreview, added: number, updated: number): string {
  return `${preview.import.fileName}: ${added} added, ${updated} updated`;
}

function mergeSources(a: string, b: string): string {
  return [...new Set([...a.split(","), ...b.split(",")].map((s) => s.trim()).filter(Boolean))].join(", ");
}
