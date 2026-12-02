import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function supabaseUrl(): string {
  return (import.meta.env?.VITE_SUPABASE_URL ?? "").trim().replace(/\/$/, "");
}

export function supabaseAnonKey(): string {
  return (import.meta.env?.VITE_SUPABASE_ANON_KEY ?? "").trim();
}

export function isSupabaseConfigured(): boolean {
  const url = supabaseUrl();
  const key = supabaseAnonKey();
  if (!url || !key) return false;
  if (/^postgres(ql)?:\/\//i.test(url)) return false;
  return url.startsWith("https://");
}

let browserClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.");
  }
  if (!browserClient) {
    browserClient = createClient(supabaseUrl(), supabaseAnonKey(), {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return browserClient;
}

export function createEphemeralSupabase(): SupabaseClient {
  return createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export function rpcMessage(error: { message?: string } | null, fallback: string): string {
  const raw = error?.message ?? fallback;
  const match = raw.match(/exception: (.*)$/i);
  return match?.[1]?.trim() || raw;
}
