import { cveReferenceLinks, sanitizeReferenceUrl } from "./trusted-links";

export interface ProductGuidance {
  match: RegExp;
  product: string;
  vendor: string;
  sourceName: string;
  targetVersion: string;
  downloadUrl: string;
  advisoryUrl: string;
  downloadLabel: "Download update" | "Get update from catalog" | "Open fix guide" | "Open update page";
  noPublicDownload?: string;
}

const CATALOG: ProductGuidance[] = [
  {
    match: /firefox/i,
    product: "Mozilla Firefox",
    vendor: "Mozilla",
    sourceName: "Mozilla",
    targetVersion: "Latest version",
    downloadUrl: "https://www.firefox.com/en-US/download/all/",
    advisoryUrl: "https://www.mozilla.org/en-US/security/advisories/",
    downloadLabel: "Download update",
  },
  {
    match: /microsoft edge|\bedge\b/i,
    product: "Microsoft Edge",
    vendor: "Microsoft",
    sourceName: "Microsoft",
    targetVersion: "Latest version",
    downloadUrl: "https://www.microsoft.com/en-us/edge/business/download",
    advisoryUrl: "https://learn.microsoft.com/en-us/deployedge/microsoft-edge-relnotes-security",
    downloadLabel: "Download update",
  },
  {
    match: /chrome|chromium/i,
    product: "Google Chrome",
    vendor: "Google",
    sourceName: "Google",
    targetVersion: "Latest version",
    downloadUrl: "https://chromeenterprise.google/download/",
    advisoryUrl: "https://chromereleases.googleblog.com/",
    downloadLabel: "Download update",
  },
  {
    match: /teamviewer/i,
    product: "TeamViewer",
    vendor: "TeamViewer",
    sourceName: "TeamViewer",
    targetVersion: "Latest version",
    downloadUrl: "https://www.teamviewer.com/en/download/windows/",
    advisoryUrl: "https://www.teamviewer.com/en/resources/trust-center/security-bulletins/",
    downloadLabel: "Download update",
  },
  {
    match: /zscaler/i,
    product: "Zscaler Client Connector",
    vendor: "Zscaler",
    sourceName: "Zscaler",
    targetVersion: "See vendor guidance",
    downloadUrl: "",
    advisoryUrl: "https://www.zscaler.com/",
    downloadLabel: "Open fix guide",
    noPublicDownload: "Deploy the update from your Zscaler admin portal",
  },
  {
    match: /visual studio code|vscode/i,
    product: "Visual Studio Code",
    vendor: "Microsoft",
    sourceName: "Microsoft",
    targetVersion: "Latest version",
    downloadUrl: "https://code.visualstudio.com/download",
    advisoryUrl: "https://code.visualstudio.com/updates",
    downloadLabel: "Download update",
  },
  {
    match: /visual studio/i,
    product: "Visual Studio",
    vendor: "Microsoft",
    sourceName: "Microsoft",
    targetVersion: "Latest version",
    downloadUrl: "https://visualstudio.microsoft.com/downloads/",
    advisoryUrl: "https://learn.microsoft.com/en-us/visualstudio/releases/2022/release-notes",
    downloadLabel: "Download update",
  },
  {
    match: /microsoft 365|office 365|microsoft office/i,
    product: "Microsoft 365 Apps",
    vendor: "Microsoft",
    sourceName: "Microsoft",
    targetVersion: "Latest version",
    downloadUrl: "https://learn.microsoft.com/en-us/officeupdates/update-history-microsoft365-apps-by-date",
    advisoryUrl: "https://learn.microsoft.com/en-us/officeupdates/microsoft365-apps-security-updates",
    downloadLabel: "Open update page",
  },
  {
    match: /\.net|dotnet/i,
    product: ".NET",
    vendor: "Microsoft",
    sourceName: "Microsoft",
    targetVersion: "Latest version",
    downloadUrl: "https://dotnet.microsoft.com/en-us/download",
    advisoryUrl: "https://msrc.microsoft.com/update-guide",
    downloadLabel: "Download update",
  },
  {
    match: /node\.?js/i,
    product: "Node.js",
    vendor: "Node.js",
    sourceName: "Node.js",
    targetVersion: "Latest version",
    downloadUrl: "https://nodejs.org/en/download",
    advisoryUrl: "https://nodejs.org/en/blog/vulnerability",
    downloadLabel: "Download update",
  },
  {
    match: /postgresql|postgres/i,
    product: "PostgreSQL",
    vendor: "PostgreSQL",
    sourceName: "PostgreSQL",
    targetVersion: "Latest version",
    downloadUrl: "https://www.postgresql.org/download/",
    advisoryUrl: "https://www.postgresql.org/support/security/",
    downloadLabel: "Download update",
  },
  {
    match: /zulu|azul/i,
    product: "Azul Zulu",
    vendor: "Azul",
    sourceName: "Azul",
    targetVersion: "Latest version",
    downloadUrl: "https://www.azul.com/downloads/",
    advisoryUrl: "https://www.azul.com/downloads/",
    downloadLabel: "Download update",
  },
  {
    match: /oracle java|\bjava\b|jdk|jre/i,
    product: "Oracle Java",
    vendor: "Oracle",
    sourceName: "Oracle",
    targetVersion: "Latest version",
    downloadUrl: "https://www.oracle.com/java/technologies/downloads/",
    advisoryUrl: "https://www.oracle.com/security-alerts/",
    downloadLabel: "Download update",
  },
  {
    match: /log4j/i,
    product: "Apache Log4j",
    vendor: "Apache",
    sourceName: "Apache",
    targetVersion: "Latest version",
    downloadUrl: "https://logging.apache.org/log4j/2.x/download.html",
    advisoryUrl: "https://logging.apache.org/log4j/2.x/security.html",
    downloadLabel: "Download update",
  },
  {
    match: /defender/i,
    product: "Microsoft Defender",
    vendor: "Microsoft",
    sourceName: "Microsoft",
    targetVersion: "Latest version",
    downloadUrl: "https://www.microsoft.com/en-us/wdsi/defenderupdates",
    advisoryUrl: "https://msrc.microsoft.com/update-guide",
    downloadLabel: "Download update",
  },
  {
    match: /windows/i,
    product: "Microsoft Windows",
    vendor: "Microsoft",
    sourceName: "Microsoft",
    targetVersion: "Latest version",
    downloadUrl: "https://www.catalog.update.microsoft.com/Home.aspx",
    advisoryUrl: "https://msrc.microsoft.com/update-guide",
    downloadLabel: "Get update from catalog",
  },
];

