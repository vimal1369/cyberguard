import { MAX_TRACKER_ROWS } from "@/domain/models";

export function TrackerTruncationNotice({ truncated, total }: { truncated: boolean; total: number }) {
  if (!truncated) return null;
  return (
    <p role="status" className="rounded border border-amber-400 bg-amber-50 px-3 py-2 text-sm text-amber-950">
      Showing the first {MAX_TRACKER_ROWS.toLocaleString()} of {total.toLocaleString()} tracker rows. Narrow filters or
      export a report for the full set.
    </p>
  );
}