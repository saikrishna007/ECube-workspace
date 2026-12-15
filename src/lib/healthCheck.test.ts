import { describe, expect, it } from 'vitest';
import { checkHealth, healthResponse } from './healthCheck';
import { onRequest } from '../../functions/api/health';

const env = { VITE_SUPABASE_URL: 'https://sample.supabase.co/', VITE_SUPABASE_ANON_KEY: 'anon-sample' };

function fakeFetch(answers: Record<string, { ok: boolean; body?: string } | 'throw'>) {
  const calls: { url: string; headers: Record<string, string>; method?: string }[] = [];
  const fn = async (url: string, init: { method?: string; headers: Record<string, string> }) => {
    calls.push({ url, headers: init.headers, method: init.method });
    const a = answers[url];
    if (!a || a === 'throw') throw new Error('network');
    return { ok: a.ok, text: async () => a.body ?? '' };
  };
  return { fn, calls };
}

const AUTH = 'https://sample.supabase.co/auth/v1/health';
const DB = 'https://sample.supabase.co/rest/v1/rpc/health_check';

describe('health check', () => {
  it('is ok when sign-in and the database both answer, using only the anon key', async () => {
    const { fn, calls } = fakeFetch({ [AUTH]: { ok: true }, [DB]: { ok: true, body: 'true' } });
    const r = await checkHealth(env, fn);
    expect(r).toMatchObject({ status: 'ok', signIn: 'ok', database: 'ok' });
    expect(calls.map((c) => c.url).sort()).toEqual([AUTH, DB]);
    expect(calls.every((c) => c.headers.apikey === 'anon-sample' && Object.keys(c.headers).every((h) => ['apikey', 'content-type'].includes(h)))).toBe(true);
    expect(healthResponse(r).status).toBe(200);
  });

  it('is a problem (503) when the database is paused or answers oddly', async () => {
    const paused = await checkHealth(env, fakeFetch({ [AUTH]: { ok: true }, [DB]: { ok: false } }).fn);
    expect(paused).toMatchObject({ status: 'problem', database: 'down', signIn: 'ok' });
    expect(healthResponse(paused).status).toBe(503);
    const odd = await checkHealth(env, fakeFetch({ [AUTH]: { ok: true }, [DB]: { ok: true, body: '<html>' } }).fn);
    expect(odd.database).toBe('down');
  });

  it('is a problem when Supabase cannot be reached at all', async () => {
    const r = await checkHealth(env, fakeFetch({ [AUTH]: 'throw', [DB]: 'throw' }).fn);
    expect(r).toMatchObject({ status: 'problem', signIn: 'down', database: 'down' });
  });

  it('says not configured, with no call made, when the two settings are missing', async () => {
    const { fn, calls } = fakeFetch({});
    const r = await checkHealth({}, fn);
    expect(r.status).toBe('not-configured');
    expect(calls).toHaveLength(0);
    expect(healthResponse(r).status).toBe(503);
  });

  it('is never cached, and a HEAD answer has no body', async () => {
    const r = await checkHealth(env, fakeFetch({ [AUTH]: { ok: true }, [DB]: { ok: true, body: 'true' } }).fn);
    const res = healthResponse(r, true);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toBe('');
  });

  it('the Pages Function refuses anything but GET and HEAD', async () => {
    const res = await onRequest({ request: new Request('https://x.pages.dev/api/health', { method: 'POST' }), env: {} });
    expect(res.status).toBe(405);
    const get = await onRequest({ request: new Request('https://x.pages.dev/api/health'), env: {} });
    expect(get.status).toBe(503);
    expect(JSON.parse(await get.text()).status).toBe('not-configured');
  });
});
