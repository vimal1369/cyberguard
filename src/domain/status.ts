import { allowPayloadSchema } from "./schemas";
import type { AllowPayload, Finding, UserIdentity } from "./models";
import { ValidationError } from "./models";
import { addCalendarDays, priorityFor, slaDaysFor } from "./severity";
import { calendarDate, todayDate } from "./sla";
import { timestampWithOffset } from "./normalize";

function touch(finding: Finding): Finding {
  return { ...finding, UpdatedOn: timestampWithOffset() };
}

export function mitigate(finding: Finding, actor: UserIdentity, at = new Date()): Finding {
  const ts = timestampWithOffset(at);
  return touch({
    ...finding,
    Status: "Mitigated",
    MitigatedDate: calendarDate(ts),
    MitigatedBy: actor.displayName,
    MitigatedAt: ts,
    MitigatedByEmail: actor.email,
  });
}

export function markScannerVerified(finding: Finding, at = new Date()): Finding {
  const ts = timestampWithOffset(at);
  return touch({
    ...finding,
    Status: "Mitigated",
    MitigatedDate: calendarDate(ts),
    MitigatedBy: "Scanner verified",
    MitigatedAt: ts,
    MitigatedByEmail: "",
  });
}

export function allowRisk(finding: Finding, actor: UserIdentity, payload: AllowPayload, at = new Date()): Finding {
  const parsed = allowPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? "Allow validation failed.");
  }
  const reason = parsed.data.compensatingControl.trim()
    ? `${parsed.data.businessReason.trim()} | Compensating control: ${parsed.data.compensatingControl.trim()}`
    : parsed.data.businessReason.trim();
  const ts = timestampWithOffset(at);
  return touch({
    ...finding,
    Status: "Allowed",
    AllowedDate: calendarDate(ts),
    AllowedBy: actor.displayName,
    AllowedAt: ts,
    AllowedByEmail: actor.email,
    AllowedReason: reason,
  });
}

export function reopen(finding: Finding, lastSeenIso: string): Finding {
  return touch({
    ...finding,
    Status: "Open",
    MitigatedDate: "",
    MitigatedBy: "",
    MitigatedAt: "",
    MitigatedByEmail: "",
    AllowedDate: "",
    AllowedBy: "",
    AllowedAt: "",
    AllowedByEmail: "",
    AllowedReason: "",
    LastSeen: lastSeenIso || finding.LastSeen,
  });
}

export function flagZeroDay(finding: Finding, at = new Date()): Finding {
  const start = todayDate(at);
  return touch({
    ...finding,
    ZeroDay: "Yes",
    Priority: "High",
    DueDate: addCalendarDays(start, slaDaysFor(finding.Severity, true)),
  });
}

export function unflagZeroDay(finding: Finding): Finding {
  const zeroDay = false;
  const start = finding.ReportedDate || todayDate();
  return touch({
    ...finding,
    ZeroDay: "No",
    Priority: priorityFor(finding.Severity, zeroDay),
    DueDate: addCalendarDays(start, slaDaysFor(finding.Severity, zeroDay)),
  });
}
