/**
 * How each provider is called. Used only on Cloudflare (functions/), never in
 * the browser. Each runner returns the model's reply as text; checking it is
 * callModel's job (src/ai/provider.ts).
 */
import type { ChatMessage, ModelRunner, Outcome, StartInfo, UsageStore } from './provider.ts';
import { PROVIDERS, StartRefused, startRefusalOf, type Provider } from './provider.ts';

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  text: () => Promise<string>;
}>;

/** The part of Cloudflare's AI binding the Workspace uses (env.AI). */
export interface AiBinding {
  run(model: string, input: { messages: ChatMessage[]; max_tokens: number; chat_template_kwargs?: { enable_thinking: boolean } }): Promise<unknown>;
}

/** The reply text from a Workers AI result, whichever shape the model uses. */
export function workersAiText(result: unknown): string {
  if (typeof result === 'string') return result;
  if (result && typeof result === 'object') {
    const r = result as { response?: unknown; choices?: { message?: { content?: unknown } }[] };
    if (typeof r.response === 'string') return r.response;
    // Some models hand back JSON already parsed.
    if (r.response && typeof r.response === 'object') return JSON.stringify(r.response);
    const content = r.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content;
  }
  throw new Error('Unexpected Workers AI reply shape');
}

/**
 * Cloudflare Workers AI through the Pages project's AI binding (live).
 * Thinking is switched off: Gemma 4 otherwise spends the whole token budget
 * reasoning and leaves the answer empty (docs/AI_SPIKE.md, first run).
 */
export function cloudflareRunner(binding: AiBinding): ModelRunner {
  return async ({ model, messages, maxTokens }) =>
    workersAiText(await binding.run(model, { messages, max_tokens: maxTokens, chat_template_kwargs: { enable_thinking: false } }));
}

/**
 * Cloudflare Workers AI through its REST address, for jobs that run outside
 * Cloudflare (the outside watcher on GitHub Actions). The token must be
 * limited to Workers AI and kept only as a secret. Thinking is switched off
 * for the models that have it (Gemma 4, Qwen 3).
 */
export function cloudflareRestRunner(accountId: string, apiToken: string, fetchFn: FetchLike, base = 'https://api.cloudflare.com/client/v4'): ModelRunner {
  return async ({ model, messages, maxTokens }) => {
    const thinking = /gemma-4|qwen3/i.test(model) ? { chat_template_kwargs: { enable_thinking: false } } : {};
    const res = await fetchFn(`${base.replace(/\/$/, '')}/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${apiToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messages, max_tokens: maxTokens, ...thinking }),
    });
    if (!res.ok) throw new Error(`Workers AI answered ${res.status}`);
    const body = JSON.parse(await res.text()) as { result?: unknown };
    return workersAiText(body.result);
  };
}

/** Ollama on a developer's laptop (development only; sample data only). The address comes from settings. */
export function ollamaRunner(fetchFn: FetchLike): ModelRunner {
  return async ({ model, messages, maxTokens, ollamaUrl }) => {
    const res = await fetchFn(`${(ollamaUrl ?? 'http://localhost:11434').replace(/\/$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, messages, stream: false, format: 'json', options: { num_predict: maxTokens } }),
    });
    if (!res.ok) throw new Error(`Ollama answered ${res.status}`);
    const body = JSON.parse(await res.text()) as { message?: { content?: unknown } };
    if (typeof body.message?.content !== 'string') throw new Error('Unexpected Ollama reply shape');
    return body.message.content;
  };
}

/** Google's Gemini API, free tier. Public text only: callModel refuses it for anything else. */
export function geminiRunner(apiKey: string, fetchFn: FetchLike): ModelRunner {
  return async ({ model, messages, maxTokens }) => {
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const contents = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] }));
    const res = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
        contents,
        generationConfig: { maxOutputTokens: maxTokens, responseMimeType: 'application/json' },
      }),
    });
    if (!res.ok) throw new Error(`Gemini answered ${res.status}`);
    const body = JSON.parse(await res.text()) as { candidates?: { content?: { parts?: { text?: unknown }[] } }[] };
    const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== 'string') throw new Error('Unexpected Gemini reply shape');
    return text;
  };
}

/**
 * ai_start() and ai_finish() through Supabase's REST API, with the person's
 * own token: the database's rules apply to them as anywhere else. Never the
 * service role key.
 */
export function supabaseUsage(supabaseUrl: string, anonKey: string, userToken: string, fetchFn: FetchLike): UsageStore {
  const rpc = async (name: string, body: unknown) => {
    const res = await fetchFn(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: anonKey, authorization: `Bearer ${userToken}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  };
  return {
    async start(feature: string): Promise<StartInfo> {
      const r = await rpc('ai_start', { feature });
      if (!r.ok) {
        let message: string | undefined;
        try {
          message = (JSON.parse(r.text) as { message?: string }).message;
        } catch {
          message = undefined;
        }
        throw new StartRefused(r.status === 401 || r.status === 403 ? 'not_allowed' : startRefusalOf(message));
      }
      const info = JSON.parse(r.text) as { id?: unknown; provider?: unknown; model?: unknown; ollama_url?: unknown; left_today?: unknown };
      if (typeof info.id !== 'string' || typeof info.model !== 'string' || !PROVIDERS.includes(info.provider as Provider)) {
        throw new StartRefused('failed');
      }
      return {
        id: info.id,
        provider: info.provider as Provider,
        model: info.model,
        ollamaUrl: typeof info.ollama_url === 'string' ? info.ollama_url : null,
        leftToday: typeof info.left_today === 'number' ? info.left_today : 0,
      };
    },
    async finish(id: string, durationMs: number, outcome: Outcome, attempts: number): Promise<void> {
      await rpc('ai_finish', { usage_id: id, duration_ms: Math.round(durationMs), outcome, attempts });
    },
  };
}
