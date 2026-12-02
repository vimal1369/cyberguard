import type { Finding, ImportPreview } from "./models";
import { MAX_TRACKER_ROWS } from "./models";
import { ValidationError } from "./models";
import { applyPreview } from "./reconciliation";

export function assertTrackerWithinLimit(rowCount: number): void {
  if (rowCount > MAX_TRACKER_ROWS) {
    throw new ValidationError(
      `This import would bring the tracker to ${rowCount} rows. The limit is ${MAX_TRACKER_ROWS}. Use grouped-by-fix mode or reduce scope.`,
    );
  }
}

export function previewHasMaterialImportChanges(preview: ImportPreview): boolean {
  const b = preview.buckets;
  return b.new.length > 0 || b.reopened.length > 0 || b.scannerVerified.length > 0;
}

export function nextTrackerAfterImport(existing: Finding[], preview: ImportPreview): Finding[] {
  const next = applyPreview(existing, preview);
  assertTrackerWithinLimit(next.length);
  return next;
}

/** Idempotent retry: same file fingerprint with nothing left to apply. */
export function isNoOpImportRetry(preview: ImportPreview, fingerprintAlreadyCommitted: boolean): boolean {
  if (!fingerprintAlreadyCommitted) return false;
  return !previewHasMaterialImportChanges(preview);
}