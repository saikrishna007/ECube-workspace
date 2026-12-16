import { describe, expect, it } from 'vitest';
import { canonicalBody, cutTimes, requestKey } from './requestKey';
import { answer } from './fetch';
import { buildIndex, type DemoEntry } from './store';
import { DEMO, READ_ONLY } from './config';

const base = 'https://demo.supabase.co/rest/v1';

describe('demo request keys', () => {
  it('ignores the order of query parameters and the host', () => {
    expect(requestKey('GET', `${base}/companies?select=*&order=name.asc`, false)).toBe(
      requestKey('get', `https://other.supabase.co/rest/v1/companies?order=name.asc&select=*`, false),
    );
  });
  it('cuts times to the day, so a request made seconds later still matches', () => {
    expect(cutTimes('ran_at=gte.2026-12-15T05:30:12.345Z')).toBe('ran_at=gte.2026-12-15');
    expect(requestKey('GET', `${base}/job_runs?ran_at=gte.2026-12-15T05:30:12.345Z`, false)).toBe(
      requestKey('GET', `${base}/job_runs?ran_at=gte.2026-12-15T05:31:59Z`, false),
    );
  });
  it('tells one-row requests and bodies apart, in a fixed key order', () => {
    expect(requestKey('GET', `${base}/profiles?id=eq.1`, true)).not.toBe(requestKey('GET', `${base}/profiles?id=eq.1`, false));
    expect(canonicalBody('{"b":1,"a":"2026-12-16T01:02:03Z"}')).toBe('{"a":"2026-12-16","b":1}');
  });
});

describe('demo answers', () => {
  const entry: DemoEntry = {
    method: 'GET',
    url: `${base}/companies?select=*`,
    one: false,
    body: null,
    status: 200,
    contentRange: '0-0/1',
    response: '[{"id":"c1","name":"Sample Solar Co"}]',
  };
  const index = buildIndex([entry]);
  const ask = (method: string, url: string, body: string | null = null, accept = 'application/json') =>
    answer(index, { method, url, headers: new Headers({ accept }), body });

  it('gives back a recorded answer with its count', async () => {
    const res = ask('GET', `${base}/companies?select=*`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-range')).toBe('0-0/1');
    expect(await res.json()).toEqual([{ id: 'c1', name: 'Sample Solar Co' }]);
  });
  it('gives an empty list for an unrecorded list, and "no row" for an unrecorded single row', async () => {
    expect(await ask('GET', `${base}/companies?select=*&name=eq.x`).json()).toEqual([]);
    const one = ask('GET', `${base}/companies?id=eq.x`, null, 'application/vnd.pgrst.object+json');
    expect(one.status).toBe(406);
  });
  it('saves nothing: every change is refused with the demo marker', async () => {
    for (const method of ['POST', 'PATCH', 'DELETE']) {
      const res = ask(method, `${base}/companies?id=eq.c1`, '{"name":"x"}');
      expect(res.status).toBe(403);
      expect((await res.json()).message).toBe(READ_ONLY);
    }
    expect(ask('POST', `${base}/rpc/reassign_owner`, '{}').status).toBe(403);
  });
  it('answers visit counting and list functions quietly', async () => {
    expect(ask('POST', `${base}/rpc/note_visit`, '{"module":"cb"}').status).toBe(204);
    expect(await ask('POST', `${base}/rpc/search_all`, '{"q":"unknown"}').json()).toEqual([]);
  });
  it('is off outside the demo build', () => {
    expect(DEMO).toBe(false);
  });
});