const WINDOWS_GUIDES: Array<{ match: RegExp; title: string; url: string; steps: string[] }> = [
  {
    match: /smb\s*v?1/i,
    title: "SMBv1",
    url: "https://learn.microsoft.com/en-us/windows-server/storage/file-server/troubleshoot/detect-enable-and-disable-smbv1-v2-v3",
    steps: ["Disable SMBv1 on affected devices.", "Confirm dependent legacy systems no longer require SMBv1.", "Rescan to confirm"],
  },
  {
    match: /\blaps\b/i,
    title: "LAPS",
    url: "https://learn.microsoft.com/en-us/windows-server/identity/laps/laps-overview",
    steps: ["Deploy Windows LAPS.", "Confirm local administrator passwords are rotated.", "Rescan to confirm"],
  },
  {
    match: /rdp|remote desktop/i,
    title: "RDP",
    url: "https://learn.microsoft.com/en-us/windows-server/remote/remote-desktop-services/rds-plan-access-from-anywhere",
    steps: ["Restrict RDP exposure.", "Require Network Level Authentication.", "Rescan to confirm"],
  },
  {
    match: /print spooler/i,
    title: "Print Spooler",
    url: "https://learn.microsoft.com/en-us/troubleshoot/windows-server/printing/print-spooler-service-not-running",
    steps: ["Disable Print Spooler where printing is not required.", "Apply current cumulative updates.", "Rescan to confirm"],
  },
  {
    match: /tls\s*1\.[01]/i,
    title: "TLS 1.0/1.1",
    url: "https://learn.microsoft.com/en-us/windows-server/security/tls/tls-registry-settings",
    steps: ["Disable TLS 1.0 and TLS 1.1.", "Enable TLS 1.2 or later.", "Rescan to confirm"],
  },
  {
    match: /\.net/i,
    title: ".NET",
    url: "https://learn.microsoft.com/en-us/dotnet/framework/install/",
    steps: ["Install the current supported .NET release.", "Remove unsupported .NET versions.", "Rescan to confirm"],
  },
  {
    match: /kernel|elevation of privilege|privilege escalation/i,
    title: "Kernel elevation",
    url: "https://msrc.microsoft.com/update-guide",
    steps: ["Install the current Windows cumulative update.", "Restart the device.", "Rescan to confirm"],
  },
  {
    match: /cumulative update|windows.+security update|security update.+windows/i,
    title: "Cumulative updates",
    url: "https://www.catalog.update.microsoft.com/Home.aspx",
    steps: ["Install the latest cumulative update for this Windows version.", "Restart the device.", "Rescan to confirm"],
  },
  {
    match: /real-time protection|defender/i,
    title: "Defender real-time protection",
    url: "https://learn.microsoft.com/en-us/microsoft-365/security/defender-endpoint/configure-real-time-protection-microsoft-defender-antivirus",
    steps: ["Turn on Microsoft Defender real-time protection.", "Confirm tamper protection is enabled.", "Rescan to confirm"],
  },
  {
    match: /cipher/i,
    title: "Ciphers",
    url: "https://learn.microsoft.com/en-us/windows-server/security/tls/tls-registry-settings",
    steps: ["Disable weak cipher suites.", "Keep TLS 1.2 or later enabled.", "Rescan to confirm"],
  },
  {
    match: /firewall/i,
    title: "Firewall",
    url: "https://learn.microsoft.com/en-us/windows/security/operating-system-security/network-security/windows-firewall/",
    steps: ["Turn on Windows Firewall for all profiles.", "Remove unnecessary inbound rules.", "Rescan to confirm"],
  },
  {
    match: /unsupported|end of (support|life)|obsolete/i,
    title: "Unsupported OS",
    url: "https://learn.microsoft.com/en-us/lifecycle/",
    steps: ["Upgrade to a supported Windows release.", "Retire devices that cannot be upgraded.", "Rescan to confirm"],
  },
];

