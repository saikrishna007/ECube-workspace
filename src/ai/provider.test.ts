import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAi, extractJson, providerAllowed, StartRefused, startRefusalOf, type AiLogLine, type ModelRunner, type Outcome, type Provider, type StartInfo, type UsageStore } from './provider';

const schema = z.object({ summary: z.string(), words: z.number().int() });
const messages = [
  { role: 'system' as const, content: 'Reply with JSON only.' },
  { role: 'user' as const, content: 'SECRET sample note about Sample Solar' },
];

function fakeUsage(opts: { provider?: Provider; refuse?: StartRefused } = {}) {
  const finished: { id: string; ms: number; outcome: Outcome; attempts: number }[] = [];
  const usage: UsageStore = {
    start: vi.fn(async (): Promise<StartInfo> => {
      if (opts.refuse) throw opts.refuse;
      return { id: 'u1', provider: opts.provider ?? 'cloudflare', model: 'fake-model', ollamaUrl: null, leftToday: 7 };
    }),
    finish: vi.fn(async (id: string, ms: number, outcome: Outcome, attempts: number) => {
      finished.push({ id, ms, outcome, attempts });
    }),
  };
  return { usage, finished };
}

/** A fake model that gives each reply in turn. */
function fakeModel(...replies: (string | Error | 'hang')[]): ModelRunner & { calls: number } {
  const fn = (async () => {
    const r = replies[Math.min(fn.calls, replies.length - 1)];
    fn.calls += 1;
    if (r === 'hang') return new Promise<string>(() => undefined);
    if (r instanceof Error) throw r;
    return r;
  }) as unknown as ModelRunner & { calls: number };
  fn.calls = 0;
  return fn;
}

function setup(model: ModelRunner, opts: { provider?: Provider; refuse?: StartRefused; allowOllama?: boolean } = {}) {
  const { usage, finished } = fakeUsage(opts);
  const lines: AiLogLine[] = [];
  let clock = 1000;
  const ai = createAi({
    usage,
    runners: { cloudflare: model, ollama: model, 'gemini-public': model },
    allowOllama: opts.allowOllama,
    timeoutMs: 20,
    now: () => (clock += 5),
    log: (l) => lines.push(l),
  });
  return { ai, usage, finished, lines };
}

describe('callModel with a fake model: the five required cases', () => {
  it('good reply: returns the checked data and records ok', async () => {
    const model = fakeModel('{"summary": "A sample note.", "words": 6}');
    const { ai, finished } = setup(model);
    const r = await ai.callModel('test', messages, schema);
    expect(r).toMatchObject({ ok: true, data: { summary: 'A sample note.', words: 6 }, model: 'fake-model', attempts: 1, leftToday: 7 });
    expect(model.calls).toBe(1);
    expect(finished).toEqual([expect.objectContaining({ id: 'u1', outcome: 'ok', attempts: 1 })]);
  });

  it('broken JSON: retries once, then gives up cleanly and records invalid_reply', async () => {
    const model = fakeModel('Sure! Here is {"summary": oops', '{"summary": 5}');
    const { ai, finished } = setup(model);
    const r = await ai.callModel('test', messages, schema);
    expect(r).toEqual({ ok: false, reason: 'invalid_reply', leftToday: 7 });
    expect(model.calls).toBe(2);
    expect(finished).toEqual([expect.objectContaining({ outcome: 'invalid_reply', attempts: 2 })]);
  });

  it('broken JSON once, then a good reply: succeeds on the retry', async () => {
    const model = fakeModel('not json at all', '```json\n{"summary": "Fine.", "words": 1}\n```');
    const { ai, finished } = setup(model);
    const r = await ai.callModel('test', messages, schema);
    expect(r).toMatchObject({ ok: true, attempts: 2 });
    expect(finished[0]).toMatchObject({ outcome: 'ok', attempts: 2 });
  });

  it('timeout: stops waiting, retries once, records timeout', async () => {
    const model = fakeModel('hang');
    const { ai, finished } = setup(model);
    const r = await ai.callModel('test', messages, schema);
    expect(r).toEqual({ ok: false, reason: 'timeout', leftToday: 7 });
    expect(model.calls).toBe(2);
    expect(finished).toEqual([expect.objectContaining({ outcome: 'timeout', attempts: 2 })]);
  });

  it('limit reached: the model is never called and no call is recorded as finished', async () => {
    for (const reason of ['limit_user', 'limit_total'] as const) {
      const model = fakeModel('{"summary": "x", "words": 1}');
      const { ai, finished, usage } = setup(model, { refuse: new StartRefused(reason) });
      const r = await ai.callModel('test', messages, schema);
      expect(r).toEqual({ ok: false, reason });
      expect(model.calls).toBe(0);
      expect(usage.finish).not.toHaveBeenCalled();
      expect(finished).toEqual([]);
    }
  });

  it('AI off: a clear off answer, nothing sent to the model', async () => {
    const model = fakeModel('{"summary": "x", "words": 1}');
    const { ai, usage } = setup(model, { refuse: new StartRefused('off') });
    const r = await ai.callModel('test', messages, schema);
    expect(r).toEqual({ ok: false, reason: 'off' });
    expect(model.calls).toBe(0);
    expect(usage.finish).not.toHaveBeenCalled();
  });
});

