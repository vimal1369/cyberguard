import { describe, expect, it } from "vitest";
import { sha256Hex, shortSha256 } from "./hash";

describe("sha256", () => {
  it("matches the NIST abc vector", () => {
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(shortSha256("abc")).toBe("ba7816bf");
  });
});
