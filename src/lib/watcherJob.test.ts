import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  EXTRACT_MAX,
  USER_AGENT,
  extractOf,
  makeMatcher,
  parseFeed,
  parseFeedDate,
  parseRobots,
  robotsAllow,
  runWatcher,
  type Topic,
} from './watcherJob';

const fixture = (name: string) => readFileSync(new URL(`./watcher-fixtures/${name}`, import.meta.url), 'utf8');

const TOPICS: Topic[] = [
  { topic: 'Green bonds', keywords: ['green bond', 'green bonds'] },
  { topic: 'BRSR and ESG disclosure', keywords: ['brsr', 'esg'] },
  { topic: 'FEMA and overseas investment', keywords: ['fema', 'overseas investment'] },
  { topic: 'RBI rates', keywords: ['repo rate'] },
  { topic: 'CSR', keywords: ['csr'] },
];

describe('parseFeedDate', () => {
  it('reads the regulator style (no time, with zone)', () => {
    expect(parseFeedDate('15 Dec, 2026 +0530')?.toISOString()).toBe('2026-12-14T18:30:00.000Z');
  });
  it('reads RFC 822 dates with no zone as India time, and with a zone as given', () => {
    expect(parseFeedDate('Tue, 15 Dec 2026 19:20:00')?.toISOString()).toBe('2026-12-15T13:50:00.000Z');
    expect(parseFeedDate('Tue, 15 Dec 2026 19:20:00 GMT')?.toISOString()).toBe('2026-12-15T19:20:00.000Z');
    expect(parseFeedDate('Mon, 14 Dec 2026 09:00:00 +0530')?.toISOString()).toBe('2026-12-14T03:30:00.000Z');
  });
  it('reads Atom dates', () => {
    expect(parseFeedDate('2026-12-15T10:00:00Z')?.toISOString()).toBe('2026-12-15T10:00:00.000Z');
    expect(parseFeedDate('2026-12-14T09:30:00+05:30')?.toISOString()).toBe('2026-12-14T04:00:00.000Z');
  });
  it('gives null for nonsense', () => {
    expect(parseFeedDate('')).toBeNull();
    expect(parseFeedDate('yesterday')).toBeNull();
    expect(parseFeedDate('31 Feb 2026')).toBeNull();
    expect(parseFeedDate('15 Foo 2026')).toBeNull();
  });
});

describe('parseFeed', () => {
  it('reads an RSS feed in the regulator style', () => {
    const feed = parseFeed(fixture('regulator-rss.xml'), 'https://feeds.sample.test/regulator.xml');
    expect(feed.ok).toBe(true);
    if (!feed.ok) return;
    expect(feed.entries).toHaveLength(5);
    expect(feed.entries[0]).toMatchObject({ link: 'https://feeds.sample.test/circulars/green-bonds-101.html', title: 'Revised framework for green bonds and sustainability-linked debt' });
    expect(feed.entries[0].published?.toISOString()).toBe('2026-12-14T18:30:00.000Z');
  });
  it('reads a bank-style feed: byte-order mark, CDATA, HTML bodies, escaped and relative links', () => {
    const feed = parseFeed(fixture('bank-rss.xml'), 'https://bank.sample.test/notifications_rss.xml');
    expect(feed.ok).toBe(true);
    if (!feed.ok) return;
    expect(feed.entries.map((e) => e.link)).toEqual([
      'https://bank.sample.test/scripts/Notification.aspx?Id=101&Mode=0',
      'https://bank.sample.test/scripts/Notification.aspx?Id=102&Mode=0',
      'https://bank.sample.test/scripts/Notification.aspx?Id=103&Mode=0',
    ]);
    expect(feed.entries[1].title).toBe('Repo rate unchanged: monetary policy statement');
  });
  it('reads Atom, taking the alternate link and the summary', () => {
    const feed = parseFeed(fixture('atom.xml'), 'https://atom.sample.test/feed');
    expect(feed.ok).toBe(true);
    if (!feed.ok) return;
    expect(feed.entries[0].link).toBe('https://atom.sample.test/csr-faq');
    expect(feed.entries[0].title).toBe('CSR spending: new FAQs & clarifications');
    expect(extractOf(feed.entries[0].description, feed.entries[0].title)).toBe('Companies may count CSR spending on climate projects.');
    expect(feed.entries[1].published?.toISOString()).toBe('2026-12-14T04:00:00.000Z');
  });
  it('refuses a malformed feed whole, saying where', () => {
    const feed = parseFeed(fixture('malformed.xml'), 'https://feeds.sample.test/broken.xml');
    expect(feed.ok).toBe(false);
    if (feed.ok) return;
    expect(feed.error).toMatch(/^The feed is not readable XML \(line \d+\)\.$/);
  });
  it('reads an empty feed as no entries', () => {
    expect(parseFeed(fixture('empty.xml'), 'https://feeds.sample.test/empty.xml')).toEqual({ ok: true, entries: [] });
  });
  it('refuses a web page, a blank reply and a feed that declares entities', () => {
    expect(parseFeed(fixture('not-a-feed.html'), 'https://x.test/')).toEqual({ ok: false, error: 'This is not an RSS or Atom feed.' });
    expect(parseFeed('  ', 'https://x.test/')).toEqual({ ok: false, error: 'The feed was blank.' });
    expect(parseFeed(fixture('entities.xml'), 'https://x.test/')).toMatchObject({ ok: false, error: expect.stringContaining('entities') });
  });
});

