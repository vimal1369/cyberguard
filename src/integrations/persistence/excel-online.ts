import { cyberguardConfig } from "@/config/cyberguard.config";
import type { Activity, Finding, ImportCommitResult, ImportPreview, UserIdentity } from "@/domain/models";
import { AccessError, ConflictError, MAX_PAGES, PAGE_SIZE } from "@/domain/models";
import { findingSchema, activitySchema } from "@/domain/schemas";
import { truncateCell } from "@/domain/cells";
import { importSummary } from "@/domain/reconciliation";
import { timestampWithOffset } from "@/domain/normalize";
import type { GraphClient } from "@/integrations/microsoft/graph";
import { resolveWorkbook } from "@/integrations/microsoft/graph";
import type { Repository } from "./repository";
import { ACTIVITY_COLUMNS, TRACKER_COLUMNS, buildWorkbookTemplate } from "./workbook-template";
import {
  SUPPORT_COLUMNS,
  auditSupportKey,
  supportFromFinding,
  ticketFromSupport,
  ticketSupportRecord,
  trackerFinding,
  type SupportRecord,
  type TicketSupportLink,
} from "./support";

interface TableRowsResponse {
  value: Array<{ index: number; values: unknown[][] }>;
}

interface RangeResponse {
  values?: unknown[][];
}

function asText(value: unknown): string {
  if (value == null) return "";
  return String(value);
}

function rowToFinding(values: unknown[]): Finding | null {
  const record: Record<string, string> = {};
  TRACKER_COLUMNS.forEach((column, index) => {
    record[column] = asText(values[index]);
  });
  if (!record.FindingKey) return null;
  const parsed = findingSchema.safeParse(record);
  return parsed.success ? parsed.data : null;
}

function findingToRow(finding: Finding): string[] {
  return TRACKER_COLUMNS.map((column) => truncateCell(finding[column] ?? ""));
}

function rowToActivity(values: unknown[]): Activity | null {
  const record: Record<string, string> = {};
  ACTIVITY_COLUMNS.forEach((column, index) => {
    record[column] = asText(values[index]);
  });
  if (!record.Timestamp && !record.Action) return null;
  const parsed = activitySchema.safeParse(record);
  return parsed.success ? (parsed.data as Activity) : null;
}

function supportToRow(record: SupportRecord): string[] {
  return SUPPORT_COLUMNS.map((column) => truncateCell(record[column] ?? ""));
}

export class ExcelOnlineRepository implements Repository {
  private driveId = "";
  private itemId = "";

  private readonly graph: GraphClient;

  constructor(graph: GraphClient) {
    this.graph = graph;
  }

  private workbookPath(): string {
    return `/drives/${this.driveId}/items/${this.itemId}/workbook`;
  }

  private async ensureWorkbook(): Promise<void> {
    const resolved = await resolveWorkbook(this.graph);
    this.driveId = resolved.driveId;
    this.itemId = resolved.itemId;
    if (this.itemId) {
      await this.ensureSupportSheet();
      return;
    }
    const template = await buildWorkbookTemplate();
    await this.graph.putBinary(
      `/drives/${this.driveId}/root:/${cyberguardConfig.workbookName}:/content`,
      template,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    const created = await resolveWorkbook(this.graph);
    this.itemId = created.itemId;
    if (!this.itemId) throw new AccessError("Couldn't load data from CyberGuard data");
    await this.ensureSupportSheet();
  }

  private async ensureSupportSheet(): Promise<void> {
    try {
      await this.graph.get(`${this.workbookPath()}/worksheets/${cyberguardConfig.supportSheet}`);
    } catch {
      await this.graph.post(`${this.workbookPath()}/worksheets/add`, { name: cyberguardConfig.supportSheet });
      await this.graph.patch(`${this.workbookPath()}/worksheets/${cyberguardConfig.supportSheet}/range(address='A1:E1')`, {
        values: [SUPPORT_COLUMNS],
      });
      await this.graph.patch(`${this.workbookPath()}/worksheets/${cyberguardConfig.supportSheet}`, {
        visibility: "Hidden",
      });
    }
  }

  private tablePath(table: string): string {
    return `${this.workbookPath()}/tables/${table}`;
  }

  private async readTable(table: string): Promise<unknown[][]> {
    await this.ensureWorkbook();
    const rows: unknown[][] = [];
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const skip = page * PAGE_SIZE;
      const response = await this.graph.get<TableRowsResponse>(
        `${this.tablePath(table)}/rows?$top=${PAGE_SIZE}&$skip=${skip}`,
      );
      const batch = response.value ?? [];
      for (const row of batch) {
        const values = row.values?.[0] ?? [];
        rows.push(values);
      }
      if (batch.length < PAGE_SIZE) return rows;
    }
    throw new AccessError("Couldn't load data from CyberGuard data");
  }

  private async writeSupport(record: SupportRecord): Promise<void> {
    const existing = await this.listSupport();
    const next = [...existing.filter((row) => row.FindingKey !== record.FindingKey), record];
    const values = [SUPPORT_COLUMNS as unknown as string[], ...next.map(supportToRow)];
    const end = `E${values.length}`;
    await this.graph.patch(`${this.workbookPath()}/worksheets/${cyberguardConfig.supportSheet}/range(address='A1:${end}')`, {
      values,
    });
  }

