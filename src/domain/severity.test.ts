import { describe, expect, it } from "vitest";
import { addCalendarDays, priorityFor, resolveSeverity, slaDaysFor } from "./severity";

describe("severity and SLA", () => {
  it("AT-08 CVSS 9.1 with no severity label is Critical / P1 / 7-day SLA", () => {
    const resolved = resolveSeverity({ sheetSeverity: null, scannerLabel: "", cvss: 9.1 });
    expect(resolved).toEqual({ severity: "Critical", basis: "cvss" });
    expect(priorityFor(resolved.severity, false)).toBe("High");
    expect(slaDaysFor(resolved.severity, false)).toBe(7);
  });

  it("AT-09 zero-day is P1 with 2-day SLA", () => {
    expect(priorityFor("Low", true)).toBe("High");
    expect(slaDaysFor("Low", true)).toBe(2);
  });

  it("sheet name wins over scanner label and CVSS", () => {
    const resolved = resolveSeverity({ sheetSeverity: "High", scannerLabel: "Low", cvss: 9.9 });
    expect(resolved.basis).toBe("sheet");
    expect(resolved.severity).toBe("High");
  });

  it("adds calendar days across month boundaries in UTC", () => {
    expect(addCalendarDays("2026-11-29T00:00:00.000Z", 7)).toBe("2026-12-06T00:00:00.000Z");
  });
});
