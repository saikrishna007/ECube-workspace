/**
 * The daily exchange rate job (Prompt 23). Runs on GitHub Actions through
 * scripts/fx/daily-rate.ts, once a day: fetches US dollar and euro to rupee
 * rates from Frankfurter (European Central Bank reference rates), signs in as
 * the job account and adds today's rows to fx_rates, then writes one line to
 * job_runs saying how it went.
 *
 * No packages and no imports, so the job runs on plain Node without
 * installing anything. Never uses the service role key: the job account can
 * only add today's Frankfurter rows and its own run lines (migration 022).
 */

export const FX_SOURCE = 'Frankfurter (frankfurter.dev)';
export const FX_API = 'https://api.frankfurter.dev';
export const FX_BASES = ['USD', 'EUR'] as const;
export type FxBase = (typeof FX_BASES)[number];
const NAMES: Record<FxBase, string> = { USD: 'US dollar', EUR: 'euro' };

/** How old (in days) the bank's date may be before the reply is refused. */
export const MAX_REFERENCE_AGE = 10;
/** A rupee rate outside this band is a broken reply, not a real rate. */
const SANE = { min: 20, max: 500 };
const TIMEOUT_MS = 15_000;

/** Today's date in India, as YYYY-MM-DD. */
export function istDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** "15 Dec 2026", the way the Workspace writes dates. */
function dayText(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)).replace(/,/g, '');
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function frankfurterUrl(api: string, base: FxBase): string {
  return `${api.replace(/\/+$/, '')}/v1/latest?base=${base}&symbols=INR`;
}

export type Parsed = { ok: true; rate: number; referenceDate: string } | { ok: false; error: string };

/** Checks one Frankfurter reply, for example {"base":"USD","date":"2026-12-15","rates":{"INR":92.0}}. */
export function parseFrankfurter(body: unknown, base: FxBase, today: string): Parsed {
  if (!body || typeof body !== 'object') return { ok: false, error: 'the reply was not readable' };
  const b = body as { base?: unknown; date?: unknown; rates?: unknown; amount?: unknown };
  if (b.base !== base) return { ok: false, error: `the reply was for ${String(b.base)}, not ${base}` };
  if (b.amount !== undefined && b.amount !== 1) return { ok: false, error: 'the reply was not for one unit' };
  const rate = b.rates && typeof b.rates === 'object' ? (b.rates as Record<string, unknown>).INR : undefined;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < SANE.min || rate > SANE.max) {
    return { ok: false, error: 'the reply had no sensible rupee rate' };
  }
  if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || Number.isNaN(Date.parse(b.date))) {
    return { ok: false, error: 'the reply had no date' };
  }
  const age = daysBetween(b.date, today);
  if (age < 0) return { ok: false, error: `the bank date ${b.date} is in the future` };
  if (age > MAX_REFERENCE_AGE) return { ok: false, error: `the bank date ${b.date} is more than ${MAX_REFERENCE_AGE} days old` };
  return { ok: true, rate: Math.round(rate * 10_000) / 10_000, referenceDate: b.date };
}

export type JobEnv = {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  FX_AGENT_EMAIL?: string;
  FX_AGENT_PASSWORD?: string;
  FX_API_URL?: string;
};
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export type JobResult = {
  ok: boolean;
  /** The line written to job_runs (and printed in the GitHub log). */
  message: string;
  rowsAdded: number;
  referenceDate: string | null;
  /** False when the run could not be written to job_runs (no sign-in). */
  logged: boolean;
};

const shortError = (e: unknown) => {
  const text = e instanceof Error ? (e.name === 'TimeoutError' || e.name === 'AbortError' ? 'no answer in 15 seconds' : e.message) : String(e);
  return text.replace(/\s+/g, ' ').slice(0, 120);
};

