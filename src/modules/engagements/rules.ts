import { z } from 'zod';
import { addDays, mondayOf, todayKey } from '../../lib/format';
import { copy } from '../../copy/en';
import { checkTimes, isMeetingType, optionalTime } from '../activities/rules';

/** Rules for engagements that do not need the database. The database enforces the same ones. */

export type Track = 'cb' | 'sem';
export const CB_TYPES = ['bespoke', 'e_learning', 'training', 'partnership'] as const;
export const PAYMENT_STATUSES = ['pending', 'part_paid', 'paid'] as const;
export const INSTRUMENTS = ['debt', 'equity', 'debt_equity'] as const;
export const ACTIVITY_TYPES = ['call', 'meeting', 'bd_call', 'email', 'note', 'review', 'planning', 'internal'] as const;
export type Freshness = 'fresh' | 'ageing' | 'stale' | 'closed';

const e = copy.engagements.errors;

const optionalText = (max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().max(max, copy.validation.tooLong(max)))
    .transform((s) => (s === '' ? null : s));

const optionalDate = z
  .string()
  .refine((s) => s === '' || /^\d{4}-\d{2}-\d{2}$/.test(s), copy.validation.date)
  .transform((s) => (s === '' ? null : s));

/** Amount typed as text; empty means not known. */
const optionalAmount = z
  .string()
  .transform((s) => s.replace(/,/g, '').trim())
  .refine((s) => s === '' || (/^\d+(\.\d{1,2})?$/.test(s) && Number(s) >= 0), e.amount)
  .transform((s) => (s === '' ? null : Number(s)));

export const linkInput = z.object({
  label: z.string().transform((s) => s.trim()),
  url: z.string().transform((s) => s.trim()),
});
export type Link = { label: string; url: string };

/** Keeps filled links, refuses half-filled ones or ones not starting with https://. */
export const linksInput = z
  .array(linkInput)
  .transform((list) => list.filter((l) => l.label !== '' || l.url !== ''))
  .refine((list) => list.every((l) => l.label !== '' && /^https:\/\/[^\s]+\.[^\s]+$/.test(l.url) && l.label.length <= 100), e.link)
  .refine((list) => list.length <= 20, 'Up to 20 links.');

export const engagementInput = z
  .object({
    track: z.enum(['cb', 'sem']),
    company_id: z.string().min(1, e.company),
    name: optionalText(120),
    type: z.string(),
    stage_id: z.string().min(1, e.stage),
    owner_id: z.string().min(1, e.owner),
    amount: optionalAmount,
    currency: z.enum(['INR', 'USD']),
    summary: optionalText(2000),
    next_action: z
      .string()
      .transform((s) => s.trim())
      .pipe(z.string().min(1, e.nextAction).max(300, copy.validation.tooLongNamed('next step', 300))),
    next_action_date: optionalDate,
    delivery_date: optionalDate,
    payment_status: z.string(),
    country: optionalText(80),
    instrument: z.string(),
    size: optionalAmount,
    size_currency: z.enum(['INR', 'USD']),
    exchange: optionalText(120),
    links: linksInput,
  })
  .transform((v) => {
    const cb = v.track === 'cb';
    return {
      track: v.track,
      company_id: v.company_id,
      name: v.name,
      stage_id: v.stage_id,
      owner_id: v.owner_id,
      amount: v.amount,
      currency: v.amount === null ? null : v.currency,
      summary: v.summary,
      next_action: v.next_action,
      next_action_date: v.next_action_date,
      links: v.links,
      // Fields that belong to the other track are always cleared.
      type: cb && v.type ? v.type : null,
      delivery_date: cb ? v.delivery_date : null,
      payment_status: cb && v.payment_status ? v.payment_status : null,
      country: cb ? null : v.country,
      instrument: !cb && v.instrument ? v.instrument : null,
      size: cb ? null : v.size,
      size_currency: cb || v.size === null ? null : v.size_currency,
      exchange: cb ? null : v.exchange,
    };
  });
export type EngagementInput = z.output<typeof engagementInput>;

