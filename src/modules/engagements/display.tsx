import { formatDate, formatMoney, formatINRCompact } from '../../lib/format';
import { copy } from '../../copy/en';
import type { EngagementRow } from './api';
import { freshnessTone } from './rules';

const t = copy.engagements;

/** Fresh / Ageing / Stale / Closed tag, or "Snoozed to …" while snoozed. */
export function FreshnessTag({ row }: { row: Pick<EngagementRow, 'freshness' | 'is_snoozed' | 'snoozed_until'> }) {
  if (row.is_snoozed && row.snoozed_until) {
    return <span className="ui-tag ui-tag--info">{t.freshness.snoozed(formatDate(row.snoozed_until))}</span>;
  }
  const tone = freshnessTone(row.freshness);
  return <span className={tone === 'neutral' ? 'ui-tag' : `ui-tag ui-tag--${tone}`}>{t.freshness[row.freshness]}</span>;
}

/** Value in its own currency, e.g. "₹4.5 L" or "$30M"; a dash when not known. */
export function valueText(amount: number | null, currency: 'INR' | 'USD' | null): string {
  return amount === null || currency === null ? '—' : formatMoney(amount, currency);
}

/** Value with the rupee equivalent for dollar amounts. */
export function valueWithRupees(row: Pick<EngagementRow, 'amount' | 'currency' | 'amount_inr'>): string {
  const base = valueText(row.amount, row.currency);
  if (row.amount === null || row.currency !== 'USD') return base;
  return row.amount_inr === null ? `${base} (${t.detail.noRate})` : `${base} (${t.detail.rupees(formatINRCompact(row.amount_inr))})`;
}

export function typeLabel(type: string | null): string {
  return type ? (t.types as Record<string, string>)[type] ?? type : '—';
}
export function instrumentLabel(instrument: string | null): string {
  return instrument ? (t.instruments as Record<string, string>)[instrument] ?? instrument : '—';
}
export function paymentLabel(status: string | null): string {
  return status ? (t.payment as Record<string, string>)[status] ?? status : '—';
}
export function activityTypeLabel(type: string): string {
  return (t.activity.types as Record<string, string>)[type] ?? type;
}
