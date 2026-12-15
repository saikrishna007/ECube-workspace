import { z } from 'zod';
import { describeError } from '../../lib/records';
import { copy } from '../../copy/en';

/** Rules for the admin area. Pure, no React. The database checks all of these again. */

const u = copy.admin.users.errors;
const st = copy.admin.settings.errors;
const r = copy.admin.reassign.errors;

export const ROLES = ['team', 'management'] as const;
export type Role = (typeof ROLES)[number];

export const userInput = z.object({
  name: z.string().transform((s) => s.trim().replace(/\s+/g, ' ')).pipe(z.string().min(1, u.name).max(100, copy.validation.tooLongNamed('name', 100))),
  email: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.string().regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, u.email)),
  role: z.enum(ROLES),
});
export type UserInput = z.output<typeof userInput>;

/** Settings shown on the Settings tab, in this order, and how each is typed in. */
export const SETTING_KEYS = [
  'ageing_days',
  'stale_days',
  'usd_inr',
  'ei_annual_commitment',
  'due_soon_days',
  'meeting_notes_days',
  'contact_review_months',
  'snapshot_stale_days',
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

type Kind = { kind: 'whole'; max: number } | { kind: 'positive' } | { kind: 'amount' };
const KINDS: Record<SettingKey, Kind> = {
  ageing_days: { kind: 'whole', max: 365 },
  stale_days: { kind: 'whole', max: 365 },
  due_soon_days: { kind: 'whole', max: 365 },
  meeting_notes_days: { kind: 'whole', max: 365 },
  contact_review_months: { kind: 'whole', max: 60 },
  snapshot_stale_days: { kind: 'whole', max: 365 },
  usd_inr: { kind: 'positive' },
  ei_annual_commitment: { kind: 'amount' },
};

export type SettingResult = { ok: true; value: number | null } | { ok: false; error: string };

/**
 * Reads a typed setting. Whole-number settings are required; the rate and the
 * EI commitment may be left empty (not known yet). Ageing must stay below Stale.
 */
export function parseSetting(key: SettingKey, text: string, current: Partial<Record<SettingKey, number | null>>): SettingResult {
  const kind = KINDS[key];
  const clean = text.replace(/,/g, '').trim();
  if (clean === '') return kind.kind === 'whole' ? { ok: false, error: st.whole } : { ok: true, value: null };
  if (!/^\d+(\.\d+)?$/.test(clean)) {
    return { ok: false, error: kind.kind === 'whole' ? st.whole : kind.kind === 'positive' ? st.positive : st.notNegative };
  }
  const n = Number(clean);
  if (kind.kind === 'whole') {
    if (!Number.isInteger(n) || n < 1) return { ok: false, error: st.whole };
    if (n > kind.max) return { ok: false, error: st.range };
    if (key === 'ageing_days' && current.stale_days != null && n >= current.stale_days) return { ok: false, error: st.ageingStale };
    if (key === 'stale_days' && current.ageing_days != null && n <= current.ageing_days) return { ok: false, error: st.ageingStale };
  }
  if (kind.kind === 'positive' && (n <= 0 || n >= 1000)) return { ok: false, error: st.positive };
  return { ok: true, value: n };
}

/** Plain messages for the admin rules the database enforces. */
export function adminErrorMessage(error: unknown): string {
  const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (message.includes('ECUBE_LAST_MANAGER')) return u.lastManager;
  if (message.includes('ECUBE_EMAIL_FIXED')) return u.emailFixed;
  if (/allowed_users_email_live|duplicate key/.test(message)) return u.duplicate;
  if (message.includes('ECUBE_SETTING_AGEING_STALE')) return st.ageingStale;
  if (message.includes('ECUBE_SETTING_VALUE')) return st.range;
  if (message.includes('ECUBE_REASSIGN_COUNT_CHANGED')) return r.changed;
  if (message.includes('ECUBE_REASSIGN_TARGET')) return r.target;
  if (message.includes('ECUBE_REASSIGN_NOTHING')) return r.nothing;
  if (message.includes('ECUBE_REASSIGN_PEOPLE')) return r.same;
  return describeError(error);
}

/** The person must type the exact number of records before a reassign runs. */
export function typedCountMatches(typed: string, total: number): boolean {
  return typed.trim() === String(total);
}

/** Tables whose archived rows can be restored from the Archived records tab. */
export const RESTORABLE = [
  'companies',
  'contacts',
  'engagements',
  'activities',
  'investor_conversations',
  'candidates',
  'compliance_items',
  'ei_disbursements',
] as const;
export function isRestorable(table: string): table is (typeof RESTORABLE)[number] {
  return (RESTORABLE as readonly string[]).includes(table);
}

export const REASSIGN_KINDS = ['companies', 'engagements', 'investors', 'candidates', 'compliance'] as const;
export type ReassignCounts = Record<(typeof REASSIGN_KINDS)[number], number>;

export function reassignTotal(c: ReassignCounts): number {
  return REASSIGN_KINDS.reduce((sum, k) => sum + (c[k] ?? 0), 0);
}

/** "2 companies, 1 engagement and 3 candidates": kinds with none are left out. */
export function reassignParts(c: Partial<ReassignCounts>): string {
  const names = copy.admin.adminHistory.reassignKinds;
  const parts = REASSIGN_KINDS.filter((k) => (c[k] ?? 0) > 0).map((k) => {
    const n = c[k] ?? 0;
    return `${n} ${names[k][n === 1 ? 0 : 1]}`;
  });
  if (parts.length === 0) return `0 ${names.companies[1]}`;
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}
