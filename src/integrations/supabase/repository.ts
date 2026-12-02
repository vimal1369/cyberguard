import type { Activity, Finding, FindingListResult, ImportPreview, UserIdentity } from "@/domain/models";
import { AccessError, ConflictError, PAGE_SIZE, MAX_PAGES } from "@/domain/models";
import { importSummary } from "@/domain/reconciliation";
import { nextTrackerAfterImport } from "@/domain/import-commit";
import { timestampWithOffset } from "@/domain/normalize";
import type { Repository } from "@/integrations/persistence/repository";
import { seedActivity, seedFindings } from "@/integrations/persistence/seed";
import { getSupabase } from "./client";

function paginate<T>(rows: T[]): T[] {
  return rows.slice(0, PAGE_SIZE * MAX_PAGES);
}

export class SupabaseWorkbookRepository implements Repository {
  private companyId = "acme";

  setCompanyId(companyId: string): void {
    this.companyId = companyId || "acme";
  }

  getCompanyId(): string {
    return this.companyId === "platform" ? "acme" : this.companyId;
  }

  async listFindings(): Promise<FindingListResult> {
    const companyId = this.getCompanyId();
    const supabase = getSupabase();
    const { count, error: countError } = await supabase
      .from("findings")
      .select("*", { count: "exact", head: true })
      .eq("company_id", companyId);
    if (countError) throw new AccessError(countError.message);
    const { data, error } = await supabase
      .from("findings")
      .select("payload")
      .eq("company_id", companyId)
      .limit(PAGE_SIZE * MAX_PAGES);
    if (error) throw new AccessError(error.message);
    const rows = (data ?? []).map((row) => row.payload as Finding);
    const total = count ?? rows.length;
    if (rows.length === 0 && total === 0 && companyId === "acme") {
      const seed = seedFindings();
      await this.replaceFindings(seed);
      for (const activity of seedActivity()) await this.appendActivity(activity);
      return { findings: paginate(seed), total: seed.length, truncated: false };
    }
    const findings = paginate(rows);
    return { findings, total, truncated: total > findings.length };
  }

  async getFinding(key: string): Promise<Finding | undefined> {
    const { findings } = await this.listFindings();
    return findings.find((row) => row.FindingKey === key);
  }

  async previewImport(preview: ImportPreview): Promise<ImportPreview> {
    return preview;
  }

  async commitImport(preview: ImportPreview, actor: UserIdentity): Promise<Finding[]> {
    const companyId = this.getCompanyId();
    const fingerprint = preview.import.fileFingerprint;
    const { data: ledgerRow } = await getSupabase()
      .from("import_ledger")
      .select("fingerprint")
      .eq("company_id", companyId)
      .eq("fingerprint", fingerprint)
      .maybeSingle();
    const existing = await this.fetchAllFindings();
    if (ledgerRow) return paginate(existing);

    const next = nextTrackerAfterImport(existing, preview);
  const ts = timestampWithOffset();
    await this.replaceFindings(next);
    try {
      await this.appendActivity({
        Timestamp: ts,
        Engineer: actor.displayName,
        EngineerEmail: actor.email,
        Action: "Imported scan",
        FindingKey: "",
        Title: "",
        Team: "",
        Severity: "",
        Devices: String(preview.counts.parsed),
        Details: importSummary(preview),
      });
      await getSupabase().from("import_ledger").insert({ company_id: companyId, fingerprint, committed_at: ts });
    } catch (error) {
      await this.replaceFindings(existing);
      throw error;
    }
    return next;
  }

  private async fetchAllFindings(): Promise<Finding[]> {
    const { data, error } = await getSupabase()
      .from("findings")
      .select("payload")
      .eq("company_id", this.getCompanyId());
    if (error) throw new AccessError(error.message);
    return (data ?? []).map((row) => row.payload as Finding);
  }

  async updateFinding(next: Finding, expectedUpdatedOn: string): Promise<Finding> {
    const companyId = this.getCompanyId();
    const { data, error } = await getSupabase()
      .from("findings")
      .update({ payload: next, updated_on: next.UpdatedOn })
      .eq("company_id", companyId)
      .eq("finding_key", next.FindingKey)
      .eq("updated_on", expectedUpdatedOn)
      .select("finding_key");
    if (error) throw new AccessError(error.message);
    if (!data?.length) throw new ConflictError(next.FindingKey);
    return next;
  }

  async appendActivity(activity: Activity): Promise<void> {
    const { error } = await getSupabase().from("activity").insert({
      company_id: this.getCompanyId(),
      timestamp: activity.Timestamp,
      payload: activity,
    });
    if (error) throw new AccessError("Activity log write failed. Treat the action as unconfirmed.");
  }

  async listActivity(): Promise<Activity[]> {
    const { data, error } = await getSupabase()
      .from("activity")
      .select("payload")
      .eq("company_id", this.getCompanyId())
      .order("timestamp", { ascending: false })
      .limit(PAGE_SIZE * MAX_PAGES);
    if (error) throw new AccessError(error.message);
    return paginate((data ?? []).map((row) => row.payload as Activity));
  }

  private async replaceFindings(rows: Finding[]): Promise<void> {
    const companyId = this.getCompanyId();
    const supabase = getSupabase();
    const { error: delError } = await supabase.from("findings").delete().eq("company_id", companyId);
    if (delError) throw new AccessError(delError.message);
    if (!rows.length) return;
    const chunkSize = 500;
    for (let i = 0; i < rows.length; i += chunkSize) {
      const chunk = rows.slice(i, i + chunkSize).map((row) => ({
        company_id: companyId,
        finding_key: row.FindingKey,
        updated_on: row.UpdatedOn,
        payload: row,
      }));
      const { error } = await supabase.from("findings").insert(chunk);
      if (error) throw new AccessError(error.message);
    }
  }
}
