/**
 * The outside watcher's daily fetch (Prompt 24b). Runs on GitHub Actions
 * through scripts/watcher/daily-watch.ts, once a day. No AI here.
 *
 * For each switched-on source: read the site's robots rules and obey them,
 * fetch the published RSS or Atom feed once (gently, naming the app), keep
 * only entries that mention a watch topic keyword as a whole word, and add
 * each new one to external_items: link, title, date and a short extract,
 * never the whole article. A link already stored is refused by the database
 * and counted as already seen. One source_status line per source per run.
 *
 * Signs in as the watcher's own job account (migration 023): it may read
 * live sources and topics and add items and status lines, nothing else.
 * Never uses the service role key. Not imported by the web app (it would pull
 * the XML reader into the app); the app reads the results from source_health.
 */
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { makeReviewer, type AiEnv, type Mode, type ReviewOutcome } from './watcherAi.ts';

/** Every request names the app. No personal contact details. */
export const USER_AGENT = 'ECubeWorkspaceWatcher/1.0 (internal reader of published feeds; once a day)';
/** The token matched against robots rules' user-agent lines. */
export const ROBOTS_TOKEN = 'ecubeworkspacewatcher';
export const EXTRACT_MAX = 300;
const TITLE_MAX = 500;
const LINK_MAX = 1000;
const MAX_BYTES = 2 * 1024 * 1024;
export const TIMEOUT_MS = 30_000;
/** At least this long between two requests to the same site. */
export const HOST_GAP_MS = 5_000;
const MAX_CRAWL_DELAY_MS = 60_000;
/** How long a source may give nothing new before it is quiet (as in source_quiet_allowance). */
export const QUIET_DAYS: Record<string, number> = { daily: 4, weekly: 10 };
const DAY_MS = 86_400_000;
const IST_OFFSET_MIN = 330;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** "15 Dec 2026", the way the Workspace writes dates, in India time. */
export function dayText(d: Date): string {
  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
    .format(d)
    .replace(/,/g, '');
}

// ---------------------------------------------------------------- text

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    }
    return ENTITIES[code.toLowerCase()] ?? whole;
  });
}

/** Feed text (often HTML) as one line of plain text. */
export function plainText(value: string): string {
  return decodeEntities(
    value
      .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  )
    .replace(/[\u0000-\u001f\u007f \s]+/g, ' ')
    .trim();
}

/** Cuts text to at most max characters, at a word break, with "…". */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = text.slice(0, max - 1);
  const space = room.lastIndexOf(' ');
  return `${(space > max * 0.6 ? room.slice(0, space) : room).replace(/[\s,;:.-]+$/, '')}…`;
}

/** The short extract stored with an item: none when it only repeats the title. */
export function extractOf(description: string, title: string): string | null {
  const text = plainText(description);
  if (!text || text.toLowerCase() === title.toLowerCase()) return null;
  return cutText(text, EXTRACT_MAX);
}

// ---------------------------------------------------------------- dates

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

function zoneMinutes(zone: string | undefined): number {
  if (!zone) return IST_OFFSET_MIN; // no zone: the Indian sites mean India time
  const z = zone.toUpperCase();
  if (z === 'Z' || z === 'GMT' || z === 'UT' || z === 'UTC') return 0;
  if (z === 'IST') return IST_OFFSET_MIN;
  const m = /^([+-])(\d{2}):?(\d{2})$/.exec(z);
  if (!m) return Number.NaN;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]));
}

function build(y: number, mo: number, d: number, h: number, mi: number, s: number, zone: string | undefined): Date | null {
  const offset = zoneMinutes(zone);
  if (Number.isNaN(offset) || mo < 0 || mo > 11 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 60) return null;
  const t = Date.UTC(y, mo, d, h, mi, s) - offset * 60_000;
  const check = new Date(Date.UTC(y, mo, d));
  if (check.getUTCDate() !== d) return null; // 31 Feb
  return new Date(t);
}

/**
 * Reads the date styles the feeds use:
 *   "Tue, 15 Dec 2026 19:20:00 +0530" and "Wed, 16 Dec 2026 10:30:00" (RBI, no zone: India time),
 *   "15 Dec, 2026 +0530" (SEBI, no time), and "2026-12-15T10:00:00Z" (Atom).
 */
