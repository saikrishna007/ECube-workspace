/**
 * The logic behind POST /api/ai/ask (functions/api/ai/ask.ts): Ask (a short
 * summary) and Draft (an editable message) on one deal.
 *
 * Body: {"engagementId", "mode": "summary" | "draft", "purpose", "tone",
 * "topic"}. Reads that deal, its last five log entries and, for a draft, up
 * to five contact names, all with the person's own token, so the database
 * decides what they may see. Only those go to the model. Nothing is saved.
 */
import { copy } from '../copy/en';
import { todayKey } from '../lib/format';
import {
  ASK_FEATURE,
  DRAFT_FEATURE,
  ENTRY_COUNT,
  askRequestSchema,
  draftMessages,
  draftReplySchema,
  factsOf,
  summaryMessages,
  summaryReplySchema,
  type AskEntry,
  type AskRecord,
} from './ask';
import { aiFor, jsonReply, methodNotAllowed, readBody, signedInCaller, type AiEnv, type AiOptions, type Caller, type EndpointStatus, type FetchLike } from './server';

const reply = (status: EndpointStatus, extra: Record<string, unknown> = {}) =>
  jsonReply(status, { message: status === 'bad_request' ? copy.ai.ask.badRequest : copy.ai.status[status], ...extra });

const str = (v: unknown) => (typeof v === 'string' && v.trim() !== '' ? v : null);
const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
const rows = (x: { ok: boolean; json: unknown }) => (x.ok && Array.isArray(x.json) ? (x.json as Record<string, unknown>[]) : []);

/** The deal as the person may see it, or null. */
export async function readRecord(caller: Caller, engagementId: string, withContacts: boolean): Promise<AskRecord | null> {
  const id = encodeURIComponent(engagementId);
  const deal = rows(
    await caller.rest(
      `engagement_list?select=id,track,name,company_id,company_name,stage_name,owner_name,amount,currency,next_action,next_action_date,delivery_date,summary&id=eq.${id}&deleted_at=is.null&limit=1`,
    ),
  )[0];
  if (!deal) return null;
  const entries = rows(
    await caller.rest(`activities?select=id,date,type,title,note,people&engagement_id=eq.${id}&deleted_at=is.null&order=date.desc,created_at.desc&limit=${ENTRY_COUNT}`),
  ).map(
    (e, i): AskEntry => ({
      n: i + 1,
      id: String(e.id),
      date: String(e.date),
      type: String(e.type),
      title: String(e.title ?? ''),
      note: str(e.note),
      people: Array.isArray(e.people) ? e.people.map(String) : [],
    }),
  );
  const contacts = withContacts
    ? rows(await caller.rest(`contacts?select=name,role&company_id=eq.${encodeURIComponent(String(deal.company_id))}&deleted_at=is.null&order=name&limit=5`)).map((c) => ({
        name: String(c.name ?? ''),
        role: str(c.role),
      }))
    : [];
  return {
    deal: {
      id: String(deal.id),
      track: deal.track === 'sem' ? 'sem' : 'cb',
      name: String(deal.name ?? ''),
      company: String(deal.company_name ?? ''),
      stage: String(deal.stage_name ?? ''),
      owner: String(deal.owner_name ?? ''),
      amount: num(deal.amount),
      currency: str(deal.currency),
      nextAction: str(deal.next_action),
      nextActionDate: str(deal.next_action_date),
      deliveryDate: str(deal.delivery_date),
      summary: str(deal.summary),
    },
    entries,
    contacts: contacts.filter((c) => c.name),
  };
}

async function senderName(caller: Caller): Promise<string> {
  const me = rows(await caller.rest(`profiles?select=name&id=eq.${encodeURIComponent(caller.userId)}&limit=1`))[0];
  return str(me?.name) ?? 'the sender';
}

export async function handleAiAsk(request: Request, env: AiEnv, fetchFn: FetchLike, options: AiOptions & { today?: string } = {}): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();
  const caller = await signedInCaller(request, env, fetchFn);
  if (caller === 'not_configured') return reply('not_configured');
  if (!caller) return reply('signed_out');

  const parsed = askRequestSchema.safeParse(await readBody(request));
  if (!parsed.success) return reply('bad_request');
  const q = parsed.data;

  const record = await readRecord(caller, q.engagementId, q.mode === 'draft');
  if (!record) return reply('not_found');
  const entries = record.entries.map(({ n, id, date, type, title }) => ({ n, id, date, type, title }));
  const ai = aiFor(caller, env, fetchFn, options);

  if (q.mode === 'summary') {
    const result = await ai.callModel(ASK_FEATURE, summaryMessages(record), summaryReplySchema, { data: 'ecube', maxTokens: 400 });
    if (!result.ok) return reply(result.reason, result.leftToday === undefined ? {} : { leftToday: result.leftToday });
    const used = result.data.used.length ? entries.filter((e) => result.data.used.includes(e.n)) : entries;
    return reply('ok', { summary: result.data.summary, used, entries, leftToday: result.leftToday });
  }

  const sender = await senderName(caller);
  const result = await ai.callModel(
    DRAFT_FEATURE,
    draftMessages(record, q.purpose ?? 'follow_up', q.tone ?? 'warm', q.topic ?? null, sender),
    draftReplySchema,
    { data: 'ecube', maxTokens: 700 },
  );
  if (!result.ok) return reply(result.reason, result.leftToday === undefined ? {} : { leftToday: result.leftToday });
  return reply('ok', {
    draft: result.data,
    facts: factsOf(record, sender),
    entries,
    today: options.today ?? todayKey(),
    leftToday: result.leftToday,
  });
}
