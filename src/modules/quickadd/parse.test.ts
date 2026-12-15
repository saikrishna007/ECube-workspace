import { describe, expect, it } from 'vitest';
import examples from '../../../docs/reference/scheduling_examples.md?raw';
import { weekdayOf } from '../../lib/format';
import { readSentence, type ReadContext } from './parse';

const ctx: ReadContext = {
  today: '2026-12-15',
  people: [
    { id: 'p-harsh', name: 'Harsh Sample' },
    { id: 'p-sree', name: 'Sree Sample' },
    { id: 'p-asha1', name: 'Asha Rao' },
    { id: 'p-asha2', name: 'Asha Menon' },
  ],
  companies: [
    'Sample Solar Co',
    'Test Agritech',
    'Mock Mobility',
    'Placeholder Foods',
    'Example Health',
    'Demo Water Ltd',
    'Dummy Textiles',
    'Fictional Cement',
  ].map((name, i) => ({ id: `c${i}`, name })),
};

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const none = (s: string) => (s === '—' ? null : s);
const list = (s: string) => (s === '—' ? [] : s.split(',').map((x) => x.trim()));

/** The table in docs/reference/scheduling_examples.md, row by row. */
const rows = examples
  .split('\n')
  .filter((l) => /^\| \d+ \|/.test(l))
  .map((l) => {
    const c = l.split('|').slice(1, -1).map((x) => x.trim());
    const dateCell = /^(\d{4}-\d{2}-\d{2}) \((\w{3})\)$/.exec(c[3]);
    return {
      n: Number(c[0]),
      sentence: c[1],
      type: c[2],
      date: dateCell ? dateCell[1] : null,
      weekday: dateCell ? dateCell[2] : null,
      start: none(c[4]),
      end: none(c[5]),
      people: list(c[6]),
      outside: list(c[7]),
      company: none(c[8]),
      warn: list(c[9]),
    };
  });

describe('scheduling examples', () => {
  it('has the 20 examples', () => {
    expect(rows).toHaveLength(20);
  });

  it.each(rows)('$sentence', (row) => {
    const r = readSentence(row.sentence, ctx);
    expect(r.type).toBe(row.type);
    expect(r.date).toBe(row.date);
    if (row.date) expect(WEEKDAY[weekdayOf(row.date)]).toBe(row.weekday);
    expect(r.start).toBe(row.start);
    expect(r.end).toBe(row.end);
    expect(r.people.map((p) => p.name)).toEqual(row.people);
    expect(r.outsideNames).toEqual(row.outside);
    expect(r.company?.name ?? null).toBe(row.company);
    expect(r.warnings.map((w) => w.kind).sort()).toEqual([...row.warn].sort());
  });
});

describe('reading rules', () => {
  const read = (s: string) => readSentence(s, ctx);
  const kinds = (s: string) => read(s).warnings.map((w) => w.kind);

  it('gives the other reading of a two-way date', () => {
    expect(read('Call 04/05').warnings).toContainEqual({ kind: 'dateOrder', chosen: '2027-05-04', other: '2027-04-05' });
    expect(kinds('Call 25/12')).not.toContain('dateOrder');
    expect(kinds('Call 05/05')).not.toContain('dateOrder');
  });
  it('offers the week after for "next Friday"', () => {
    expect(read('Call next Friday').warnings).toContainEqual({ kind: 'nextWeekday', chosen: '2026-12-18', other: '2026-12-25' });
    expect(read('Call next tue 4pm').date).toBe('2026-12-22');
  });
  it('points out a weekday named on that weekday', () => {
    expect(read('Call Tuesday 4pm').warnings).toContainEqual({ kind: 'sameWeekday', chosen: '2026-12-22', other: '2026-12-15' });
  });
  it('reads a time with no day as today', () => {
    const r = read('Call with Harsh at 5');
    expect([r.date, r.start]).toEqual(['2026-12-15', '17:00']);
    expect(r.warnings.map((w) => w.kind)).toEqual(['assumedToday', 'guessedPm']);
  });
  it('keeps a date written next to a time', () => {
    for (const q of ['Meeting with Sample Solar 04/05 11am', 'Meeting 04/05 11 am', 'meet 4/5 9 30 am']) {
      const r = read(q);
      expect(r.date, q).toBe('2027-05-04');
      expect(r.outsideNames, q).toEqual([]);
    }
    expect(read('meet 4/5 9 30 am').start).toBe('09:30');
    expect(read('Call 12 30 tomorrow').start).toBe('12:30');
  });
  it('finds names after each "with"', () => {
    expect(read('Call with Harsh at Sample Solar Friday 3pm about pricing, with Kiran').outsideNames).toEqual(['Kiran']);
    expect(read('Meeting with Ravi Kumar and Neha tomorrow').outsideNames).toEqual(['Ravi Kumar', 'Neha']);
  });
  it('reads spoken times', () => {
    expect(read('meeting tomorrow at 9 30 am').start).toBe('09:30');
    expect(read('call tomorrow 4 p.m.').start).toBe('16:00');
  });
  it('reads durations', () => {
    expect(read('call today 3pm for an hour').end).toBe('16:00');
    expect(read('call today 3pm for 1.5 hours').end).toBe('16:30');
    expect(read('call today 11pm for 2 hours').end).toBeNull();
  });
  it('lists several companies instead of guessing', () => {
    const r = readSentence('Call Solar', { ...ctx, companies: [...ctx.companies, { id: 'x', name: 'Bright Solar Pvt Ltd' }] });
    expect(r.company).toBeNull();
    expect(r.companyChoices.map((c) => c.name)).toEqual(['Sample Solar Co', 'Bright Solar Pvt Ltd']);
    expect(r.warnings.map((w) => w.kind)).toContain('severalCompanies');
  });
  it('does not take a generic word for a company', () => {
    expect(read('Call sample people tomorrow').company).toBeNull();
  });
  it('keeps a useful title and lists words it did not read', () => {
    const r = read('Review Placeholder Foods proposal 5th Jan 11am');
    expect(r.title).toBe('Review Placeholder Foods proposal');
    expect(r.notUnderstood).toEqual(['proposal']);
    expect(read('tomorrow 4pm').title).toBe('Meeting');
  });
  it('works for lower-case voice text', () => {
    const r = read('call with harsh thursday at four pm');
    expect(r.people.map((p) => p.name)).toEqual(['Harsh Sample']);
    expect(r.date).toBe('2026-12-17');
  });
  it('never throws on odd input', () => {
    for (const s of ['', '   ', '/// 99/99', 'with', 'next', 'for 0 minutes', 'a'.repeat(500)]) expect(() => read(s)).not.toThrow();
    expect(read('').warnings.map((w) => w.kind)).toEqual(['noDate']);
  });
});
