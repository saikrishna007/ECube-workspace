import { requestKey } from './requestKey';
import { DEMO_PEOPLE, READ_ONLY, demoRole, type DemoRole } from './config';
import { demoSession } from './session';
import type { DemoIndex } from './store';

/** Functions that return a list: an unrecorded call gives an empty list. */
const LIST_FUNCTIONS = new Set(['search_all', 'similar_companies', 'export_rows', 'backup_tables', 'backup_rows']);

const json = (status: number, value: unknown, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });

const readOnly = () => json(403, { code: '42501', message: READ_ONLY, details: null, hint: null });

type Parts = { url: string; method: string; headers: Headers; body: string | null };

function partsOf(input: RequestInfo | URL, init?: RequestInit): Parts {
  const req = typeof input === 'object' && 'url' in input && !(input instanceof URL) ? input : null;
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return {
    url,
    method: (init?.method ?? req?.method ?? 'GET').toUpperCase(),
    headers: new Headers(init?.headers ?? req?.headers),
    body: typeof init?.body === 'string' ? init.body : null,
  };
}

/** Answers one database request from the recorded answers of a role. */
export function answer(index: DemoIndex, p: Parts): Response {
  const path = new URL(p.url).pathname.replace(/^.*\/rest\/v1/, '');
  const one = (p.headers.get('accept') ?? '').includes('vnd.pgrst.object');
  const hit = index.get(requestKey(p.method, p.url, one, p.body));
  if (hit) {
    const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8' };
    if (hit.contentRange) headers['content-range'] = hit.contentRange;
    const empty = hit.status === 204 || p.method === 'HEAD';
    return new Response(empty ? null : hit.response, { status: hit.status, headers });
  }
  if (p.method === 'GET' || p.method === 'HEAD') {
    if (one) return json(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'The result contains 0 rows', hint: null });
    return p.method === 'HEAD' ? new Response(null, { status: 200, headers: { 'content-range': '*/0' } }) : json(200, [], { 'content-range': '*/0' });
  }
  if (p.method === 'POST' && path.startsWith('/rpc/')) {
    const fn = path.slice(5);
    if (fn === 'note_visit') return json(204, null);
    if (LIST_FUNCTIONS.has(fn)) return json(200, []);
  }
  return readOnly();
}

/** Sign-in requests: the demo is always signed in as the chosen sample person. */
function answerAuth(path: string, role: DemoRole): Response {
  if (path.endsWith('/logout')) return json(204, null);
  if (path.endsWith('/user')) {
    const p = DEMO_PEOPLE[role];
    return json(200, { id: p.id, email: p.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {} });
  }
  if (path.endsWith('/token')) return json(200, demoSession(role));
  return json(200, {});
}

/** The fetch the demo's Supabase client uses. Nothing leaves the browser. */
export function makeDemoFetch(load: () => Promise<Record<DemoRole, DemoIndex>>) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const p = partsOf(input, init);
    const path = new URL(p.url).pathname;
    const role = demoRole();
    if (path.includes('/auth/v1/')) return answerAuth(path, role);
    if (path.includes('/rest/v1/')) return answer((await load())[role], p);
    return readOnly();
  };
}