async function fetchRate(fetchFn: Fetch, api: string, base: FxBase, today: string): Promise<Parsed> {
  try {
    const res = await fetchFn(frankfurterUrl(api, base), { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    if (!res.ok) return { ok: false, error: `the site answered ${res.status}` };
    return parseFrankfurter(await res.json(), base, today);
  } catch (e) {
    return { ok: false, error: shortError(e) };
  }
}

/** Runs the job once. Never throws; the result says what happened. */
export async function runFxJob(deps: { fetch: Fetch; env: JobEnv; now: Date }): Promise<JobResult> {
  const { env } = deps;
  const today = istDate(deps.now);
  const url = (env.SUPABASE_URL ?? '').replace(/\/+$/, '');
  const key = env.SUPABASE_ANON_KEY ?? '';
  const api = env.FX_API_URL || FX_API;
  const fail = (message: string): JobResult => ({ ok: false, message, rowsAdded: 0, referenceDate: null, logged: false });

  const missing = (['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'FX_AGENT_EMAIL', 'FX_AGENT_PASSWORD'] as const).filter((k) => !env[k]);
  if (missing.length > 0) return fail(`Not set up: missing ${missing.join(', ')}.`);
  if (!/^https?:\/\//.test(url) || !/^https?:\/\//.test(api)) return fail('Not set up: the addresses must start with https://.');

  // 1. Sign in as the job account.
  let token: string;
  try {
    const res = await deps.fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: key, 'content-type': 'application/json' },
      body: JSON.stringify({ email: env.FX_AGENT_EMAIL, password: env.FX_AGENT_PASSWORD }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({}))) as { access_token?: unknown };
    if (!res.ok || typeof body.access_token !== 'string') return fail(`Could not sign in as the job account (answer ${res.status}).`);
    token = body.access_token;
  } catch (e) {
    return fail(`Could not reach the database to sign in: ${shortError(e)}.`);
  }
  const headers = { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json', prefer: 'return=minimal' };

  // 2. Fetch each rate, then 3. add it. A rate already stored for today
  // (typed by management, or an earlier run) counts as done.
  const notes: string[] = [];
  const problems: string[] = [];
  let rowsAdded = 0;
  let referenceDate = null as string | null;
  for (const base of FX_BASES) {
    const got = await fetchRate(deps.fetch, api, base, today);
    if (!got.ok) {
      problems.push(`could not fetch the ${NAMES[base]} rate (${got.error})`);
      continue;
    }
    if (referenceDate === null || got.referenceDate > referenceDate) referenceDate = got.referenceDate;
    try {
      const res = await deps.fetch(`${url}/rest/v1/fx_rates`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ rate_date: today, base, quote: 'INR', rate: got.rate, source: FX_SOURCE, reference_date: got.referenceDate }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) {
        rowsAdded++;
        notes.push(`${base} ${got.rate.toFixed(2)} (bank date ${dayText(got.referenceDate)})`);
      } else {
        const err = (await res.json().catch(() => ({}))) as { code?: unknown };
        if (err.code === '23505') notes.push(`${base} already stored for ${dayText(today)}`);
        else problems.push(`could not save the ${NAMES[base]} rate (answer ${res.status}${typeof err.code === 'string' ? `, ${err.code}` : ''})`);
      }
    } catch (e) {
      problems.push(`could not save the ${NAMES[base]} rate (${shortError(e)})`);
    }
  }

  const ok = problems.length === 0;
  const message = (
    ok
      ? `Rates for ${dayText(today)}: ${notes.join('; ')}.`
      : `Problem: ${problems.join('; ')}. Older rates are kept.${notes.length ? ` Done: ${notes.join('; ')}.` : ''}`
  ).slice(0, 500);

  // 4. One line in job_runs, whatever happened.
  let logged = false;
  try {
    const res = await deps.fetch(`${url}/rest/v1/job_runs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ job: 'fx_rates', ok, message, reference_date: referenceDate, rows_added: rowsAdded }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    logged = res.ok;
  } catch {
    logged = false;
  }
  return { ok, message, rowsAdded, referenceDate, logged };
}