describe('extractOf', () => {
  it('turns HTML into plain text and keeps at most 300 characters', () => {
    const feed = parseFeed(fixture('bank-rss.xml'), 'https://bank.sample.test/');
    if (!feed.ok) throw new Error('feed');
    const extract = extractOf(feed.entries[0].description, feed.entries[0].title) ?? '';
    expect(extract.length).toBeLessThanOrEqual(EXTRACT_MAX);
    expect(extract.endsWith('…')).toBe(true);
    expect(extract).toContain('Master Direction on overseas investment under FEMA & the rules');
    expect(extract).not.toMatch(/[<>]/);
  });
  it('stores no extract when it only repeats the title, or is empty', () => {
    expect(extractOf('Same words', 'same words')).toBeNull();
    expect(extractOf('<p> </p>', 'Title')).toBeNull();
  });
});

describe('makeMatcher', () => {
  const match = makeMatcher(TOPICS);
  it('matches whole words and phrases, any case', () => {
    expect(match('BRSR core: assurance timeline')).toEqual(['BRSR and ESG disclosure']);
    expect(match('Revised framework for GREEN   BONDS')).toEqual(['Green bonds']);
    expect(match('Under FEMA, overseas investment rules')).toEqual(['FEMA and overseas investment']);
    expect(makeMatcher([{ topic: 'G', keywords: ['green bond'] }])('Two GREEN BONDS listed')).toEqual(['G']);
    expect(makeMatcher([{ topic: 'T', keywords: ['tax'] }])('New taxes on imports')).toEqual(['T']);
  });
  it('does not match inside other words', () => {
    expect(match('BRSRCORE codes and mutual funds')).toEqual([]);
    expect(match('esgrow accounts; discrete products')).toEqual([]);
  });
});

describe('robots rules', () => {
  it('uses the group for this app over the one for everyone; longest rule wins', () => {
    const rules = parseRobots(['User-agent: *', 'Disallow: /', '', 'User-agent: ECubeWorkspaceWatcher', 'Disallow: /private/', 'Allow: /private/feed.xml', 'Crawl-delay: 10'].join('\n'));
    expect(robotsAllow(rules, '/sebirss.xml')).toBe(true);
    expect(robotsAllow(rules, '/private/page.html')).toBe(false);
    expect(robotsAllow(rules, '/private/feed.xml')).toBe(true);
    expect(rules.crawlDelayMs).toBe(10_000);
  });
  it('obeys the everyone group, with wildcards and $', () => {
    const rules = parseRobots('User-agent: *\nDisallow: /*.aspx$\nDisallow: /scripts/');
    expect(robotsAllow(rules, '/notifications_rss.xml')).toBe(true);
    expect(robotsAllow(rules, '/page.aspx')).toBe(false);
    expect(robotsAllow(rules, '/scripts/x')).toBe(false);
  });
  it('allows everything when there are no rules', () => {
    expect(robotsAllow(parseRobots(''), '/anything')).toBe(true);
  });
});

// ---------------------------------------------------------------- whole runs

type Call = { url: string; init?: RequestInit };
const SOURCES = [
  { id: 's1', name: 'Regulator', url: 'https://feeds.sample.test/regulator.xml', kind: 'rss', frequency: 'daily', terms_checked_on: '2026-12-16' },
  { id: 's2', name: 'Bank', url: 'https://bank.sample.test/notifications_rss.xml', kind: 'rss', frequency: 'daily', terms_checked_on: '2026-12-16' },
];