export const activityInput = z
  .object({
  type: z.enum(ACTIVITY_TYPES),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, copy.validation.date),
  start_time: optionalTime,
  end_time: optionalTime,
  title: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1, copy.engagements.activity.titleRequired).max(200, copy.validation.tooLongNamed('title', 200))),
  note: optionalText(5000),
  people: z.array(z.string()).max(30),
})
  .superRefine(checkTimes)
  .transform((v) => (isMeetingType(v.type) ? v : { ...v, start_time: null, end_time: null }));
export type ActivityInput = z.output<typeof activityInput>;

/** A backwards move is to a stage earlier in the order. It needs a reason. */
export function isBackwardMove(fromPosition: number, toPosition: number): boolean {
  return toPosition < fromPosition;
}

/** A one-line reason: not blank, no line breaks, up to 200 characters. */
export function stageReasonError(reason: string, backward: boolean): string | null {
  const r = reason.trim();
  if (!backward) return null;
  if (r === '' || /[\r\n]/.test(r)) return e.stageBack;
  if (r.length > 200) return copy.validation.tooLongNamed('reason', 200);
  return null;
}

/** Snooze end date must be after today and at most 90 days ahead (India time). */
export function snoozeErrors(until: string, reason: string, today: string = todayKey()): Record<string, string> {
  const out: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until <= today || until > addDays(today, 90)) out.until = e.snoozeDate;
  if (reason.trim() === '' || reason.trim().length > 200) out.reason = e.snoozeReason;
  return out;
}

/** Tag tone for a freshness value. */
export function freshnessTone(f: Freshness): 'success' | 'warning' | 'danger' | 'neutral' {
  return f === 'fresh' ? 'success' : f === 'ageing' ? 'warning' : f === 'stale' ? 'danger' : 'neutral';
}

export interface EngagementFilter {
  q: string;
  owner: string;
  type: string;
  instrument: string;
  country: string;
  stage: string;
  freshness: string;
  /**
   * Open deals by next-step date: 'overdue' (before today), 'today', or
   * 'week' (Monday to Sunday of this week).
   */
  next?: string;
  /** Today, 'YYYY-MM-DD', for the next-step filter. */
  today?: string;
}

function nextMatches(r: { next_action_date?: string | null; stage_is_terminal?: boolean }, next: string, today: string): boolean {
  if (!next) return true;
  const d = r.next_action_date;
  if (r.stage_is_terminal || !d || !today) return false;
  if (next === 'overdue') return d < today;
  if (next === 'today') return d === today;
  if (next === 'week') {
    const monday = mondayOf(today);
    return d >= monday && d <= addDays(monday, 6);
  }
  return true;
}

/** Search ignores case; other filters match exactly. */
export function filterEngagements<
  T extends {
    company_name: string;
    name: string | null;
    next_action: string;
    owner_id: string;
    type: string | null;
    instrument: string | null;
    country: string | null;
    stage_id: string;
    freshness: string;
    next_action_date?: string | null;
    stage_is_terminal?: boolean;
  },
>(rows: T[], f: EngagementFilter): T[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!q || `${r.company_name} ${r.name ?? ''} ${r.next_action}`.toLowerCase().includes(q)) &&
      (!f.owner || r.owner_id === f.owner) &&
      (!f.type || r.type === f.type) &&
      (!f.instrument || r.instrument === f.instrument) &&
      (!f.country || r.country === f.country) &&
      (!f.stage || r.stage_id === f.stage) &&
      (!f.freshness || r.freshness === f.freshness) &&
      nextMatches(r, f.next ?? '', f.today ?? ''),
  );
}

/** Rupee total of the rows that have a rupee value, and how many could not be counted. */
export function rupeeTotal(rows: { amount: number | null; amount_inr: number | null }[]): { total: number; missing: number } {
  let total = 0;
  let missing = 0;
  for (const r of rows) {
    if (r.amount === null) continue;
    if (r.amount_inr === null) missing++;
    else total += r.amount_inr;
  }
  return { total, missing };
}
