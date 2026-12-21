import { cyberguardConfig } from "@/config/cyberguard.config";
import { AccessError } from "@/domain/models";

export interface GraphClient {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  putBinary(path: string, body: ArrayBuffer, contentType: string): Promise<void>;
}

export class FetchGraphClient implements GraphClient {
  private readonly getToken: () => Promise<string>;

  constructor(getToken: () => Promise<string>) {
    this.getToken = getToken;
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const token = await this.getToken();
    const response = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(init.headers ?? {}),
      },
    });
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      throw new AccessError("Couldn't load data from CyberGuard data");
    }
    if (!response.ok) {
      throw new AccessError("Couldn't load data from CyberGuard data");
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: "GET" });
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, { method: "PATCH", body: body === undefined ? undefined : JSON.stringify(body) });
  }

  async putBinary(path: string, body: ArrayBuffer, contentType: string): Promise<void> {
    const token = await this.getToken();
    const response = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": contentType },
      body,
    });
    if (!response.ok) throw new AccessError("Couldn't load data from CyberGuard data");
  }
}

export async function resolveWorkbook(graph: GraphClient): Promise<{ driveId: string; itemId: string }> {
  if (cyberguardConfig.driveId && cyberguardConfig.workbookItemId) {
    return { driveId: cyberguardConfig.driveId, itemId: cyberguardConfig.workbookItemId };
  }
  let siteId: string = cyberguardConfig.siteId;
  if (!siteId) {
    try {
      const url = new URL(cyberguardConfig.siteUrl);
      const site = await graph.get<{ id: string }>(`/sites/${url.hostname}:${url.pathname}`);
      siteId = site.id;
    } catch {
      if (!cyberguardConfig.siteId) throw new AccessError("Couldn't load data from CyberGuard data");
      siteId = cyberguardConfig.siteId;
    }
  }
  const drive = await graph.get<{ id: string }>(`/sites/${siteId}/drive`);
  try {
    const item = await graph.get<{ id: string }>(
      `/drives/${drive.id}/root:/${cyberguardConfig.workbookName}`,
    );
    return { driveId: drive.id, itemId: item.id };
  } catch {
    return { driveId: drive.id, itemId: "" };
  }
}
