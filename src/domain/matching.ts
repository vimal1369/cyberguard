import type { Finding, ImportMode } from "./models";
import { isGroupedKey } from "./keys";
import { normalizeHostname } from "./normalize";
import { titleFamily } from "./grouping";

export interface AmbiguousMatch {
  incomingKey: string;
  title: string;
  candidates: string[];
}

export function reuseEstablishedKeys(
  incoming: Finding[],
  existing: Finding[],
  mode: ImportMode,
): { findings: Finding[]; ambiguous: AmbiguousMatch[] } {
  const existingByKey = new Map(existing.map((row) => [row.FindingKey, row]));
  const used = new Set<string>();
  const findings: Finding[] = [];
  const ambiguous: AmbiguousMatch[] = [];

  for (const row of incoming) {
    if (existingByKey.has(row.FindingKey)) {
      findings.push(row);
      used.add(row.FindingKey);
      continue;
    }
    const candidates = existing.filter((prior) => !used.has(prior.FindingKey) && sameTrackedItem(row, prior, mode));
    if (candidates.length === 1) {
      const prior = candidates[0]!;
      used.add(prior.FindingKey);
      findings.push({ ...row, FindingKey: prior.FindingKey, TicketNumber: prior.TicketNumber || row.TicketNumber });
      continue;
    }
    if (candidates.length > 1) {
      ambiguous.push({
        incomingKey: row.FindingKey,
        title: row.Title,
        candidates: candidates.map((item) => item.FindingKey),
      });
      continue;
    }
    findings.push(row);
  }

  return { findings, ambiguous };
}

function sameTrackedItem(incoming: Finding, prior: Finding, mode: ImportMode): boolean {
  if (mode === "GROUPED_BY_FIX") {
    if (!isGroupedKey(prior.FindingKey) || incoming.AssignedTeam !== prior.AssignedTeam) return false;
    const incomingCves = cveSet(incoming.CVEList);
    const priorCves = cveSet(prior.CVEList);
    if (incomingCves.size && priorCves.size && [...incomingCves].some((cve) => priorCves.has(cve))) return true;
    return titleFamily(incoming.Title) === titleFamily(prior.Title);
  }
  if (isGroupedKey(prior.FindingKey)) return false;
  const sameId = Boolean(incoming.FindingID) && incoming.FindingID === prior.FindingID;
  const sameHost = normalizeHostname(incoming.Hostname) === normalizeHostname(prior.Hostname);
  const sameIp = Boolean(incoming.IPAddress) && incoming.IPAddress === prior.IPAddress;
  return sameId && (sameHost || sameIp);
}

function cveSet(value: string): Set<string> {
  return new Set(
    value
      .split(",")
      .map((part) => part.trim().toUpperCase())
      .filter(Boolean),
  );
}
