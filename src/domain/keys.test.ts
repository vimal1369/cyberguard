import { describe, expect, it } from "vitest";
import { deviceFindingKey, groupedFindingKey } from "./keys";

describe("keys", () => {
  it("device keys are host plus finding id", () => {
    expect(deviceFindingKey("w11-01.", "Plugin-9")).toBe("W11-01__Plugin-9");
  });

  it("grouped keys are stable for the same canonical input", async () => {
    const a = await groupedFindingKey({
      team: "Endpoint",
      product: "Mozilla Firefox 158.0.0.3",
      findingId: "firefox-159",
      cves: ["CVE-2026-1111"],
      title: "Firefox 159 security update",
    });
    const b = await groupedFindingKey({
      team: "Endpoint",
      product: "Mozilla Firefox 159",
      findingId: "firefox-159",
      cves: ["CVE-2026-1111"],
      title: "Firefox 159 security update",
    });
    expect(a).toMatch(/^FIX-[0-9a-f]{12}-END$/);
    expect(a).toBe(b);
  });
});
