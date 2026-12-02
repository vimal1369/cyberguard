import { describe, expect, it } from "vitest";
import { parseCsvText } from "@/workers/parseFile";
import { CROWDSTRIKE_CSV, TENABLE_CSV } from "@/test/fixtures/scans";
import { normalizeTables } from "./parse-rows";
import { buildImportPreview } from "@/features/imports/importEngine";

describe("scanner format fixtures", () => {
  it("detects CrowdStrike layout and routes Endpoint", async () => {
    const tables = parseCsvText(CROWDSTRIKE_CSV);
    const normalized = normalizeTables(tables, "crowdstrike.csv");
    expect(normalized.format).toBe("crowdstrike");
    expect(normalized.mapping.hostname).toBeDefined();
    const preview = await buildImportPreview({
      tables,
      fileName: "crowdstrike.csv",
      fileSize: CROWDSTRIKE_CSV.length,
      existing: [],
      closeMissing: false,
    });
    expect(preview.import.sourceFormat).toBe("crowdstrike");
    expect(preview.buckets.new[0]?.AssignedTeam).toBe("Endpoint");
  });

  it("detects Tenable layout and routes Server", async () => {
    const tables = parseCsvText(TENABLE_CSV);
    const normalized = normalizeTables(tables, "tenable.csv");
    expect(normalized.format).toBe("tenable");
    const preview = await buildImportPreview({
      tables,
      fileName: "tenable.csv",
      fileSize: TENABLE_CSV.length,
      existing: [],
      closeMissing: false,
    });
    expect(preview.import.sourceFormat).toBe("tenable");
    expect(preview.buckets.new[0]?.AssignedTeam).toBe("Server");
  });
});