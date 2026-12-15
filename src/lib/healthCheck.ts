/**
 * The health check behind /api/health, the address an uptime monitor calls.
 * It runs on Cloudflare (functions/api/health.ts), not in the browser, because
 * free monitors do not run the app's JavaScript. It asks Supabase whether
 * sign-in answers and whether the database answers (health_check(), which
 * returns only true). It uses the anon key only, never the service role key,
 * and reports no data. Pure apart from the fetch it is given.
 */

export interface HealthEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export type PartState = 'ok' | 'down' | 'not-configured';

export interface HealthReport {
  status: 'ok' | 'problem' | 'not-configured';
  signIn: PartState;
  database: PartState;
  ms: number;
  checkedAt: string;
}

type FetchLike = (url: string, init: { method?: string; headers: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; text: () => Promise<string> }>;

const TIMEOUT_MS = 8000;

async function ask(fetchFn: FetchLike, url: string, init: Parameters<FetchLike>[1], expect?: (body: string) => boolean): Promise<PartState> {
  try {
    const res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return 'down';
    if (!expect) return 'ok';
    return expect((await res.text()).trim()) ? 'ok' : 'down';
  } catch {
    return 'down';
  }
}

export async function checkHealth(env: HealthEnv, fetchFn: FetchLike, now: () => number = Date.now): Promise<HealthReport> {
  const started = now();
  const url = env.VITE_SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return { status: 'not-configured', signIn: 'not-configured', database: 'not-configured', ms: 0, checkedAt: new Date(started).toISOString() };
  }
  const headers = { apikey: key };
  const [signIn, database] = await Promise.all([
    ask(fetchFn, `${url}/auth/v1/health`, { headers }),
    ask(fetchFn, `${url}/rest/v1/rpc/health_check`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: '{}' }, (b) => b === 'true'),
  ]);
  return {
    status: signIn === 'ok' && database === 'ok' ? 'ok' : 'problem',
    signIn,
    database,
    ms: Math.round(now() - started),
    checkedAt: new Date(started).toISOString(),
  };
}

/** 200 when all is well, 503 otherwise, so a monitor needs no keyword check. Never cached. */
export function healthResponse(report: HealthReport, head = false): Response {
  return new Response(head ? null : JSON.stringify(report), {
    status: report.status === 'ok' ? 200 : 503,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}