export function lookupGuidance(product: string, title: string): ProductGuidance | null {
  const hay = `${product} ${title}`;
  return CATALOG.find((item) => item.match.test(hay)) ?? null;
}

export function parseInstalledVersion(text: string): string {
  const match = text.match(/\b(\d+(?:\.\d+){1,4})\b/);
  return match?.[1] ?? "";
}

export function parseTargetVersion(text: string): string {
  const patterns = [
    /upgrade to[^\d]{0,40}version\s+([0-9][0-9A-Za-z._-]*)/i,
    /version\s+([0-9][0-9A-Za-z._-]*)\s+or later/i,
    /and\s*<\s*([0-9][0-9A-Za-z._-]*)/i,
    /fixed in(?:\s+\w+)?\s+([0-9][0-9A-Za-z._-]*)/i,
    /(?:upgrade|update).{0,40}?\b([0-9]+(?:\.[0-9]+){0,4})\b/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1];
  }
  return "";
}

export function extractKbNumbers(text: string, os: string): string[] {
  const kbs = [...text.matchAll(/\bKB\d{6,8}\b/gi)].map((match) => match[0]!.toUpperCase());
  const unique = [...new Set(kbs)];
  if (!os) return unique;
  const family = os.toLowerCase();
  return unique.filter((kb) => {
    const idx = text.toUpperCase().indexOf(kb);
    const window = text.slice(Math.max(0, idx - 80), idx + 80).toLowerCase();
    if (family.includes("windows 11")) return !window.includes("windows 10") || window.includes("windows 11");
    if (family.includes("windows 10")) return !window.includes("windows 11") || window.includes("windows 10");
    return true;
  });
}

export function extractMfsaIds(text: string): string[] {
  return [...new Set([...text.matchAll(/\bMFSA\d{4}-\d+\b/gi)].map((match) => match[0]!.toUpperCase()))];
}

export function solutionSteps(solution: string): string[] {
  const parts = solution
    .split(/\n+|(?<=\.)\s+(?=[A-Z])/)
    .map((part) => part.replace(/^\d+[.)]\s*/, "").trim())
    .filter(Boolean);
  const steps = parts.length ? parts : solution.trim() ? [solution.trim()] : ["See vendor guidance"];
  if (!steps[steps.length - 1]?.toLowerCase().includes("rescan to confirm")) steps.push("Rescan to confirm");
  return steps;
}

export function windowsGuide(title: string, os: string) {
  if (!/windows/i.test(`${title} ${os}`)) return null;
  return WINDOWS_GUIDES.find((guide) => guide.match.test(title)) ?? null;
}

