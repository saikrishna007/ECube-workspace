import * as chrono from 'chrono-node';
import { addDays, weekdayOf } from '../../lib/format';
import type { LogType } from '../activities/rules';

/**
 * Reads a scheduling sentence such as "Call with Harsh Thursday 4pm" by rules
 * only: chrono-node for the date and time (Indian day/month order, India
 * time, today as the starting point), the user list for people, the
 * companies list for the company, and a few words for the kind of entry.
 *
 * Nothing here saves anything. Every guess the rules make is returned as a
 * warning, so the confirm screen can show it next to the weekday.
 * Pure, no React.
 */

export interface Person {
  id: string;
  name: string;
}
export interface Company {
  id: string;
  name: string;
}

export interface ReadContext {
  /** Today in India, 'YYYY-MM-DD'. */
  today: string;
  people: Person[];
  companies: Company[];
}

export type Warning =
  /** 04/05: read day first; the other order is another real date. */
  | { kind: 'dateOrder'; chosen: string; other: string }
  /** "next Friday": read as the coming one; it might mean the week after. */
  | { kind: 'nextWeekday'; chosen: string; other: string }
  /** "Tuesday" said on a Tuesday: read as next week; it might mean today. */
  | { kind: 'sameWeekday'; chosen: string; other: string }
  /** "at 3" with no am or pm: read as afternoon. */
  | { kind: 'guessedPm'; time: string }
  /** "at 11" with no am or pm: read as morning. */
  | { kind: 'guessedAm'; time: string }
  /** "morning", "evening": no exact time, so none is set. */
  | { kind: 'vagueTime'; word: string }
  /** A time but no day: read as today. */
  | { kind: 'assumedToday' }
  /** The date is before today. */
  | { kind: 'past'; date: string }
  /** No date found at all: one must be chosen. */
  | { kind: 'noDate' }
  /** A first name more than one user has. */
  | { kind: 'samePerson'; word: string; names: string[] }
  /** A name that is not on the user list: kept as written. */
  | { kind: 'outsideName'; name: string }
  /** More than one company fits. */
  | { kind: 'severalCompanies'; names: string[] }
  /** No word for the kind of entry: read as a meeting. */
  | { kind: 'noType' };

export interface ReadResult {
  type: LogType;
  title: string;
  date: string | null;
  start: string | null;
  end: string | null;
  /** Users matched by name. */
  people: Person[];
  /** Names after "with" that are not users, as written. */
  outsideNames: string[];
  company: Company | null;
  /** When more than one company fits, every candidate. */
  companyChoices: Company[];
  warnings: Warning[];
  /** Words kept in the title that were not read as anything. */
  notUnderstood: string[];
  /** The exact words read as the date and time. */
  dateText: string | null;
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_SHORT: Record<string, number> = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };

/** Words for the kind of entry, checked in this order (longer phrases first). */
const TYPE_WORDS: [RegExp, LogType][] = [
  [/\b(bd call|bd meeting|pitch|sales call)\b/i, 'bd_call'],
  [/\binvestors?\b/i, 'investor'],
  [/\breview\b/i, 'review'],
  [/\b(planning|plan)\b/i, 'planning'],
  [/\b(internal|team meeting|stand ?up)\b/i, 'internal'],
  [/\b(call|phone|ring|calls)\b/i, 'call'],
  [/\b(meeting|meet|catch ?up|catch-up|visit|coffee|lunch meeting|session)\b/i, 'meeting'],
];

const VAGUE = ['early morning', 'morning', 'afternoon', 'evening', 'night', 'lunchtime', 'tonight', 'noonish'];

/** Words that carry no meaning of their own here. */
const FILLER = new Set([
  'with', 'and', 'the', 'a', 'an', 'at', 'on', 'to', 'for', 'from', 'about', 're', 'regarding', 'of', 'in', 'my', 'our', 'by',
  'please', 'set', 'up', 'schedule', 'book', 'add', 'fix', 'arrange', 'have', 'a', 'quick', 'call', 'meeting', 'meet', 'review',
  'phone', 'ring', 'catch', 'catchup', 'visit', 'bd', 'pitch', 'investor', 'investors', 'planning', 'plan', 'internal', 'team',
  'session', 'coffee', 'next', 'sales', 'standup', 'stand',
]);

