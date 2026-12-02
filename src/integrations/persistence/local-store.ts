import type { Activity, Finding, ImportPreview, UserIdentity } from "@/domain/models";
import { AccessError, ConflictError, PAGE_SIZE, MAX_PAGES } from "@/domain/models";
import { applyPreview, importSummary } from "@/domain/reconciliation";
import { timestampWithOffset } from "@/domain/normalize";
import type { Repository } from "./repository";
import { seedFindings, seedActivity } from "./seed";

const LEGACY_FINDINGS_KEY = "cyberguard.vulntracker";
const LEGACY_ACTIVITY_KEY = "cyberguard.activitylog";
const DEFAULT_COMPANY = "acme";

function findingsKey(companyId: string): string {
  return `cyberguard.vulntracker.${companyId}`;
}
function activityKey(companyId: string): string {
  return `cyberguard.activitylog.${companyId}`;
}

function readJson<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new AccessError("The local workbook is unreadable. Clear site data for this app or restore a backup.");
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function paginate<T>(rows: T[]): T[] {
  return rows.slice(0, PAGE_SIZE * MAX_PAGES);
}

function migrateLegacyIfNeeded(companyId: string): void {
  if (companyId !== DEFAULT_COMPANY) return;
  if (localStorage.getItem(findingsKey(companyId))) return;
  const legacy = localStorage.getItem(LEGACY_FINDINGS_KEY);
  if (!legacy) return;
  localStorage.setItem(findingsKey(companyId), legacy);
  const legacyActivity = localStorage.getItem(LEGACY_ACTIVITY_KEY);
  if (legacyActivity) localStorage.setItem(activityKey(companyId), legacyActivity);
}

export class LocalWorkbookRepository implements Repository {
  private readonly failWrites: boolean;
  private companyId: string;

  constructor(failWrites = false, companyId = DEFAULT_COMPANY) {
    this.failWrites = failWrites;
    this.companyId = companyId;
  }

  setCompanyId(companyId: string): void {
    this.companyId = companyId || DEFAULT_COMPANY;
  }

  getCompanyId(): string {
    return this.companyId;
  }

  async listFindings(): Promise<Finding[]> {
    migrateLegacyIfNeeded(this.companyId);
    const key = findingsKey(this.companyId);
    const rows = readJson<Finding[]>(key, []);
    if (rows.length === 0 && this.companyId === DEFAULT_COMPANY) {
      writeJson(key, seedFindings());
      writeJson(activityKey(this.companyId), seedActivity());
      return paginate(seedFindings());
    }
    return paginate(rows);
  }

  async getFinding(key: string): Promise<Finding | undefined> {
    const rows = await this.listFindings();
    return rows.find((r) => r.FindingKey === key);
  }

  async previewImport(preview: ImportPreview): Promise<ImportPreview> {
    return preview;
  }

  async commitImport(preview: ImportPreview, actor: UserIdentity): Promise<Finding[]> {
    if (this.failWrites) {
      throw new AccessError("Workbook write failed. No tracker rows were changed. Retry when the connection recovers.");
    }
    const existing = await this.listFindings();
    const next = applyPreview(existing, preview);
    writeJson(findingsKey(this.companyId), next);
    const activity: Activity = {
      Timestamp: timestampWithOffset(),
      Engineer: actor.displayName,
      EngineerEmail: actor.email,
      Action: "Imported scan",
      FindingKey: "",
      Title: "",
      Team: "",
      Severity: "",
      Devices: String(preview.counts.parsed),
      Details: importSummary(preview),
    };
    await this.appendActivity(activity);
    return next;
  }

  async updateFinding(next: Finding, expectedUpdatedOn: string): Promise<Finding> {
    if (this.failWrites) {
      throw new AccessError("Workbook write failed. The item was not updated.");
    }
    const rows = await this.listFindings();
    const index = rows.findIndex((r) => r.FindingKey === next.FindingKey);
    if (index < 0) throw new AccessError("Finding was not found in the tracker.");
    const current = rows[index]!;
    if (current.UpdatedOn !== expectedUpdatedOn) {
      throw new ConflictError(next.FindingKey);
    }
    const updated = { ...next };
    rows[index] = updated;
    writeJson(findingsKey(this.companyId), rows);
    return updated;
  }

  async appendActivity(activity: Activity): Promise<void> {
    if (this.failWrites) {
      throw new AccessError("Activity log write failed. Treat the action as unconfirmed.");
    }
    const rows = readJson<Activity[]>(activityKey(this.companyId), []);
    rows.unshift(activity);
    writeJson(activityKey(this.companyId), rows.slice(0, PAGE_SIZE * MAX_PAGES));
  }

  async listActivity(): Promise<Activity[]> {
    return paginate(readJson<Activity[]>(activityKey(this.companyId), []));
  }
}

export function resetLocalWorkbook(companyId = DEFAULT_COMPANY): void {
  localStorage.removeItem(findingsKey(companyId));
  localStorage.removeItem(activityKey(companyId));
  if (companyId === DEFAULT_COMPANY) {
    localStorage.removeItem(LEGACY_FINDINGS_KEY);
    localStorage.removeItem(LEGACY_ACTIVITY_KEY);
  }
}
