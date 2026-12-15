/**
 * The logic behind POST /api/ai/test (functions/api/ai/test.ts): proves the
 * AI path works end to end without any feature for people yet. Signed-in
 * people only, with their own token; the database applies the on/off switch
 * and the daily limits. Sends the text typed and gets back a one-line summary
 * and a word count, checked against a schema.
 */
import { z } from 'zod';
import { copy } from '../copy/en';
import { createAi, type AiFailure, type AiLogLine, type ModelRunner } from './provider';
import { cloudflareRunner, geminiRunner, ollamaRunner, supabaseUsage, type AiBinding } from './runners';

export interface AiEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  /** The Workers AI binding, named AI in the Pages project settings. */
  AI?: AiBinding;
  /** Only for gemini-public (public text). Not set for ECube. */
  GEMINI_API_KEY?: string;
  /** "1" only in local development (wrangler pages dev); allows Ollama. */
  AI_LOCAL_DEV?: string;
}

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}>;

export const TEST_FEATURE = 'test';
export const TEST_MAX_CHARS = 2000;

export const testReplySchema = z.object({
  summary: z.string().trim().min(1).max(300),
  words: z.number().int().min(0),
});

export const testMessages = (text: string) => [
  {
    role: 'system' as const,
    content:
      'You check that an AI connection works. Reply with JSON only, no other words, in exactly this shape: ' +
      '{"summary": "<one short sentence about the text>", "words": <how many words the text has>}',
  },
  { role: 'user' as const, content: text },
];

export type AiTestStatus = 'ok' | AiFailure | 'signed_out' | 'bad_request' | 'not_configured';

const STATUS_CODE: Record<AiTestStatus, number> = {
  ok: 200,
  off: 503,
  limit_user: 429,
  limit_total: 429,
  not_allowed: 403,
  signed_out: 401,
  bad_request: 400,
  blocked_provider: 503,
  not_configured: 503,
  invalid_reply: 502,
  timeout: 504,
  failed: 502,
};

function reply(status: AiTestStatus, extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ status, message: copy.ai.status[status], ...extra }), {
    status: STATUS_CODE[status],
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function handleAiTest(
  request: Request,
  env: AiEnv,
  fetchFn: FetchLike,
  options: { now?: () => number; timeoutMs?: number; log?: (line: AiLogLine) => void } = {},
): Promise<Response> {
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
  }
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return reply('not_configured');

  const token = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return reply('signed_out');
  // Signed in? Supabase checks the token; the database checks the list.
  const who = await fetchFn(`${url.replace(/\/$/, '')}/auth/v1/user`, {
    method: 'GET',
    headers: { apikey: key, authorization: `Bearer ${token}` },
  }).catch(() => null);
  if (!who || !who.ok) return reply('signed_out');

  let text: unknown;
  try {
    text = ((await request.json()) as { text?: unknown }).text;
  } catch {
    text = undefined;
  }
  if (typeof text !== 'string' || text.trim() === '' || text.length > TEST_MAX_CHARS) return reply('bad_request');

  const runners: Partial<Record<'cloudflare' | 'ollama' | 'gemini-public', ModelRunner>> = {};
  if (env.AI) runners.cloudflare = cloudflareRunner(env.AI);
  if (env.AI_LOCAL_DEV === '1') runners.ollama = ollamaRunner(fetchFn);
  if (env.GEMINI_API_KEY) runners['gemini-public'] = geminiRunner(env.GEMINI_API_KEY, fetchFn);

  const ai = createAi({
    usage: supabaseUsage(url, key, token, fetchFn),
    runners,
    allowOllama: env.AI_LOCAL_DEV === '1',
    now: options.now,
    timeoutMs: options.timeoutMs,
    // One line per call, never the text.
    log: options.log ?? ((line) => console.log(JSON.stringify({ ai: line }))),
  });
  const result = await ai.callModel(TEST_FEATURE, testMessages(text.trim()), testReplySchema, { data: 'ecube', maxTokens: 200 });
  if (result.ok) {
    return reply('ok', { result: result.data, model: result.model, ms: result.ms, attempts: result.attempts, leftToday: result.leftToday });
  }
  return reply(result.reason, result.leftToday === undefined ? {} : { leftToday: result.leftToday });
}
