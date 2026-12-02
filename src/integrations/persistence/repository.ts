import type { Activity, Finding, FindingListResult, ImportPreview, UserIdentity } from "@/domain/models";

export interface Repository {
  listFindings(): Promise<FindingListResult>;
  getFinding(key: string): Promise<Finding | undefined>;
  previewImport(preview: ImportPreview): Promise<ImportPreview>;
  commitImport(preview: ImportPreview, actor: UserIdentity): Promise<Finding[]>;
  updateFinding(next: Finding, expectedUpdatedOn: string): Promise<Finding>;
  appendActivity(activity: Activity): Promise<void>;
  listActivity(): Promise<Activity[]>;
}
