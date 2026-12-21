import type { ServerConfig } from "./config";

const SECRET_NAMES = [
  "TENABLE_ACCESS_KEY",
  "TENABLE_SECRET_KEY",
  "CROWDSTRIKE_CLIENT_ID",
  "CROWDSTRIKE_CLIENT_SECRET",
  "NESSUS_ACCESS_KEY",
  "NESSUS_SECRET_KEY",
  "SERVICENOW_PASSWORD",
  "FRESHSERVICE_API_KEY",
  "SERVAL_TOKEN",
] as const;

export async function loadKeyVaultSecrets(config: ServerConfig): Promise<Partial<Record<(typeof SECRET_NAMES)[number], string>>> {
  if (!config.keyVaultUrl) return {};
  const { DefaultAzureCredential } = await import("@azure/identity");
  const { SecretClient } = await import("@azure/keyvault-secrets");
  const client = new SecretClient(config.keyVaultUrl, new DefaultAzureCredential());
  const loaded: Partial<Record<(typeof SECRET_NAMES)[number], string>> = {};
  for (const name of SECRET_NAMES) {
    try {
      const secret = await client.getSecret(name.replaceAll("_", "-"));
      if (secret.value) loaded[name] = secret.value;
    } catch {
      // Missing vault secrets stay empty so the connection check can explain what is not configured.
    }
  }
  return loaded;
}

export function applySecrets(config: ServerConfig, secrets: Partial<Record<(typeof SECRET_NAMES)[number], string>>): ServerConfig {
  return {
    ...config,
    tenableAccessKey: secrets.TENABLE_ACCESS_KEY || config.tenableAccessKey,
    tenableSecretKey: secrets.TENABLE_SECRET_KEY || config.tenableSecretKey,
    crowdStrikeClientId: secrets.CROWDSTRIKE_CLIENT_ID || config.crowdStrikeClientId,
    crowdStrikeClientSecret: secrets.CROWDSTRIKE_CLIENT_SECRET || config.crowdStrikeClientSecret,
    nessusAccessKey: secrets.NESSUS_ACCESS_KEY || config.nessusAccessKey,
    nessusSecretKey: secrets.NESSUS_SECRET_KEY || config.nessusSecretKey,
    serviceNowPassword: secrets.SERVICENOW_PASSWORD || config.serviceNowPassword,
    freshserviceApiKey: secrets.FRESHSERVICE_API_KEY || config.freshserviceApiKey,
    servalToken: secrets.SERVAL_TOKEN || config.servalToken,
  };
}
