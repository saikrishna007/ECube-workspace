/**
 * The weekly compliance check (Prompt 24d), run by
 * .github/workflows/weekly-compliance-check.yml as the watcher's job account.
 *
 * For each compliance item that is not filed and has a source link, it asks
 * the database for the link only (watcher_compliance_sources: no titles or
 * due dates), reads the page once, politely, where the site's robots rules
 * allow it, and finds the date words on it ("20 January 2027",
 * "31.03.2027"). The database compares them with last week's and, only when
 * they changed, saves a pending "due date change" suggestion. Nothing on the
 * compliance item changes: management checks the source and types the date.
 *
 * Sites that block their robots rules file, or forbid the page, are not read
 * (decision of 16 Dec 2026): the item shows "check by hand".
 */
import {
  plainText,
  politeClient,
  readCapped,
  robotsAllow,
  shortError,
  signInWatcher,
  TIMEOUT_MS,
  type Deps,
} from './watcherJob.ts';

export const MAX_DATES = 60;

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_WORD = '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?';
const DAY = '(\\d{1,2})(?:st|nd|rd|th)?';
const YEAR = '((?:19|20)\\d{2})';

const monthOf = (word: string) => MONTHS.findIndex((m) => m.startsWith(word.toLowerCase().replace('.', '').slice(0, 3))) + 1;
const real = (y: number, m: number, d: number) => {
  if (m < 1 || m > 12 || d < 1 || y < 2000 || y > 2099) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

/**
 * The date words on a page, as written (spaces tidied), each once, sorted.
 * Only full dates with a day, month and year are kept; "March 2027" alone is
 * not, to keep the noise down.
 */
export function extractDates(text: string): string[] {
  const t = text.replace(/\s+/g, ' ');
  const found = new Map<string, string>();
  const keep = (words: string, y: number, m: number, d: number) => {
    if (!real(y, m, d)) return;
    const w = words.trim();
    const k = w.toLowerCase();
    if (!found.has(k)) found.set(k, w);
  };
  for (const m of t.matchAll(new RegExp(`\\b${DAY} (?:of )?${MONTH_WORD},? ${YEAR}\\b`, 'gi'))) keep(m[0], +m[3], monthOf(m[2]), +m[1]);
  for (const m of t.matchAll(new RegExp(`\\b${MONTH_WORD} ${DAY},? ${YEAR}\\b`, 'gi'))) keep(m[0], +m[3], monthOf(m[1]), +m[2]);
  for (const m of t.matchAll(/\b(\d{1,2})([./-])(\d{1,2})\2((?:19|20)\d{2})\b/g)) keep(m[0], +m[4], +m[3], +m[1]);
  for (const m of t.matchAll(/\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/g)) keep(m[0], +m[1], +m[2], +m[3]);
  return [...found.values()].sort((a, b) => a.localeCompare(b)).slice(0, MAX_DATES);
}

/** The readable text of a web page: no scripts, styles or tags. */
export function pageText(html: string): string {
  return plainText(html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' '));
}

export type CheckOutcome = 'first' | 'same' | 'changed' | 'blocked' | 'failed';
export type CheckReport = { id: string; outcome: CheckOutcome; note: string };
export type CheckResult = { ok: boolean; message: string; reports: CheckReport[] };

type Row = { id: string; source_url: string };

/** Reads one page. Never throws. */
async function readPage(client: ReturnType<typeof politeClient>, link: string): Promise<{ dates: string[] } | { problem: string; blocked: boolean }> {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return { problem: 'The source link is not a web address.', blocked: false };
  }
  const robots = await client.rulesFor(link);
  if (robots.blocked) return { problem: 'The site blocks its robots rules file, so the page was not read: check by hand.', blocked: true };
  if (robots.rules && !robotsAllow(robots.rules, `${u.pathname}${u.search}`)) {
    return { problem: "The site's robots rules do not allow reading this page: check by hand.", blocked: true };
  }
  try {
    const res = await client.get(link, 'text/html, text/plain;q=0.8');
    if (!res.ok) return { problem: `The site answered ${res.status}.`, blocked: false };
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    if (type && !/text\/html|text\/plain|application\/xhtml/.test(type)) {
      return { problem: `The link is not a web page (${type.split(';')[0]}): check by hand.`, blocked: false };
    }
    const body = await readCapped(res);
    if (body === null) return { problem: 'The page is larger than 2 MB, so it was not read.', blocked: false };
    return { dates: extractDates(pageText(body)) };
  } catch (e) {
    return { problem: `Could not reach the site: ${shortError(e)}.`, blocked: false };
  }
}

export async function runComplianceCheck(deps: Deps): Promise<CheckResult> {
  const fail = (message: string): CheckResult => ({ ok: false, message, reports: [] });
  const signed = await signInWatcher(deps);
  if (!signed.ok) return fail(signed.message);
  const { url, key, token } = signed;
  const headers = { apikey: key, authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  let rows: Row[];
  try {
    const res = await deps.fetch(`${url}/rest/v1/rpc/watcher_compliance_sources`, { method: 'POST', headers, body: '{}', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return fail(`Could not read the compliance links (answer ${res.status}).`);
    rows = (await res.json()) as Row[];
  } catch (e) {
    return fail(`Could not read the compliance links: ${shortError(e)}.`);
  }
  if (rows.length === 0) return { ok: true, message: 'No open compliance item has a source link; nothing to check.', reports: [] };

  const client = politeClient(deps);
  const reports: CheckReport[] = [];
  let unsaved = 0;
  for (const row of rows) {
    const page = await readPage(client, row.source_url);
    const args =
      'dates' in page
        ? { compliance_item: row.id, dates: page.dates }
        : { compliance_item: row.id, dates: [], problem: page.problem, blocked: page.blocked };
    try {
      const res = await deps.fetch(`${url}/rest/v1/rpc/watcher_record_compliance_check`, {
        method: 'POST',
        headers,
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        unsaved++;
        reports.push({ id: row.id, outcome: 'failed', note: `Not recorded (answer ${res.status}).` });
        continue;
      }
      const outcome = (await res.json()) as CheckOutcome;
      reports.push({ id: row.id, outcome, note: 'dates' in page ? `${page.dates.length} date(s) on the page.` : page.problem });
    } catch (e) {
      unsaved++;
      reports.push({ id: row.id, outcome: 'failed', note: `Not recorded: ${shortError(e)}.` });
    }
  }
  const n = (o: CheckOutcome) => reports.filter((r) => r.outcome === o).length;
  const message =
    `${rows.length} compliance link(s) checked: ${n('changed')} with changed dates (suggestion saved), ${n('same')} the same, ${n('first')} checked for the first time, ` +
    `${n('blocked')} to check by hand, ${n('failed')} not read.${unsaved ? ` ${unsaved} result(s) could not be recorded.` : ''}`;
  return { ok: unsaved === 0, message, reports };
}
