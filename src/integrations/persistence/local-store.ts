import type { Activity, Finding, ImportCommitResult, ImportPreview, UserIdentity } from "@/domain/models";
import { AccessError, ConflictError, PAGE_SIZE, MAX_PAGES } from "@/domain/models";
import { importChangeCount, importSummary } from "@/domain/reconciliation";
import { timestampWithOffset } from "@/domain/normalize";
import type { Repository } from "./repository";
import {
  auditSupportKey,
  supportFromFinding,
  ticketFromSupport,
  ticketSupportRecord,
  trackerFinding,
  upsertSupport,
  type SupportRecord,
  type TicketSupportLink,
} from "./support";

const FINDINGS_KEY = "cyberguard.vulntracker";
const ACTIVITY_KEY = "cyberguard.activitylog";
const SUPPORT_KEY = "cyberguard.support";

function readJson<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new AccessError("Couldn't load data from CyberGuard data");
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function paginate<T>(rows: T[]): T[] {
  if (rows.length > PAGE_SIZE * MAX_PAGES) {
    throw new AccessError("Couldn't load data from CyberGuard data");
  }
  const pages: T[] = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const slice = rows.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
    if (slice.length === 0 && page > 0) break;
    pages.push(...slice.filter((row) => row != null));
    if (slice.length < PAGE_SIZE) break;
  }
  return pages;
}

function pendingChanges(preview: ImportPreview): Finding[] {
  return [
    ...preview.buckets.new,
    ...preview.buckets.reopened,
    ...preview.buckets.seenAgain,
    ...preview.buckets.scannerVerified,
  ];
}

function rememberSupport(finding: Finding): void {
  const record = supportFromFinding(finding);
  if (!record) return;
  writeJson(SUPPORT_KEY, upsertSupport(readJson<SupportRecord[]>(SUPPORT_KEY, []), record));
}

export class LocalWorkbookRepository implements Repository {
  private failWrites: boolean;

  constructor(failWrites = false) {
    this.failWrites = failWrites;
  }

  setCompanyId(companyId?: string): void {
    void companyId;
  }

  async listFindings(): Promise<Finding[]> {
    return paginate(readJson<Finding[]>(FINDINGS_KEY, []));
  }

  async getFinding(key: string): Promise<Finding | undefined> {
    const rows = await this.listFindings();
    return rows.find((r) => r.FindingKey === key);
  }

  async previewImport(preview: ImportPreview): Promise<ImportPreview> {
    return preview;
  }

  async commitImport(
    preview: ImportPreview,
    actor: UserIdentity,
    options?: { shouldStop?: () => boolean; onProgress?: (done: number, total: number) => void },
  ): Promise<ImportCommitResult> {
    if (this.failWrites) {
      throw new AccessError("Workbook write failed. No tracker rows were changed. Retry when the connection recovers.");
    }
    const changes = pendingChanges(preview);
    let added = 0;
    let updated = 0;
    let skipped = 0;
    const appliedKeys: string[] = [];
    for (let i = 0; i < changes.length; i += 1) {
      if (options?.shouldStop?.()) break;
      const incoming = changes[i]!;
      const rows = readJson<Finding[]>(FINDINGS_KEY, []);
      const current = rows.find((row) => row.FindingKey === incoming.FindingKey);
      const isNew = preview.buckets.new.some((row) => row.FindingKey === incoming.FindingKey);
      if (!isNew && current && current.UpdatedOn !== incoming.UpdatedOn) {
        skipped += 1;
        options?.onProgress?.(i + 1, changes.length);
        continue;
      }
      const next = trackerFinding({ ...incoming, UpdatedOn: timestampWithOffset() });
      rememberSupport(incoming);
      if (!current) {
        rows.push(next);
        added += 1;
      } else {
        const index = rows.findIndex((row) => row.FindingKey === incoming.FindingKey);
        rows[index] = next;
        updated += 1;
      }
      appliedKeys.push(next.FindingKey);
      writeJson(FINDINGS_KEY, rows);
      options?.onProgress?.(i + 1, changes.length);
    }
    await this.appendActivity(
      {
        Timestamp: timestampWithOffset(),
        Engineer: actor.displayName,
        EngineerEmail: actor.email,
        Action: "Imported scan",
        FindingKey: "",
        Title: preview.import.fileName,
        Team: "",
        Severity: "",
        Devices: String(preview.counts.parsed),
        Details: importSummary(preview, added, updated),
      },
      actor.jobTitle,
    );
    return { findings: readJson<Finding[]>(FINDINGS_KEY, []), added, updated, skipped, appliedKeys };
  }

  async updateFinding(next: Finding, expectedUpdatedOn: string): Promise<Finding> {
    if (this.failWrites) {
      throw new AccessError("Workbook write failed. The item was not updated.");
    }
    const rows = readJson<Finding[]>(FINDINGS_KEY, []);
    const index = rows.findIndex((r) => r.FindingKey === next.FindingKey);
    if (index < 0) throw new AccessError("Finding was not found in the tracker.");
    const current = rows[index]!;
    if (current.UpdatedOn !== expectedUpdatedOn) {
      throw new ConflictError(next.FindingKey);
    }
    rememberSupport(next);
    rows[index] = trackerFinding(next);
    writeJson(FINDINGS_KEY, rows);
    return rows[index]!;
  }

  async appendActivity(activity: Activity, jobTitle = ""): Promise<void> {
    if (this.failWrites) {
      throw new AccessError("Activity log write failed. Treat the action as unconfirmed.");
    }
    const rows = readJson<Activity[]>(ACTIVITY_KEY, []);
    rows.unshift(activity);
    writeJson(ACTIVITY_KEY, rows.slice(0, PAGE_SIZE * MAX_PAGES));
    if (jobTitle) {
      writeJson(
        SUPPORT_KEY,
        upsertSupport(readJson<SupportRecord[]>(SUPPORT_KEY, []), {
          FindingKey: auditSupportKey(activity.Timestamp, activity.EngineerEmail),
          FullAffectedAssets: "",
          FullIPAddress: "",
          FullCVEList: "",
          JobTitle: jobTitle,
        }),
      );
    }
  }

  async listActivity(): Promise<Activity[]> {
    return paginate(readJson<Activity[]>(ACTIVITY_KEY, []));
  }

  async listSupport(): Promise<SupportRecord[]> {
    return readJson<SupportRecord[]>(SUPPORT_KEY, []);
  }

  async saveTicketLink(link: TicketSupportLink): Promise<void> {
    writeJson(SUPPORT_KEY, upsertSupport(readJson<SupportRecord[]>(SUPPORT_KEY, []), ticketSupportRecord(link)));
  }

  async getTicketLink(findingKey: string): Promise<TicketSupportLink | null> {
    return ticketFromSupport(await this.listSupport(), findingKey);
  }
}

export function resetLocalWorkbook(companyId?: string): void {
  void companyId;
  localStorage.removeItem(FINDINGS_KEY);
  localStorage.removeItem(ACTIVITY_KEY);
  localStorage.removeItem(SUPPORT_KEY);
}

export function seedLocalWorkbook(findings: Finding[], activity: Activity[] = []): void {
  writeJson(FINDINGS_KEY, findings);
  writeJson(ACTIVITY_KEY, activity);
}

export { importChangeCount };
