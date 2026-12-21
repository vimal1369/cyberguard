export const MAX_CELL_CHARS = 30_000;

export function truncateCell(value: string, max = MAX_CELL_CHARS): string {
  if (value.length <= max) return value;
  const parts = value.split(/,\s*/).filter(Boolean);
  if (parts.length <= 1) return `${value.slice(0, Math.max(0, max - 1))}…`;
  let kept = 0;
  let out = "";
  for (const part of parts) {
    const next = out ? `${out}, ${part}` : part;
    const remaining = parts.length - kept - 1;
    const suffix = remaining > 0 ? ` … +${remaining} more` : "";
    if ((next + suffix).length > max) break;
    out = next;
    kept += 1;
  }
  const remaining = parts.length - kept;
  return remaining > 0 ? `${out} … +${remaining} more` : out;
}

export function parseTruncatedCount(value: string): number | null {
  const match = value.match(/… \+(\d+) more$/);
  return match ? Number(match[1]) : null;
}
