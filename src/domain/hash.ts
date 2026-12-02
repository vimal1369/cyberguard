const HEX = "0123456789abcdef";

/** SHA-256, first 12 hex chars. Documented in docs/decisions.md. */
export async function shortSha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const arr = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 6; i += 1) {
    const b = arr[i] ?? 0;
    hex += HEX[(b >> 4) & 0xf];
    hex += HEX[b & 0xf];
  }
  return hex;
}
