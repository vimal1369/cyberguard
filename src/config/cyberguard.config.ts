/**
 * Single source of truth for the SharePoint workbook location.
 * Fill driveId and workbookItemId after the first successful tenant lookup.
 * siteId is used when the site URL is refused.
 */
export const cyberguardConfig = {
  siteUrl: "https://persistentsystems.sharepoint.com/sites/cyberguard-29949c",
  siteId: "",
  driveId: "",
  workbookItemId: "",
  workbookName: "CyberGuard_Data.xlsx",
  libraryName: "Documents",
  trackerTable: "VulnTracker",
  activityTable: "ActivityLog",
  rulesSheet: "Rules",
  supportSheet: "Support",
  tenantId: "",
  clientId: "",
  redirectUri: "",
  apiBaseUrl: "/api",
  apiScope: "",
} as const;

export function workbookScopeId(): string {
  if (!graphConfigured()) return "local-workbook";
  if (cyberguardConfig.driveId && cyberguardConfig.workbookItemId) {
    return `${cyberguardConfig.driveId}:${cyberguardConfig.workbookItemId}`;
  }
  return `${cyberguardConfig.siteUrl}|${cyberguardConfig.workbookName}`;
}

export type CyberGuardConfig = typeof cyberguardConfig;

export function graphConfigured(): boolean {
  return Boolean(cyberguardConfig.clientId && cyberguardConfig.tenantId);
}