/** Parts of company names too common to identify a company. */
const GENERIC_COMPANY = new Set([
  'sample', 'test', 'mock', 'demo', 'dummy', 'example', 'fictional', 'placeholder', 'ltd', 'limited', 'co', 'pvt', 'private', 'inc',
  'llp', 'the', 'and', 'company', 'india', 'group', 'of', 'services', 'solutions', 'foundation', 'trust', 'technologies', 'tech',
]);

const pad = (n: number) => String(n).padStart(2, '0');
const key = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const hasWord = (text: string, w: string) => new RegExp(`(^|[^a-z0-9])${escapeRe(w.toLowerCase())}($|[^a-z0-9])`).test(text.toLowerCase());

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Tidies spoken and typed forms chrono reads poorly. */
function prepare(input: string): string {
  return input
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\bday after tomorrow\b/gi, 'in 2 days')
    .replace(/(?<![\d/.:-])\b(\d{1,2}) (\d{2})(?:\s*(am|pm|a\.m\.|p\.m\.))?\b(?!\s*[/.:-]?\d)/gi, (_m, h, mi, ap) => `${h}:${mi}${ap ? ` ${ap}` : ''}`)
    .replace(/\b(\d{1,2})\.(\d{2})\b(?!\.)/g, '$1:$2')
    .replace(/\ba\.m\.?/gi, 'am')
    .replace(/\bp\.m\.?/gi, 'pm');
}

/** "for 30 minutes", "for an hour", "for 1.5 hours" → minutes. */
function readDuration(text: string): { minutes: number; match: string } | null {
  const m = /\bfor (an?|half an|\d+(?:\.\d+)?) ?(hours?|hrs?|h|minutes?|mins?)\b/i.exec(text);
  if (!m) return null;
  const amount = m[1].toLowerCase() === 'half an' ? 0.5 : /^an?$/i.test(m[1]) ? 1 : Number(m[1]);
  const minutes = /^h/i.test(m[2]) ? Math.round(amount * 60) : Math.round(amount);
  if (!(minutes > 0 && minutes <= 12 * 60)) return null;
  return { minutes, match: m[0] };
}

