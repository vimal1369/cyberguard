import type { Activity, Finding, FindingListResult, ImportPreview, UserIdentity } from "@/domain/models";
import type { Repository } from "@/integrations/persistence/repository";
import { api } from "./http";

export class ApiWorkbookRepository implements Repository {
  setCompanyId(companyId: string): void {
    void companyId;
  }

  listFindings(): Promise<FindingListResult> {
    return api("/findings");
  }

  async getFinding(key: string): Promise<Finding | undefined> {
    const { findings } = await this.listFindings();
    return findings.find((row) => row.FindingKey === key);
  }

  async previewImport(preview: ImportPreview): Promise<ImportPreview> {
    return preview;
  }

  commitImport(preview: ImportPreview, actor: UserIdentity): Promise<Finding[]> {
    void actor;
    return api("/imports/commit", { method: "POST", body: JSON.stringify({ preview }) });
  }

  updateFinding(next: Finding, expectedUpdatedOn: string): Promise<Finding> {
    return api(`/findings/${encodeURIComponent(next.FindingKey)}`, {
      method: "PUT",
      body: JSON.stringify({ finding: next, expectedUpdatedOn }),
    });
  }

  async appendActivity(activity: Activity): Promise<void> {
    await api("/activity", { method: "POST", body: JSON.stringify({ activity }) });
  }

  listActivity(): Promise<Activity[]> {
    return api("/activity");
  }
}