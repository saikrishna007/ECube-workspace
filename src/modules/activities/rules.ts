import { z } from 'zod';
import { addDays, mondayOf, weekdayOf } from '../../lib/format';
import { copy } from '../../copy/en';

/** Rules for weekly log entries and meetings. Pure, no React. */

export const LOG_TYPES = ['meeting', 'call', 'bd_call', 'investor', 'review', 'planning', 'internal', 'email', 'note'] as const;
export type LogType = (typeof LOG_TYPES)[number];
/** Types that are meetings: they can have times and notes written afterwards. */
export const MEETING_TYPES = ['meeting', 'call', 'bd_call'] as const;
export const AREAS = ['general', 'cb', 'sem', 'financials', 'investors', 'compliance', 'candidates', 'ei'] as const;
export type Area = (typeof AREAS)[number];

const e = copy.weekly.errors;

export function isMeetingType(type: string): boolean {
  return (MEETING_TYPES as readonly string[]).includes(type);
}

/** 'HH:MM' from a time box; empty means no time. */
export const optionalTime = z
  .string()
  .transform((s) => s.trim())
  .refine((s) => s === '' || /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(s), e.timeFormat)
  .transform((s) => (s === '' ? null : s.slice(0, 5)));

const trimmedOptional = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().max(max, `Keep this under ${max} characters.`))
    .transform((s) => (s === '' ? null : s));

/** Checks the start and end of a meeting. Times are dropped for other types. */
export function checkTimes(
  value: { type: string; start_time: string | null; end_time: string | null },
  ctx: z.RefinementCtx,
): void {
  if (!isMeetingType(value.type)) return;
  if (value.end_time && !value.start_time) ctx.addIssue({ code: 'custom', path: ['start_time'], message: e.endNeedsStart });
  if (value.end_time && value.start_time && value.end_time <= value.start_time) {
    ctx.addIssue({ code: 'custom', path: ['end_time'], message: e.endBeforeStart });
  }
}

/** Splits "A, B ,, C" into names. */
export function splitNames(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const logEntryInput = z
  .object({
    type: z.enum(LOG_TYPES),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.'),
    start_time: optionalTime,
    end_time: optionalTime,
    title: z.string().transform((s) => s.trim()).pipe(z.string().min(1, e.title).max(200, 'Keep the title under 200 characters.')),
    note: trimmedOptional(5000),
    people: z.array(z.string()).max(20),
    others: z.string(),
    module_tag: z.enum(AREAS),
    engagement_id: z.string().transform((s) => (s === '' ? null : s)),
  })
  .superRefine((v, ctx) => {
    checkTimes(v, ctx);
    if (v.type === 'investor' && v.engagement_id) ctx.addIssue({ code: 'custom', path: ['engagement_id'], message: e.investorLink });
  })
  .transform(({ others, people, ...v }) => {
    const meeting = isMeetingType(v.type);
    const all = [...people, ...splitNames(others)];
    return {
      ...v,
      start_time: meeting ? v.start_time : null,
      end_time: meeting ? v.end_time : null,
      people: [...new Set(all)].slice(0, 30),
    };
  });
export type LogEntryInput = z.output<typeof logEntryInput>;

export const afterNoteInput = z
  .string()
  .transform((s) => s.trim())
  .pipe(z.string().min(1, copy.meetings.notes.required).max(5000, 'Keep this under 5000 characters.'));

// ---------- Weeks ----------

/** The Monday of the week given in the address, or of this week. */
export function weekStart(param: string | null, today: string): string {
  if (param && /^\d{4}-\d{2}-\d{2}$/.test(param)) {
    try {
      return mondayOf(param);
    } catch {
      /* not a real date: fall back to this week */
    }
  }
  return mondayOf(today);
}

export interface DayEntries<T> {
  date: string;
  entries: T[];
}

/** Earlier times first; entries with no time after the timed ones. */
export function byTime<T extends { start_time: string | null; created_at: string }>(a: T, b: T): number {
  if (a.start_time && b.start_time && a.start_time !== b.start_time) return a.start_time < b.start_time ? -1 : 1;
  if (a.start_time && !b.start_time) return -1;
  if (!a.start_time && b.start_time) return 1;
  return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
}

/**
 * Monday to Friday columns, plus the weekend's entries kept apart so nothing
 * logged on a Saturday or Sunday is lost.
 */
export function groupWeek<T extends { date: string; start_time: string | null; created_at: string }>(
  entries: T[],
  monday: string,
): { days: DayEntries<T>[]; weekend: T[] } {
  const days = [0, 1, 2, 3, 4].map((i) => ({ date: addDays(monday, i), entries: [] as T[] }));
  const weekend: T[] = [];
  for (const entry of entries) {
    const day = days.find((d) => d.date === entry.date);
    if (day) day.entries.push(entry);
    else if (entry.date >= monday && entry.date <= addDays(monday, 6) && [0, 6].includes(weekdayOf(entry.date))) weekend.push(entry);
  }
  for (const d of days) d.entries.sort(byTime);
  weekend.sort((a, b) => (a.date === b.date ? byTime(a, b) : a.date < b.date ? -1 : 1));
  return { days, weekend };
}

// ---------- Meetings ----------

export type MeetingView = 'upcoming' | 'past' | 'needs_notes' | 'all';

export function filterMeetings<T extends { is_past: boolean; needs_notes: boolean }>(rows: T[], view: MeetingView): T[] {
  switch (view) {
    case 'upcoming':
      return rows.filter((r) => !r.is_past);
    case 'past':
      return rows.filter((r) => r.is_past);
    case 'needs_notes':
      return rows.filter((r) => r.needs_notes);
    case 'all':
      return rows;
  }
}

/** Upcoming meetings soonest first; past ones latest first. */
export function sortMeetings<T extends { date: string; start_time: string | null; created_at: string }>(rows: T[], view: MeetingView): T[] {
  const asc = [...rows].sort((a, b) => (a.date === b.date ? byTime(a, b) : a.date < b.date ? -1 : 1));
  return view === 'upcoming' ? asc : asc.reverse();
}
