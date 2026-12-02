import { AccessError, AuthError, ConflictError, ValidationError } from "@/domain/models";

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as { error?: string; findingKey?: string };
  if (!res.ok) {
    const message = body.error ?? res.statusText;
    if (res.status === 409) throw new ConflictError(body.findingKey ?? "", message);
    if (res.status === 400) throw new ValidationError(message);
    if (res.status === 401 || res.status === 403) throw new AuthError(message);
    throw new AccessError(message);
  }
  return body as T;
}
