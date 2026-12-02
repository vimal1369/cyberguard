import { describe, expect, it } from "vitest";
import { parseCsvText } from "@/workers/parseFile";
import { GENERIC_MAPPED_CSV, NESSUS_CSV, RAPID7_CSV, ZERO_DAY_CSV } from "@/test/fixtures/scans";
import { buildImportPreview } from "./importEngine";

describe("import engine", () => {
  it("routes mixed Rapid7-style rows", async () => {
    const tables = parseCsvText(RAPID7_CSV);
    const preview = await buildImportPreview({
      tables,
      fileName: "rapid7.csv",
      fileSize: RAPID7_CSV.length,
      existing: [],
      closeMissing: false,
    });
    const teams = preview.buckets.new.map((f) => f.AssignedTeam).sort();
    expect(teams).toEqual(["Endpoint", "Server", "Unassigned", "Virtual Machine"].sort());
    expect(preview.import.sourceFormat).toBe("rapid7");
  });

  it("AT-08 maps CVSS-only Nessus-style Critical on Windows 11 as Endpoint", async () => {
    const preview = await buildImportPreview({
      tables: parseCsvText(NESSUS_CSV),
      fileName: "nessus.csv",
      fileSize: 10,
      existing: [],
      closeMissing: false,
    });
    const row = preview.buckets.new[0];
    expect(row?.AssignedTeam).toBe("Endpoint");
    expect(row?.DataNote).toMatch(/DB-\/APP-/);
    expect(row?.Severity).toBe("Critical");
  });

  it("AT-09 auto zero-day from operational rule", async () => {
    const preview = await buildImportPreview({
      tables: parseCsvText(ZERO_DAY_CSV),
      fileName: "zd.csv",
      fileSize: 10,
      existing: [],
      closeMissing: false,
    });
    expect(preview.buckets.new[0]?.ZeroDay).toBe("Yes");
    expect(preview.buckets.new[0]?.Priority).toBe("High");
  });

  it("generic mapping still imports hostname + title", async () => {
    const preview = await buildImportPreview({
      tables: parseCsvText(GENERIC_MAPPED_CSV),
      fileName: "generic.csv",
      fileSize: 10,
      existing: [],
      closeMissing: false,
    });
    expect(preview.buckets.new[0]?.Severity).toBe("Critical");
    expect(preview.buckets.new[0]?.AssignedTeam).toBe("Endpoint");
  });
});