export function parseFeedDate(raw: string | undefined | null): Date | null {
  if (!raw) return null;
  const text = raw.trim();
  const named = /^(?:[a-z]{3,9},?\s+)?(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\s*([a-z]{1,4}|[+-]\d{2}:?\d{2})?$/i.exec(text);
  if (named) {
    const mo = MONTHS[named[2].slice(0, 3).toLowerCase()];
    if (mo === undefined) return null;
    return build(Number(named[3]), mo, Number(named[1]), Number(named[4] ?? 0), Number(named[5] ?? 0), Number(named[6] ?? 0), named[7]);
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/i.exec(text);
  if (iso) {
    return build(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), Number(iso[4] ?? 0), Number(iso[5] ?? 0), Number(iso[6] ?? 0), iso[7]);
  }
  return null;
}

// ---------------------------------------------------------------- robots rules

export type RobotsRules = { allow: string[]; disallow: string[]; crawlDelayMs: number };

/** Reads a robots.txt file and keeps the group for this app, or else the one for every robot. */
export function parseRobots(text: string, token = ROBOTS_TOKEN): RobotsRules {
  type Group = { agents: string[]; allow: string[]; disallow: string[]; delay: number };
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [], delay: 0 };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (field === 'allow' && value) current.allow.push(value);
    else if (field === 'disallow' && value) current.disallow.push(value);
    else if (field === 'crawl-delay') {
      const n = Number(value);
      if (Number.isFinite(n) && n > 0) current.delay = Math.min(n * 1000, MAX_CRAWL_DELAY_MS);
    }
  }
  const mine = groups.filter((g) => g.agents.some((a) => a.replace(/\/.*$/, '') === token));
  const chosen = mine.length > 0 ? mine : groups.filter((g) => g.agents.includes('*'));
  return {
    allow: chosen.flatMap((g) => g.allow),
    disallow: chosen.flatMap((g) => g.disallow),
    crawlDelayMs: Math.max(0, ...chosen.map((g) => g.delay)),
  };
}

function ruleMatches(rule: string, path: string): boolean {
  const anchored = rule.endsWith('$');
  const body = (anchored ? rule.slice(0, -1) : rule).split('*').map((p) => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`).test(path);
}

/** The longest matching rule wins; on a tie, allow wins. */
export function robotsAllow(rules: RobotsRules, pathAndQuery: string): boolean {
  let best = -1;
  let allowed = true;
  for (const r of rules.disallow) if (ruleMatches(r, pathAndQuery) && r.length > best) { best = r.length; allowed = false; }
  for (const r of rules.allow) if (ruleMatches(r, pathAndQuery) && r.length >= best) { best = r.length; allowed = true; }
  return allowed;
}

// ---------------------------------------------------------------- feeds

export type FeedEntry = { link: string; title: string; description: string; published: Date | null };
export type ParsedFeed = { ok: true; entries: FeedEntry[] } | { ok: false; error: string };

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  isArray: (name) => ['item', 'entry', 'link'].includes(name),
  parseTagValue: false,
  parseAttributeValue: false,
  processEntities: true,
  htmlEntities: true,
  trimValues: true,
});

function textOf(v: unknown): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return textOf(v[0]);
  if (v && typeof v === 'object' && '#text' in v) return textOf((v as Record<string, unknown>)['#text']);
  return '';
}

function linkOf(v: unknown): string {
  const list = Array.isArray(v) ? v : v === undefined ? [] : [v];
  // Atom: <link rel="alternate" href="..."/>; RSS: <link>...</link>
  const atom = list.filter((l) => l && typeof l === 'object' && '@_href' in l) as Record<string, unknown>[];
  const alternate = atom.find((l) => !l['@_rel'] || l['@_rel'] === 'alternate');
  if (alternate) return textOf(alternate['@_href']);
  for (const l of list) {
    const t = textOf(l).trim();
    if (t) return t;
  }
  return '';
}

function absoluteLink(link: string, base: string): string | null {
  try {
    const u = new URL(link.trim(), base);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const s = u.toString();
    return s.length <= LINK_MAX ? s : null;
  } catch {
    return null;
  }
}

/** Reads RSS 2.0, RSS 1.0 or Atom. A malformed or unknown file is refused whole. */
export function parseFeed(xml: string, feedUrl: string): ParsedFeed {
  const text = xml.replace(/^﻿/, '').trim();
  if (!text) return { ok: false, error: 'The feed was blank.' };
  if (/<!ENTITY/i.test(text)) return { ok: false, error: 'The feed declares its own entities, so it was not read (safety).' };
  const valid = XMLValidator.validate(text);
  if (valid !== true) return { ok: false, error: `The feed is not readable XML (line ${valid.err.line}).` };
  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(text) as Record<string, unknown>;
  } catch {
    return { ok: false, error: 'The feed is not readable XML.' };
  }
  type Node = Record<string, unknown>;
  let items: Node[];
  let atom = false;
  const rss = doc.rss as Node | undefined;
  const rdf = doc['rdf:RDF'] as Node | undefined;
  const feed = doc.feed as Node | undefined;
  if (rss && typeof rss === 'object' && rss.channel && typeof rss.channel === 'object') {
    items = ((rss.channel as Node).item as Node[] | undefined) ?? [];
  } else if (rdf && typeof rdf === 'object') {
    items = (rdf.item as Node[] | undefined) ?? [];
  } else if (feed && typeof feed === 'object') {
    items = (feed.entry as Node[] | undefined) ?? [];
    atom = true;
  } else {
    return { ok: false, error: 'This is not an RSS or Atom feed.' };
  }
  const entries: FeedEntry[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const link = absoluteLink(linkOf(item.link) || (atom ? '' : textOf(item.guid)), feedUrl);
    if (!link) continue;
    const description = atom ? textOf(item.summary) || textOf(item.content) : textOf(item.description) || textOf(item['content:encoded']);
    const dateText = textOf(item.pubDate) || textOf(item['dc:date']) || textOf(item.published) || textOf(item.updated);
    entries.push({ link, title: cutText(plainText(textOf(item.title)), TITLE_MAX), description, published: parseFeedDate(dateText) });
  }
  return { ok: true, entries };
}

// ---------------------------------------------------------------- topics

export type Topic = { topic: string; keywords: string[] };

function keywordPattern(keyword: string): RegExp | null {
  const k = keyword.trim().toLowerCase();
  if (k.length < 2) return null;
  const body = k.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  // A plain plural also matches: "green bond" finds "green bonds".
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${body}(?:e?s)?(?:$|[^\\p{L}\\p{N}])`, 'u');
}

