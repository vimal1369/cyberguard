export async function fetchWithRetry(
  fetchImpl: typeof fetch,
  input: string | URL,
  init?: RequestInit,
  attempts = 4,
): Promise<Response> {
  let last: Response | undefined;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await fetchImpl(input, init);
    if (response.status !== 429 && response.status < 500) return response;
    last = response;
    const retryAfter = Number(response.headers.get("retry-after") ?? "");
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 250 * 2 ** attempt;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return last ?? fetchImpl(input, init);
}

export async function probe(
  fetchImpl: typeof fetch,
  input: string | URL,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; reason: string }> {
  try {
    const response = await fetchWithRetry(fetchImpl, input, init, 2);
    if (response.ok) return { ok: true, status: response.status, reason: "" };
    if (response.status === 401 || response.status === 403) {
      return { ok: false, status: response.status, reason: "The configured credentials were refused." };
    }
    return { ok: false, status: response.status, reason: `The service returned HTTP ${response.status}.` };
  } catch {
    return { ok: false, status: 0, reason: "The service could not be reached from this server." };
  }
}
