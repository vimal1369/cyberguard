import { describe, expect, it } from "vitest";
import { deviceFindingKey, groupedFindingKey, isCompatibleFindingKey } from "./keys";

describe("keys", () => {
  it("device keys are host plus finding id", () => {
    expect(deviceFindingKey("w11-01.", "Plugin-9")).toBe("W11-01__Plugin-9");
  });

  it("removes slashes from device keys", () => {
    expect(deviceFindingKey("HOST/A", "CVE/1")).toBe("HOSTA__CVE1");
  });

  it("grouped keys are stable 8-hex hashes", () => {
    const a = groupedFindingKey({ team: "Endpoint", fixIdentity: "upgrade firefox" });
    const b = groupedFindingKey({ team: "Endpoint", fixIdentity: "upgrade firefox" });
    expect(a).toMatch(/^FIX-[0-9a-f]{8}-END$/);
    expect(a).toBe(b);
  });

  it("accepts live grouped and device keys", () => {
    expect(isCompatibleFindingKey("FIX-abcd1234-SRV")).toBe(true);
    expect(isCompatibleFindingKey("HOST__CVE-1")).toBe(true);
    expect(isCompatibleFindingKey("legacy-key")).toBe(false);
  });
});
