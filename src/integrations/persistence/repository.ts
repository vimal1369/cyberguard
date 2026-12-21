import type { Activity, Finding, ImportCommitResult, ImportPreview, UserIdentity } from "@/domain/models";
import type { SupportRecord, TicketSupportLink } from "./support";

export interface Repository {
  listFindings(): Promise<Finding[]>;
  getFinding(key: string): Promise<Finding | undefined>;
  previewImport(preview: ImportPreview): Promise<ImportPreview>;
  commitImport(
    preview: ImportPreview,
    actor: UserIdentity,
    options?: { shouldStop?: () => boolean; onProgress?: (done: number, total: number) => void },
  ): Promise<ImportCommitResult>;
  updateFinding(next: Finding, expectedUpdatedOn: string): Promise<Finding>;
  appendActivity(activity: Activity, jobTitle?: string): Promise<void>;
  listActivity(): Promise<Activity[]>;
  listSupport(): Promise<SupportRecord[]>;
  saveTicketLink(link: TicketSupportLink): Promise<void>;
  getTicketLink(findingKey: string): Promise<TicketSupportLink | null>;
}
