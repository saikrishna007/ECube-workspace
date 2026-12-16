import { describe, expect, it } from 'vitest';
import { extractDates, pageText, runComplianceCheck } from './complianceCheck';

describe('extractDates', () => {
  it('finds full dates in the usual Indian and international styles, as written', () => {
    const text = 'Due on 20th January, 2027. Extended to January 27, 2027 (earlier 20 Jan 2027). Notice 31.03.2027; form 15/04/2027; ISO 2027-05-01.';
    expect(extractDates(text)).toEqual(['15/04/2027', '20 Jan 2027', '2027-05-01', '20th January, 2027', '31.03.2027', 'January 27, 2027']);
  });

  it('ignores impossible dates, month-and-year only, and odd numbers', () => {
    expect(extractDates('31 February 2027, March 2027, 45.12.2027, version 1.2.3, 12-13-2027, 3 May 1850')).toEqual([]);
  });

  it('keeps each date once (any case, any spacing) and at most 60', () => {
    expect(extractDates('1 JANUARY 2027 and 1  january   2027')).toEqual(['1 JANUARY 2027']);
    const many = Array.from({ length: 80 }, (_, i) => `${(i % 28) + 1}.${Math.floor(i / 28) + 1}.2027`).join(' ');
    expect(extractDates(many)).toHaveLength(60);
  });
});

describe('pageText', () => {
  it('drops scripts, styles and comments', () => {
    expect(pageText('<style>.a{}</style><p>Due 1 May 2027</p><script>var d="2 May 2027"</script><!-- 3 May 2027 -->')).toBe('Due 1 May 2027');
  });
});

type Call = { url: string; body?: string };
function world(pages: Record<string, { status?: number; body?: string; type?: string }>, robots: Record<string, number | string>, rows: { id: string; source_url: string }[]) {
  const calls: Call[] = [];
  const recorded: Record<string, unknown>[] = [];
  const fetchFn = async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? String(init.body) : undefined });
    if (url.endsWith('/auth/v1/token?grant_type=password')) return new Response(JSON.stringify({ access_token: 't' }), { status: 200 });
    if (url.endsWith('/rpc/watcher_compliance_sources')) return new Response(JSON.stringify(rows), { status: 200 });
    if (url.endsWith('/rpc/watcher_record_compliance_check')) {
      const b = JSON.parse(String(init?.body));
      recorded.push(b);
      return new Response(JSON.stringify(b.problem ? (b.blocked ? 'blocked' : 'failed') : 'changed'), { status: 200 });
    }
    const u = new URL(url);
    if (u.pathname === '/robots.txt') {
      const r = robots[u.host] ?? 404;
      return typeof r === 'number' ? new Response('', { status: r }) : new Response(r, { status: 200 });
    }
    const p = pages[url];
    if (!p) return new Response('nope', { status: 404 });
    return new Response(p.body ?? '', { status: p.status ?? 200, headers: { 'content-type': p.type ?? 'text/html; charset=utf-8' } });
  };
  const env = { SUPABASE_URL: 'https://db.sample.test', SUPABASE_ANON_KEY: 'anon', WATCH_AGENT_EMAIL: 'w@sample.test', WATCH_AGENT_PASSWORD: 'p' };
  return { calls, recorded, deps: { fetch: fetchFn, env, now: new Date('2026-12-21T03:00:00Z'), sleep: async () => {} } };
}

describe('runComplianceCheck', () => {
  it('reads allowed pages and sends only the date words; skips sites that block their rules file or forbid the page', async () => {
    const w = world(
      {
        'https://ok.sample.test/gst': { body: '<p>Return due 20 January 2027.</p>' },
        'https://pdf.sample.test/notice': { body: '%PDF', type: 'application/pdf' },
      },
      { 'blocked.sample.test': 418, 'forbid.sample.test': 'User-agent: *\nDisallow: /' },
      [
        { id: 'c1', source_url: 'https://ok.sample.test/gst' },
        { id: 'c2', source_url: 'https://blocked.sample.test/tds' },
        { id: 'c3', source_url: 'https://forbid.sample.test/roc' },
        { id: 'c4', source_url: 'https://pdf.sample.test/notice' },
        { id: 'c5', source_url: 'https://ok.sample.test/missing' },
      ],
    );
    const r = await runComplianceCheck(w.deps);
    expect(r.ok).toBe(true);
    expect(w.recorded).toEqual([
      { compliance_item: 'c1', dates: ['20 January 2027'] },
      { compliance_item: 'c2', dates: [], problem: 'The site blocks its robots rules file, so the page was not read: check by hand.', blocked: true },
      { compliance_item: 'c3', dates: [], problem: "The site's robots rules do not allow reading this page: check by hand.", blocked: true },
      { compliance_item: 'c4', dates: [], problem: 'The link is not a web page (application/pdf): check by hand.', blocked: false },
      { compliance_item: 'c5', dates: [], problem: 'The site answered 404.', blocked: false },
    ]);
    // Never asked for the blocked or forbidden pages themselves.
    expect(w.calls.some((c) => c.url === 'https://blocked.sample.test/tds' || c.url === 'https://forbid.sample.test/roc')).toBe(false);
    expect(r.message).toBe('5 compliance link(s) checked: 1 with changed dates (suggestion saved), 0 the same, 0 checked for the first time, 2 to check by hand, 2 not read.');
  });

  it('stops plainly when not set up, and when there is nothing to check', async () => {
    const w = world({}, {}, []);
    expect((await runComplianceCheck({ ...w.deps, env: {} })).message).toMatch(/^Not set up: missing SUPABASE_URL/);
    const r = await runComplianceCheck(w.deps);
    expect(r).toEqual({ ok: true, message: 'No open compliance item has a source link; nothing to check.', reports: [] });
  });
});
