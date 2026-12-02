import { describe, expect, it } from "vitest";
import { autoFlagZeroDay, parseVendorFixAvailable } from "./zero-day";

describe("zero-day operational rule", () => {
  it("flags when CVE + exploit + no vendor fix", () => {
    expect(
      autoFlagZeroDay({
        cves: ["CVE-2026-3333"],
        exploitAvailable: true,
        vendorFixAvailable: false,
      }),
    ).toBe(true);
  });

  it("does not flag without a CVE", () => {
    expect(
      autoFlagZeroDay({
        cves: [],
        exploitAvailable: true,
        vendorFixAvailable: false,
      }),
    ).toBe(false);
  });

  it("parses no vendor fix from solution text", () => {
    expect(parseVendorFixAvailable("No vendor fix available", null)).toBe(false);
    expect(parseVendorFixAvailable("Upgrade to the latest release", null)).toBe(true);
  });
});
