/**
 * The logic behind POST /api/ai/extract (functions/api/ai/extract.ts).
 *
 * Body: {"text": "...", "source": "paste" | "quick_add"}. Signed-in people
 * only, with their own token; the database applies the switch, the limits
 * and every access rule. The model reads the note; this code checks its
 * reply, works out the dates, matches the company, and saves one pending
 * proposal. It never changes a real record: that happens only when a person
 * accepts a group on the Suggestions screen.
 */
import { copy } from '../copy/en';
import { todayKey } from '../lib/format';
import {
  EXTRACT_FEATURE,
  EXTRACT_MAX_CHARS,
  PROPOSAL_TYPE,
  buildPayload,
  extractMessages,
  extractReplySchema,
  pickCompany,
  sourceHash,
  type SimilarCompany,
} from './extract';
import { aiFor, jsonReply, methodNotAllowed, signedInCaller, type AiEnv, type AiOptions, type Caller, type EndpointStatus, type FetchLike } from './server';

const message = (status: EndpointStatus) => (status === 'bad_request' ? copy.ai.paste.tooLong : copy.ai.status[status]);
const reply = (status: EndpointStatus, extra: Record<string, unknown> = {}) => jsonReply(status, { message: message(status), ...extra });

async function existingProposal(caller: Caller, hash: string): Promise<string | null> {
  const r = await caller.rest(`ai_proposals?select=id&type=eq.${PROPOSAL_TYPE}&source_hash=eq.${hash}&deleted_at=is.null&limit=1`);
  const rows = Array.isArray(r.json) ? (r.json as { id?: unknown }[]) : [];
  return r.ok && typeof rows[0]?.id === 'string' ? rows[0].id : null;
}

async function stageNames(caller: Caller): Promise<string[]> {
  const r = await caller.rest('stages?select=name&active=eq.true&deleted_at=is.null&order=position');
  return r.ok && Array.isArray(r.json) ? (r.json as { name?: unknown }[]).map((s) => String(s.name ?? '')).filter(Boolean) : [];
}

/** Close company names for the words, with the person's own login. */
export async function similarCompanies(caller: Caller, name: string | null): Promise<SimilarCompany[]> {
  if (!name || name.trim().length < 3) return [];
  const r = await caller.rest('rpc/similar_companies', { method: 'POST', body: { search: name } });
  if (!r.ok || !Array.isArray(r.json)) return [];
  return (r.json as Record<string, unknown>[]).map((x) => ({
    id: String(x.id),
    name: String(x.name),
    archived: x.archived === true,
    exact: x.exact === true,
    score: typeof x.score === 'number' ? x.score : 0,
  }));
}

export async function handleAiExtract(
  request: Request,
  env: AiEnv,
  fetchFn: FetchLike,
  options: AiOptions & { today?: string } = {},
): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();
  const caller = await signedInCaller(request, env, fetchFn);
  if (caller === 'not_configured') return reply('not_configured');
  if (!caller) return reply('signed_out');

  let body: { text?: unknown; source?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const source = body.source === 'quick_add' ? 'quick_add' : 'paste';
  if (text === '' || text.length > EXTRACT_MAX_CHARS) return reply('bad_request');

  // The same note from the same person: show the suggestion already made.
  const hash = await sourceHash(caller.userId, text);
  const before = await existingProposal(caller, hash);
  if (before) return reply('ok', { proposalId: before, existing: true });

  const ai = aiFor(caller, env, fetchFn, options);
  const result = await ai.callModel(EXTRACT_FEATURE, extractMessages(text, await stageNames(caller)), extractReplySchema, {
    data: 'ecube',
    maxTokens: 700,
  });
  if (!result.ok) return reply(result.reason, result.leftToday === undefined ? {} : { leftToday: result.leftToday });

  const company = pickCompany(result.data.company, await similarCompanies(caller, result.data.company));
  const payload = buildPayload(result.data, { today: options.today ?? todayKey(), source, company });

  const saved = await caller.rest('ai_proposals?select=id', {
    method: 'POST',
    prefer: 'return=representation',
    body: { type: PROPOSAL_TYPE, payload, source_text: text, source_hash: hash, model: result.model },
  });
  const rows = Array.isArray(saved.json) ? (saved.json as { id?: unknown }[]) : [];
  let id = saved.ok && typeof rows[0]?.id === 'string' ? rows[0].id : null;
  // Two clicks at once: the second save meets the first; show that one.
  if (!id && saved.status === 409) id = await existingProposal(caller, hash);
  if (!id) return reply(saved.status === 401 || saved.status === 403 ? 'not_allowed' : 'failed');
  return reply('ok', { proposalId: id, existing: false, leftToday: result.leftToday });
}
