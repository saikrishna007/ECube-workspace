import { describe, expect, it } from 'vitest';
import { handleAiTest, type AiEnv } from './testEndpoint';
import { workersAiText } from './runners';

const URL_ = 'https://sample.supabase.co';
type Call = { url: string; headers: Record<string, string>; body?: string };

/** A fake Supabase: the sign-in check, then ai_start and ai_finish. */
function fakeSupabase(opts: { signedIn?: boolean; start?: { status: number; body: unknown } } = {}) {
  const calls: Call[] = [];
  const fetchFn = async (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => {
    calls.push({ url, headers: init.headers, body: init.body });
    const res = (status: number, body: unknown) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
    if (url.endsWith('/auth/v1/user')) return opts.signedIn === false ? res(401, { msg: 'bad jwt' }) : res(200, { id: 'u' });
    if (url.endsWith('/rpc/ai_start')) {
      const s = opts.start ?? { status: 200, body: { id: 'usage-1', provider: 'cloudflare', model: '@cf/google/gemma-4-26b-a4b-it', ollama_url: null, left_today: 4 } };
      return res(s.status, s.body);
    }
    if (url.endsWith('/rpc/ai_finish')) return res(204, null);
    return res(404, {});
  };
  return { calls, fetchFn };
}

const env = (ai?: AiEnv['AI']): AiEnv => ({ VITE_SUPABASE_URL: URL_, VITE_SUPABASE_ANON_KEY: 'anon-key', AI: ai });
const post = (body: unknown, token: string | null = 'user-token') =>
  new Request('https://ecube.example/api/ai/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
const goodAi = { run: async () => ({ response: '{"summary": "A sample note.", "words": 4}' }) };

describe('/api/ai/test', () => {
  it('works end to end for a signed-in person, with their own token only', async () => {
    const { calls, fetchFn } = fakeSupabase();
    const res = await handleAiTest(post({ text: 'A sample note here' }), env(goodAi), fetchFn, { log: () => undefined });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toMatchObject({ status: 'ok', result: { summary: 'A sample note.', words: 4 }, attempts: 1, leftToday: 4 });
    const rpc = calls.filter((c) => c.url.includes('/rpc/'));
    expect(rpc.map((c) => c.url.split('/').pop())).toEqual(['ai_start', 'ai_finish']);
    for (const c of calls) expect(c.headers).toMatchObject({ apikey: 'anon-key', authorization: 'Bearer user-token' });
    expect(JSON.parse(rpc[1].body ?? '{}')).toMatchObject({ usage_id: 'usage-1', outcome: 'ok', attempts: 1 });
    // The text goes to the model, never to the database.
    for (const c of rpc) expect(c.body).not.toContain('sample note');
  });

  it('refuses people who are not signed in', async () => {
    const noToken = await handleAiTest(post({ text: 'x' }, null), env(goodAi), fakeSupabase().fetchFn);
    expect(noToken.status).toBe(401);
    const badToken = await handleAiTest(post({ text: 'x' }), env(goodAi), fakeSupabase({ signedIn: false }).fetchFn);
    expect(badToken.status).toBe(401);
    expect(await badToken.json()).toMatchObject({ status: 'signed_out' });
  });

  it('AI off: 503 with the plain Off message', async () => {
    const { fetchFn } = fakeSupabase({ start: { status: 400, body: { code: '23514', message: 'ECUBE_AI_OFF' } } });
    const res = await handleAiTest(post({ text: 'x' }), env(goodAi), fetchFn, { log: () => undefined });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'off', message: 'AI is switched off. Management can turn it on in Admin, Settings.' });
  });

  it('limit reached: 429 for a person and for the team', async () => {
    for (const [message, status] of [['ECUBE_AI_LIMIT_USER', 'limit_user'], ['ECUBE_AI_LIMIT_TOTAL', 'limit_total']]) {
      const { fetchFn } = fakeSupabase({ start: { status: 400, body: { message } } });
      const res = await handleAiTest(post({ text: 'x' }), env(goodAi), fetchFn, { log: () => undefined });
      expect(res.status).toBe(429);
      expect((await res.json()).status).toBe(status);
    }
  });

  it('broken JSON and timeouts come back as clean failures', async () => {
    const broken = { run: async () => ({ response: 'I think {summary' }) };
    const r1 = await handleAiTest(post({ text: 'x' }), env(broken), fakeSupabase().fetchFn, { log: () => undefined });
    expect(r1.status).toBe(502);
    expect((await r1.json()).status).toBe('invalid_reply');
    const hang = { run: () => new Promise<unknown>(() => undefined) };
    const r2 = await handleAiTest(post({ text: 'x' }), env(hang), fakeSupabase().fetchFn, { timeoutMs: 10, log: () => undefined });
    expect(r2.status).toBe(504);
    expect((await r2.json()).status).toBe('timeout');
  });

  it('no AI binding: says it is not set up', async () => {
    const res = await handleAiTest(post({ text: 'x' }), env(undefined), fakeSupabase().fetchFn, { log: () => undefined });
    expect(res.status).toBe(503);
    expect((await res.json()).status).toBe('not_configured');
  });

  it('refuses empty or too long text, and anything but POST', async () => {
    expect((await handleAiTest(post({ text: '  ' }), env(goodAi), fakeSupabase().fetchFn)).status).toBe(400);
    expect((await handleAiTest(post({ text: 'x'.repeat(2001) }), env(goodAi), fakeSupabase().fetchFn)).status).toBe(400);
    const get = new Request('https://ecube.example/api/ai/test', { method: 'GET' });
    expect((await handleAiTest(get, env(goodAi), fakeSupabase().fetchFn)).status).toBe(405);
  });

  it('without the Supabase settings: not configured', async () => {
    const res = await handleAiTest(post({ text: 'x' }), {}, fakeSupabase().fetchFn);
    expect(res.status).toBe(503);
  });
});

describe('workersAiText', () => {
  it('reads each reply shape Workers AI models use', () => {
    expect(workersAiText({ response: 'text' })).toBe('text');
    expect(workersAiText({ response: { a: 1 } })).toBe('{"a":1}');
    expect(workersAiText({ choices: [{ message: { content: 'c' } }] })).toBe('c');
    expect(() => workersAiText({ nothing: true })).toThrow();
  });
});
