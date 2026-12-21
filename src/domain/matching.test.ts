import { describe, expect, it } from "vitest";
import { reuseEstablishedKeys } from "./matching";
import type { Finding } from "./models";

function finding(over: Partial<Finding>): Finding {
  return {
    FindingKey: "HOST__1",
    ScanMonth: "2026-11",
    Hostname: "HOST",
    IPAddress: "10.0.0.1",
    OperatingSystem: "Windows 11",
    DeviceType: "Workstation",
    AssignedTeam: "Endpoint",
    FindingID: "1",
    Title: "Issue",
    Product: "App",
    Severity: "High",
    CVSS: "8",
    ExploitAvailable: "No",
    ZeroDay: "No",
    Priority: "High",
    Sources: "scan",
    ReportedDate: "2026-11-01",
    LastSeen: "2026-11-04",
    DueDate: "2026-12-01",
    Status: "Open",
    MitigatedDate: "",
    MitigatedBy: "",
    AllowedDate: "",
    AllowedBy: "",
    AllowedReason: "",
    TicketNumber: "INC1",
    MitigationSteps: "",
    ReferenceLink: "",
    DataNote: "",
    AffectedAssets: "HOST",
    CVEList: "CVE-2026-1",
    RiskTypes: "",
    MitigatedAt: "",
    MitigatedByEmail: "",
    AllowedAt: "",
    AllowedByEmail: "",
    UpdatedOn: "1",
    ...over,
  };
}

describe("stable matching", () => {
  it("reuses an established device key when the hostname form differs", () => {
    const existing = [finding({ FindingKey: "HOST__12345", Hostname: "HOST", FindingID: "12345" })];
    const incoming = [finding({ FindingKey: "HOST.EXAMPLE__12345", Hostname: "HOST.EXAMPLE", FindingID: "12345", TicketNumber: "" })];
    const result = reuseEstablishedKeys(incoming, existing, "PER_DEVICE");
    expect(result.findings[0]?.FindingKey).toBe("HOST__12345");
    expect(result.findings[0]?.TicketNumber).toBe("INC1");
    expect(result.ambiguous).toHaveLength(0);
  });

  it("flags ambiguous matches instead of creating a duplicate", () => {
    const existing = [
      finding({ FindingKey: "A__9", Hostname: "A", IPAddress: "10.0.0.9", FindingID: "9" }),
      finding({ FindingKey: "B__9", Hostname: "B", IPAddress: "10.0.0.9", FindingID: "9" }),
    ];
    const incoming = [finding({ FindingKey: "C__9", Hostname: "C", IPAddress: "10.0.0.9", FindingID: "9" })];
    const result = reuseEstablishedKeys(incoming, existing, "PER_DEVICE");
    expect(result.findings).toHaveLength(0);
    expect(result.ambiguous[0]?.candidates).toHaveLength(2);
  });
});