function fakeWorld(opts: { feeds: Record<string, string | number>; robots?: Record<string, string | number>; sources?: unknown[] }) {
  const calls: Call[] = [];
  const stored = new Set<string>();
  const items: Record<string, unknown>[] = [];
  const statuses: Record<string, unknown>[] = [];
  const reply = (status: number, body: unknown, type = 'application/json') =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.startsWith('https://db.test/auth/v1/token')) return reply(200, { access_token: 'watch-token' });
    if (url.startsWith('https://db.test/rest/v1/external_sources')) return reply(200, opts.sources ?? SOURCES);
    if (url.startsWith('https://db.test/rest/v1/watch_topics')) return reply(200, TOPICS);
    if (url === 'https://db.test/rest/v1/external_items') {
      const row = JSON.parse(String(init?.body)) as Record<string, unknown>;
      if (stored.has(String(row.link))) return reply(409, { code: '23505' });
      stored.add(String(row.link));
      items.push(row);
      return reply(201, '');
    }
    if (url === 'https://db.test/rest/v1/rpc/watcher_housekeeping') return reply(200, { items: 0, proposals: 0 });
    if (url === 'https://db.test/rest/v1/source_status') {
      statuses.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return reply(201, '');
    }
    const u = new URL(url);
    if (u.pathname === '/robots.txt') {
      const r = opts.robots?.[u.host] ?? 404;
      return typeof r === 'number' ? reply(r, 'blocked', 'text/html') : reply(200, r, 'text/plain');
    }
    const f = opts.feeds[url];
    if (f === undefined) return reply(404, 'not found', 'text/html');
    return typeof f === 'number' ? reply(f, 'error', 'text/html') : reply(200, f, 'application/xml');
  };
  return { fetch, calls, items, statuses };
}

const ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'anon', WATCH_AGENT_EMAIL: 'watch@sample.test', WATCH_AGENT_PASSWORD: 'pw' };
const NOW = new Date('2026-12-16T01:50:00Z'); // 07:20 India time
const noWait = async () => {};

