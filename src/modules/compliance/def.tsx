import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { describeError } from '../../lib/records';
import { formatDate, formatDateTime } from '../../lib/format';
import { requireSupabase } from '../../lib/supabase';
import { StatTiles, useToast, type BoardColumn } from '../../ui';
import { copy } from '../../copy/en';
import { useSaveRecord } from '../records/api';
import { dueRank, dueText, type DueState } from '../records/rules';
import type { RecordDef } from '../records/types';

const t = copy.compliance;
const r = copy.records;

export const COMPLIANCE_STATUSES = ['pending', 'in_progress', 'filed'] as const;
export const DUE_STATES = ['overdue', 'due_soon', 'later', 'no_date', 'filed'] as const;

const row = z.object({
  id: z.string(),
  title: z.string(),
  authority: z.string().nullable(),
  period: z.string().nullable(),
  due_date: z.string().nullable(),
  status: z.enum(COMPLIANCE_STATUSES),
  source_url: z.string().nullable(),
  notes: z.string().nullable(),
  owner_id: z.string().nullable(),
  owner_name: z.string().nullable(),
  last_checked_at: z.string().nullable(),
  last_verified_at: z.string().nullable(),
  verified_by_name: z.string().nullable(),
  days_left: z.number().nullable(),
  due_state: z.enum(DUE_STATES),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
});
export type ComplianceRow = z.infer<typeof row>;

const STATUS_TONES: Record<ComplianceRow['status'], BoardColumn['tone']> = { pending: 'neutral', in_progress: 'info', filed: 'success' };
const DUE_TONES: Record<DueState, string> = { overdue: 'danger', due_soon: 'warning', later: '', no_date: '', filed: 'success' };

/** Overdue, Due soon and so on, with how many days, e.g. "Due soon · Due in 6 days". */
export function DueTag({ row: x }: { row: Pick<ComplianceRow, 'due_state' | 'days_left'> }) {
  const tone = DUE_TONES[x.due_state];
  const detail = x.due_state === 'overdue' || x.due_state === 'due_soon' ? dueText(x.days_left) : null;
  return (
    <span className={tone ? `ui-tag ui-tag--${tone}` : 'ui-tag'}>
      {t.due[x.due_state]}
      {detail ? ` · ${detail}` : ''}
    </span>
  );
}

function StatusTag({ status }: { status: ComplianceRow['status'] }) {
  const tone = STATUS_TONES[status];
  return <span className={tone === 'neutral' ? 'ui-tag' : `ui-tag ui-tag--${tone}`}>{t.statuses[status]}</span>;
}

const dueDate = (x: ComplianceRow) => (x.due_date ? formatDate(x.due_date) : r.noValue);
const verifiedText = (x: ComplianceRow) =>
  x.last_verified_at ? t.verifiedBy(x.verified_by_name ?? copy.history.unknownPerson, formatDateTime(x.last_verified_at)) : r.never;

/** The "due soon" window, from settings (14 days unless management changed it). */
function useDueSoonDays() {
  return useQuery({
    queryKey: ['settings', 'due_soon_days'],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('settings').select('value').eq('key', 'due_soon_days').maybeSingle();
      if (error) throw error;
      const n = Number(data?.value);
      return Number.isFinite(n) && n > 0 ? n : 14;
    },
  });
}

/** Counts at the top of the list. Each opens the list filtered to those items. */
function ComplianceTiles({ rows }: { rows: ComplianceRow[] }) {
  const days = useDueSoonDays();
  const overdue = rows.filter((x) => x.due_state === 'overdue').length;
  const soon = rows.filter((x) => x.due_state === 'due_soon').length;
  const open = rows.filter((x) => x.status !== 'filed').length;
  return (
    <StatTiles
      label={t.tiles.label}
      items={[
        { label: t.tiles.overdue, value: overdue, tone: overdue > 0 ? 'danger' : 'neutral', to: '/compliance?due=overdue&view=list' },
        { label: t.tiles.dueSoon(days.data ?? 14), value: soon, tone: soon > 0 ? 'warning' : 'neutral', to: '/compliance?due=due_soon&view=list' },
        { label: t.tiles.open, value: open, to: '/compliance?view=list' },
      ]}
    />
  );
}

/** Records who checked the item against its source, and when. The database fills in the name and time. */
function MarkVerified({ row: x }: { row: ComplianceRow }) {
  const save = useSaveRecord(complianceDef);
  const toast = useToast();
  return (
    <button
      type="button"
      className="ui-btn"
      title={t.verifyHint}
      disabled={save.isPending}
      onClick={async () => {
        try {
          await save.mutateAsync({ id: x.id, input: { last_verified_at: new Date().toISOString() } });
          toast.show(t.verified);
        } catch (e) {
          toast.show(describeError(e), 'error');
        }
      }}
    >
      {t.verify}
    </button>
  );
}

