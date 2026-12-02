/**
 * Operational rule from the source document — not a universal definition of zero-day.
 * Auto-flag when: CVE exists AND public exploit exists AND scanner reports no vendor fix.
 */
export function autoFlagZeroDay(input: {
  cves: string[];
  exploitAvailable: boolean | null;
  vendorFixAvailable: boolean | null;
}): boolean {
  return input.cves.length > 0 && input.exploitAvailable === true && input.vendorFixAvailable === false;
}

export function parseVendorFixAvailable(solution: string, explicit: boolean | null): boolean | null {
  if (explicit !== null) return explicit;
  const s = solution.toLowerCase();
  if (!s) return null;
  if (
    /no (vendor )?fix/.test(s) ||
    /no patch/.test(s) ||
    /unpatched/.test(s) ||
    /no vendor (solution|remediation)/.test(s)
  ) {
    return false;
  }
  if (/upgrade|update|patch|apply|install the latest/.test(s)) return true;
  return null;
}
