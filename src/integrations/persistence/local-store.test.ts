import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError } from "@/domain/models";
import { LocalWorkbookRepository, resetLocalWorkbook, seedLocalWorkbook } from "./local-store";
import { seedFindings } from "./seed";

describe("local workbook repository", () => {
  beforeEach(() => {
    localStorage.clear();
    resetLocalWorkbook();
  });

  it("starts empty with no sample data", async () => {
    const repo = new LocalWorkbookRepository();
    expect(await repo.listFindings()).toHaveLength(0);
  });

  it("pages at most 20,000 tracker rows", async () => {
    seedLocalWorkbook(seedFindings());
    const repo = new LocalWorkbookRepository();
    const rows = await repo.listFindings();
    expect(rows.length).toBeLessThanOrEqual(20_000);
    expect(rows.length).toBeGreaterThan(0);
  });

  it("AT-17 conflict when UpdatedOn does not match", async () => {
    seedLocalWorkbook(seedFindings());
    const repo = new LocalWorkbookRepository();
    const [row] = await repo.listFindings();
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
          buckets: {
            new: [],
            reopened: [],
            scannerVerified: [],
            seenAgain: [],
            unchanged: [],
            potentiallyMissing: [],
            newZeroDays: [],
            errors: [],
          },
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
