import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, MAX_TRACKER_ROWS } from "@/domain/models";
import { LocalWorkbookRepository, resetLocalWorkbook } from "./local-store";
import { seedFindings } from "./seed";

describe("local workbook repository", () => {
  beforeEach(() => {
    localStorage.clear();
    resetLocalWorkbook();
  });

  it("pages at most 20,000 tracker rows", async () => {
    const repo = new LocalWorkbookRepository();
    const page = await repo.listFindings();
    expect(page.findings.length).toBeLessThanOrEqual(MAX_TRACKER_ROWS);
    expect(page.findings.length).toBeGreaterThan(0);
    expect(page.truncated).toBe(false);
  });

  it("AT-17 conflict when UpdatedOn does not match", async () => {
    const repo = new LocalWorkbookRepository();
    const { findings: listed } = await repo.listFindings();
    const [row] = listed;
    if (!row) throw new Error("missing seed");
    await expect(repo.updateFinding({ ...row, Title: "changed" }, "stale-token")).rejects.toBeInstanceOf(ConflictError);
  });

  it("AT-19 failed writes do not claim success", async () => {
    const repo = new LocalWorkbookRepository(true);
    await expect(
      repo.commitImport(
        {
          import: {
            sourceFormat: "generic",
            scanMonth: "2026-11",
            fileFingerprint: "x",
            fileName: "a.csv",
            rowCount: 0,
            groupingMode: "PER_DEVICE",
            mapping: {},
          },
          buckets: { new: [], reopened: [], scannerVerified: [], unchanged: [], potentiallyMissing: [], errors: [] },
          closeMissing: false,
          counts: { parsed: 0, invalid: 0, duplicates: 0 },
        },
        {
          userId: "user-a",
          displayName: "A",
          email: "a@b.c",
          jobTitle: "",
          source: "local",
          role: "company_admin",
          companyId: "acme",
          companyName: "Acme",
        },
      ),
    ).rejects.toThrow(/write failed/i);
  });

  it("seed matches expected table shape", () => {
    expect(seedFindings()[0]).toHaveProperty("FindingKey");
    expect(Object.keys(seedFindings()[0] ?? {})).toHaveLength(37);
  });
});
