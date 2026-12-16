import { describe, expect, it } from 'vitest';
import { FX_SOURCE, frankfurterUrl, istDate, parseFrankfurter, runFxJob, type JobEnv } from './fxJob';

const today = '2026-12-16';
const NOW = new Date('2026-12-16T01:15:00Z'); // 06:45 India time
const env: JobEnv = {
  SUPABASE_URL: 'https://db.example.test',
  SUPABASE_ANON_KEY: 'anon',
  FX_AGENT_EMAIL: 'fx.job.sample@gmail.com',
  FX_AGENT_PASSWORD: 'sample-password',
};
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type Call = { url: string; body?: Record<string, unknown>; headers?: Record<string, string> };
function fakeFetch(opts: { usd?: () => Response; eur?: () => Response; signIn?: () => Response; insert?: (body: Record<string, unknown>) => Response } = {}) {
  const calls: Call[] = [];
  const fn = async (url: string, init?: RequestInit) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
    calls.push({ url, body, headers: init?.headers as Record<string, string> });
    if (url.includes('/auth/v1/token')) return opts.signIn ? opts.signIn() : json(200, { access_token: 'job-token' });
    if (url.includes('base=USD')) return opts.usd ? opts.usd() : json(200, { amount: 1, base: 'USD', date: '2026-12-15', rates: { INR: 92.0 } });
    if (url.includes('base=EUR')) return opts.eur ? opts.eur() : json(200, { amount: 1, base: 'EUR', date: '2026-12-15', rates: { INR: 98.7461 } });
    if (url.endsWith('/rest/v1/fx_rates')) return opts.insert ? opts.insert(body!) : new Response(null, { status: 201 });
    if (url.endsWith('/rest/v1/job_runs')) return new Response(null, { status: 201 });
    throw new Error(`unexpected ${url}`);
  };
  return { fn, calls };
}
const runs = (calls: Call[]) => calls.filter((c) => c.url.endsWith('/job_runs')).map((c) => c.body!);
const inserts = (calls: Call[]) => calls.filter((c) => c.url.endsWith('/fx_rates')).map((c) => c.body!);

describe('istDate', () => {
  it('uses India time: 20:00 UTC is already the next day', () => {
    expect(istDate(new Date('2026-12-15T20:00:00Z'))).toBe('2026-12-16');
    expect(istDate(new Date('2026-12-15T18:00:00Z'))).toBe('2026-12-15');
  });
});

describe('parseFrankfurter', () => {
  it('reads a good reply and keeps the bank date', () => {
    expect(parseFrankfurter({ amount: 1, base: 'USD', date: '2026-12-11', rates: { INR: 92.42 } }, 'USD', today)).toEqual({ ok: true, rate: 92.42, referenceDate: '2026-12-11' });
    expect(frankfurterUrl('https://api.frankfurter.dev/', 'EUR')).toBe('https://api.frankfurter.dev/v1/latest?base=EUR&symbols=INR');
  });
  it('refuses broken replies', () => {
    expect(parseFrankfurter(null, 'USD', today).ok).toBe(false);
    expect(parseFrankfurter({ base: 'EUR', date: '2026-12-15', rates: { INR: 92 } }, 'USD', today).ok).toBe(false);
    expect(parseFrankfurter({ base: 'USD', date: '2026-12-15', rates: {} }, 'USD', today).ok).toBe(false);
    expect(parseFrankfurter({ base: 'USD', date: '2026-12-15', rates: { INR: 0.0108 } }, 'USD', today).ok).toBe(false);
    expect(parseFrankfurter({ base: 'USD', date: '2026-12-15', rates: { INR: '92' } }, 'USD', today).ok).toBe(false);
    expect(parseFrankfurter({ base: 'USD', amount: 100, date: '2026-12-15', rates: { INR: 92 } }, 'USD', today).ok).toBe(false);
  });
  it('refuses a bank date in the future or more than 10 days old', () => {
    expect(parseFrankfurter({ base: 'USD', date: '2026-12-17', rates: { INR: 92 } }, 'USD', today).ok).toBe(false);
    expect(parseFrankfurter({ base: 'USD', date: '2026-12-05', rates: { INR: 92 } }, 'USD', today).ok).toBe(false);
    expect(parseFrankfurter({ base: 'USD', date: '2026-12-06', rates: { INR: 92 } }, 'USD', today).ok).toBe(true);
  });
});

