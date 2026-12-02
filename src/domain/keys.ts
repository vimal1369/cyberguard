import { TEAM_CODES, type AssignedTeam } from "./models";
import { shortSha256 } from "./hash";
import { normalizeHostname, productFamily } from "./normalize";

export function deviceFindingKey(hostname: string, findingId: string): string {
  const host = normalizeHostname(hostname) || "UNKNOWN-HOST";
  const id = findingId.trim() || "NO-ID";
  return `${host}__${id}`;
}

export async function groupedFindingKey(input: {
  team: AssignedTeam;
  product: string;
  findingId: string;
  cves: string[];
  title: string;
}): Promise<string> {
  const teamCode = TEAM_CODES[input.team];
  const family = productFamily(input.product) || "unknown-product";
  const cvePart = [...input.cves].sort().join(",");
  const fixIdentity = input.findingId.trim() || cvePart || input.title.trim().toLowerCase();
  const canonical = `${teamCode}|${family.toLowerCase()}|${fixIdentity.toLowerCase()}`;
  const hash = await shortSha256(canonical);
  return `FIX-${hash}-${teamCode}`;
}