/** Topics whose keyword appears as a whole word or phrase (or its plain plural), any case. */
export function makeMatcher(topics: Topic[]): (text: string) => string[] {
  const compiled = topics.map((t) => ({ topic: t.topic, patterns: t.keywords.map(keywordPattern).filter((p): p is RegExp => p !== null) }));
  return (text: string) => {
    const hay = text.toLowerCase();
    return compiled.filter((t) => t.patterns.some((p) => p.test(hay))).map((t) => t.topic);
  };
}

// ---------------------------------------------------------------- the run

export type Source = { id: string; name: string; url: string; kind: string; frequency: string; terms_checked_on: string | null };
export type Outcome = 'ok' | 'quiet' | 'blocked' | 'fetch_failed' | 'bad_feed';
export type StatusLine = {
  source_id: string;
  last_success_at: string | null;
  last_error: string | null;
  items_last_run: number;
  entries_seen: number;
  newest_entry_at: string | null;
  robots_blocked: boolean;
  outcome: Outcome;
};
export type SourceReport = StatusLine & { name: string; matched: number; seen: number; note: string; summarised: number; notRelevant: number; notSummarised: number };

export type WatchEnv = AiEnv & {
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  WATCH_AGENT_EMAIL?: string;
  WATCH_AGENT_PASSWORD?: string;
  /** "1": pretend every feed came back malformed, to test the warning (no site is asked for a feed). */
  WATCH_SIMULATE_BAD_FEED?: string;
};

export type WatchResult = {
  ok: boolean;
  message: string;
  reports: SourceReport[];
  /** False when a status line could not be written. */
  logged: boolean;
};

export const shortError = (e: unknown) => {
  const text = e instanceof Error ? (e.name === 'TimeoutError' || e.name === 'AbortError' ? 'no answer in 30 seconds' : e.message) : String(e);
  return text.replace(/\s+/g, ' ').slice(0, 160);
};

