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
  type BoardColumn,
  type BoardLane,
  type BoardTone,
  type Column,
  type FilterDef,
} from '../../ui';
import { formatDate, formatINRCompact, todayKey } from '../../lib/format';
import { RateNote } from '../rates/RateNote';
import { ListTools } from '../search/ListTools';
import { copy } from '../../copy/en';
import { useEngagements, useStages, type EngagementRow } from './api';
import { FreshnessTag, instrumentLabel, typeLabel, valueText } from './display';
import { CB_TYPES, INSTRUMENTS, filterEngagements, rupeeTotal, type Track } from './rules';

const t = copy.engagements;
const STAGE_TONES: BoardTone[] = ['neutral', 'info', 'accent', 'primary', 'success', 'warning'];

type View = 'board' | 'list';
type LaneKey = 'owner' | 'type' | 'instrument' | 'country';

/** Board (stage columns × lanes) and list for one track. CB opens on the board, SEM on the list. */
export function PipelinePage({ track }: { track: Track }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [archived] = useArchivedView();
  const engagements = useEngagements(track, archived);
  const stages = useStages(track);
  const title = t.tracks[track].title;

  const view: View = (params.get('view') as View) ?? (track === 'cb' ? 'board' : 'list');
  const laneOptions: LaneKey[] = track === 'cb' ? ['owner', 'type'] : ['owner', 'instrument', 'country'];
  const lanesBy: LaneKey = laneOptions.includes(params.get('lanes') as LaneKey) ? (params.get('lanes') as LaneKey) : 'owner';
  const setParam = (key: string, value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(key, value);
        return next;
      },
      { replace: true },
    );

  const rowsAll = useMemo(() => engagements.data ?? [], [engagements.data]);
  const owners = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rowsAll) map.set(r.owner_id, r.owner_name);
    return [...map].sort((a, b) => a[1].localeCompare(b[1], 'en-IN'));
  }, [rowsAll]);
  const countries = useMemo(
    () => [...new Set(rowsAll.map((r) => r.country).filter((c): c is string => Boolean(c)))].sort(),
    [rowsAll],
  );

  const defs: FilterDef[] = useMemo(() => {
    const list: FilterDef[] = [
      { type: 'search', key: 'q', label: t.filters.search, placeholder: t.filters.searchPlaceholder },
      { type: 'select', key: 'owner', label: t.filters.owner, options: owners.map(([id, name]) => ({ value: id, label: name })) },
    ];
    if (track === 'cb') {
      list.push({ type: 'select', key: 'type', label: t.filters.type, options: CB_TYPES.map((v) => ({ value: v, label: t.types[v] })) });
    } else {
      list.push(
        { type: 'select', key: 'instrument', label: t.filters.instrument, options: INSTRUMENTS.map((v) => ({ value: v, label: t.instruments[v] })) },
        { type: 'select', key: 'country', label: t.filters.country, options: countries.map((c) => ({ value: c, label: c })) },
      );
    }
    list.push(
      { type: 'select', key: 'stage', label: t.filters.stage, options: (stages.data ?? []).map((s) => ({ value: s.id, label: s.name })) },
      {
        type: 'select',
        key: 'freshness',
        label: t.filters.freshness,
        options: (['stale', 'ageing', 'fresh', 'closed'] as const).map((f) => ({ value: f, label: t.freshness[f] })),
      },
      {
        type: 'select',
        key: 'next',
        label: t.filters.next,
        options: [
          { value: 'overdue', label: t.filters.nextOverdue },
          { value: 'today', label: t.filters.nextToday },
          { value: 'week', label: t.filters.nextWeek },
        ],
      },
    );
    return list;
  }, [track, owners, countries, stages.data]);
  const filters = useFilters(defs);
  const v = filters.values;
  const rows = useMemo(
    () =>
      engagements.data
        ? filterEngagements(engagements.data, {
            q: v.q ?? '',
            owner: v.owner ?? '',
            type: v.type ?? '',
            instrument: v.instrument ?? '',
            country: v.country ?? '',
            stage: v.stage ?? '',
            freshness: v.freshness ?? '',
            next: v.next ?? '',
            today: todayKey(),
          })
        : undefined,
    [engagements.data, v],
  );

  const columnsBoard: BoardColumn[] = (stages.data ?? []).map((s, i) => ({
    id: s.id,
    title: s.name,
    tone: s.is_terminal ? 'success' : STAGE_TONES[i % STAGE_TONES.length],
    muted: s.is_terminal,
  }));

  const laneOf = (r: EngagementRow): string =>
    lanesBy === 'owner' ? r.owner_id : lanesBy === 'type' ? r.type ?? '' : lanesBy === 'instrument' ? r.instrument ?? '' : r.country ?? '';
  const lanes: BoardLane[] = useMemo(() => {
    const ids = new Map<string, string>();
    for (const r of rows ?? []) {
      const id = laneOf(r);
      const label =
        lanesBy === 'owner' ? r.owner_name : lanesBy === 'type' ? typeLabel(r.type) : lanesBy === 'instrument' ? instrumentLabel(r.instrument) : r.country ?? '';
      ids.set(id, id === '' ? t.lanes.none : label);
    }
    return [...ids].map(([id, title]) => ({ id, title })).sort((a, b) => (a.id === '' ? 1 : b.id === '' ? -1 : a.title.localeCompare(b.title, 'en-IN')));
    // laneOf depends only on lanesBy, which is listed.
  }, [rows, lanesBy]);

  const summarise = (items: EngagementRow[]) => {
    const { total, missing } = rupeeTotal(items);
    if (total === 0 && missing === 0) return null;
    return `${formatINRCompact(total)}${missing ? ' +' : ''}`;
  };
  const today = todayKey();

  const listColumns: Column<EngagementRow>[] = [
    {
      key: 'company',
      header: t.columns.company,
      sortValue: (r) => r.company_name,
      render: (r) => (
        <Link className="ui-link" to={`/${track}/${r.id}`} onClick={(e) => e.stopPropagation()}>
          {r.company_name}
          {r.name ? ` · ${r.name}` : ''}
        </Link>
      ),
    },
    ...(track === 'cb'
      ? [{ key: 'type', header: t.columns.type, sortValue: (r: EngagementRow) => r.type, render: (r: EngagementRow) => typeLabel(r.type), hideOnNarrow: true }]
      : [
          { key: 'country', header: t.columns.country, sortValue: (r: EngagementRow) => r.country, render: (r: EngagementRow) => r.country ?? '—' },
          { key: 'instrument', header: t.columns.instrument, sortValue: (r: EngagementRow) => r.instrument, render: (r: EngagementRow) => instrumentLabel(r.instrument) },
          { key: 'size', header: t.columns.size, align: 'right' as const, sortValue: (r: EngagementRow) => r.size, render: (r: EngagementRow) => valueText(r.size, r.size_currency) },
        ]),
    { key: 'stage', header: t.columns.stage, sortValue: (r) => r.stage_position, render: (r) => r.stage_name },
    { key: 'owner', header: t.columns.owner, sortValue: (r) => r.owner_name, render: (r) => r.owner_name, hideOnNarrow: true },
    { key: 'value', header: t.columns.value, align: 'right', sortValue: (r) => r.amount_inr, render: (r) => valueText(r.amount, r.currency) },
    { key: 'next', header: t.columns.nextAction, sortValue: (r) => r.next_action, render: (r) => r.next_action, hideOnNarrow: true },
    {
      key: 'due',
      header: t.columns.nextDate,
      sortValue: (r) => r.next_action_date,
      render: (r) =>
        r.next_action_date ? (
          r.next_action_date < today && !r.stage_is_terminal ? (
            <span className="ui-tag ui-tag--warning">{formatDate(r.next_action_date)}</span>
          ) : (
            formatDate(r.next_action_date)
          )
        ) : (
          '—'
        ),
    },
    { key: 'freshness', header: t.columns.freshness, sortValue: (r) => r.days_since_touch, render: (r) => <FreshnessTag row={r} /> },
  ];

  const filtered = filters.activeCount > 0;
  const empty = archived
    ? { title: t.emptyArchivedTitle }
    : filtered
      ? { title: t.emptyFilteredTitle, body: t.emptyFilteredBody }
      : { title: t.emptyTitle, body: t.emptyBody, action: { label: t.add, onClick: () => navigate(`/${track}/new`) } };

  return (
    <Page
      title={title}
      description={t.tracks[track].description}
      actions={
        <Link className="ui-btn ui-btn--primary" to={`/${track}/new`}>
          {t.add}
        </Link>
      }
    >
      <FilterBar
        defs={defs}
        filters={filters}
        tools={<ListTools page={`/${track}`} filters={filters} exportOf={{ list: track, title, ids: rows?.map((r) => r.id) }} />}
      />
      <div className="ui-toolbar">
        <SegmentedControl
          label={t.views.label}
          value={view}
          onChange={(next) => setParam('view', next)}
          options={[
            { value: 'board', label: t.views.board },
            { value: 'list', label: t.views.list },
          ]}
        />
        {view === 'board' && (
          <SegmentedControl
            label={t.lanes.label}
            value={lanesBy}
            onChange={(next) => setParam('lanes', next)}
            options={laneOptions.map((k) => ({ value: k, label: t.lanes[k] }))}
          />
        )}
        <ArchivedToggle />
      </div>

      {view === 'board' && rows && rows.length > 0 && !archived ? (
        <SwimLaneBoard
          label={t.boardLabel(title)}
          columns={columnsBoard}
          lanes={lanes}
          items={rows}
          itemKey={(r) => r.id}
          columnOf={(r) => r.stage_id}
          laneOf={laneOf}
          summarise={summarise}
          onCardClick={(r) => navigate(`/${track}/${r.id}`)}
          renderCard={(r) => (
            <BoardCard
              title={r.company_name}
              subtitle={r.name ?? r.next_action}
              meta={valueText(r.amount, r.currency) === '—' ? (r.size !== null ? valueText(r.size, r.size_currency) : null) : valueText(r.amount, r.currency)}
              tags={
                <>
                  {track === 'cb' ? r.type && <span className="ui-tag">{typeLabel(r.type)}</span> : r.instrument && <span className="ui-tag">{instrumentLabel(r.instrument)}</span>}
                  {!r.stage_is_terminal && <FreshnessTag row={r} />}
                </>
              }
            />
          )}
        />
      ) : (
        <DataTable
          caption={t.listCaption(title)}
          columns={listColumns}
          rows={rows}
          rowKey={(r) => r.id}
          loading={engagements.isPending}
          error={engagements.isError ? t.loadError : null}
          onRetry={() => void engagements.refetch()}
          empty={empty}
          initialSort={{ key: 'stage', dir: 'asc' }}
          isArchived={(r) => r.deleted_at !== null}
          onRowClick={(r) => navigate(`/${track}/${r.id}`)}
        />
      )}
      {rowsAll.some((r) => r.currency === 'USD' && r.deleted_at === null) && <RateNote />}
    </Page>
  );
}
