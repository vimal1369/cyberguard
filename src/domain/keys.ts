import { TEAM_CODES, type AssignedTeam } from "./models";
import { shortSha256 } from "./hash";
import { normalizeHostname } from "./normalize";

function urlSafe(value: string): string {
  return value.replace(/[/\\]/g, "").trim();
}

export function deviceFindingKey(hostname: string, findingId: string): string {
  const host = urlSafe(normalizeHostname(hostname) || "UNKNOWN-HOST");
  const id = urlSafe(findingId.trim() || "NO-ID");
  return `${host}__${id}`;
}

export function groupedFindingKey(input: { team: AssignedTeam; fixIdentity: string }): string {
  const teamCode = TEAM_CODES[input.team];
  const hash = shortSha256(`${teamCode}|${input.fixIdentity.trim().toLowerCase()}`);
  return `FIX-${hash}-${teamCode}`;
}

export function isGroupedKey(key: string): boolean {
  return key.startsWith("FIX-");
}

export function isCompatibleFindingKey(key: string): boolean {
  if (/^FIX-[0-9a-f]{8}-(SRV|END|VM|TRI)$/.test(key)) return true;
  return Boolean(key) && key.includes("__") && !key.includes("/") && !key.includes("\\");
}

export function incompatibleExistingKeys(keys: string[]): string[] {
  return keys.filter((key) => key && !isCompatibleFindingKey(key));
}