describe('runWatcher', () => {
  it('adds matching items once, with link, title, date and a short extract only', async () => {
    const world = fakeWorld({
      feeds: { [SOURCES[0].url]: fixture('regulator-rss.xml'), [SOURCES[1].url]: fixture('bank-rss.xml') },
      robots: { 'bank.sample.test': 418 },
    });
    const first = await runWatcher({ fetch: world.fetch, env: ENV, now: NOW, sleep: noWait });
    expect(first.ok).toBe(true);
    expect(first.logged).toBe(true);
    expect(world.items.map((i) => i.link)).toEqual([
      'https://feeds.sample.test/circulars/green-bonds-101.html',
      'https://feeds.sample.test/circulars/brsr-102.html',
      'https://bank.sample.test/scripts/Notification.aspx?Id=101&Mode=0',
      'https://bank.sample.test/scripts/Notification.aspx?Id=102&Mode=0',
    ]);
    for (const item of world.items) {
      expect(Object.keys(item).sort()).toEqual(['link', 'published_at', 'source_id', 'summary', 'title']);
      expect(String(item.summary ?? '').length).toBeLessThanOrEqual(EXTRACT_MAX);
    }
    expect(world.items[0].summary).toBeNull(); // the regulator repeats the title
    expect(world.statuses).toEqual([
      expect.objectContaining({ source_id: 's1', outcome: 'ok', last_error: null, entries_seen: 5, items_last_run: 2, robots_blocked: false, newest_entry_at: '2026-12-14T18:30:00.000Z' }),
      expect.objectContaining({ source_id: 's2', outcome: 'ok', items_last_run: 2, robots_blocked: true }),
    ]);

    const second = await runWatcher({ fetch: world.fetch, env: ENV, now: NOW, sleep: noWait });
    expect(world.items).toHaveLength(4);
    expect(second.reports.map((r) => [r.items_last_run, r.seen])).toEqual([[0, 2], [0, 2]]);
    expect(second.message).toBe('2 source(s) read, 0 new item(s).');
  });

  it('names the app and asks each site gently', async () => {
    const world = fakeWorld({ feeds: { [SOURCES[0].url]: fixture('empty.xml'), [SOURCES[1].url]: fixture('empty.xml') } });
    const waits: number[] = [];
    await runWatcher({ fetch: world.fetch, env: ENV, now: NOW, sleep: async (ms) => { waits.push(ms); } });
    const outside = world.calls.filter((c) => !c.url.startsWith('https://db.test'));
    expect(outside.map((c) => new URL(c.url).pathname)).toEqual(['/robots.txt', '/regulator.xml', '/robots.txt', '/notifications_rss.xml']);
    for (const c of outside) expect((c.init?.headers as Record<string, string>)['user-agent']).toBe(USER_AGENT);
    expect(waits.length).toBe(2); // one gap per site, between its rules file and its feed
  });

  it('records a malformed feed as an error and saves nothing from it', async () => {
    const world = fakeWorld({ feeds: { [SOURCES[0].url]: fixture('malformed.xml'), [SOURCES[1].url]: fixture('empty.xml') } });
    const result = await runWatcher({ fetch: world.fetch, env: ENV, now: NOW, sleep: noWait });
    expect(world.items).toHaveLength(0);
    expect(world.statuses[0]).toMatchObject({ outcome: 'bad_feed', last_success_at: null, items_last_run: 0, entries_seen: 0 });
    expect(String(world.statuses[0].last_error)).toMatch(/not readable XML/);
    expect(world.statuses[1]).toMatchObject({ outcome: 'ok', last_error: null, entries_seen: 0 });
    expect(result.reports[1].note).toBe('The feed was empty.');
    expect(result.message).toBe('2 source(s) read, 0 new item(s), 1 with a problem.');
  });

  it('marks a feed whose newest entry is older than the allowance as quiet', async () => {
    const world = fakeWorld({ feeds: { [SOURCES[0].url]: fixture('regulator-rss.xml'), [SOURCES[1].url]: fixture('bank-rss.xml') } });
    await runWatcher({ fetch: world.fetch, env: ENV, now: new Date('2026-12-21T01:50:00Z'), sleep: noWait });
    expect(world.statuses[0]).toMatchObject({ outcome: 'quiet', last_error: 'Nothing new since 15 Dec 2026.' });
    expect(world.statuses[0].last_success_at).not.toBeNull();
    expect(world.statuses[1]).toMatchObject({ outcome: 'quiet', last_error: 'Nothing new since 16 Dec 2026.' });
    // One day earlier the bank feed (newest 16 Dec 10:30) is still within its 4 days.
    const earlier = fakeWorld({ feeds: { [SOURCES[0].url]: fixture('regulator-rss.xml'), [SOURCES[1].url]: fixture('bank-rss.xml') } });
    await runWatcher({ fetch: earlier.fetch, env: ENV, now: new Date('2026-12-20T01:50:00Z'), sleep: noWait });
    expect(earlier.statuses[1]).toMatchObject({ outcome: 'ok', last_error: null });
  });

  it('obeys robots rules that forbid the feed, and records site errors', async () => {
    const world = fakeWorld({
      feeds: { [SOURCES[1].url]: 503 },
      robots: { 'feeds.sample.test': 'User-agent: *\nDisallow: /regulator.xml' },
    });
    await runWatcher({ fetch: world.fetch, env: ENV, now: NOW, sleep: noWait });
    expect(world.calls.some((c) => c.url === SOURCES[0].url)).toBe(false);
    expect(world.statuses[0]).toMatchObject({ outcome: 'blocked', last_error: "The site's robots rules do not allow reading this feed." });
    expect(world.statuses[1]).toMatchObject({ outcome: 'fetch_failed', last_error: 'The site answered 503.' });
  });

  it('can simulate a broken feed without asking the site for it', async () => {
    const world = fakeWorld({ feeds: {} });
    await runWatcher({ fetch: world.fetch, env: { ...ENV, WATCH_SIMULATE_BAD_FEED: '1' }, now: NOW, sleep: noWait });
    expect(world.calls.some((c) => c.url === SOURCES[0].url || c.url === SOURCES[1].url)).toBe(false);
    expect(world.statuses.map((s) => s.outcome)).toEqual(['bad_feed', 'bad_feed']);
  });

  it('does nothing without its settings, and nothing when no source is on', async () => {
    const missing = await runWatcher({ fetch: fakeWorld({ feeds: {} }).fetch, env: {}, now: NOW });
    expect(missing).toMatchObject({ ok: false, message: expect.stringContaining('WATCH_AGENT_EMAIL') });
    const none = await runWatcher({ fetch: fakeWorld({ feeds: {}, sources: [] }).fetch, env: ENV, now: NOW });
    expect(none).toMatchObject({ ok: true, message: 'No source is switched on; nothing to do.' });
  });
});
