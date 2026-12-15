import { copy } from '../../copy/en';

const e = copy.rates.errors;

export type RateInput = { ok: true; value: { rate_date: string; rate: number; source: string } } | { ok: false; field: 'rate' | 'date' | 'source'; error: string };

/** Checks a rate typed by hand. The database checks the same again. */
export function parseRateInput(form: { date: string; rate: string; source: string }, today: string): RateInput {
  const clean = form.rate.replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,4})?$/.test(clean) || Number(clean) <= 0 || Number(clean) >= 1000) return { ok: false, field: 'rate', error: e.rate };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date) || form.date > today) return { ok: false, field: 'date', error: e.date };
  const source = form.source.trim().replace(/\s+/g, ' ');
  if (source === '' || source.length > 120) return { ok: false, field: 'source', error: e.source };
  return { ok: true, value: { rate_date: form.date, rate: Number(clean), source } };
}

/** Plain words for what the database refused. */
export function rateErrorMessage(error: unknown, fallback: (err: unknown) => string): string {
  const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (/fx_rates_one_per_day|duplicate key/.test(message)) return e.duplicate;
  if (message.includes('ECUBE_RATE_FUTURE')) return e.future;
  if (message.includes('ECUBE_RATE_FIXED')) return e.fixed;
  return fallback(error);
}
