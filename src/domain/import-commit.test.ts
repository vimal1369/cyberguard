import { describe, expect, it } from "vitest";
import { MAX_TRACKER_ROWS, ValidationError } from "./models";
import { assertTrackerWithinLimit, nextTrackerAfterImport } from "./import-commit";
import type { Finding, ImportPreview } from "./models";
import { LocalWorkbookRepository, resetLocalWorkbook } from "@/integrations/persistence/local-store";

function emptyPreview(fingerprint: string): ImportPreview {
  return {
    import: {
      sourceFormat: "generic",
      scanMonth: "2026-11",
      fileFingerprint: fingerprint,
      fileName: "t.csv",
      rowCount: 0,
      groupingMode: "PER_DEVICE",
      mapping: {},
    },
    buckets: { new: [], reopened: [], scannerVerified: [], unchanged: [], potentiallyMissing: [], errors: [] },
    closeMissing: false,
    counts: { parsed: 0, invalid: 0, duplicates: 0 },
  };
}

function fakeFinding(key: string): Finding {
  return {
    FindingKey: key,
    ScanMonth: "2026-11",
    Hostname: key,
    IPAddress: "",
    OperatingSystem: "Windows 11",
    DeviceType: "Workstation",
    AssignedTeam: "Endpoint",
    FindingID: key,
    Title: key,
    Product: "",
    Severity: "Low",
    CVSS: "",
    ExploitAvailable: "No",
    ZeroDay: "No",
    Priority: "Low",
    Sources: "test",
    ReportedDate: "2026-11-01T00:00:00+00:00",
    LastSeen: "2026-11-01T00:00:00+00:00",
    DueDate: "2026-12-01T00:00:00+00:00",
    Status: "Open",
    MitigatedDate: "",
    MitigatedBy: "",
    AllowedDate: "",
    AllowedBy: "",
    AllowedReason: "",
    TicketNumber: "",
    MitigationSteps: "",
    ReferenceLink: "",
    DataNote: "",
    AffectedAssets: "",
    CVEList: "",
    RiskTypes: "",
    MitigatedAt: "",
    MitigatedByEmail: "",
    AllowedAt: "",
    AllowedByEmail: "",
    UpdatedOn: "1",
  };
}

describe("import commit guards", () => {
  it("rejects tracker above 20,000 rows", () => {
    expect(() => assertTrackerWithinLimit(MAX_TRACKER_ROWS + 1)).toThrow(ValidationError);
  });

  it("idempotent commit does not duplicate activity", async () => {
    localStorage.clear();
    resetLocalWorkbook();
    const repo = new LocalWorkbookRepository();
    const actor = {
      userId: "u",
      displayName: "T",
      email: "t@t.t",
      jobTitle: "",
      source: "local" as const,
      role: "company_admin" as const,
      companyId: "acme",
      companyName: "Acme",
    };
    const preview = emptyPreview("abc");
    preview.buckets.new.push(fakeFinding("NEW1"));
    await repo.commitImport(preview, actor);
    const before = await repo.listActivity();
    await repo.commitImport(preview, actor);
    const after = await repo.listActivity();
    expect(after).toHaveLength(before.length);
  });

  it("rejects import that exceeds ceiling", () => {
    const existing = Array.from({ length: MAX_TRACKER_ROWS }, (_, i) => fakeFinding(`K${i}`));
    const preview = emptyPreview("big");
    preview.buckets.new.push(fakeFinding("ONE_MORE"));
    expect(() => nextTrackerAfterImport(existing, preview)).toThrow(ValidationError);
  });
});