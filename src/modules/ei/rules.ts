import { copy } from '../../copy/en';
import { parseDateKey } from '../../lib/format';

/** Pure helpers for the EI tracker. No React. */

const e = copy.ei.errors;

export const EI_KINDS = ['actual', 'planned'] as const;
export type EiKind = (typeof EI_KINDS)[number];

export interface PaymentForm {
  investee: string;
  month: string;
  amount: string;
  currency: 'INR' | 'USD';
  kind: EiKind;
  notes: string;
}

export interface PaymentInput {
  investee: string;
  month: string;
  amount: number;
  currency: 'INR' | 'USD';
  kind: EiKind;
  notes: string | null;
}

/** "5,00,000" or "500000.50" -> number; anything else, or zero, -> null. */
export function parseAmount(text: string): number | null {
  const plain = text.replace(/[,\s₹]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return null;
  const n = Number(plain);
  return n > 0 && n < 1e12 ? n : null;
}

/** Any day of a month -> the first of that month, '2026-05-17' -> '2026-05-01'. */
export function monthStart(key: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  try {
    const { year, month } = parseDateKey(key);
    return `${year}-${String(month).padStart(2, '0')}-01`;
  } catch {
    return null;
  }
}

/** Checks the payment form; each problem is reported against its field. */
export function paymentInput(f: PaymentForm): { data: PaymentInput | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const investee = f.investee.trim().replace(/\s+/g, ' ');
  const month = monthStart(f.month);
  const amount = parseAmount(f.amount);
  const notes = f.notes.trim();
  if (!investee) errors.investee = e.investee;
  else if (investee.length > 200) errors.investee = copy.validation.tooLong(200);
  if (!month) errors.month = e.month;
  if (amount === null) errors.amount = e.amount;
  if (notes.length > 2000) errors.notes = copy.validation.tooLong(2000);
  if (Object.keys(errors).length > 0 || !month || amount === null) return { data: null, errors };
  return { data: { investee, month, amount, currency: f.currency, kind: f.kind, notes: notes || null }, errors };
}

/** Share of the commitment paid, as shown: "37.5%"; null when no commitment is set. */
export function percentText(percent: number | null): string | null {
  if (percent === null) return null;
  return `${percent.toLocaleString('en-IN', { maximumFractionDigits: 1 })}%`;
}
