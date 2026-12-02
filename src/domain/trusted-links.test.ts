import { describe, expect, it } from "vitest";
import { sanitizeReferenceUrl } from "./trusted-links";

describe("trusted links", () => {
  it("AT-15 rejects lookalike and unsafe URLs", () => {
    expect(sanitizeReferenceUrl("https://nvd.nist.gov.evil.example/vuln")).toBeNull();
    expect(sanitizeReferenceUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeReferenceUrl("http://evil.teamviewer.com.attacker.test")).toBeNull();
    expect(sanitizeReferenceUrl("https://not-trusted.example/advisory")).toBeNull();
  });

  it("upgrades trusted http to https and allows subdomains", () => {
    expect(sanitizeReferenceUrl("http://nvd.nist.gov/vuln/detail/CVE-2024-0001")).toBe(
      "https://nvd.nist.gov/vuln/detail/CVE-2024-0001",
    );
    expect(sanitizeReferenceUrl("https://www.mozilla.org/firefox")).toContain("https://www.mozilla.org/");
  });
});
