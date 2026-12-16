/**
 * The outside watcher's AI step (Prompt 24c). For each new item that passed
 * the keyword filter: ask the model (the cheap model first in two-stage
 * mode), through the same door as every AI call (ai_start / ai_finish, the
 * on/off switch and the daily limits; src/ai/provider.ts), check the reply
 * (src/ai/outside.ts), mark the item relevant or not, and save one pending
 * proposal. Nothing is applied: management verifies (Prompt 24d).
 *
 * When AI is off, not set up, over its daily limit or fails twice, the item
 * still gets a pending proposal with only its title and link ("Not
 * summarised: read the source"), so nothing is lost. Once off or over the
 * limit, no more calls are made in that run.
 */
import { createAi, type AiFailure } from '../ai/provider.ts';
import { cloudflareRestRunner, supabaseUsage } from '../ai/runners.ts';
import {
  SUMMARY_FEATURE,
  TRIAGE_FEATURE,
  buildProposal,
  summaryMessages,
  summarySchemaFor,
  triageMessages,
  triageReplySchema,
  type NotSummarised,
  type OutsideItem,
  type SummaryReply,
} from '../ai/outside.ts';

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export type AiEnv = { CF_ACCOUNT_ID?: string; CF_AI_TOKEN?: string; CF_API_BASE?: string };
export type ReviewOutcome = 'summarised' | 'not_relevant' | 'not_summarised';
export type Mode = 'single' | 'two_stage';
const AI_TIMEOUT_MS = 30_000;

/** What stops the AI for the rest of the run, and what only fails one item. */
function notSummarisedOf(reason: AiFailure): { reason: NotSummarised; stop: boolean } {
  switch (reason) {
    case 'off':
      return { reason: 'off', stop: true };
    case 'limit_user':
    case 'limit_total':
      return { reason: 'limit', stop: true };
    case 'not_allowed':
    case 'blocked_provider':
    case 'not_configured':
      return { reason: 'not_set_up', stop: true };
    default:
      return { reason: 'failed', stop: false };
  }
}

type Ai = ReturnType<typeof createAi>;
export type Assessment =
  | { kind: 'not_relevant'; by: 'triage' | 'summary'; triageModel: string | null }
  | { kind: 'summarised'; reply: SummaryReply; model: string; triageModel: string | null }
  | { kind: 'failed'; reason: AiFailure; stage: 'triage' | 'summary' };

/** The model's view of one item: the cheap model first in two-stage mode, then the summary. Shared with the evaluation. */
export async function assess(ai: Ai, item: OutsideItem, topics: string[], mode: Mode): Promise<Assessment> {
  let triageModel: string | null = null;
  if (mode === 'two_stage') {
    const t = await ai.callModel(TRIAGE_FEATURE, triageMessages(item, topics), triageReplySchema, { data: 'public', maxTokens: 30 });
    if (!t.ok) return { kind: 'failed', reason: t.reason, stage: 'triage' };
    triageModel = t.model;
    if (!t.data.relevant) return { kind: 'not_relevant', by: 'triage', triageModel };
  }
  const s = await ai.callModel(SUMMARY_FEATURE, summaryMessages(item, topics), summarySchemaFor(item), { data: 'public', maxTokens: 500 });
  if (!s.ok) return { kind: 'failed', reason: s.reason, stage: 'summary' };
  if (!s.data.relevant) return { kind: 'not_relevant', by: 'summary', triageModel };
  return { kind: 'summarised', reply: s.data, model: s.model, triageModel };
}

export function makeReviewer(opts: { fetch: Fetch; dbUrl: string; anonKey: string; token: string; env: AiEnv; topics: string[]; mode: Mode }) {
  const { fetch: fetchFn, dbUrl, anonKey, token, env, topics, mode } = opts;
  const headers = { apikey: anonKey, authorization: `Bearer ${token}`, 'content-type': 'application/json', prefer: 'return=minimal' };
  const configured = Boolean(env.CF_ACCOUNT_ID && env.CF_AI_TOKEN);
  const ai = createAi({
    usage: supabaseUsage(dbUrl, anonKey, token, fetchFn),
    runners: configured ? { cloudflare: cloudflareRestRunner(env.CF_ACCOUNT_ID ?? '', env.CF_AI_TOKEN ?? '', fetchFn, env.CF_API_BASE) } : {},
    timeoutMs: AI_TIMEOUT_MS,
  });
  let stopped: NotSummarised | null = configured ? null : 'not_set_up';
  let problems = 0;

  const post = async (path: string, body: unknown) => {
    try {
      const res = await fetchFn(`${dbUrl}/rest/v1/${path}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(AI_TIMEOUT_MS) });
      if (!res.ok) problems++;
      return res.ok;
    } catch {
      problems++;
      return false;
    }
  };
  const mark = (itemId: string, relevant: boolean) => post('rpc/watcher_mark_item', { item_id: itemId, is_relevant: relevant });
  const propose = (itemId: string, proposal: ReturnType<typeof buildProposal>) =>
    post('external_proposals', { item_id: itemId, kind: proposal.kind, payload: proposal.payload });

  async function fallback(itemId: string, reason: NotSummarised): Promise<ReviewOutcome> {
    await propose(itemId, buildProposal({ ok: false, reason }));
    return 'not_summarised';
  }
  function failed(reason: AiFailure): NotSummarised {
    const f = notSummarisedOf(reason);
    if (f.stop) stopped = f.reason;
    return f.reason;
  }

  /** Reviews one new item. Never throws. */
  async function review(itemId: string, item: OutsideItem): Promise<ReviewOutcome> {
    if (stopped) return fallback(itemId, stopped);
    const a = await assess(ai, item, topics, mode);
    if (a.kind === 'failed') return fallback(itemId, failed(a.reason));
    if (a.kind === 'not_relevant') {
      await mark(itemId, false);
      return 'not_relevant';
    }
    await mark(itemId, true);
    await propose(itemId, buildProposal({ ok: true, reply: a.reply, model: a.model, triageModel: a.triageModel }));
    return 'summarised';
  }

  return { review, problems: () => problems, stopped: () => stopped };
}
