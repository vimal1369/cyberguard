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

  it("maps Tenable plugin.id API rows onto existing file-import keys", async () => {
    const filePreview = await buildImportPreview({
      tables: [
        {
          sheetName: "Nessus",
          headers: ["Host", "Plugin ID", "Name", "Risk"],
          rows: [{ Host: "db-client-01", "Plugin ID": "19506", Name: "Nessus Scan Information", Risk: "Low" }],
        },
      ],
      fileName: "nessus.csv",
      fileSize: 10,
      existing: [],
      mode: "PER_DEVICE",
      closeMissing: false,
    });
    const existing = filePreview.buckets.new;
    const apiPreview = await buildImportPreview({
      tables: [
        {
          sheetName: "Tenable VM",
          headers: ["asset.hostname", "plugin.id", "plugin.name", "severity", "finding.state"],
          rows: [
            {
              "asset.hostname": "db-client-01",
              "plugin.id": "19506",
              "plugin.name": "Nessus Scan Information",
              severity: "1",
              "finding.state": "OPEN",
            },
          ],
        },
      ],
      fileName: "Tenable VM sync",
      fileSize: 10,
      existing,
      mode: "PER_DEVICE",
      closeMissing: false,
    });
    expect(apiPreview.import.sourceFormat).toBe("tenable");
    expect(apiPreview.buckets.new).toHaveLength(0);
    expect(apiPreview.buckets.seenAgain.length + apiPreview.buckets.unchanged.length).toBe(1);
    expect(apiPreview.closeMissing).toBe(false);
    expect(apiPreview.buckets.scannerVerified).toHaveLength(0);
  });

  it("does not close missing items on an API-style pull", async () => {
    const existing = (
      await buildImportPreview({
        tables: parseCsvText(NESSUS_CSV),
        fileName: "nessus.csv",
        fileSize: 10,
        existing: [],
        mode: "PER_DEVICE",
        closeMissing: false,
      })
    ).buckets.new;
    const preview = await buildImportPreview({
      tables: [
        {
          sheetName: "CrowdStrike Spotlight",
          headers: ["host_info.hostname", "host_info.os_version", "cve.id", "cve.severity", "status"],
          rows: [
            {
              "host_info.hostname": "other-host",
              "host_info.os_version": "Windows 11",
              "cve.id": "CVE-2026-1",
              "cve.severity": "HIGH",
              status: "open",
            },
          ],
        },
      ],
      fileName: "CrowdStrike Spotlight sync",
      fileSize: 10,
      existing,
      mode: "PER_DEVICE",
      closeMissing: false,
    });
    expect(preview.buckets.potentiallyMissing.length).toBeGreaterThan(0);
    expect(preview.buckets.scannerVerified).toHaveLength(0);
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
