import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEMO, DEMO_SUPABASE_URL } from '../demo/config';
import { makeDemoFetch } from '../demo/fetch';
import { loadDemo } from '../demo/store';

/**
 * The one Supabase client for the app. It uses the public anon key only.
 * That is safe because every table has row level security switched on.
 * The service role key must never appear in this app.
 */

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabaseConfigured = DEMO || Boolean(url && anonKey);

// The demo build (src/demo) answers every request from recorded sample
// answers in the browser; nothing is sent anywhere.
export const supabase: SupabaseClient | null = DEMO
  ? createClient(DEMO_SUPABASE_URL, 'demo-anon', {
      auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: makeDemoFetch(loadDemo) },
    })
  : supabaseConfigured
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