function plusMinutes(time: string, minutes: number): string | null {
  const [h, m] = time.split(':').map(Number);
  const total = h * 60 + m + minutes;
  if (total >= 24 * 60) return null;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

interface DateRead {
  date: string | null;
  start: string | null;
  end: string | null;
  text: string | null;
  warnings: Warning[];
  removed: string[];
}

function readDate(sentence: string, today: string): DateRead {
  const warnings: Warning[] = [];
  const removed: string[] = [];
  let text = sentence;

  const duration = readDuration(text);
  if (duration) {
    removed.push(duration.match);
    text = text.replace(duration.match, ' ');
  }

  // "next Friday": the coming Friday, with a warning (decided with the user).
  let nextDay: number | null = null;
  const nextMatch = /\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday|sun|mon|tues?|wed|thu(?:rs?)?|fri|sat)\b/i.exec(text);
  if (nextMatch) {
    const w = nextMatch[1].toLowerCase();
    nextDay = WEEKDAYS.indexOf(w) >= 0 ? WEEKDAYS.indexOf(w) : WEEKDAY_SHORT[w];
    text = text.replace(nextMatch[0], nextMatch[1]);
    removed.push('next');
  }

  const instant = new Date(`${today}T12:00:00+05:30`);
  const results = chrono.en.GB.parse(text, { instant, timezone: 330 }, { forwardDate: true });
  const r = results[0];
  if (!r) {
    warnings.push({ kind: 'noDate' });
    return { date: null, start: null, end: null, text: null, warnings, removed };
  }
  removed.push(r.text);
  const s = r.start;
  let date: string | null = key(s.get('year') ?? 0, s.get('month') ?? 0, s.get('day') ?? 0);

  const dayKnown = s.isCertain('day') || s.isCertain('weekday');
  if (!dayKnown && !nextDay) {
    date = today;
    if (s.isCertain('hour')) warnings.push({ kind: 'assumedToday' });
  }

  // A weekday named after "next": the first one after today.
  if (nextDay !== null) {
    const ahead = ((nextDay - weekdayOf(today) + 7) % 7) || 7;
    date = addDays(today, ahead);
    warnings.push({ kind: 'nextWeekday', chosen: date, other: addDays(date, 7) });
  } else if (s.isCertain('weekday') && !s.isCertain('day') && date && weekdayOf(date) === weekdayOf(today) && date !== today) {
    warnings.push({ kind: 'sameWeekday', chosen: date, other: today });
  }

  // 04/05: two numbers that both could be the day.
  const numeric = /\b(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?\b/.exec(r.text);
  if (numeric && date) {
    const a = Number(numeric[1]);
    const b = Number(numeric[2]);
    const year = Number(date.slice(0, 4));
    if (a !== b && a <= 12 && b <= 12 && validDate(year, a, b)) {
      let other = key(year, a, b);
      // The other reading, also looked at going forward when no year was given.
      if (!numeric[3] && other < today) other = key(year + 1, a, b);
      warnings.push({ kind: 'dateOrder', chosen: date, other });
    }
  }

  let start: string | null = null;
  let end: string | null = null;
  const lower = r.text.toLowerCase();
  if (s.isCertain('hour')) {
    let h = s.get('hour') ?? 0;
    const mi = s.get('minute') ?? 0;
    const meridiemSaid = s.isCertain('meridiem') || /\b(noon|midnight)\b/.test(lower);
    if (!meridiemSaid && h >= 1 && h <= 7) {
      h += 12;
      start = `${pad(h)}:${pad(mi)}`;
      warnings.push({ kind: 'guessedPm', time: start });
    } else {
      start = `${pad(h)}:${pad(mi)}`;
      if (!meridiemSaid && h >= 8 && h <= 11) warnings.push({ kind: 'guessedAm', time: start });
    }
    if (r.end && r.end.isCertain('hour')) {
      let eh = r.end.get('hour') ?? 0;
      const emi = r.end.get('minute') ?? 0;
      if (!r.end.isCertain('meridiem') && eh >= 1 && eh <= 7) eh += 12;
      const candidate = `${pad(eh)}:${pad(emi)}`;
      if (candidate > start) end = candidate;
    }
  } else {
    const vague = VAGUE.find((v) => hasWord(sentence, v));
    if (vague) warnings.push({ kind: 'vagueTime', word: vague });
  }
  if (start && !end && duration) end = plusMinutes(start, duration.minutes);

  if (date && date < today) warnings.push({ kind: 'past', date });
  return { date, start, end, text: r.text, warnings, removed };
}

function readPeople(sentence: string, people: Person[]): { found: Person[]; warnings: Warning[]; usedWords: string[] } {
  const found: Person[] = [];
  const warnings: Warning[] = [];
  const usedWords: string[] = [];
  const taken = new Set<string>();
  // Full names first.
  for (const p of people) {
    if (hasWord(sentence, p.name)) {
      found.push(p);
      taken.add(p.id);
      usedWords.push(...words(p.name));
    }
  }
  // Then first names that only one user has.
  const byFirst = new Map<string, Person[]>();
  for (const p of people) {
    const first = words(p.name)[0];
    if (first) byFirst.set(first, [...(byFirst.get(first) ?? []), p]);
  }
  for (const [first, list] of byFirst) {
    if (!hasWord(sentence, first) || usedWords.includes(first)) continue;
    if (list.length === 1) {
      if (!taken.has(list[0].id)) {
        found.push(list[0]);
        taken.add(list[0].id);
      }
    } else {
      warnings.push({ kind: 'samePerson', word: first, names: list.map((p) => p.name) });
    }
    usedWords.push(first);
  }
  return { found, warnings, usedWords };
}

function readCompany(sentence: string, companies: Company[]): { company: Company | null; choices: Company[]; usedWords: string[] } {
  const full = companies.filter((c) => hasWord(sentence, c.name));
  const byToken = full.length
    ? full
    : companies.filter((c) => words(c.name).some((w) => w.length >= 3 && !GENERIC_COMPANY.has(w) && hasWord(sentence, w)));
  const usedWords = byToken.flatMap((c) => words(c.name));
  if (byToken.length === 1) return { company: byToken[0], choices: [], usedWords };
  return { company: null, choices: byToken, usedWords };
}

/** Names after "with": "with Himani and Ravi from Sample Solar". */
function namesAfterWith(text: string, skip: Set<string>): string[] {
  const stop = /\b(at|on|from|of|about|regarding|re|for|to|in|by|with|tomorrow|today|tonight|yesterday|next|this|morning|afternoon|evening)\b/i;
  const parts = text.split(/\bwith\s+/i).slice(1).map((after) => after.split(stop)[0].split(/[.;]/)[0]);
  return parts
    .join(',')
    .split(/\s*(?:,|\band\b|&)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s && !/\d/.test(s) && words(s).length > 0 && words(s).length <= 3)
    .filter((s) => !words(s).every((w) => skip.has(w)))
    .map((s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase()));
}

function tidyTitle(text: string): string {
  let t = text.replace(/\s+/g, ' ').trim();
  for (let i = 0; i < 3; i++) t = t.replace(/^(on|at|for|from|by|to|in)\s+/i, '').replace(/\s+(on|at|for|from|by|to|in|with|and)$/i, '').trim();
  t = t.replace(/^[,.;:\-\s]+|[,.;:\-\s]+$/g, '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

const TYPE_TITLES: Record<LogType, string> = {
  meeting: 'Meeting',
  call: 'Call',
  bd_call: 'BD call',
  investor: 'Investor call',
  review: 'Review',
  planning: 'Planning',
  internal: 'Internal meeting',
  email: 'Email',
  note: 'Note',
};

/**
 * Turns date words a model copied from a note ("yesterday", "next Friday",
 * "on 4/5") into a date, the same way Quick add does. The model never works
 * out dates itself. 'back' is for things that happened (a call "on Monday"
 * is the Monday just gone); 'forward' is for what comes next.
 */
export function readDateWords(text: string, today: string, direction: 'forward' | 'back' = 'forward'): { date: string | null; warnings: Warning[] } {
  const words = prepare(text);
  if (!words) return { date: null, warnings: [{ kind: 'noDate' }] };
  const d = readDate(words, today);
  let date = d.date;
  let warnings = d.warnings;
  if (direction === 'back') {
    const weekdayOnly = /\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i.test(words) && !/\d/.test(words) && !/\bnext\b/i.test(words);
    if (date && date > today && weekdayOnly) date = addDays(date, -7);
    // "on 10 Dec" for something that happened: this year's, not next year's.
    const yearGiven = /\b(19|20)\d{2}\b/.test(words) || /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/.test(words);
    if (date && !yearGiven && date > addDays(today, 60)) date = `${Number(date.slice(0, 4)) - 1}${date.slice(4)}`;
    warnings = warnings.filter((w) => w.kind !== 'past' && w.kind !== 'sameWeekday');
  }
  return { date, warnings };
}

/** Reads one sentence. Never throws; an empty sentence gives an empty result. */
export function readSentence(input: string, ctx: ReadContext): ReadResult {
  const sentence = prepare(input);
  const warnings: Warning[] = [];

  const typeHit = TYPE_WORDS.find(([re]) => re.test(sentence));
  const type: LogType = typeHit ? typeHit[1] : 'meeting';
  if (!typeHit && sentence) warnings.push({ kind: 'noType' });

  const d = readDate(sentence, ctx.today);
  let rest = sentence;
  for (const piece of d.removed) rest = rest.replace(piece, ' ');
  rest = rest.replace(/\s+/g, ' ').trim();

  const who = readPeople(rest, ctx.people);
  const firm = readCompany(rest, ctx.companies);
  const known = new Set([...who.usedWords, ...firm.usedWords, ...FILLER]);
  const outsideNames = namesAfterWith(rest, known).filter(
    (n) => !ctx.people.some((p) => p.name.toLowerCase() === n.toLowerCase()) && !firm.usedWords.includes(n.toLowerCase()),
  );
  if (firm.choices.length > 1) warnings.push({ kind: 'severalCompanies', names: firm.choices.map((c) => c.name) });
  for (const name of outsideNames) warnings.push({ kind: 'outsideName', name });

  const outsideWords = new Set(outsideNames.flatMap(words));
  const notUnderstood = [...new Set(words(rest).filter((w) => !known.has(w) && !outsideWords.has(w) && !/^\d+$/.test(w)))];
  const title = tidyTitle(rest) || TYPE_TITLES[type];

  return {
    type,
    title: title.slice(0, 200),
    date: d.date,
    start: d.start,
    end: d.end,
    people: who.found,
    outsideNames,
    company: firm.company,
    companyChoices: firm.choices.length > 1 ? firm.choices : [],
    warnings: [...warnings.filter((w) => w.kind === 'noType'), ...d.warnings, ...who.warnings, ...warnings.filter((w) => w.kind !== 'noType')],
    notUnderstood,
    dateText: d.text,
  };
}
