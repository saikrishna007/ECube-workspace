import { z } from 'zod';
import { copy } from '../../copy/en';
import { todayKey, toDateKey } from '../../lib/format';

/**
 * Rules for companies and contacts that do not need the database.
 * The database enforces the same rules; these give quick, plain feedback.
 */

/** Trims and collapses runs of spaces, as the database requires. */
export function tidyName(name: string): string {
  return name.replace(/\s+/g, ' ').trim();
}

/** Same as the database's company_name_key: lower case, no spaces. Two names with the same key are the same company. */
export function nameKey(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

const optionalText = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().max(max, copy.validation.tooLong(max)))
    .transform((s) => (s === '' ? null : s));

export const companyInput = z.object({
  name: z
    .string()
    .transform(tidyName)
    .pipe(z.string().min(1, copy.validation.companyName).max(200, copy.validation.tooLongNamed('name', 200))),
  sector: optionalText(100),
  notes: optionalText(5000),
  owner_id: z.guid(copy.validation.owner).nullable(),
});
export type CompanyInput = z.infer<typeof companyInput>;

export const contactInput = z.object({
  name: z
    .string()
    .transform(tidyName)
    .pipe(z.string().min(1, copy.validation.contactName).max(200, copy.validation.tooLongNamed('name', 200))),
  role: optionalText(200),
  email: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.union([z.literal(''), z.string().regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, copy.validation.email)]))
    .transform((s) => (s === '' ? null : s)),
  phone: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.union([z.literal(''), z.string().regex(/^[0-9+()\- ]{6,25}$/, 'Use digits, spaces, + ( ) and - only.')]))
    .transform((s) => (s === '' ? null : s)),
  /** A date key (YYYY-MM-DD) or empty. */
  last_contacted: z
    .string()
    .refine((s) => s === '' || s <= todayKey(), copy.validation.futureContact),
});
export type ContactInput = z.infer<typeof contactInput>;

/** Turns a date key into a timestamp at noon India time, so it shows as the same day everywhere. */
export function dateKeyToTimestamp(key: string): string | null {
  return key ? `${key}T12:00:00+05:30` : null;
}

/** The date key of a stored timestamp, in India time. */
export function timestampToDateKey(ts: string | null): string {
  return ts ? toDateKey(new Date(ts)) : '';
}

/** First field error from a zod result, keyed by field. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

// ---------- Lists ----------

export interface CompanyFilter {
  q: string;
  sector: string;
  owner: string;
}

/** Search ignores case and spacing; sector and owner must match exactly. */
export function filterCompanies<T extends { name: string; sector: string | null; owner_id: string | null }>(
  rows: T[],
  f: CompanyFilter,
): T[] {
  const q = nameKey(f.q);
  return rows.filter(
    (r) =>
      (!q || nameKey(r.name).includes(q) || nameKey(r.sector ?? '').includes(q)) &&
      (!f.sector || r.sector === f.sector) &&
      (!f.owner || (f.owner === 'none' ? r.owner_id === null : r.owner_id === f.owner)),
  );
}

/** Sorted, distinct, non-empty sectors for the filter. */
export function sectorsOf(rows: { sector: string | null }[]): string[] {
  return [...new Set(rows.map((r) => r.sector).filter((s): s is string => Boolean(s)))].sort((a, b) =>
    a.localeCompare(b, 'en-IN'),
  );
}

/** The date before which a contact counts as not touched: today minus the months setting. */
export function reviewCutoff(months: number, today: string = todayKey()): string {
  const [y, m, d] = today.split('-').map(Number);
  const total = y * 12 + (m - 1) - months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  // Clamp the day, e.g. 31 Aug minus six months is 28 or 29 Feb.
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(d, lastDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** A contact needs review if it was never contacted or last contacted before the cutoff. */
export function needsReview(lastContactedAt: string | null, cutoff: string): boolean {
  if (!lastContactedAt) return true;
  return timestampToDateKey(lastContactedAt) < cutoff;
}
