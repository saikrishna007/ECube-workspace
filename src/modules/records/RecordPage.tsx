import { Link, Route, Routes, useParams } from 'react-router-dom';
import { describeError } from '../../lib/records';
import { formatDate, formatDateTime } from '../../lib/format';
import { ArchiveButton, Card, ChangeLog, DetailList, EmptyState, ErrorMessage, Loading, Page, Section } from '../../ui';
import { copy } from '../../copy/en';
import { useNameLookups, useRecordHistory } from '../history/api';
import { historyEntries, toChangeLog, type ValueFormatter } from '../history/rules';

import { useArchiveRecord, useRecord } from './api';
import { RecordFormPage } from './RecordFormPage';
import { RecordListPage } from './RecordListPage';
import { timestampToDateKey } from './rules';
import type { BaseRow, RecordDef } from './types';

const r = copy.records;
const h = copy.history;

/** Routes for one management record module: list, new, detail and edit. */
export function RecordModule<R extends BaseRow>({ def }: { def: RecordDef<R> }) {
  return (
    <Routes>
      <Route index element={<RecordListPage def={def} />} />
      <Route path="new" element={<RecordFormPage def={def} />} />
      <Route path=":id" element={<RecordPage def={def} />} />
      <Route path=":id/edit" element={<RecordFormPage def={def} />} />
    </Routes>
  );
}

/** One record: its details, notes, extra actions and change history. */
function RecordPage<R extends BaseRow>({ def }: { def: RecordDef<R> }) {
  const { id = '' } = useParams();
  const record = useRecord(def, id);
  const archive = useArchiveRecord(def);
  const t = def.text;

  if (record.isPending) return <Loading />;
  if (record.isError) return <ErrorMessage message={t.loadError} onRetry={() => void record.refetch()} />;
  const row = record.data;
  if (!row) return <Page title={t.notFoundTitle} description={t.notFoundBody} back={{ to: `/${def.id}`, label: t.back }} />;

  const archived = row.deleted_at !== null;
  const title = def.titleOf(row);
  const Actions = def.Actions;

  return (
    <Page
      title={title}
      description={def.subtitleOf(row) ?? undefined}
      back={{ to: `/${def.id}`, label: t.back }}
      actions={
        <>
          {!archived && Actions && <Actions row={row} />}
          {!archived && (
            <Link className="ui-btn" to={`/${def.id}/${id}/edit`}>
              {r.edit}
            </Link>
          )}
          <ArchiveButton
            archived={archived}
            recordLabel={title}
            onArchive={() => archive.archive(id)}
            onRestore={() => archive.restore(id)}
            describeError={describeError}
          />
        </>
      }
    >
      {archived && <p className="ui-message ui-message--warning">{t.archivedBanner}</p>}
      <Section title={r.details}>
        <Card>
          <DetailList
            items={[
              ...def.details(row),
              { label: r.owner, value: row.owner_name ?? r.noOwner },
              { label: r.updated, value: formatDate(timestampToDateKey(row.updated_at)) },
              { label: r.notes, value: row.notes, wide: true },
            ]}
          />
        </Card>
      </Section>
      <Section title={r.history}>
        <RecordHistory def={def} id={id} />
      </Section>
    </Page>
  );
}

const DATE_FIELDS = ['due_date'];
const TIMESTAMP_FIELDS = ['last_contacted_at', 'last_checked_at', 'last_verified_at'];

function RecordHistory<R extends BaseRow>({ def, id }: { def: RecordDef<R>; id: string }) {
  const history = useRecordHistory(def.table, id, true);
  const names = useNameLookups();
  if (history.isPending || names.isPending) return <Loading />;
  if (history.isError || names.isError) return <ErrorMessage message={h.loadError} onRetry={() => void history.refetch()} />;

  const format: ValueFormatter = (field, value) => {
    if (value === null || value === undefined || value === '') return null;
    if (field === 'owner_id' || field === 'last_verified_by') return names.data.people.get(String(value)) ?? h.unknownPerson;
    if (DATE_FIELDS.includes(field) && typeof value === 'string') return formatDate(value.slice(0, 10));
    if (TIMESTAMP_FIELDS.includes(field) && typeof value === 'string') return formatDateTime(value);
    return def.historyValue?.(field, value) ?? null;
  };
  const entries = historyEntries(history.data, format);
  if (entries.length === 0) return <EmptyState title={h.empty} />;
  return <ChangeLog label={h.caption} entries={toChangeLog(entries)} headers={{ field: h.field, from: h.from, to: h.to }} />;
}
