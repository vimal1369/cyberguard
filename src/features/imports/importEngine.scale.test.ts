import { describe, expect, it } from "vitest";
import type { ParsedTable } from "@/domain/parse-rows";
import { recommendedImportMode } from "@/domain/grouping";
import { DEVICE_FINDING_LIMIT } from "@/domain/models";
import { buildImportPreview } from "./importEngine";

function syntheticDeviceTable(rowCount: number): ParsedTable[] {
  const headers = ["Hostname", "Finding ID", "Title", "OS", "CVSS"];
  const rows = Array.from({ length: rowCount }, (_, i) => {
    const fix = i % 114;
    return {
      Hostname: `WS-${String(i).padStart(6, "0")}`,
      "Finding ID": `fix-${fix}`,
      Title: `Synthetic issue ${fix}`,
      OS: "Windows 11",
      CVSS: "6.5",
    };
  });
  return [{ sheetName: "Vulns", headers, rows }];
}

describe("large import preview", () => {
  it(
    "recommends grouped mode above device limit and finishes with stable keys",
    async () => {
    const count = 6_000;
    expect(recommendedImportMode(count)).toBe("GROUPED_BY_FIX");
    expect(count).toBeGreaterThan(DEVICE_FINDING_LIMIT);
    const tables = syntheticDeviceTable(count);
    const previewA = await buildImportPreview({
      tables,
      fileName: "large.csv",
      fileSize: count * 80,
      existing: [],
      mode: "GROUPED_BY_FIX",
      closeMissing: false,
    });
    const previewB = await buildImportPreview({
      tables,
      fileName: "large.csv",
      fileSize: count * 80,
      existing: [],
      mode: "GROUPED_BY_FIX",
      closeMissing: false,
    });
    const keysA = previewA.buckets.new.map((f) => f.FindingKey).sort();
    const keysB = previewB.buckets.new.map((f) => f.FindingKey).sort();
    expect(keysA).toEqual(keysB);
    expect(keysA.length).toBeGreaterThan(0);
    expect(keysA.length).toBeLessThan(count);
    },
    120_000,
  );
});