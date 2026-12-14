import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * The one Supabase client for the app. It uses the public anon key only.
 * That is safe because every table has row level security switched on.
 * The service role key must never appear in this app.
 */

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(url as string, anonKey as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

/** Returns the client, or throws a clear error when the app is not configured. */
export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.');
  }
  return supabase;
}

export type HealthResult =
  | { state: 'not-configured' }
  | { state: 'ok'; ms: number }
  | { state: 'error'; message: string };

/** Asks the Supabase auth service whether it is up. Used by the /health page. */
export async function checkSupabaseHealth(): Promise<HealthResult> {
  if (!url || !anonKey) return { state: 'not-configured' };
  const started = performance.now();
  try {
    const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: anonKey } });
    if (!res.ok) return { state: 'error', message: `HTTP ${res.status}` };
    return { state: 'ok', ms: Math.round(performance.now() - started) };
  } catch (e) {
    return { state: 'error', message: e instanceof Error ? e.message : 'Network error' };
  }
}
