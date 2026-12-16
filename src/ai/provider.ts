/**
 * The one door for AI (docs/AI plan, rule 9). Every model call in the
 * Workspace goes through callModel(feature, messages, schema).
 *
 * - Provider and model come from settings, through ai_start() in the
 *   database, which also enforces the on/off switch and the daily limits and
 *   records the call. It runs with the signed-in person's own login.
 * - Providers: cloudflare (live, the Pages AI binding), ollama (a developer's
 *   laptop only) and gemini-public (public text only; refused for ECube data).
 * - A timeout, one retry, a zod check of the reply, and an ai_usage row for
 *   every call that started. Logs never hold the text sent or received.
 *
 * This file has no platform code: the runners and the usage store are passed
 * in, so the same logic runs in the Pages Function and in the tests.
 */
import type { z } from 'zod';

export type Provider = 'cloudflare' | 'ollama' | 'gemini-public';
export const PROVIDERS: readonly Provider[] = ['cloudflare', 'ollama', 'gemini-public'];

/** public: text already published (a regulator circular). ecube: anything from the Workspace or typed by staff. */
export type DataClass = 'public' | 'ecube';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Sends the messages to one model and gives back its raw reply text. */
export type ModelRunner = (request: { model: string; messages: ChatMessage[]; maxTokens: number; ollamaUrl: string | null }) => Promise<string>;

export interface StartInfo {
  id: string;
  provider: Provider;
  model: string;
  ollamaUrl: string | null;
  leftToday: number;
}

export type Outcome = 'ok' | 'invalid_reply' | 'timeout' | 'failed';

/** Why ai_start refused, when it did. */
export type StartRefusal = 'off' | 'limit_user' | 'limit_total' | 'not_allowed' | 'failed';

export class StartRefused extends Error {
  // A plain field (not a constructor shorthand), so Node can run this file as it is (the watcher job).
  readonly reason: StartRefusal;
  constructor(reason: StartRefusal) {
    super(reason);
    this.reason = reason;
  }
}

/** The calls to ai_start() and ai_finish(), made with the person's own login. */
export interface UsageStore {
  start(feature: string): Promise<StartInfo>;
  finish(id: string, durationMs: number, outcome: Outcome, attempts: number): Promise<void>;
}

/** Turns the database's refusal message into a reason. */
export function startRefusalOf(message: string | undefined): StartRefusal {
  switch (message) {
    case 'ECUBE_AI_OFF':
      return 'off';
    case 'ECUBE_AI_LIMIT_USER':
      return 'limit_user';
    case 'ECUBE_AI_LIMIT_TOTAL':
      return 'limit_total';
    case 'NOT_PERMITTED':
      return 'not_allowed';
    default:
      return 'failed';
  }
}

export interface AiDeps {
  usage: UsageStore;
  runners: Partial<Record<Provider, ModelRunner>>;
  /** Ollama is for development: allowed only when the function runs locally. */
  allowOllama?: boolean;
  timeoutMs?: number;
  now?: () => number;
  /** Receives one line per call: feature, provider, model, outcome, time, attempts. Never text. */
  log?: (line: AiLogLine) => void;
}

export interface AiLogLine {
  feature: string;
  provider: Provider | null;
  model: string | null;
  outcome: Outcome | StartRefusal | 'blocked';
  ms: number;
  attempts: number;
}

export type AiResult<T> =
  | { ok: true; data: T; model: string; ms: number; attempts: number; leftToday: number }
  | { ok: false; reason: AiFailure; leftToday?: number };

export type AiFailure = StartRefusal | 'invalid_reply' | 'timeout' | 'blocked_provider' | 'not_configured';

export const DEFAULT_TIMEOUT_MS = 20_000;
export const MAX_ATTEMPTS = 2;

class TimedOut extends Error {}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimedOut('timeout')), ms);
  });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}

/**
 * The JSON inside a model's reply. Models sometimes wrap it in a ```json
 * block or add a sentence around it; anything else is not accepted.
 */
export function extractJson(reply: string): unknown {
  const text = reply.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  const body = fenced ? fenced[1] : text;
  try {
    return JSON.parse(body);
  } catch {
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start === -1 || end <= start) throw new Error('no JSON');
    return JSON.parse(body.slice(start, end + 1));
  }
}

/** Whether a provider may be sent this kind of text. */
export function providerAllowed(provider: Provider, data: DataClass, allowOllama: boolean): boolean {
  if (provider === 'gemini-public') return data === 'public';
  if (provider === 'ollama') return allowOllama;
  return true;
}

export function createAi(deps: AiDeps) {
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const log = deps.log ?? (() => undefined);

  /**
   * Calls the model set in settings and returns its reply checked against
   * the schema, or a plain reason why not. Never throws for a model problem.
   */
  async function callModel<T>(
    feature: string,
    messages: ChatMessage[],
    schema: z.ZodType<T>,
    options: { data?: DataClass; maxTokens?: number } = {},
  ): Promise<AiResult<T>> {
    const data = options.data ?? 'ecube';
    const t0 = now();

    let start: StartInfo;
    try {
      start = await deps.usage.start(feature);
    } catch (e) {
      const reason = e instanceof StartRefused ? e.reason : 'failed';
      log({ feature, provider: null, model: null, outcome: reason, ms: now() - t0, attempts: 0 });
      return { ok: false, reason };
    }

    const finish = async (outcome: Outcome, attempts: number) => {
      const ms = now() - t0;
      try {
        await deps.usage.finish(start.id, ms, outcome, Math.max(1, attempts));
      } catch {
        // The call itself is over; a missed record must not change the answer.
      }
      return ms;
    };

    if (!providerAllowed(start.provider, data, deps.allowOllama ?? false)) {
      const ms = await finish('failed', 1);
      log({ feature, provider: start.provider, model: start.model, outcome: 'blocked', ms, attempts: 0 });
      return { ok: false, reason: 'blocked_provider', leftToday: start.leftToday };
    }
    const runner = deps.runners[start.provider];
    if (!runner) {
      const ms = await finish('failed', 1);
      log({ feature, provider: start.provider, model: start.model, outcome: 'failed', ms, attempts: 0 });
      return { ok: false, reason: 'not_configured', leftToday: start.leftToday };
    }

    let outcome: Exclude<Outcome, 'ok'> = 'failed';
    let attempts = 0;
    while (attempts < MAX_ATTEMPTS) {
      attempts += 1;
      try {
        const reply = await withTimeout(runner({ model: start.model, messages, maxTokens: options.maxTokens ?? 500, ollamaUrl: start.ollamaUrl }), timeoutMs);
        const parsed = schema.safeParse(extractJson(reply));
        if (parsed.success) {
          const ms = await finish('ok', attempts);
          log({ feature, provider: start.provider, model: start.model, outcome: 'ok', ms, attempts });
          return { ok: true, data: parsed.data, model: start.model, ms, attempts, leftToday: start.leftToday };
        }
        outcome = 'invalid_reply';
      } catch (e) {
        outcome = e instanceof TimedOut ? 'timeout' : e instanceof Error && e.message === 'no JSON' ? 'invalid_reply' : e instanceof SyntaxError ? 'invalid_reply' : 'failed';
      }
    }
    const ms = await finish(outcome, attempts);
    log({ feature, provider: start.provider, model: start.model, outcome, ms, attempts });
    return { ok: false, reason: outcome, leftToday: start.leftToday };
  }

  return { callModel };
}