describe('runFxJob', () => {
  it('adds today\'s two rows as the job account and logs a good run', async () => {
    const f = fakeFetch();
    const r = await runFxJob({ fetch: f.fn, env, now: NOW });
    expect(r).toMatchObject({ ok: true, rowsAdded: 2, referenceDate: '2026-12-15', logged: true });
    expect(inserts(f.calls)).toEqual([
      { rate_date: today, base: 'USD', quote: 'INR', rate: 92, source: FX_SOURCE, reference_date: '2026-12-15' },
      { rate_date: today, base: 'EUR', quote: 'INR', rate: 98.7461, source: FX_SOURCE, reference_date: '2026-12-15' },
    ]);
    expect(runs(f.calls)).toEqual([{ job: 'fx_rates', ok: true, message: r.message, reference_date: '2026-12-15', rows_added: 2 }]);
    expect(r.message).toBe('Rates for 16 Dec 2026: USD 92.00 (bank date 15 Dec 2026); EUR 98.75 (bank date 15 Dec 2026).');
    const insertCall = f.calls.find((c) => c.url.endsWith('/fx_rates'))!;
    expect(insertCall.headers).toMatchObject({ authorization: 'Bearer job-token', apikey: 'anon', prefer: 'return=minimal' });
  });

  it('counts a rate already stored for today as done', async () => {
    const f = fakeFetch({ insert: (b) => (b.base === 'USD' ? json(409, { code: '23505' }) : new Response(null, { status: 201 })) });
    const r = await runFxJob({ fetch: f.fn, env, now: NOW });
    expect(r).toMatchObject({ ok: true, rowsAdded: 1 });
    expect(r.message).toContain('USD already stored');
  });

  it('a failed fetch adds nothing for that currency, keeps the old rate and logs the problem', async () => {
    const f = fakeFetch({ usd: () => json(503, { message: 'down' }) });
    const r = await runFxJob({ fetch: f.fn, env, now: NOW });
    expect(r.ok).toBe(false);
    expect(inserts(f.calls).map((b) => b.base)).toEqual(['EUR']);
    expect(r.message).toMatch(/^Problem: could not fetch the US dollar rate \(the site answered 503\)\. Older rates are kept\./);
    expect(runs(f.calls)[0]).toMatchObject({ ok: false, rows_added: 1 });
  });

  it('a site that does not answer, or a broken reply, is a logged failure', async () => {
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    const f = fakeFetch({ usd: () => { throw timeout; }, eur: () => new Response('<html>', { status: 200 }) });
    const r = await runFxJob({ fetch: f.fn, env, now: NOW });
    expect(r).toMatchObject({ ok: false, rowsAdded: 0, logged: true, referenceDate: null });
    expect(r.message).toContain('no answer in 15 seconds');
    expect(r.message).toContain('could not fetch the euro rate');
    expect(inserts(f.calls)).toEqual([]);
  });

  it('a refused save is a failure with the database\'s code', async () => {
    const f = fakeFetch({ insert: () => json(403, { code: '42501' }) });
    const r = await runFxJob({ fetch: f.fn, env, now: NOW });
    expect(r.ok).toBe(false);
    expect(r.message).toContain('could not save the US dollar rate (answer 403, 42501)');
  });

  it('without a sign-in nothing is fetched or logged', async () => {
    const f = fakeFetch({ signIn: () => json(400, { error: 'invalid_grant' }) });
    const r = await runFxJob({ fetch: f.fn, env, now: NOW });
    expect(r).toMatchObject({ ok: false, logged: false });
    expect(r.message).toContain('Could not sign in');
    expect(f.calls).toHaveLength(1);
  });

  it('says which settings are missing, and never sends the password anywhere else', async () => {
    const f = fakeFetch();
    const r = await runFxJob({ fetch: f.fn, env: { ...env, FX_AGENT_PASSWORD: '' }, now: NOW });
    expect(r.message).toBe('Not set up: missing FX_AGENT_PASSWORD.');
    expect(f.calls).toHaveLength(0);
    const g = fakeFetch();
    await runFxJob({ fetch: g.fn, env, now: NOW });
    expect(g.calls.filter((c) => JSON.stringify(c.body ?? {}).includes('sample-password')).map((c) => c.url)).toEqual(['https://db.example.test/auth/v1/token?grant_type=password']);
  });
});
