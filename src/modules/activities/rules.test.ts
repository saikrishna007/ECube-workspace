import { describe, expect, it } from 'vitest';
import { afterNoteInput, filterMeetings, groupWeek, logEntryInput, sortMeetings, splitNames, weekStart } from './rules';

const base = {
  type: 'meeting',
  date: '2026-12-14',
  start_time: '',
  end_time: '',
  title: ' Sample review ',
  note: '',
  people: [] as string[],
  others: '',
  module_tag: 'general',
  engagement_id: '',
};

describe('weekly log entry', () => {
  it('trims the title, empties become null, times kept for meetings', () => {
    const r = logEntryInput.parse({ ...base, start_time: '23:00', end_time: '23:45' });
    expect(r).toMatchObject({ title: 'Sample review', note: null, engagement_id: null, start_time: '23:00', end_time: '23:45' });
  });

  it('needs a title', () => {
    expect(logEntryInput.safeParse({ ...base, title: '  ' }).success).toBe(false);
  });

  it('refuses an end before the start, and an end with no start', () => {
    expect(logEntryInput.safeParse({ ...base, start_time: '11:00', end_time: '10:30' }).success).toBe(false);
    expect(logEntryInput.safeParse({ ...base, start_time: '11:00', end_time: '11:00' }).success).toBe(false);
    expect(logEntryInput.safeParse({ ...base, end_time: '11:00' }).success).toBe(false);
    expect(logEntryInput.safeParse({ ...base, start_time: '25:00' }).success).toBe(false);
  });

  it('drops times for types that are not meetings', () => {
    const r = logEntryInput.parse({ ...base, type: 'review', start_time: '10:00', end_time: '09:00' });
    expect(r.start_time).toBeNull();
    expect(r.end_time).toBeNull();
  });

  it('does not link investor entries to an engagement', () => {
    expect(logEntryInput.safeParse({ ...base, type: 'investor', engagement_id: 'e1' }).success).toBe(false);
    expect(logEntryInput.safeParse({ ...base, type: 'investor' }).success).toBe(true);
  });

  it('merges team members and outside names without repeats', () => {
    const r = logEntryInput.parse({ ...base, people: ['Mgmt Sample'], others: 'Sample Client, , Mgmt Sample' });
    expect(r.people).toEqual(['Mgmt Sample', 'Sample Client']);
    expect(splitNames(' a ,b,,')).toEqual(['a', 'b']);
  });
});

describe('notes after a meeting', () => {
  it('must not be empty', () => {
    expect(afterNoteInput.safeParse('   ').success).toBe(false);
    expect(afterNoteInput.parse(' Agreed dates ')).toBe('Agreed dates');
  });
});

describe('weeks', () => {
  it('starts on Monday, from the address or from today', () => {
    expect(weekStart(null, '2026-12-17')).toBe('2026-12-14');
    expect(weekStart('2026-12-20', '2026-12-17')).toBe('2026-12-14');
    expect(weekStart('2026-02-30', '2026-12-17')).toBe('2026-12-14');
    expect(weekStart('nonsense', '2026-12-17')).toBe('2026-12-14');
  });

  it('puts entries in Monday to Friday and keeps the weekend apart', () => {
    const e = (id: string, date: string, start_time: string | null = null) => ({ id, date, start_time, created_at: '2026-12-01T00:00:00Z' });
    const { days, weekend } = groupWeek(
      [e('late', '2026-12-14', '23:00'), e('early', '2026-12-14', '09:00'), e('untimed', '2026-12-14'), e('fri', '2026-12-18'), e('sat', '2026-12-19'), e('next', '2026-12-21')],
      '2026-12-14',
    );
    expect(days.map((d) => d.date)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18']);
    expect(days[0].entries.map((x) => x.id)).toEqual(['early', 'late', 'untimed']);
    expect(days[4].entries.map((x) => x.id)).toEqual(['fri']);
    expect(weekend.map((x) => x.id)).toEqual(['sat']);
  });
});

describe('meetings list', () => {
  const m = (id: string, date: string, is_past: boolean, needs_notes = false) => ({ id, date, start_time: null, created_at: '', is_past, needs_notes });
  const rows = [m('a', '2026-12-10', true, true), m('b', '2026-12-12', true), m('c', '2026-12-20', false), m('d', '2026-12-16', false)];
  it('filters upcoming, past and needing notes', () => {
    expect(filterMeetings(rows, 'upcoming').map((r) => r.id)).toEqual(['c', 'd']);
    expect(filterMeetings(rows, 'past').map((r) => r.id)).toEqual(['a', 'b']);
    expect(filterMeetings(rows, 'needs_notes').map((r) => r.id)).toEqual(['a']);
    expect(filterMeetings(rows, 'all')).toHaveLength(4);
  });
  it('sorts upcoming soonest first and past latest first', () => {
    expect(sortMeetings(filterMeetings(rows, 'upcoming'), 'upcoming').map((r) => r.id)).toEqual(['d', 'c']);
    expect(sortMeetings(filterMeetings(rows, 'past'), 'past').map((r) => r.id)).toEqual(['b', 'a']);
  });
});