/** Reads a reply, refusing anything larger than the limit. */
export async function readCapped(res: Response): Promise<string | null> {
  const declared = Number(res.headers.get('content-length') ?? '0');
  if (declared > MAX_BYTES) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) return null;
  const head = new TextDecoder('latin1').decode(buf.slice(0, 200));
  const label = /encoding=["']([\w-]+)["']/i.exec(head)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(label).decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

export type Deps = { fetch: Fetch; env: WatchEnv; now: Date; sleep?: (ms: number) => Promise<void> };

/** Polite access to sites: robots rules once per site, and a gap between requests. */
export function politeClient(deps: Deps) {
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const lastAt = new Map<string, number>();
  const gapFor = new Map<string, number>();
  const robots = new Map<string, { rules: RobotsRules | null; blocked: boolean }>();

  async function get(url: string, accept: string): Promise<Response> {
    const host = new URL(url).host;
    const gap = Math.max(HOST_GAP_MS, gapFor.get(host) ?? 0);
    const last = lastAt.get(host);
    if (last !== undefined) {
      const wait = last + gap - Date.now();
      if (wait > 0) await sleep(wait);
    }
    lastAt.set(host, Date.now());
    return deps.fetch(url, { headers: { 'user-agent': USER_AGENT, accept }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) });
  }

  async function rulesFor(url: string): Promise<{ rules: RobotsRules | null; blocked: boolean }> {
    const u = new URL(url);
    const known = robots.get(u.host);
    if (known) return known;
    let found: { rules: RobotsRules | null; blocked: boolean };
    try {
      const res = await get(`${u.protocol}//${u.host}/robots.txt`, 'text/plain');
      if (res.ok) {
        const text = (await readCapped(res)) ?? '';
        found = { rules: parseRobots(text), blocked: false };
      } else if (res.status === 404 || res.status === 410) {
        found = { rules: null, blocked: false }; // no rules file: nothing is forbidden
      } else {
        found = { rules: null, blocked: true }; // the site blocks its rules file
      }
    } catch {
      found = { rules: null, blocked: true };
    }
    if (found.rules && found.rules.crawlDelayMs > 0) gapFor.set(u.host, found.rules.crawlDelayMs);
    robots.set(u.host, found);
    return found;
  }

  return { get, rulesFor };
}

