import { z } from 'zod';
import { describeError } from '../../lib/records';
import { formatDate, todayKey } from '../../lib/format';
import { useToast, type BoardColumn } from '../../ui';
import { copy } from '../../copy/en';
import { useSaveRecord } from '../records/api';
import { dateKeyToTimestamp, timestampToDateKey } from '../records/rules';
import type { RecordDef } from '../records/types';

const t = copy.investors;
const r = copy.records;

export const INVESTOR_STATUSES = ['in_progress', 'onboard', 'stalled', 'closed'] as const;

const row = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string().nullable(),
  status: z.enum(INVESTOR_STATUSES),
  notes: z.string().nullable(),
  owner_id: z.string().nullable(),
  owner_name: z.string().nullable(),
  last_contacted_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
});
export type InvestorRow = z.infer<typeof row>;

const TONES: Record<InvestorRow['status'], BoardColumn['tone']> = {
  in_progress: 'info',
  onboard: 'success',
  stalled: 'warning',
  closed: 'neutral',
};
const statusOptions = INVESTOR_STATUSES.map((s) => ({ value: s, label: t.statuses[s] }));
const lastContacted = (x: InvestorRow) => (x.last_contacted_at ? formatDate(timestampToDateKey(x.last_contacted_at)) : r.never);

function StatusTag({ status }: { status: InvestorRow['status'] }) {
  const tone = TONES[status];
  return <span className={tone === 'neutral' ? 'ui-tag' : `ui-tag ui-tag--${tone}`}>{t.statuses[status]}</span>;
}

/** "Contacted today": sets the last contact date without opening the form. */
function ContactedToday({ row: x }: { row: InvestorRow }) {
  const save = useSaveRecord(investorDef);
  const toast = useToast();
  const today = todayKey();
  if (timestampToDateKey(x.last_contacted_at) === today) return null;
  return (
    <button
      type="button"
      className="ui-btn"
      disabled={save.isPending}
      onClick={async () => {
        try {
          await save.mutateAsync({ id: x.id, input: { last_contacted_at: dateKeyToTimestamp(today) } });
          toast.show(t.contactedSaved);
        } catch (e) {
          toast.show(describeError(e), 'error');
        }
      }}
    >
      {t.contactedToday}
    </button>
  );
}

export const investorDef: RecordDef<InvestorRow> = {
  id: 'investors',
  table: 'investor_conversations',
  view: 'investor_list',
  schema: row,
  text: { ...t, searchPlaceholder: t.filters.searchPlaceholder },
  fields: [
    { key: 'name', label: t.fields.name, kind: 'text', max: 200, required: true, hint: t.fields.nameHint },
    { key: 'type', label: t.fields.type, kind: 'text', max: 100, hint: t.fields.typeHint, suggest: true },
    { key: 'status', label: t.fields.status, kind: 'select', options: statusOptions },
    { key: 'owner_id', label: r.owner, kind: 'owner' },
    { key: 'last_contacted_at', label: t.fields.lastContacted, kind: 'date', stored: 'timestamp', notFuture: true },
    { key: 'notes', label: r.notes, kind: 'textarea', max: 5000 },
  ],
  titleOf: (x) => x.name,
  subtitleOf: (x) => x.type,
  group: {
    field: 'status',
    label: t.filters.status,
    columns: INVESTOR_STATUSES.map((s) => ({ id: s, title: t.statuses[s], tone: TONES[s], muted: s === 'closed' })),
  },
  lanes: [{ key: 'type', label: t.lanes.type, of: (x) => x.type }],
  defaultView: 'board',
  listColumns: [
    { key: 'name', header: t.columns.name, sortValue: (x) => x.name },
    { key: 'type', header: t.columns.type, sortValue: (x) => x.type, render: (x) => x.type ?? r.noValue, hideOnNarrow: true },
    { key: 'status', header: t.columns.status, sortValue: (x) => INVESTOR_STATUSES.indexOf(x.status), render: (x) => <StatusTag status={x.status} /> },
    { key: 'owner', header: t.columns.owner, sortValue: (x) => x.owner_name, render: (x) => x.owner_name ?? r.noValue, hideOnNarrow: true },
    { key: 'last', header: t.columns.lastContacted, sortValue: (x) => x.last_contacted_at, render: lastContacted },
  ],
  initialSort: { key: 'status', dir: 'asc' },
  filters: [{ key: 'type', label: t.filters.type, of: (x) => x.type }],
  searchText: (x) => [x.name, x.type, x.notes].filter(Boolean).join(' '),
  cardMeta: (x) => (x.last_contacted_at ? lastContacted(x) : null),
  details: (x) => [
    { label: t.fields.type, value: x.type },
    { label: t.fields.status, value: <StatusTag status={x.status} /> },
    { label: t.fields.lastContacted, value: lastContacted(x) },
  ],
  historyValue: (field, value) => (field === 'status' ? (t.statuses[String(value)] ?? null) : null),
  Actions: ContactedToday,
};
