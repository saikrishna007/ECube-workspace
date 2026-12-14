import { formatDate, formatDateTime, formatNumberIN } from '../../lib/format';
import { ChangeLog, EmptyState, ErrorMessage, Loading, type ChangeLogEntry } from '../../ui';
import { copy } from '../../copy/en';
import { useNameLookups, useRecordHistory } from '../history/api';
import { historyEntries, type HistoryEntry, type ValueFormatter } from '../history/rules';
import { instrumentLabel, paymentLabel, typeLabel } from './display';

const h = copy.history;
const DATE_FIELDS = ['next_action_date', 'delivery_date', 'snoozed_until'];
/** Bookkeeping that changes with every touch; not useful in the history. */
const HIDDEN = ['last_touched_at'];

const TONE: Record<HistoryEntry['action'], ChangeLogEntry['tone']> = {
  insert: 'success',
  update: 'neutral',
  archive: 'warning',
  restore: 'info',
  reassign: 'info',
};

export function toChangeLog(entries: HistoryEntry[]): ChangeLogEntry[] {
  return entries.map((e) => ({
    id: e.id,
    action: h.actions[e.action],
    tone: TONE[e.action],
    when: formatDateTime(e.at),
    who: h.by(e.who),
    changes: e.changes,
  }));
}

/** Management only: every recorded change to one engagement, with old and new values. */
export function EngagementHistory({ id }: { id: string }) {
  const history = useRecordHistory('engagements', id, true);
  const names = useNameLookups();

  if (history.isPending || names.isPending) return <Loading />;
  if (history.isError || names.isError) return <ErrorMessage message={h.loadError} onRetry={() => void history.refetch()} />;

  const n = names.data;
  const format: ValueFormatter = (field, value) => {
    if (value === null || value === undefined || value === '') return null;
    if (field === 'stage_id') return n.stages.get(String(value)) ?? h.unknownStage;
    if (field === 'owner_id') return n.people.get(String(value)) ?? h.unknownPerson;
    if (field === 'company_id') return n.companies.get(String(value)) ?? String(value);
    if (field === 'type') return typeLabel(String(value));
    if (field === 'instrument') return instrumentLabel(String(value));
    if (field === 'payment_status') return paymentLabel(String(value));
    if ((field === 'amount' || field === 'size') && typeof value === 'number') return formatNumberIN(value, Number.isInteger(value) ? 0 : 2);
    if ((field === 'amount' || field === 'size') && typeof value === 'string' && value !== '') return formatNumberIN(Number(value), 0);
    if (DATE_FIELDS.includes(field) && typeof value === 'string') return formatDate(value.slice(0, 10));
    if (field === 'links' && Array.isArray(value)) return h.links(value.length);
    return null;
  };
  const entries = historyEntries(history.data, format, HIDDEN);
  if (entries.length === 0) return <EmptyState title={h.empty} />;
  return <ChangeLog label={h.caption} entries={toChangeLog(entries)} headers={{ field: h.field, from: h.from, to: h.to }} />;
}
