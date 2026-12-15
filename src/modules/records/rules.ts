import { copy } from '../../copy/en';
import { parseDateKey, toDateKey } from '../../lib/format';
import type { FieldDef } from './types';

/** Pure helpers for the management record modules. No React. */

const r = copy.records;
export type FormValues = Record<string, string>;

/** Midday India time on the chosen day, so the day never shifts in another time zone. */
export function dateKeyToTimestamp(key: string): string | null {
  return key ? `${key}T12:00:00+05:30` : null;
}

export function timestampToDateKey(ts: string | null | undefined): string {
  return ts ? toDateKey(new Date(ts)) : '';
}

function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    const { year, month, day } = parseDateKey(value);
    const d = new Date(Date.UTC(year, month - 1, day));
    return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
  } catch {
    return false;
  }
}

/** Form values for a new record (row null) or an existing one. */
export function initialValues(fields: FieldDef[], row: Record<string, unknown> | null, userId: string): FormValues {
  const out: FormValues = {};
  for (const f of fields) {
    const v = row?.[f.key];
    if (!row) {
      out[f.key] = f.kind === 'select' ? (f.options[0]?.value ?? '') : f.kind === 'owner' ? userId : '';
    } else if (f.kind === 'date' && f.stored === 'timestamp') {
      out[f.key] = timestampToDateKey(typeof v === 'string' ? v : null);
    } else {
      out[f.key] = v === null || v === undefined ? '' : String(v);
    }
  }
  return out;
}

/**
 * Checks the form and turns it into a row for the database. Empty text
 * becomes null. Each problem is reported against its field in plain words.
 */
export function buildInput(
  fields: FieldDef[],
  values: FormValues,
  today: string,
): { data: Record<string, string | null>; errors: Record<string, string> } {
  const data: Record<string, string | null> = {};
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const raw = (values[f.key] ?? '').trim();
    switch (f.kind) {
      case 'text':
      case 'textarea': {
        const text = f.kind === 'text' ? raw.replace(/\s+/g, ' ') : raw;
        if (f.required && text === '') errors[f.key] = r.errors.required(f.label);
        else if (text.length > f.max) errors[f.key] = copy.validation.tooLong(f.max);
        data[f.key] = text === '' ? null : text;
        break;
      }
      case 'url':
        if (raw !== '' && (!/^https?:\/\/\S+$/.test(raw) || raw.length > f.max)) errors[f.key] = r.errors.url;
        data[f.key] = raw === '' ? null : raw;
        break;
      case 'select':
        if (!f.options.some((o) => o.value === raw)) errors[f.key] = r.errors.required(f.label);
        data[f.key] = raw;
        break;
      case 'date':
        if (raw !== '' && !isDateKey(raw)) errors[f.key] = r.errors.date;
        else if (raw !== '' && f.notFuture && raw > today) errors[f.key] = copy.validation.futureContact;
        data[f.key] = raw === '' ? null : f.stored === 'timestamp' ? dateKeyToTimestamp(raw) : raw;
        break;
      case 'owner':
        data[f.key] = raw === '' ? null : raw;
        break;
    }
  }
  return { data, errors };
}

/** Distinct, sorted non-empty values, for filter and lane lists. */
export function distinctValues(values: (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => Boolean(v && v.trim())))].sort((a, b) => a.localeCompare(b, 'en-IN'));
}

/** True when the row's text contains every word of the search, ignoring case. */
export function matchesSearch(text: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = text.toLowerCase();
  return words.every((w) => hay.includes(w));
}

// ---------- Compliance due dates ----------

export type DueState = 'overdue' | 'due_soon' | 'later' | 'no_date' | 'filed';

/** Short words for how far a due date is, after "Overdue ·" or "Due soon ·": "3 days", "today", "tomorrow". */
export function dueText(daysLeft: number | null): string | null {
  if (daysLeft === null) return null;
  const d = copy.compliance.dueText;
  if (daysLeft < 0) return d.overdue(-daysLeft);
  if (daysLeft === 0) return d.today;
  return d.soon(daysLeft);
}

/** Sort key that puts overdue first, then due soon, then later, no date and filed last. */
export function dueRank(state: DueState): number {
  return { overdue: 0, due_soon: 1, later: 2, no_date: 3, filed: 4 }[state];
}
