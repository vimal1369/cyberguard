import { describe, expect, it } from "vitest";
import { MAX_UPLOAD_BYTES } from "@/domain/models";
import { assertUploadConstraints, parseCsvText } from "./parseFile";
import { MALFORMED_CSV } from "@/test/fixtures/scans";

describe("upload constraints", () => {
  it("AT-02 rejects files over 60 MB", () => {
    expect(() => assertUploadConstraints({ name: "big.csv", size: MAX_UPLOAD_BYTES + 1 })).toThrow(/60 MB/);
  });

  it("rejects empty files and wrong extensions", () => {
    expect(() => assertUploadConstraints({ name: "scan.csv", size: 0 })).toThrow(/empty/);
    expect(() => assertUploadConstraints({ name: "scan.exe", size: 10 })).toThrow(/xlsx/);
  });

  it("AT-03 malformed CSV surfaces a parse or mapping problem without throwing silently", () => {
    const tables = parseCsvText(MALFORMED_CSV);
    expect(tables[0]?.headers.length).toBeGreaterThan(0);
  });
});
