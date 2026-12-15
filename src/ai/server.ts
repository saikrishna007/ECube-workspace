/**
 * Shared parts of the AI Pages Functions (/api/ai/test, /api/ai/extract):
 * who is asking (their own Supabase token), which runners exist, the REST
 * calls made with that token, and the JSON answer. No platform code beyond
 * fetch; never the service role key.
 */
import type { AiFailure, AiLogLine, ModelRunner } from './provider';
import { createAi } from './provider';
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

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}>;

export interface AiOptions {
  now?: () => number;
  timeoutMs?: number;
  log?: (line: AiLogLine) => void;
}

export type EndpointStatus = 'ok' | AiFailure | 'signed_out' | 'bad_request' | 'not_configured' | 'not_found';

export const STATUS_CODE: Record<EndpointStatus, number> = {
  ok: 200,
  off: 503,
  limit_user: 429,
  limit_total: 429,
  not_allowed: 403,
  signed_out: 401,
  bad_request: 400,
  not_found: 404,
  blocked_provider: 503,
  not_configured: 503,
  invalid_reply: 502,
  timeout: 504,
  failed: 502,
};

export function jsonReply(status: EndpointStatus, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify({ status, ...body }), {
    status: STATUS_CODE[status],
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export const methodNotAllowed = () => new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });

/** Reads the JSON body; an unreadable body reads as {}. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const b = (await request.json()) as unknown;
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The REST calls a function makes, all with the person's own token. */
export interface Caller {
  userId: string;
  url: string;
  key: string;
  token: string;
  rest(path: string, init?: { method?: string; body?: unknown; prefer?: string }): Promise<{ ok: boolean; status: number; json: unknown }>;
}

/**
 * Checks the bearer token with Supabase. Null when it is missing or not
 * accepted. Whether the person is on the list is checked by the database
 * on every call that follows.
 */
export async function signedInCaller(request: Request, env: AiEnv, fetchFn: FetchLike): Promise<Caller | 'not_configured' | null> {
  const url = env.VITE_SUPABASE_URL?.replace(/\/$/, '');
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return 'not_configured';
  const token = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!token) return null;
  const who = await fetchFn(`${url}/auth/v1/user`, { method: 'GET', headers: { apikey: key, authorization: `Bearer ${token}` } }).catch(() => null);
  if (!who || !who.ok) return null;
  let userId = '';
  try {
    const body = JSON.parse(await who.text()) as { id?: unknown };
    userId = typeof body.id === 'string' ? body.id : '';
  } catch {
    userId = '';
  }
  if (!userId) return null;
  return {
    userId,
    url,
    key,
    token,
    async rest(path, init = {}) {
      const headers: Record<string, string> = { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' };
      if (init.prefer) headers.prefer = init.prefer;
      const res = await fetchFn(`${url}/rest/v1/${path}`, {
        method: init.method ?? 'GET',
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
      });
      const text = await res.text();
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      return { ok: res.ok, status: res.status, json };
    },
  };
}

/** The one door, wired with whichever runners this deployment has. */
export function aiFor(caller: Caller, env: AiEnv, fetchFn: FetchLike, options: AiOptions) {
  const runners: Partial<Record<'cloudflare' | 'ollama' | 'gemini-public', ModelRunner>> = {};
  if (env.AI) runners.cloudflare = cloudflareRunner(env.AI);
  if (env.AI_LOCAL_DEV === '1') runners.ollama = ollamaRunner(fetchFn);
  if (env.GEMINI_API_KEY) runners['gemini-public'] = geminiRunner(env.GEMINI_API_KEY, fetchFn);
  return createAi({
    usage: supabaseUsage(caller.url, caller.key, caller.token, fetchFn),
    runners,
    allowOllama: env.AI_LOCAL_DEV === '1',
    now: options.now,
    timeoutMs: options.timeoutMs,
    // One line per call, never the text.
    log: options.log ?? ((line) => console.log(JSON.stringify({ ai: line }))),
  });
}
