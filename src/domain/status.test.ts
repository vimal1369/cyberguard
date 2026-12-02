import { describe, expect, it } from "vitest";
import { ValidationError, type Finding, type UserIdentity } from "./models";
import { allowRisk, flagZeroDay, mitigate, reopen, unflagZeroDay } from "./status";

const actor: UserIdentity = {
  userId: "user-ada",
  displayName: "Ada Engineer",
  email: "ada@persistent.example",
  jobTitle: "Remediation engineer",
  source: "local",
  role: "company_employee",
  companyId: "acme",
  companyName: "Acme Infrastructure",
};

function sample(over: Partial<Finding> = {}): Finding {
  return {
    FindingKey: "HOST__1",
    ScanMonth: "2026-11",
    Hostname: "HOST",
    IPAddress: "",
    OperatingSystem: "Windows 11",
    DeviceType: "Workstation",
    AssignedTeam: "Endpoint",
    FindingID: "1",
    Title: "Sample",
    Product: "Firefox",
    Severity: "High",
    CVSS: "8",
    ExploitAvailable: "No",
    ZeroDay: "No",
    Priority: "High",
    Sources: "test",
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
    AffectedAssets: "HOST",
    CVEList: "",
    RiskTypes: "missing:1",
    MitigatedAt: "",
    MitigatedByEmail: "",
    AllowedAt: "",
    AllowedByEmail: "",
    UpdatedOn: "2026-11-05T09:00:00+05:30",
    ...over,
  };
}

describe("remediation status", () => {
  it("AT-10 rejects Allowed without reason and control", () => {
    expect(() => allowRisk(sample(), actor, { businessReason: "", compensatingControl: "firewall" })).toThrow(
      ValidationError,
    );
  });

  it("AT-11 reopen clears mitigation fields", () => {
    const mitigated = mitigate(sample(), actor);
    const next = reopen(mitigated, "2026-11-20T00:00:00.000Z");
    expect(next.Status).toBe("Open");
    expect(next.MitigatedBy).toBe("");
    expect(next.MitigatedAt).toBe("");
    expect(next.AllowedReason).toBe("");
  });

  it("zero-day flag sets P1 and two-day due date from action time", () => {
    const at = new Date("2026-11-26T00:00:00.000Z");
    const next = flagZeroDay(sample({ Severity: "Low" }), at);
    expect(next.ZeroDay).toBe("Yes");
    expect(next.Priority).toBe("High");
    expect(next.DueDate.startsWith("2026-11-28")).toBe(true);
  });

  it("unflag restores SLA from reported date", () => {
    const flagged = flagZeroDay(sample({ Severity: "Medium" }), new Date("2026-11-26T00:00:00.000Z"));
    const next = unflagZeroDay(flagged);
    expect(next.ZeroDay).toBe("No");
    expect(next.Priority).toBe("Medium");
    expect(next.DueDate.startsWith("2027-01-30")).toBe(true);
  });
});
