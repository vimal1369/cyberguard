export const DEVICE_TYPES = ["Server", "Workstation", "Virtual Machine", "Unknown"] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

export const TEAMS = ["Server", "Endpoint", "Virtual Machine", "Unassigned"] as const;
export type AssignedTeam = (typeof TEAMS)[number];

export const SEVERITIES = ["Critical", "High", "Medium", "Low"] as const;
export type Severity = (typeof SEVERITIES)[number];

export const PRIORITIES = ["High", "Medium", "Low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const STATUSES = ["Open", "Mitigated", "Allowed"] as const;
export type Status = (typeof STATUSES)[number];

export const YES_NO = ["Yes", "No"] as const;
export type YesNo = (typeof YES_NO)[number];

export const TEAM_CODES = {
  Server: "SRV",
  Endpoint: "END",
  "Virtual Machine": "VM",
  Unassigned: "TRI",
} as const satisfies Record<AssignedTeam, string>;

export type TeamCode = (typeof TEAM_CODES)[AssignedTeam];

export const ACTIVITY_ACTIONS = [
  "Imported scan",
  "Marked mitigated",
  "Allowed",
  "Reopened",
  "Flagged zero-day",
  "Zero-day flag removed",
  "Created ticket",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const REMEDIATION_ACTIONS = [
  "MITIGATE",
  "ALLOW",
  "REOPEN",
  "FLAG_ZERO_DAY",
  "UNFLAG_ZERO_DAY",
] as const;
export type RemediationAction = (typeof REMEDIATION_ACTIONS)[number];

export const IMPORT_MODES = ["PER_DEVICE", "GROUPED_BY_FIX"] as const;
export type ImportMode = (typeof IMPORT_MODES)[number];

export const SCANNER_FORMATS = [
  "rapid7",
  "nessus",
  "tenable",
  "crowdstrike",
  "unified",
  "generic",
] as const;
export type ScannerFormat = (typeof SCANNER_FORMATS)[number];

export const DEVICE_FINDING_LIMIT = 5_000;
export const PAGE_SIZE = 500;
export const MAX_PAGES = 40;
export const MAX_TRACKER_ROWS = PAGE_SIZE * MAX_PAGES;
export const MAX_CSV_UPLOAD_BYTES = 60 * 1024 * 1024;
export const MAX_EXCEL_UPLOAD_BYTES = 150 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = MAX_EXCEL_UPLOAD_BYTES;

export interface Finding {
  FindingKey: string;
  ScanMonth: string;
  Hostname: string;
  IPAddress: string;
  OperatingSystem: string;
  DeviceType: DeviceType;
  AssignedTeam: AssignedTeam;
  FindingID: string;
  Title: string;
  Product: string;
  Severity: Severity;
  CVSS: string;
  ExploitAvailable: YesNo;
  ZeroDay: YesNo;
  Priority: Priority;
  Sources: string;
  ReportedDate: string;
  LastSeen: string;
  DueDate: string;
  Status: Status;
  MitigatedDate: string;
  MitigatedBy: string;
  AllowedDate: string;
  AllowedBy: string;
  AllowedReason: string;
  TicketNumber: string;
  MitigationSteps: string;
  ReferenceLink: string;
  DataNote: string;
  AffectedAssets: string;
  CVEList: string;
  RiskTypes: string;
  MitigatedAt: string;
  MitigatedByEmail: string;
  AllowedAt: string;
  AllowedByEmail: string;
  UpdatedOn: string;
}

export interface Activity {
  Timestamp: string;
  Engineer: string;
  EngineerEmail: string;
  Action: ActivityAction;
  FindingKey: string;
  Title: string;
  Team: string;
  Severity: string;
  Devices: string;
  Details: string;
}

export const USER_ROLES = ["admin", "company_admin", "company_employee"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  company_admin: "Company admin",
  company_employee: "Company employee",
};

export interface UserIdentity {
  userId: string;
  displayName: string;
  email: string;
  jobTitle: string;
  source: "microsoft365" | "local";
  role: UserRole;
  companyId: string;
  companyName: string;
}

export class AuthError extends Error {
  readonly name = "AuthError";
  constructor(message: string) {
    super(message);
  }
}

export interface NormalizedScanRow {
  hostname: string;
  ipAddress: string;
  operatingSystem: string;
  findingId: string;
  title: string;
  product: string;
  severityLabel: string;
  cvss: number | null;
  exploitAvailable: boolean | null;
  vendorFixAvailable: boolean | null;
  scannerFixed: boolean;
  cves: string[];
  solution: string;
  referenceLink: string;
  reportedDate: string | null;
  lastSeen: string | null;
  source: string;
  sheetSeverity: Severity | null;
  dataNotes: string[];
  raw: Record<string, string>;
}

export interface ScanImport {
  sourceFormat: ScannerFormat;
  scanMonth: string;
  fileFingerprint: string;
  fileName: string;
  rowCount: number;
  groupingMode: ImportMode;
  mapping: Record<string, string>;
}

export interface ImportPreviewBuckets {
  new: Finding[];
  reopened: Finding[];
  scannerVerified: Finding[];
  seenAgain: Finding[];
  unchanged: Finding[];
  potentiallyMissing: Finding[];
  newZeroDays: Finding[];
  errors: ImportError[];
}

export interface ImportCommitResult {
  findings: Finding[];
  added: number;
  updated: number;
  skipped: number;
  appliedKeys: string[];
}

export interface ImportError {
  rowNumber: number;
  message: string;
  hostname?: string;
  findingId?: string;
}

export interface ImportPreview {
  import: ScanImport;
  buckets: ImportPreviewBuckets;
  closeMissing: boolean;
  counts: {
    parsed: number;
    invalid: number;
    duplicates: number;
  };
}

export interface AllowPayload {
  businessReason: string;
  compensatingControl?: string;
}

export class ConflictError extends Error {
  readonly name = "ConflictError";
  readonly findingKey: string;
  constructor(
    findingKey: string,
    message = "Someone else updated this vulnerability. The latest data is loaded.",
  ) {
    super(message);
    this.findingKey = findingKey;
  }
}

export class AccessError extends Error {
  readonly name = "AccessError";
  constructor(message: string) {
    super(message);
  }
}

export class ValidationError extends Error {
  readonly name = "ValidationError";
  constructor(message: string) {
    super(message);
  }
}
