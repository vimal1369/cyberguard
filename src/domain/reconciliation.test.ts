import { describe, expect, it } from "vitest";
import { applyPreview, previewReconciliation } from "./reconciliation";
import type { Finding, ScanImport } from "./models";

function finding(over: Partial<Finding>): Finding {
  return {
    FindingKey: "K",
    ScanMonth: "2026-11",
    Hostname: "H",
    IPAddress: "",
    OperatingSystem: "Windows 11",
    DeviceType: "Workstation",
    AssignedTeam: "Endpoint",
    FindingID: "1",
    Title: "T",
    Product: "P",
    Severity: "High",
    CVSS: "8",
    ExploitAvailable: "No",
    ZeroDay: "No",
    Priority: "High",
    Sources: "scan",
    ReportedDate: "2026-11-01T00:00:00.000Z",
    LastSeen: "2026-11-04T00:00:00.000Z",
    DueDate: "2026-12-01T00:00:00.000Z",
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
    AffectedAssets: "H",
    CVEList: "",
    RiskTypes: "",
    MitigatedAt: "",
    MitigatedByEmail: "",
    AllowedAt: "",
    AllowedByEmail: "",
    UpdatedOn: "1",
    ...over,
  };
}

const scan: ScanImport = {
  sourceFormat: "rapid7",
  scanMonth: "2026-11",
  fileFingerprint: "abc",
  fileName: "scan.csv",
  rowCount: 1,
  groupingMode: "PER_DEVICE",
  mapping: {},
};

describe("reconciliation", () => {
  it("AT-12 reimport unchanged does not duplicate keys", () => {
    const existing = [finding({ FindingKey: "A" })];
    const incoming = [finding({ FindingKey: "A", LastSeen: "2026-11-20T00:00:00.000Z" })];
    const preview = previewReconciliation({ incoming, existing, scan, closeMissing: false });
    expect(preview.buckets.new).toHaveLength(0);
    expect(preview.buckets.seenAgain.length + preview.buckets.unchanged.length).toBe(1);
    const applied = applyPreview(existing, preview);
    expect(applied).toHaveLength(1);
  });

  it("AT-13 reimport of previously mitigated item reopens it", () => {
    const existing = [finding({ FindingKey: "A", Status: "Mitigated", MitigatedBy: "Ada" })];
    const incoming = [finding({ FindingKey: "A", LastSeen: "2026-12-04", ScanMonth: "2026-12" })];
    const preview = previewReconciliation({ incoming, existing, scan, closeMissing: false });
    expect(preview.buckets.reopened[0]?.Status).toBe("Open");
    expect(preview.buckets.reopened[0]?.MitigatedBy).toBe("");
  });

  it("AT-14 missing items stay listed unless close-missing is confirmed", () => {
    const existing = [finding({ FindingKey: "GONE", Status: "Open" })];
    const previewOff = previewReconciliation({ incoming: [], existing, scan, closeMissing: false });
    expect(previewOff.buckets.potentiallyMissing).toHaveLength(1);
    expect(previewOff.buckets.scannerVerified).toHaveLength(0);
    const previewOn = previewReconciliation({ incoming: [], existing, scan, closeMissing: true });
    expect(previewOn.buckets.scannerVerified[0]?.MitigatedBy).toBe("Scanner verified");
  });
});
