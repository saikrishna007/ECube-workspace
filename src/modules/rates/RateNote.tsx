import { formatDate, formatNumberIN } from '../../lib/format';
import { FX_SOURCE } from '../../lib/fxJob';
import { copy } from '../../copy/en';
import { useCurrentRate, type CurrentRate } from './api';

type RateLike = Pick<CurrentRate, 'rate' | 'source' | 'as_of'> & Partial<CurrentRate>;

/** The rate in use came from the daily Frankfurter job (not typed by hand, not Settings). */
export function fromFrankfurter(rate: RateLike): boolean {
  return rate.source === 'rates' && rate.latest_source === FX_SOURCE && rate.as_of === rate.latest_date;
}

/**
 * "Dollar amounts in rupees at ₹92.00 per US dollar, the rate stored for 16 Dec 2026.
 * Bank rate of 15 Dec 2026. Exchange rates: Frankfurter (frankfurter.dev)"
 * Says when the newest rate is too old and what is used instead.
 */
export function rateText(rate: RateLike): string {
  const t = copy.rates;
  if (rate.rate === null || rate.source === null) return t.none;
  const parts = [t.used(formatNumberIN(rate.rate, 2), rate.as_of ? formatDate(rate.as_of) : '—', rate.source)];
  if (rate.source === 'rates' && rate.latest_reference_date && rate.as_of === rate.latest_date) parts.push(t.bankDate(formatDate(rate.latest_reference_date)));
  if (rate.stale && rate.latest_date) parts.push(t.staleUsed(formatDate(rate.latest_date), rate.source === 'setting' ? 'setting' : 'old'));
  if (fromFrankfurter(rate)) parts.push(t.sourceLine);
  return parts.join(' ');
}

/** Says which dollar rate the rupee figures on the page use, its date and its source. */
export function RateNote() {
  const rate = useCurrentRate();
  if (!rate.data) return null;
  return <p className={rate.data.stale ? 'ui-message ui-message--warning' : 'ui-muted'}>{rateText(rate.data)}</p>;
}