describe('callModel: other rules', () => {
  it('a model error (busy, 429) is retried once, then reported as failed', async () => {
    const model = fakeModel(new Error('3040: capacity'), new Error('429'));
    const { ai, finished } = setup(model);
    expect(await ai.callModel('test', messages, schema)).toEqual({ ok: false, reason: 'failed', leftToday: 7 });
    expect(finished[0]).toMatchObject({ outcome: 'failed', attempts: 2 });
  });

  it('gemini-public is refused for ECube text and allowed for public text', async () => {
    const model = fakeModel('{"summary": "x", "words": 1}');
    const blocked = setup(model, { provider: 'gemini-public' });
    expect(await blocked.ai.callModel('test', messages, schema)).toEqual({ ok: false, reason: 'blocked_provider', leftToday: 7 });
    expect(model.calls).toBe(0);
    expect(blocked.finished[0]).toMatchObject({ outcome: 'failed' });
    const open = setup(model, { provider: 'gemini-public' });
    expect(await open.ai.callModel('test', messages, schema, { data: 'public' })).toMatchObject({ ok: true });
  });

  it('ollama is refused unless the function runs locally', async () => {
    const model = fakeModel('{"summary": "x", "words": 1}');
    expect(await setup(model, { provider: 'ollama' }).ai.callModel('test', messages, schema)).toMatchObject({ ok: false, reason: 'blocked_provider' });
    expect(await setup(model, { provider: 'ollama', allowOllama: true }).ai.callModel('test', messages, schema)).toMatchObject({ ok: true });
  });

  it('a provider with no runner set up says so', async () => {
    const { usage } = fakeUsage();
    const ai = createAi({ usage, runners: {}, timeoutMs: 20 });
    expect(await ai.callModel('test', messages, schema)).toEqual({ ok: false, reason: 'not_configured', leftToday: 7 });
  });

  it('a failure to record the finish does not change the answer', async () => {
    const { usage } = fakeUsage();
    usage.finish = async () => {
      throw new Error('network');
    };
    const ai = createAi({ usage, runners: { cloudflare: fakeModel('{"summary": "x", "words": 1}') }, timeoutMs: 20 });
    expect(await ai.callModel('test', messages, schema)).toMatchObject({ ok: true });
  });

  it('the log never holds the text sent or received', async () => {
    const { ai, lines } = setup(fakeModel('{"summary": "SECRET reply", "words": 2}'));
    await ai.callModel('test', messages, schema);
    expect(lines).toHaveLength(1);
    expect(Object.keys(lines[0]).sort()).toEqual(['attempts', 'feature', 'model', 'ms', 'outcome', 'provider']);
    expect(JSON.stringify(lines)).not.toMatch(/SECRET|Sample Solar/);
  });
});

describe('helpers', () => {
  it('extractJson reads plain, fenced and wrapped JSON, and refuses the rest', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Here you go: {"a": {"b": 2}} Thanks')).toEqual({ a: { b: 2 } });
    expect(() => extractJson('no braces here')).toThrow();
    expect(() => extractJson('{"a": }')).toThrow();
  });

  it('startRefusalOf maps the database messages', () => {
    expect(startRefusalOf('ECUBE_AI_OFF')).toBe('off');
    expect(startRefusalOf('ECUBE_AI_LIMIT_USER')).toBe('limit_user');
    expect(startRefusalOf('ECUBE_AI_LIMIT_TOTAL')).toBe('limit_total');
    expect(startRefusalOf('NOT_PERMITTED')).toBe('not_allowed');
    expect(startRefusalOf('something else')).toBe('failed');
  });

  it('providerAllowed: ECube text never goes to the public-only provider', () => {
    expect(providerAllowed('cloudflare', 'ecube', false)).toBe(true);
    expect(providerAllowed('gemini-public', 'ecube', true)).toBe(false);
    expect(providerAllowed('gemini-public', 'public', false)).toBe(true);
    expect(providerAllowed('ollama', 'ecube', false)).toBe(false);
  });
});