export const complianceDef: RecordDef<ComplianceRow> = {
  id: 'compliance',
  table: 'compliance_items',
  view: 'compliance_list',
  schema: row,
  text: { ...t, searchPlaceholder: t.filters.searchPlaceholder },
  fields: [
    { key: 'title', label: t.fields.title, kind: 'text', max: 200, required: true, hint: t.fields.titleHint },
    { key: 'authority', label: t.fields.authority, kind: 'text', max: 200, hint: t.fields.authorityHint, suggest: true },
    { key: 'period', label: t.fields.period, kind: 'text', max: 100, hint: t.fields.periodHint },
    { key: 'due_date', label: t.fields.dueDate, kind: 'date', stored: 'date' },
    { key: 'status', label: t.fields.status, kind: 'select', options: COMPLIANCE_STATUSES.map((s) => ({ value: s, label: t.statuses[s] })) },
    { key: 'owner_id', label: r.owner, kind: 'owner' },
    { key: 'source_url', label: t.fields.sourceUrl, kind: 'url', max: 500, hint: t.fields.sourceUrlHint },
    { key: 'notes', label: r.notes, kind: 'textarea', max: 5000 },
  ],
  titleOf: (x) => x.title,
  subtitleOf: (x) => [x.authority, x.period].filter(Boolean).join(' · ') || null,
  group: {
    field: 'status',
    label: t.filters.status,
    columns: COMPLIANCE_STATUSES.map((s) => ({ id: s, title: t.statuses[s], tone: STATUS_TONES[s], muted: s === 'filed' })),
  },
  lanes: [{ key: 'authority', label: t.lanes.authority, of: (x) => x.authority }],
  defaultView: 'list',
  listColumns: [
    { key: 'title', header: t.columns.title, sortValue: (x) => x.title },
    { key: 'authority', header: t.columns.authority, sortValue: (x) => x.authority, render: (x) => x.authority ?? r.noValue, hideOnNarrow: true },
    { key: 'period', header: t.columns.period, sortValue: (x) => x.period, render: (x) => x.period ?? r.noValue, hideOnNarrow: true },
    { key: 'due', header: t.columns.due, sortValue: (x) => x.due_date, render: dueDate },
    { key: 'state', header: t.columns.state, sortValue: (x) => dueRank(x.due_state) * 100000 + (x.days_left ?? 0), render: (x) => <DueTag row={x} /> },
    { key: 'status', header: t.columns.status, sortValue: (x) => COMPLIANCE_STATUSES.indexOf(x.status), render: (x) => <StatusTag status={x.status} /> },
    { key: 'owner', header: t.columns.owner, sortValue: (x) => x.owner_name, render: (x) => x.owner_name ?? r.noValue, hideOnNarrow: true },
  ],
  // Most urgent first: overdue, due soon (soonest first), later, no date, then filed.
  initialSort: { key: 'state', dir: 'asc' },
  filters: [
    { key: 'due', label: t.filters.due, of: (x) => x.due_state, options: DUE_STATES.map((s) => ({ value: s, label: t.due[s] })) },
    { key: 'authority', label: t.filters.authority, of: (x) => x.authority },
  ],
  searchText: (x) => [x.title, x.authority, x.period, x.notes].filter(Boolean).join(' '),
  cardTags: (x) => <DueTag row={x} />,
  cardMeta: (x) => (x.due_date ? formatDate(x.due_date) : null),
  details: (x) => [
    { label: t.fields.authority, value: x.authority },
    { label: t.fields.period, value: x.period },
    { label: t.fields.dueDate, value: dueDate(x) },
    { label: t.columns.state, value: <DueTag row={x} /> },
    { label: t.fields.status, value: <StatusTag status={x.status} /> },
    {
      label: t.fields.sourceUrl,
      value: x.source_url ? (
        <a className="ui-link" href={x.source_url} target="_blank" rel="noopener noreferrer">
          {x.source_url}
        </a>
      ) : null,
      wide: true,
    },
    { label: t.fields.lastVerified, value: verifiedText(x) },
    { label: t.fields.lastChecked, value: x.last_checked_at ? formatDateTime(x.last_checked_at) : r.never },
  ],
  historyValue: (field, value) => (field === 'status' ? (t.statuses[String(value)] ?? null) : null),
  Actions: MarkVerified,
  Summary: ComplianceTiles,
};