export function productContext(product: string, title: string, os: string): string {
  const hay = `${product} ${title}`.toLowerCase();
  if (/firefox|chrome|edge|browser/.test(hay)) {
    return "Browsers open untrusted internet content all day, so unpatched browser flaws are one of the most common ways attackers get in.";
  }
  if (/teamviewer|rdp|remote/.test(hay)) return "Remote-access tools can hand an attacker interactive control of the device.";
  if (/defender|zscaler|crowdstrike|agent/.test(hay)) return "Security and network agents run with high privileges.";
  if (/office|microsoft 365|outlook|word|excel/.test(hay)) return "Malicious Office documents are a leading phishing payload.";
  if (/visual studio|node|developer/.test(hay)) return "Developer tools hold code and secrets (supply-chain risk).";
  if (/\.net|java|runtime/.test(hay)) return "Every app on a runtime inherits its flaws.";
  if (/postgres|sql|database/.test(hay)) return "Database flaws expose business data.";
  if (/log4j|library/.test(hay)) return "Libraries spread one flaw widely (Log4Shell).";
  if (/windows|linux|ubuntu|operating/.test(`${hay} ${os}`.toLowerCase())) {
    return "Operating-system flaws affect every application on the device.";
  }
  return "Unpatched software on this device can be used as a foothold for later attacks.";
}

export interface TrustedSource {
  kind: "download" | "advisory" | "guide";
  label: string;
  source: string;
  url: string;
}

export function buildFixGuidance(input: {
  product: string;
  title: string;
  scannerSolution: string;
  cves: string[];
  os?: string;
  referenceLink?: string;
}): {
  steps: string;
  lead: string;
  numbered: string[];
  referenceLink: string;
  sources: TrustedSource[];
  blockedLinks: number;
  uncertainty: boolean;
  targetVersion: string;
  downloadUrl: string;
  downloadLabel: ProductGuidance["downloadLabel"];
  sourceName: string;
  noPublicDownload: string;
} {
  const hit = lookupGuidance(input.product, input.title);
  const guide = windowsGuide(input.title, input.os ?? "");
  const numbered = guide ? guide.steps : solutionSteps(input.scannerSolution);
  const sources: TrustedSource[] = [];
  const add = (kind: TrustedSource["kind"], label: string, source: string, url: string) => {
    const trusted = sanitizeReferenceUrl(url);
    if (trusted) sources.push({ kind, label, source, url: trusted });
  };
  if (hit?.downloadUrl) add("download", hit.downloadLabel, hit.sourceName, hit.downloadUrl);
  if (hit?.advisoryUrl) add("advisory", `${hit.product} advisory`, hit.sourceName, hit.advisoryUrl);
  if (guide) add("guide", guide.title, "Microsoft Learn", guide.url);
  for (const kb of extractKbNumbers(`${input.scannerSolution} ${input.title}`, input.os ?? "")) {
    add("download", kb, "Microsoft Update Catalog", `https://www.catalog.update.microsoft.com/Search.aspx?q=${kb}`);
  }
  for (const mfsa of extractMfsaIds(`${input.title} ${input.scannerSolution}`)) {
    add("advisory", mfsa, "Mozilla", `https://www.mozilla.org/en-US/security/advisories/${mfsa.toLowerCase()}/`);
  }
  for (const url of cveReferenceLinks(input.cves, input.product)) {
    const host = new URL(url).hostname;
    const label = host.includes("nvd.nist.gov")
      ? "NVD"
      : host.includes("cve.org")
        ? "CVE.org"
        : host.includes("cisa.gov")
          ? "CISA KEV"
          : host.includes("msrc.microsoft.com")
            ? "MSRC"
            : host;
    add("advisory", label, label, url);
  }
  const rawLinks = (input.referenceLink ?? "").split(/[\s,;]+/).filter(Boolean);
  let blockedLinks = 0;
  for (const raw of rawLinks) {
    if (!sanitizeReferenceUrl(raw)) blockedLinks += 1;
    else add("guide", "Scan reference", new URL(sanitizeReferenceUrl(raw)!).hostname, raw);
  }
  const kbs = extractKbNumbers(`${input.scannerSolution} ${input.title}`, input.os ?? "");
  const targetVersion =
    parseTargetVersion(input.scannerSolution) || (kbs.length ? kbs.join(", ") : hit?.targetVersion || "See vendor guidance");
  const downloadUrl = sanitizeReferenceUrl(hit?.downloadUrl || "") ?? sources[0]?.url ?? "";
  return {
    steps: numbered.map((step, index) => `${index + 1}. ${step}`).join("\n"),
    lead: numbered[0] ?? "Follow the vendor guidance.",
    numbered,
    referenceLink: downloadUrl,
    sources,
    blockedLinks,
    uncertainty: !hit,
    targetVersion,
    downloadUrl,
    downloadLabel: kbs.length && !hit?.downloadUrl ? "Get update from catalog" : (hit?.downloadLabel ?? "Open fix guide"),
    sourceName: hit?.sourceName ?? "Vendor",
    noPublicDownload: hit?.noPublicDownload ?? (downloadUrl ? "" : "No public download — follow the vendor guidance"),
  };
}
