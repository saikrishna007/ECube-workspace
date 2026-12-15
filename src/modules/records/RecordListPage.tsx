import { useMemo } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArchivedToggle,
  BoardCard,
  DataTable,
  FilterBar,
  Page,
  SegmentedControl,
  SwimLaneBoard,
  useArchivedView,
  useFilters,
  type BoardLane,
  type FilterDef,
} from '../../ui';
import { ListTools } from '../search/ListTools';
import { copy } from '../../copy/en';
import { useRecordList } from './api';
import { distinctValues, matchesSearch } from './rules';
import type { BaseRow, LaneDef, RecordDef } from './types';

const r = copy.records;

/** List and swim-lane board (status or stage columns × owner or another lane) for one module. */
export function RecordListPage<R extends BaseRow>({ def }: { def: RecordDef<R> }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [archived] = useArchivedView();
  const list = useRecordList(def, archived);
  const t = def.text;
  const all = useMemo(() => list.data ?? [], [list.data]);

  const laneDefs: LaneDef<R>[] = useMemo(
    () => [{ key: 'owner', label: r.lanes.owner, of: (row: R) => row.owner_id }, ...def.lanes],
    [def.lanes],
  );
  const view = params.get('view') === 'board' || params.get('view') === 'list' ? (params.get('view') as 'board' | 'list') : def.defaultView;
  const lanesBy = laneDefs.find((l) => l.key === params.get('lanes')) ?? laneDefs[0];
  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(key, value);
        return next;
      },
      { replace: true },
    );

  const owners = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of all) if (row.owner_id) map.set(row.owner_id, row.owner_name ?? r.noValue);
    return [...map].sort((a, b) => a[1].localeCompare(b[1], 'en-IN'));
  }, [all]);

  const defs: FilterDef[] = useMemo(
    () => [
      { type: 'search', key: 'q', label: r.filters.search, placeholder: t.searchPlaceholder },
      {
        type: 'select',
        key: def.group.field,
        label: def.group.label,
        options: def.group.columns.map((c) => ({ value: c.id, label: c.title })),
      },
      ...def.filters.map(
        (f): FilterDef => ({
          type: 'select',
          key: f.key,
          label: f.label,
          options: f.options ?? distinctValues(all.map(f.of)).map((v) => ({ value: v, label: v })),
        }),
      ),
      { type: 'select', key: 'owner', label: r.filters.owner, options: owners.map(([id, name]) => ({ value: id, label: name })) },
    ],
    [def, all, owners, t.searchPlaceholder],
  );
  const filters = useFilters(defs);
  const v = filters.values;

  const rows = useMemo(() => {
    if (!list.data) return undefined;
    return list.data.filter((row) => {
      if (v.q && !matchesSearch(def.searchText(row), v.q)) return false;
      if (v[def.group.field] && String(row[def.group.field]) !== v[def.group.field]) return false;
      if (v.owner && row.owner_id !== v.owner) return false;
      for (const f of def.filters) if (v[f.key] && f.of(row) !== v[f.key]) return false;
      return true;
    });
  }, [list.data, v, def]);

  const laneValue = (row: R) => lanesBy.of(row) ?? '';
  const lanes: BoardLane[] = useMemo(() => {
    const ids = new Map<string, string>();
    for (const row of rows ?? []) {
      const id = lanesBy.of(row) ?? '';
      const title = id === '' ? r.lanes.none : lanesBy.key === 'owner' ? (row.owner_name ?? r.noValue) : id;
      ids.set(id, title);
    }
    return [...ids]
      .map(([id, title]) => ({ id, title }))
      .sort((a, b) => (a.id === '' ? 1 : b.id === '' ? -1 : a.title.localeCompare(b.title, 'en-IN')));
  }, [rows, lanesBy]);

  const filtered = filters.activeCount > 0;
  const empty = archived
    ? { title: t.emptyArchivedTitle }
    : filtered
      ? { title: t.emptyFilteredTitle, body: t.emptyFilteredBody }
      : { title: t.emptyTitle, body: t.emptyBody, action: { label: t.add, onClick: () => navigate(`/${def.id}/new`) } };

  const Summary = def.Summary;
  return (
    <Page
      title={t.title}
      description={t.description}
      actions={
        <Link className="ui-btn ui-btn--primary" to={`/${def.id}/new`}>
          {t.add}
        </Link>
      }
    >
      {Summary && !archived && list.data && <Summary rows={list.data} />}
      <FilterBar
        defs={defs}
        filters={filters}
        tools={<ListTools page={`/${def.id}`} filters={filters} exportOf={{ list: def.id, title: t.title, ids: rows?.map((r) => r.id) }} />}
      />
      <div className="ui-toolbar">
        <SegmentedControl
          label={r.views.label}
          value={view}
          onChange={(next) => setParam('view', next)}
          options={[
            { value: 'board', label: r.views.board },
            { value: 'list', label: r.views.list },
          ]}
        />
        {view === 'board' && (
          <SegmentedControl
            label={r.lanes.label}
            value={lanesBy.key}
            onChange={(next) => setParam('lanes', next)}
            options={laneDefs.map((l) => ({ value: l.key, label: l.label }))}
          />
        )}
        <ArchivedToggle />
      </div>

      {view === 'board' && rows && rows.length > 0 && !archived ? (
        <SwimLaneBoard
          label={t.boardLabel}
          columns={def.group.columns}
          lanes={lanes}
          items={rows}
          itemKey={(row) => row.id}
          columnOf={(row) => String(row[def.group.field])}
          laneOf={laneValue}
          onCardClick={(row) => navigate(`/${def.id}/${row.id}`)}
          renderCard={(row) => (
            <BoardCard title={def.titleOf(row)} subtitle={def.subtitleOf(row)} tags={def.cardTags?.(row)} meta={def.cardMeta?.(row)} />
          )}
        />
      ) : (
        <DataTable
          caption={t.listCaption}
          columns={def.listColumns}
          rows={rows}
          rowKey={(row) => row.id}
          loading={list.isPending}
          error={list.isError ? t.loadError : null}
          onRetry={() => void list.refetch()}
          empty={empty}
          initialSort={def.initialSort}
          isArchived={(row) => row.deleted_at !== null}
          onRowClick={(row) => navigate(`/${def.id}/${row.id}`)}
        />
      )}
    </Page>
  );
}
