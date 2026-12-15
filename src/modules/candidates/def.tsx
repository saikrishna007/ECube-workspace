import { z } from 'zod';
import type { BoardColumn } from '../../ui';
import { copy } from '../../copy/en';
import type { RecordDef } from '../records/types';

const t = copy.candidates;
const r = copy.records;

export const CANDIDATE_STAGES = ['review', 'assessment', 'interview', 'offer', 'joined', 'rejected'] as const;

const row = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string().nullable(),
  source: z.string().nullable(),
  stage: z.enum(CANDIDATE_STAGES),
  notes: z.string().nullable(),
  owner_id: z.string().nullable(),
  owner_name: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
});
export type CandidateRow = z.infer<typeof row>;

const TONES: Record<CandidateRow['stage'], BoardColumn['tone']> = {
  review: 'neutral',
  assessment: 'info',
  interview: 'accent',
  offer: 'primary',
  joined: 'success',
  rejected: 'neutral',
};
const stageOptions = CANDIDATE_STAGES.map((s) => ({ value: s, label: t.stages[s] }));

function StageTag({ stage }: { stage: CandidateRow['stage'] }) {
  const tone = TONES[stage];
  return <span className={tone === 'neutral' ? 'ui-tag' : `ui-tag ui-tag--${tone}`}>{t.stages[stage]}</span>;
}

export const candidateDef: RecordDef<CandidateRow> = {
  id: 'candidates',
  table: 'candidates',
  view: 'candidate_list',
  schema: row,
  text: { ...t, searchPlaceholder: t.filters.searchPlaceholder },
  fields: [
    { key: 'name', label: t.fields.name, kind: 'text', max: 200, required: true },
    { key: 'role', label: t.fields.role, kind: 'text', max: 200, suggest: true },
    { key: 'source', label: t.fields.source, kind: 'text', max: 200, hint: t.fields.sourceHint, suggest: true },
    { key: 'stage', label: t.fields.stage, kind: 'select', options: stageOptions },
    { key: 'owner_id', label: r.owner, kind: 'owner' },
    { key: 'notes', label: r.notes, kind: 'textarea', max: 5000 },
  ],
  titleOf: (x) => x.name,
  subtitleOf: (x) => x.role,
  group: {
    field: 'stage',
    label: t.filters.stage,
    columns: CANDIDATE_STAGES.map((s) => ({ id: s, title: t.stages[s], tone: TONES[s], muted: s === 'joined' || s === 'rejected' })),
  },
  lanes: [{ key: 'role', label: t.lanes.role, of: (x) => x.role }],
  defaultView: 'board',
  listColumns: [
    { key: 'name', header: t.columns.name, sortValue: (x) => x.name },
    { key: 'role', header: t.columns.role, sortValue: (x) => x.role, render: (x) => x.role ?? r.noValue },
    { key: 'source', header: t.columns.source, sortValue: (x) => x.source, render: (x) => x.source ?? r.noValue, hideOnNarrow: true },
    { key: 'stage', header: t.columns.stage, sortValue: (x) => CANDIDATE_STAGES.indexOf(x.stage), render: (x) => <StageTag stage={x.stage} /> },
    { key: 'owner', header: t.columns.owner, sortValue: (x) => x.owner_name, render: (x) => x.owner_name ?? r.noValue, hideOnNarrow: true },
  ],
  initialSort: { key: 'stage', dir: 'asc' },
  filters: [{ key: 'role', label: t.filters.role, of: (x) => x.role }],
  searchText: (x) => [x.name, x.role, x.source, x.notes].filter(Boolean).join(' '),
  cardMeta: (x) => x.source,
  details: (x) => [
    { label: t.fields.role, value: x.role },
    { label: t.fields.source, value: x.source },
    { label: t.fields.stage, value: <StageTag stage={x.stage} /> },
  ],
  historyValue: (field, value) => (field === 'stage' ? (t.stages[String(value)] ?? null) : null),
};
