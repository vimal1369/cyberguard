import { AccessError } from "@/domain/models";
import type { Activity, Finding, FindingListResult, ImportPreview } from "@/domain/models";
import type { Repository } from "./repository";

/**
 * Excel Online (Business) adapter.
 * Not claimed operational until the Power Apps connector is consented in the tenant.
 */
export class ExcelOnlineRepository implements Repository {
  async listFindings(): Promise<FindingListResult> {
    throw new AccessError(
      "Cannot open CyberGuard_Data.xlsx. Share the app and add this account to the CyberGuard SharePoint site with Edit access, then allow the Excel Online (Business) connection.",
    );
  }
  async getFinding(): Promise<Finding | undefined> {
    return undefined;
  }
  async previewImport(preview: ImportPreview): Promise<ImportPreview> {
    return preview;
  }
  async commitImport(): Promise<Finding[]> {
    throw new AccessError("Excel Online is not connected in this session.");
  }
  async updateFinding(): Promise<Finding> {
    throw new AccessError("Excel Online is not connected in this session.");
  }
  async appendActivity(): Promise<void> {
    throw new AccessError("Excel Online is not connected in this session.");
  }
  async listActivity(): Promise<Activity[]> {
    return [];
  }
}
