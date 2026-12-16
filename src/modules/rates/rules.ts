import { copy } from '../../copy/en';
import { formatDate, formatDateTime } from '../../lib/format';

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

/** The daily job counts as stopped after this long without a run (it runs once a day; GitHub can be late). */
export const JOB_STOPPED_HOURS = 26;

export type FxWarning = { key: 'failed' | 'stopped' | 'stale'; text: string };
type RunLike = { ran_at: string; ok: boolean; message: string };
type RateLike = { source: 'rates' | 'setting' | null; stale: boolean; latest_date: string | null };

/**
 * What is wrong with the exchange rate, in plain words, for the dashboard and
 * Settings: the last run failed, the job has stopped, or the newest rate is
 * older than two days. A job that has never run is not a warning here (the
 * Settings page says so); its rates would show as stale soon enough.
 */
export function fxWarnings(rate: RateLike | null | undefined, runs: RunLike[], now: Date): FxWarning[] {
  const j = copy.rates.job;
  const out: FxWarning[] = [];
  const last = runs[0];
  if (last && !last.ok) out.push({ key: 'failed', text: j.failed(formatDateTime(last.ran_at), last.message) });
  if (last && now.getTime() - Date.parse(last.ran_at) > JOB_STOPPED_HOURS * 3_600_000) out.push({ key: 'stopped', text: j.stopped(formatDateTime(last.ran_at)) });
  if (rate?.stale && rate.latest_date) out.push({ key: 'stale', text: j.stale(formatDate(rate.latest_date), rate.source === 'setting' ? 'setting' : 'old') });
  return out;
}

/** "Last run 16 Dec 2026, 06:44: it worked." */
export function lastRunText(runs: RunLike[]): string {
  const last = runs[0];
  return last ? copy.rates.job.lastRun(formatDateTime(last.ran_at), last.ok) : copy.rates.job.neverRun;
}
