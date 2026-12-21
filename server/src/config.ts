export interface ServerConfig {
  allowLocalAuth: boolean;
  tenantId: string;
  clientId: string;
  audience: string;
  scanOwnerEmails: string[];
  engineerEmails: string[];
  workbookId: string;
  siteUrl: string;
  keyVaultUrl: string;
  databaseUrl: string;
  tenableAccessKey: string;
  tenableSecretKey: string;
  crowdStrikeClientId: string;
  crowdStrikeClientSecret: string;
  crowdStrikeBaseUrl: string;
  nessusUrl: string;
  nessusAccessKey: string;
  nessusSecretKey: string;
  nessusEdition: string;
  serviceNowInstance: string;
  serviceNowUser: string;
  serviceNowPassword: string;
  freshserviceDomain: string;
  freshserviceApiKey: string;
  servalToken: string;
  servalTeamId: string;
}

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function configFromEnv(env: Record<string, string | undefined>): ServerConfig {
  return {
    allowLocalAuth:
      env.NODE_ENV === "production" ? env.CYBERGUARD_ALLOW_LOCAL_AUTH === "1" : env.CYBERGUARD_ALLOW_LOCAL_AUTH !== "0",
    tenantId: env.CYBERGUARD_TENANT_ID ?? "",
    clientId: env.CYBERGUARD_API_CLIENT_ID ?? "",
    audience: env.CYBERGUARD_API_AUDIENCE ?? env.CYBERGUARD_API_CLIENT_ID ?? "",
    scanOwnerEmails: list(env.CYBERGUARD_SCAN_OWNER_EMAILS),
    engineerEmails: list(env.CYBERGUARD_ENGINEER_EMAILS),
    workbookId: env.CYBERGUARD_WORKBOOK_ID ?? "local-workbook",
    siteUrl: env.CYBERGUARD_SITE_URL ?? "",
    keyVaultUrl: env.KEY_VAULT_URL ?? "",
    databaseUrl: env.DATABASE_URL ?? "",
    tenableAccessKey: env.TENABLE_ACCESS_KEY ?? "",
    tenableSecretKey: env.TENABLE_SECRET_KEY ?? "",
    crowdStrikeClientId: env.CROWDSTRIKE_CLIENT_ID ?? "",
    crowdStrikeClientSecret: env.CROWDSTRIKE_CLIENT_SECRET ?? "",
    crowdStrikeBaseUrl: env.CROWDSTRIKE_BASE_URL ?? "https://api.crowdstrike.com",
    nessusUrl: env.NESSUS_URL ?? "",
    nessusAccessKey: env.NESSUS_ACCESS_KEY ?? "",
    nessusSecretKey: env.NESSUS_SECRET_KEY ?? "",
    nessusEdition: (env.NESSUS_EDITION ?? "").toLowerCase(),
    serviceNowInstance: env.SERVICENOW_INSTANCE ?? "",
    serviceNowUser: env.SERVICENOW_USER ?? "",
    serviceNowPassword: env.SERVICENOW_PASSWORD ?? "",
    freshserviceDomain: env.FRESHSERVICE_DOMAIN ?? "",
    freshserviceApiKey: env.FRESHSERVICE_API_KEY ?? "",
    servalToken: env.SERVAL_TOKEN ?? "",
    servalTeamId: env.SERVAL_TEAM_ID ?? "",
  };
}

export function workbookScope(config: ServerConfig, workbookId?: string): { tenantId: string; workbookId: string } {
  return {
    tenantId: config.tenantId || "local",
    workbookId: workbookId || config.workbookId || "local-workbook",
  };
}
