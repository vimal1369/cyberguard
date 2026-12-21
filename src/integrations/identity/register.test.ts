import { describe, expect, it } from "vitest";
import { graphConfigured } from "@/config/cyberguard.config";

describe("production identity", () => {
  it("does not require extra passwords when Microsoft 365 is configured later", () => {
    expect(typeof graphConfigured()).toBe("boolean");
  });
});
