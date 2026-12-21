import type { Activity, Finding, UserIdentity } from "@/domain/models";
import type { IntegrationClient } from "./client";
import type { Repository } from "@/integrations/persistence/repository";

export async function recordFindingHistory(
  api: IntegrationClient,
  finding: Pick<Finding, "FindingKey">,
  action: string,
  details = "",
): Promise<void> {
  try {
    await api.recordHistory({ findingKey: finding.FindingKey, action, details });
  } catch {
    // Workbook audit remains the source of truth if the history API is unavailable.
  }
}

export async function recordImportHistory(
  api: IntegrationClient,
  actor: UserIdentity,
  appliedKeys: string[],
  fileName: string,
): Promise<void> {
  for (const findingKey of appliedKeys) {
    await recordFindingHistory(api, { FindingKey: findingKey }, "Imported scan", `${fileName} · ${actor.displayName}`);
  }
}

export async function backfillFindingHistory(api: IntegrationClient, repository: Repository): Promise<void> {
  try {
    const activity = await repository.listActivity();
    const events = activity
      .filter((row: Activity) => row.FindingKey && row.Action !== "Imported scan")
      .map((row) => ({
        id: `excel:${row.Timestamp}:${row.FindingKey}:${row.Action}`,
        findingKey: row.FindingKey,
        action: row.Action,
        details: row.Details,
        occurredAt: row.Timestamp,
        actorName: row.Engineer,
        actorEmail: row.EngineerEmail,
      }));
    await api.backfillHistory(events);
  } catch {
    // Older activity rows stay in Excel when the history store is unavailable.
  }
}
