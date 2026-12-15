/**
 * The logic behind POST /api/ai/search (functions/api/ai/search.ts).
 *
 * Body: {"text": "..."}. Signed-in people only, with their own token. The
 * model picks one item from the role's menu; this code checks the reply,
 * matches names, reads dates and amounts, and returns a plan. It reads only
 * the lists needed to match names (people, stages, close company names) and
 * never runs the search itself: the browser does, with the person's login.
 */
import { copy } from '../copy/en';
import { todayKey } from '../lib/format';
import { pickCompany } from './extract';
import { similarCompanies } from './extractEndpoint';
import {
  SEARCH_FEATURE,
  SEARCH_MAX_CHARS,
  companyWords,
  menuMessages,
  menuReplySchema,
  resolvePlan,
  teamMayNotAsk,
  type Person,
  type Role,
  type StageRef,
} from './menu';
import { aiFor, jsonReply, methodNotAllowed, readBody, signedInCaller, type AiEnv, type AiOptions, type Caller, type EndpointStatus, type FetchLike } from './server';

const message = (status: EndpointStatus) => (status === 'bad_request' ? copy.ai.search.tooLong : copy.ai.status[status]);
const reply = (status: EndpointStatus, extra: Record<string, unknown> = {}) => jsonReply(status, { message: message(status), ...extra });

async function roleOf(caller: Caller): Promise<Role | null> {
  const r = await caller.rest('rpc/my_role', { method: 'POST', body: {} });
  return r.ok && (r.json === 'management' || r.json === 'team') ? r.json : null;
}

async function lists(caller: Caller): Promise<{ people: Person[]; stages: StageRef[] }> {
  const [people, stages] = await Promise.all([
    caller.rest('profiles?select=id,name&deleted_at=is.null&order=name'),
    caller.rest('stages?select=name,track&active=eq.true&deleted_at=is.null&order=position'),
  ]);
  const rows = (x: { ok: boolean; json: unknown }) => (x.ok && Array.isArray(x.json) ? (x.json as Record<string, unknown>[]) : []);
  return {
    people: rows(people).map((p) => ({ id: String(p.id), name: String(p.name ?? '') })).filter((p) => p.name),
    stages: rows(stages)
      .map((s) => ({ name: String(s.name ?? ''), track: s.track === 'sem' ? ('sem' as const) : ('cb' as const) }))
      .filter((s) => s.name),
  };
}

export async function handleAiSearch(request: Request, env: AiEnv, fetchFn: FetchLike, options: AiOptions & { today?: string } = {}): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();
  const caller = await signedInCaller(request, env, fetchFn);
  if (caller === 'not_configured') return reply('not_configured');
  if (!caller) return reply('signed_out');

  const body = await readBody(request);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (text.length < 2 || text.length > SEARCH_MAX_CHARS) return reply('bad_request');

  const role = await roleOf(caller);
  if (!role) return reply('not_allowed');
  // Management-only lists are not on a team member's menu: no AI call, nothing read.
  if (role === 'team' && teamMayNotAsk(text)) return reply('ok', { answer: { plan: { kind: 'blocked', reason: 'management_only' }, notMatched: [] } });

  const { people, stages } = await lists(caller);
  const me = people.find((p) => p.id === caller.userId) ?? { id: caller.userId, name: '' };

  const ai = aiFor(caller, env, fetchFn, options);
  const result = await ai.callModel(SEARCH_FEATURE, menuMessages(text, role, stages.map((s) => s.name)), menuReplySchema, { data: 'ecube', maxTokens: 300 });
  if (!result.ok) return reply(result.reason, result.leftToday === undefined ? {} : { leftToday: result.leftToday });

  const words = companyWords(result.data);
  const company = words ? pickCompany(words, await similarCompanies(caller, words)) : null;
  const answer = resolvePlan(result.data, { role, me, people, stages, today: options.today ?? todayKey(), company });
  return reply('ok', { answer, leftToday: result.leftToday });
}