/** Fetches, checks and filters one source; adds its new items. Never throws. */
async function watchSource(
  deps: Deps,
  client: ReturnType<typeof politeClient>,
  db: { url: string; headers: Record<string, string> },
  source: Source,
  matcher: (text: string) => string[],
  review: (itemId: string, item: { source: string; title: string; text: string; published: string | null }) => Promise<ReviewOutcome>,
): Promise<SourceReport> {
  const now = deps.now;
  const report: SourceReport = {
    source_id: source.id,
    name: source.name,
    last_success_at: null,
    last_error: null,
    items_last_run: 0,
    entries_seen: 0,
    newest_entry_at: null,
    robots_blocked: false,
    outcome: 'ok',
    matched: 0,
    seen: 0,
    note: '',
    summarised: 0,
    notRelevant: 0,
    notSummarised: 0,
  };
  const fail = (outcome: Outcome, error: string): SourceReport => ({ ...report, outcome, last_error: error.slice(0, 500), note: error });

  if (!source.terms_checked_on) return fail('blocked', 'The terms have not been checked, so the source was not read.');
  if (source.kind !== 'rss') return fail('fetch_failed', 'Only RSS and Atom feeds are read for now; this source is an API.');

  // 1. Robots rules.
  const robots = await client.rulesFor(source.url);
  report.robots_blocked = robots.blocked;
  const u = new URL(source.url);
  if (robots.rules && !robotsAllow(robots.rules, `${u.pathname}${u.search}`)) {
    return fail('blocked', "The site's robots rules do not allow reading this feed.");
  }

  // 2. The feed.
  let body: string;
  if (deps.env.WATCH_SIMULATE_BAD_FEED === '1') {
    body = '<rss><channel><item><title>Simulated broken feed</title>';
  } else {
    try {
      const res = await client.get(source.url, 'application/rss+xml, application/atom+xml, application/xml, text/xml');
      if (!res.ok) return fail('fetch_failed', `The site answered ${res.status}.`);
      const text = await readCapped(res);
      if (text === null) return fail('bad_feed', 'The feed is larger than 2 MB, so it was not read.');
      body = text;
    } catch (e) {
      return fail('fetch_failed', `Could not reach the site: ${shortError(e)}.`);
    }
  }
  const parsed = parseFeed(body, source.url);
  if (!parsed.ok) return fail('bad_feed', parsed.error);

  report.last_success_at = now.toISOString();
  report.entries_seen = Math.min(parsed.entries.length, 10_000);
  const limit = now.getTime() + DAY_MS;
  const dated = parsed.entries.map((e) => e.published).filter((d): d is Date => d !== null && d.getTime() <= limit);
  const newest = dated.length ? new Date(Math.max(...dated.map((d) => d.getTime()))) : null;
  report.newest_entry_at = newest ? newest.toISOString() : null;

  // 3. Keep entries that match a topic; add the new ones.
  const problems: string[] = [];
  const done = new Set<string>();
  for (const entry of parsed.entries) {
    if (done.has(entry.link)) continue;
    done.add(entry.link);
    const topics = matcher(`${entry.title} ${plainText(entry.description)}`);
    if (topics.length === 0) continue;
    report.matched++;
    const itemId = crypto.randomUUID();
    const published = entry.published && entry.published.getTime() <= limit ? entry.published : null;
    try {
      const res = await deps.fetch(`${db.url}/rest/v1/external_items`, {
        method: 'POST',
        headers: db.headers,
        body: JSON.stringify({
          id: itemId,
          source_id: source.id,
          link: entry.link,
          title: entry.title || null,
          published_at: published ? published.toISOString() : null,
          summary: extractOf(entry.description, entry.title),
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (res.ok) {
        report.items_last_run++;
        // 4. The AI step: a pending proposal for each new item (summarised when AI is on and within its limit).
        const outcome = await review(itemId, {
          source: source.name,
          title: entry.title,
          text: plainText(entry.description),
          published: published ? dayText(published) : null,
        });
        if (outcome === 'summarised') report.summarised++;
        else if (outcome === 'not_relevant') report.notRelevant++;
        else report.notSummarised++;
      } else {
        const err = (await res.json().catch(() => ({}))) as { code?: unknown };
        if (err.code === '23505') report.seen++;
        else problems.push(`answer ${res.status}${typeof err.code === 'string' ? `, ${err.code}` : ''}`);
      }
    } catch (e) {
      problems.push(shortError(e));
    }
  }
  report.items_last_run = Math.min(report.items_last_run, 1000);

  const counts = `${report.entries_seen} in the feed, ${report.matched} matched, ${report.items_last_run} new${
    report.items_last_run ? ` (${report.summarised} summarised, ${report.notRelevant} not relevant, ${report.notSummarised} not summarised)` : ''
  }`;
  if (problems.length > 0) {
    return { ...report, outcome: 'fetch_failed', last_error: `Could not store ${problems.length} item(s) (${problems[0]}).`.slice(0, 500), note: counts };
  }
  const allowed = (QUIET_DAYS[source.frequency] ?? QUIET_DAYS.daily) * DAY_MS;
  if (newest && now.getTime() - newest.getTime() > allowed) {
    return { ...report, outcome: 'quiet', last_error: `Nothing new since ${dayText(newest)}.`, note: counts };
  }
  return { ...report, note: report.entries_seen === 0 ? 'The feed was empty.' : counts };
}

const AI_STOP_TEXT: Record<string, string> = {
  off: 'AI is switched off in Settings',
  limit: "the watcher's daily AI limit was reached",
  not_set_up: 'AI is not set up for the watcher (CF_ACCOUNT_ID and CF_AI_TOKEN)',
  failed: 'the model did not answer',
};

/** Runs the watcher once. Never throws; the result says what happened. */
/** Signs in as the watcher's job account (never the service role). Shared by the daily and weekly jobs. */
export async function signInWatcher(deps: Deps): Promise<{ ok: true; url: string; key: string; token: string } | { ok: false; message: string }> {
  const { env } = deps;
  const url = (env.SUPABASE_URL ?? '').replace(/\/+$/, '');
  const key = env.SUPABASE_ANON_KEY ?? '';
  const missing = (['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'WATCH_AGENT_EMAIL', 'WATCH_AGENT_PASSWORD'] as const).filter((k) => !env[k]);
  if (missing.length > 0) return { ok: false, message: `Not set up: missing ${missing.join(', ')}.` };
  if (!/^https?:\/\//.test(url)) return { ok: false, message: 'Not set up: SUPABASE_URL must start with https://.' };
  try {
    const res = await deps.fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: key, 'content-type': 'application/json' },
      body: JSON.stringify({ email: env.WATCH_AGENT_EMAIL, password: env.WATCH_AGENT_PASSWORD }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json().catch(() => ({}))) as { access_token?: unknown };
    if (!res.ok || typeof body.access_token !== 'string') return { ok: false, message: `Could not sign in as the watcher account (answer ${res.status}).` };
    return { ok: true, url, key, token: body.access_token };
  } catch (e) {
    return { ok: false, message: `Could not reach the database to sign in: ${shortError(e)}.` };
  }
}

export async function runWatcher(deps: Deps): Promise<WatchResult> {
  const { env } = deps;
  const url = (env.SUPABASE_URL ?? '').replace(/\/+$/, '');
  const key = env.SUPABASE_ANON_KEY ?? '';
  const fail = (message: string): WatchResult => ({ ok: false, message, reports: [], logged: false });

  const signed = await signInWatcher(deps);
  if (!signed.ok) return fail(signed.message);
  const token = signed.token;
  const headers = { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json', prefer: 'return=minimal' };

  // 2. Switched-on sources and the topics.
  let sources: Source[];
  let topics: Topic[];
  try {
    const [s, t] = await Promise.all([
      deps.fetch(`${url}/rest/v1/external_sources?select=id,name,url,kind,frequency,terms_checked_on&enabled=eq.true&deleted_at=is.null&order=name`, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }),
      deps.fetch(`${url}/rest/v1/watch_topics?select=topic,keywords&deleted_at=is.null`, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) }),
    ]);
    if (!s.ok || !t.ok) return fail(`Could not read the sources and topics (answers ${s.status} and ${t.status}).`);
    sources = (await s.json()) as Source[];
    topics = (await t.json()) as Topic[];
  } catch (e) {
    return fail(`Could not read the sources and topics: ${shortError(e)}.`);
  }
  if (sources.length === 0) return { ok: true, message: 'No source is switched on; nothing to do.', reports: [], logged: true };

  // 3. Each source, then its status line.
  // Which AI mode (management's setting); single if it cannot be read.
  let mode: Mode = 'single';
  try {
    const res = await deps.fetch(`${url}/rest/v1/rpc/watcher_ai_mode`, { method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.ok && (await res.json()) === 'two_stage') mode = 'two_stage';
  } catch {
    mode = 'single';
  }
  const reviewer = makeReviewer({ fetch: deps.fetch, dbUrl: url, anonKey: key, token, env, topics: topics.map((t) => t.topic), mode });

  const client = politeClient(deps);
  const matcher = makeMatcher(topics);
  const reports: SourceReport[] = [];
  let logged = true;
  for (const source of sources) {
    const report = await watchSource(deps, client, { url, headers }, source, matcher, reviewer.review);
    reports.push(report);
    const line: StatusLine = {
      source_id: report.source_id,
      last_success_at: report.last_success_at,
      last_error: report.last_error,
      items_last_run: report.items_last_run,
      entries_seen: report.entries_seen,
      newest_entry_at: report.newest_entry_at,
      robots_blocked: report.robots_blocked,
      outcome: report.outcome,
    };
    try {
      const res = await deps.fetch(`${url}/rest/v1/source_status`, { method: 'POST', headers, body: JSON.stringify(line), signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) logged = false;
    } catch {
      logged = false;
    }
  }

  // 4. Clean-up (archive old items and decided suggestions; migration 023). A problem here is only noted.
  let cleanUp = '';
  try {
    const res = await deps.fetch(`${url}/rest/v1/rpc/watcher_housekeeping`, { method: 'POST', headers: { ...headers, prefer: 'return=representation' }, body: '{}', signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = (await res.json().catch(() => null)) as { items?: unknown; proposals?: unknown } | null;
    if (res.ok && body && typeof body.items === 'number' && typeof body.proposals === 'number') {
      if (body.items + body.proposals > 0) cleanUp = ` Clean-up archived ${body.items} old item(s) and ${body.proposals} old suggestion(s).`;
    } else cleanUp = ` Clean-up did not run (answer ${res.status}).`;
  } catch (e) {
    cleanUp = ` Clean-up did not run (${shortError(e)}).`;
  }

  const added = reports.reduce((n, r) => n + r.items_last_run, 0);
  const troubled = reports.filter((r) => r.outcome !== 'ok').length;
  const sum = (k: 'summarised' | 'notRelevant' | 'notSummarised') => reports.reduce((n, r) => n + r[k], 0);
  const stopped = reviewer.stopped();
  const aiNote = added
    ? ` AI: ${sum('summarised')} summarised, ${sum('notRelevant')} not relevant, ${sum('notSummarised')} not summarised${
        stopped ? ` (${AI_STOP_TEXT[stopped]})` : ''
      }.${reviewer.problems() ? ` ${reviewer.problems()} suggestion(s) could not be saved.` : ''}`
    : '';
  const message = `${sources.length} source(s) read, ${added} new item(s)${troubled ? `, ${troubled} with a problem` : ''}${topics.length === 0 ? '; no watch topics, so nothing was kept' : ''}.${aiNote}${cleanUp}`;
  return { ok: true, message, reports, logged };
}
