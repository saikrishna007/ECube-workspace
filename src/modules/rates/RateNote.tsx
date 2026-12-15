import { formatDate, formatNumberIN } from '../../lib/format';
import { copy } from '../../copy/en';
import { useCurrentRate, type CurrentRate } from './api';

/** "Dollar amounts in rupees at ₹84.20 per US dollar, the rate stored for 12 Dec 2026." */
export function rateText(rate: CurrentRate): string {
  if (rate.rate === null || rate.source === null) return copy.rates.none;
  return copy.rates.used(formatNumberIN(rate.rate, 2), rate.as_of ? formatDate(rate.as_of) : '—', rate.source);
}

/** Says which dollar rate the rupee figures on the page use, and its date. */
export function RateNote() {
  const rate = useCurrentRate();
  if (!rate.data) return null;
  return <p className="ui-muted">{rateText(rate.data)}</p>;
}
