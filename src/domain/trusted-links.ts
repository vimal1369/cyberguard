const TRUSTED_HOSTS = [
  "nvd.nist.gov",
  "cve.org",
  "cisa.gov",
  "first.org",
  "msrc.microsoft.com",
  "catalog.update.microsoft.com",
  "microsoft.com",
  "visualstudio.com",
  "mozilla.org",
  "firefox.com",
  "chromeenterprise.google",
  "chromereleases.googleblog.com",
  "google.com",
  "teamviewer.com",
  "zscaler.com",
  "nodejs.org",
  "postgresql.org",
  "oracle.com",
  "azul.com",
  "apache.org",
] as const;

function hostMatchesAllowlist(hostname: string, allowed: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  const a = allowed.toLowerCase();
  return h === a || h.endsWith(`.${a}`);
}

export function isTrustedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h.includes("xn--")) return false;
  return TRUSTED_HOSTS.some((allowed) => hostMatchesAllowlist(h, allowed));
}

export function sanitizeReferenceUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let candidate = trimmed.split(/\s|,|;/)[0] ?? "";
  if (!/^https?:\/\//i.test(candidate)) {
    if (candidate.startsWith("//")) candidate = `https:${candidate}`;
    else candidate = `https://${candidate}`;
  }
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol === "http:") url.protocol = "https:";
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!isTrustedHostname(url.hostname)) return null;
  return url.toString();
}

export function cveReferenceLinks(cves: string[], product = ""): string[] {
  const links: string[] = [];
  for (const cve of cves) {
    const nvd = sanitizeReferenceUrl(`https://nvd.nist.gov/vuln/detail/${cve}`);
    const cveOrg = sanitizeReferenceUrl(`https://www.cve.org/CVERecord?id=${cve}`);
    const kev = sanitizeReferenceUrl(`https://www.cisa.gov/known-exploited-vulnerabilities-catalog`);
    if (nvd) links.push(nvd);
    if (cveOrg) links.push(cveOrg);
    if (kev) links.push(kev);
    if (/microsoft|windows|\.net|visual studio/i.test(product)) {
      const msrc = sanitizeReferenceUrl(`https://msrc.microsoft.com/update-guide/vulnerability/${cve}`);
      if (msrc) links.push(msrc);
    }
  }
  return [...new Set(links)];
}

export const TRUSTED_HOST_LIST = TRUSTED_HOSTS;
