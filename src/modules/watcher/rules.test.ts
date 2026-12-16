import { describe, expect, it } from 'vitest';
import { cleanUpText, parseKeywords, sourceInput, topicInput, watcherErrorMessage, healthText, watcherWarnings, type Health } from './rules';

const today = '2026-12-16';
const good = { name: ' SEBI feed ', area: 'regulation', url: ' https://www.sebi.gov.in/sebirss.xml ', kind: 'rss', frequency: 'daily', enabled: false, terms_checked_on: '', notes: '  ' };

describe('sources', () => {
  it('reads a good source; blanks become empty', () => {
    expect(sourceInput(today).parse(good)).toEqual({
      name: 'SEBI feed', area: 'regulation', url: 'https://www.sebi.gov.in/sebirss.xml', kind: 'rss', frequency: 'daily', enabled: false, terms_checked_on: null, notes: null,
    });
  });
  it('refuses a plain http address, spaces, or an unknown area', () => {
    expect(sourceInput(today).safeParse({ ...good, url: 'http://example.org/feed' }).success).toBe(false);
    expect(sourceInput(today).safeParse({ ...good, url: 'https://example.org/a feed' }).success).toBe(false);
    expect(sourceInput(today).safeParse({ ...good, area: 'gossip' }).success).toBe(false);
  });
  it('cannot be switched on before the terms are checked; the date cannot be in the future', () => {
    const off = sourceInput(today).safeParse({ ...good, enabled: true });
    expect(off.success).toBe(false);
    expect(off.error?.issues[0]).toMatchObject({ path: ['enabled'], message: expect.stringContaining('terms') });
    expect(sourceInput(today).safeParse({ ...good, enabled: true, terms_checked_on: today }).success).toBe(true);
    expect(sourceInput(today).safeParse({ ...good, terms_checked_on: '2026-12-17' }).success).toBe(false);
  });
});

describe('topics', () => {
  it('cleans keywords: commas or new lines, trimmed, lower case, no repeats', () => {
    expect(parseKeywords('Green  Bond, green bond\n Social Bond ,,')).toEqual(['green bond', 'social bond']);
  });
  it('needs 1 to 30 keywords of 2 to 60 characters', () => {
    const base = { topic: 'Green bonds', area: 'funding', owner_id: '', notes: '' };
    expect(topicInput.parse({ ...base, keywords: 'Green bond, ESG' })).toEqual({ topic: 'Green bonds', keywords: ['green bond', 'esg'], area: 'funding', owner_id: null, notes: null });
    expect(topicInput.parse({ ...base, keywords: 'esg', owner_id: '00000000-0000-0000-0000-00000000000a' }).owner_id).toBe('00000000-0000-0000-0000-00000000000a');
    expect(topicInput.safeParse({ ...base, keywords: 'esg', owner_id: 'someone' }).success).toBe(false);
    expect(topicInput.safeParse({ ...base, keywords: ' , ' }).success).toBe(false);
    expect(topicInput.safeParse({ ...base, keywords: 'x' }).success).toBe(false);
    expect(topicInput.safeParse({ ...base, keywords: Array.from({ length: 31 }, (_, i) => `k${i}`).join(',') }).success).toBe(false);
  });
});

describe('messages', () => {
  it('explains what the database refused', () => {
    expect(watcherErrorMessage({ message: 'duplicate key value violates unique constraint "external_sources_one_url"' })).toContain('address is already listed');
    expect(watcherErrorMessage({ message: 'new row violates check constraint "external_sources_terms_first"' })).toContain('terms were checked');
    expect(watcherErrorMessage({ message: 'ECUBE_TOPIC_KEYWORD' })).toContain('2 to 60');
  });
  it('says what the clean-up did', () => {
    expect(cleanUpText({ items: 0, proposals: 0 })).toBe('Nothing to clean up.');
    expect(cleanUpText({ items: 2, proposals: 1 })).toBe('Archived 2 old items and 1 old suggestion.');
  });
});

describe('source health (Prompt 24b)', () => {
  const base: Health = {
    state: 'working',
    ran_at: '2026-12-16T01:50:00Z',
    last_success_at: '2026-12-16T01:50:00Z',
    last_error: null,
    items_last_run: 2,
    entries_seen: 10,
    newest_entry_at: '2026-12-15T13:50:00Z',
    robots_blocked: false,
    outcome: 'ok',
    late: false,
  };
  it('says how each source is doing in plain words', () => {
    expect(healthText(base, true)).toMatch(/^Worked .*: 10 in the feed, 2 new items kept\.$/);
    expect(healthText({ ...base, items_last_run: 1 }, true)).toMatch(/1 new item kept\.$/);
    expect(healthText(base, false)).toBe('Switched off.');
    expect(healthText(null, true)).toBe('Switched on; waiting for the first run.');
    expect(healthText({ ...base, state: 'failing', outcome: 'bad_feed', last_error: 'The feed is not readable XML (line 4).' }, true)).toMatch(
      /^Problem on .*: The feed is not readable XML \(line 4\)\.$/,
    );
    expect(healthText({ ...base, state: 'quiet', newest_entry_at: '2026-12-01T05:00:00Z' }, true)).toBe('Quiet: nothing new since 1 Dec 2026.');
    expect(healthText({ ...base, state: 'quiet', newest_entry_at: null }, true)).toBe('Quiet: the feed has given nothing since the first run.');
    expect(healthText({ ...base, state: 'failing', late: true }, true)).toMatch(/^No run since .*The daily run may have stopped/);
  });
  it('warns on the dashboard for failing and quiet sources only', () => {
    const warnings = watcherWarnings([
      { name: 'SEBI', enabled: true, health: base },
      { name: 'RBI notifications', enabled: true, health: { ...base, state: 'quiet', newest_entry_at: '2026-12-01T05:00:00Z' } },
      { name: 'RBI press releases', enabled: true, health: { ...base, state: 'failing', last_error: 'The site answered 503.' } },
      { name: 'Old', enabled: false, health: { ...base, state: 'off' } },
    ]);
    expect(warnings.map((w) => w.key)).toEqual(['RBI notifications', 'RBI press releases']);
    expect(warnings[0].text).toBe('RBI notifications: Quiet: nothing new since 1 Dec 2026.');
  });
});
