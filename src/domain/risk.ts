export interface RiskType {
  id: string;
  label: string;
  meaning: string;
}

export const RISK_CATALOG: RiskType[] = [
  {
    id: "rce",
    label: "Remote code execution",
    meaning:
      "An attacker could run their own code on the device, usually by luring a user to a malicious page, file or message, then install malware or ransomware or steal data.",
  },
  {
    id: "eop",
    label: "Privilege escalation",
    meaning:
      "A standard user or malware already on the device could gain administrator or SYSTEM rights and take full control.",
  },
  {
    id: "injection",
    label: "Command or path injection",
    meaning: "Crafted input could run system commands or read and write files outside the allowed location.",
  },
  {
    id: "bypass",
    label: "Access-control bypass",
    meaning:
      "Security checks can be skipped, letting an attacker reach functions or data they should not, or get past sign-in and 2FA.",
  },
  {
    id: "unsupported",
    label: "Unsupported version",
    meaning: "The vendor no longer ships security fixes for this version, so every newly found vulnerability stays open for good.",
  },
  {
    id: "info",
    label: "Information disclosure",
    meaning: "Memory contents, credentials, tokens or files could leak to an attacker and help a follow-on attack.",
  },
  {
    id: "input",
    label: "Improper input handling",
    meaning:
      "Unexpected input is not handled safely; depending on the code path it can crash the app, expose data or allow code execution.",
  },
  {
    id: "missing",
    label: "Missing security update",
    meaning:
      "Vulnerabilities the vendor has already published and fixed stay exploitable on this version, and attackers actively target known, unpatched flaws.",
  },
  {
    id: "spoof",
    label: "Spoofing",
    meaning:
      "Attackers could fake trusted content, addresses or prompts to trick users into giving up credentials or approving actions.",
  },
  {
    id: "dos",
    label: "Denial of service",
    meaning: "An attacker could crash or hang the application or service and disrupt users.",
  },
  {
    id: "config",
    label: "Insecure configuration",
    meaning:
      "A hardening gap that widens the attack surface; attackers commonly abuse such settings for lateral movement or interception.",
  },
];

const TITLE_RULES: Array<{ id: string; pattern: RegExp }> = [
  { id: "rce", pattern: /remote code|code execution|rce|arbitrary code|memory corruption/i },
  { id: "eop", pattern: /privilege|elevation of privilege|eop|sandbox escape/i },
  { id: "injection", pattern: /injection|path traversal|command injection/i },
  { id: "bypass", pattern: /bypass|authentication|authorization|access control/i },
  { id: "unsupported", pattern: /obsolete|unsupported|end of (life|support)|eol/i },
  { id: "info", pattern: /information disclosure|leak|sensitive data|memory leak/i },
  { id: "input", pattern: /input validation|buffer overflow|out[- ]of[- ]bounds/i },
  { id: "missing", pattern: /security update|missing patch|unpatched/i },
  { id: "spoof", pattern: /spoof/i },
  { id: "dos", pattern: /denial of service|dos|hang|crash/i },
  { id: "config", pattern: /misconfig|insecure config|hardening/i },
];

export function classifyRisks(title: string): string[] {
  const hits = TITLE_RULES.filter((r) => r.pattern.test(title)).map((r) => r.id);
  if (hits.length === 0) return ["missing"];
  return [...new Set(hits)];
}

export function formatRiskTypes(ids: string[], counts?: Record<string, number>): string {
  return ids.map((id) => `${id}:${counts?.[id] ?? 1}`).join(";");
}

export function parseRiskTypes(raw: string): Array<{ id: string; count: number; meta?: RiskType }> {
  if (!raw) return [];
  return raw.split(";").filter(Boolean).map((part) => {
    const [id, count] = part.split(":");
    const meta = RISK_CATALOG.find((r) => r.id === id);
    return { id: id ?? "", count: Number(count ?? 1) || 1, meta };
  });
}