  async listFindings(): Promise<Finding[]> {
    try {
      const rows = await this.readTable(cyberguardConfig.trackerTable);
      return rows.map(rowToFinding).filter((row): row is Finding => Boolean(row));
    } catch (error) {
      if (error instanceof AccessError) throw error;
      throw new AccessError("Couldn't load data from CyberGuard data");
    }
  }

  async getFinding(key: string): Promise<Finding | undefined> {
    const rows = await this.listFindings();
    return rows.find((row) => row.FindingKey === key);
  }

  async previewImport(preview: ImportPreview): Promise<ImportPreview> {
    return preview;
  }

  async commitImport(
    preview: ImportPreview,
    actor: UserIdentity,
    options?: { shouldStop?: () => boolean; onProgress?: (done: number, total: number) => void },
  ): Promise<ImportCommitResult> {
    await this.ensureWorkbook();
    const existing = await this.listFindings();
    const byKey = new Map(existing.map((row) => [row.FindingKey, row]));
    const changes = [
      ...preview.buckets.new,
      ...preview.buckets.reopened,
      ...preview.buckets.seenAgain,
      ...preview.buckets.scannerVerified,
    ];
    let added = 0;
    let updated = 0;
    let skipped = 0;
    const appliedKeys: string[] = [];
    for (let i = 0; i < changes.length; i += 1) {
      if (options?.shouldStop?.()) break;
      const incoming = changes[i]!;
      const current = byKey.get(incoming.FindingKey);
      const isNew = preview.buckets.new.some((row) => row.FindingKey === incoming.FindingKey);
      if (!isNew && current && current.UpdatedOn !== incoming.UpdatedOn) {
        skipped += 1;
        options?.onProgress?.(i + 1, changes.length);
        continue;
      }
      const next = trackerFinding({ ...incoming, UpdatedOn: timestampWithOffset() });
      const support = supportFromFinding(incoming);
      if (support) await this.writeSupport(support);
      if (!current) {
        await this.graph.post(`${this.tablePath(cyberguardConfig.trackerTable)}/rows/add`, {
          values: [findingToRow(next)],
        });
        added += 1;
      } else {
        await this.updateFinding(next, current.UpdatedOn);
        updated += 1;
      }
      appliedKeys.push(next.FindingKey);
      byKey.set(next.FindingKey, next);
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
    return { findings: [...byKey.values()], added, updated, skipped, appliedKeys };
  }

  async updateFinding(next: Finding, expectedUpdatedOn: string): Promise<Finding> {
    await this.ensureWorkbook();
    const rows = await this.readTable(cyberguardConfig.trackerTable);
    const index = rows.findIndex((values) => asText(values[0]) === next.FindingKey);
    if (index < 0) throw new AccessError("Couldn't load data from CyberGuard data");
    const current = rowToFinding(rows[index]!);
    if (!current || current.UpdatedOn !== expectedUpdatedOn) {
      throw new ConflictError(next.FindingKey);
    }
    const support = supportFromFinding(next);
    if (support) await this.writeSupport(support);
    const stored = trackerFinding(next);
    await this.graph.patch(`${this.tablePath(cyberguardConfig.trackerTable)}/rows/itemAt(index=${index})`, {
      values: [findingToRow(stored)],
    });
    return stored;
  }

  async appendActivity(activity: Activity, jobTitle = ""): Promise<void> {
    await this.ensureWorkbook();
    await this.graph.post(`${this.tablePath(cyberguardConfig.activityTable)}/rows/add`, {
      values: [ACTIVITY_COLUMNS.map((column) => truncateCell(activity[column] ?? ""))],
    });
    if (jobTitle) {
      await this.writeSupport({
        FindingKey: auditSupportKey(activity.Timestamp, activity.EngineerEmail),
        FullAffectedAssets: "",
        FullIPAddress: "",
        FullCVEList: "",
        JobTitle: jobTitle,
      });
    }
  }

  async listActivity(): Promise<Activity[]> {
    const rows = await this.readTable(cyberguardConfig.activityTable);
    return rows
      .map(rowToActivity)
      .filter((row): row is Activity => Boolean(row))
      .reverse();
  }

  async saveTicketLink(link: TicketSupportLink): Promise<void> {
    await this.writeSupport(ticketSupportRecord(link));
  }

  async getTicketLink(findingKey: string): Promise<TicketSupportLink | null> {
    return ticketFromSupport(await this.listSupport(), findingKey);
  }

  async listSupport(): Promise<SupportRecord[]> {
    await this.ensureWorkbook();
    try {
      const range = await this.graph.get<RangeResponse>(
        `${this.workbookPath()}/worksheets/${cyberguardConfig.supportSheet}/usedRange`,
      );
      const values = range.values ?? [];
      return values.slice(1).flatMap((row) => {
        const FindingKey = asText(row[0]);
        if (!FindingKey) return [];
        return [
          {
            FindingKey,
            FullAffectedAssets: asText(row[1]),
            FullIPAddress: asText(row[2]),
            FullCVEList: asText(row[3]),
            JobTitle: asText(row[4]),
          },
        ];
      });
    } catch {
      return [];
    }
  }
}
