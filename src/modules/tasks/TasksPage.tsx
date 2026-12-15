import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { describeError } from '../../lib/records';
import { todayKey } from '../../lib/format';
import {
  ArchiveButton,
  ArchivedToggle,
  DataTable,
  FilterBar,
  Page,
  SegmentedControl,
  useArchivedView,
  useFilters,
  type Column,
  type FilterDef,
} from '../../ui';
import { ListTools } from '../search/ListTools';
import { copy } from '../../copy/en';
import { useArchiveTask, useTasks, type TaskRow, type TaskScope } from './api';
import { DueText, PriorityTag, priorityLabel, StatusTag, statusLabel } from './display';
import { CycleStatusButton, TaskDialog } from './TaskDialog';
import { filterTasks, ownersOf, PRIORITIES, sortTasks, STATUSES, tagsOf } from './rules';

const t = copy.tasks;

/** Everyone's own to-do list. Management can also read the whole team's, without changing them. */
export function TasksPage() {
  const user = useCurrentUser();
  const [params, setParams] = useSearchParams();
  const isManagement = user.role === 'management';
  const scope: TaskScope = isManagement && params.get('whose') === 'everyone' ? 'everyone' : 'mine';
  const [archived] = useArchivedView();
  const tasks = useTasks(scope, archived);
  const archive = useArchiveTask();
  const [editing, setEditing] = useState<TaskRow | 'new' | null>(null);
  const today = todayKey();

  const defs = useMemo<FilterDef[]>(
    () => [
      { type: 'search', key: 'q', label: t.filters.search, placeholder: t.filters.searchPlaceholder },
      {
        type: 'select',
        key: 'status',
        label: t.filters.status,
        options: [{ value: 'open', label: t.filters.open }, ...STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))],
      },
      { type: 'select', key: 'priority', label: t.filters.priority, options: PRIORITIES.map((p) => ({ value: p, label: priorityLabel(p) })) },
      {
        type: 'select',
        key: 'due',
        label: t.filters.due,
        options: [
          { value: 'overdue', label: t.due.overdue },
          { value: 'today', label: t.due.today },
          { value: 'week', label: t.due.week },
          { value: 'none', label: t.due.none },
        ],
      },
      { type: 'select', key: 'tag', label: t.filters.tag, options: tagsOf(tasks.data ?? []).map((v) => ({ value: v, label: v })) },
      // Whose task: only when reading everyone's (management).
      ...(scope === 'everyone'
        ? [{ type: 'select' as const, key: 'owner', label: t.filters.owner, options: ownersOf(tasks.data ?? []) }]
        : []),
    ],
    [tasks.data, scope],
  );
  const filters = useFilters(defs);
  const rows = tasks.data ? sortTasks(filterTasks(tasks.data, filters.values, today)) : undefined;

  const setScope = (v: TaskScope) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (v === 'everyone') next.set('whose', 'everyone');
        else next.delete('whose');
        return next;
      },
      { replace: true },
    );

  const columns: Column<TaskRow>[] = [
    { key: 'title', header: t.columns.title, render: (r) => r.title, sortValue: (r) => r.title },
    ...(scope === 'everyone' ? [{ key: 'owner', header: t.columns.owner, render: (r: TaskRow) => r.owner_name, sortValue: (r: TaskRow) => r.owner_name }] : []),
    { key: 'priority', header: t.columns.priority, render: (r) => <PriorityTag priority={r.priority} />, sortValue: (r) => PRIORITIES.indexOf(r.priority) },
    { key: 'status', header: t.columns.status, render: (r) => <StatusTag status={r.status} />, sortValue: (r) => STATUSES.indexOf(r.status) },
    { key: 'due', header: t.columns.due, render: (r) => <DueText task={r} />, sortValue: (r) => r.due_date },
    { key: 'tag', header: t.columns.tag, render: (r) => r.tag ?? '—', sortValue: (r) => r.tag, hideOnNarrow: true },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (r) =>
        r.is_mine ? (
          <div className="ui-row-actions">
            {!archived && <CycleStatusButton task={r} />}
            {!archived && (
              <button type="button" className="ui-btn ui-btn--small" onClick={() => setEditing(r)} aria-label={`${copy.tasks.edit}: ${r.title}`}>
                {copy.tasks.edit}
              </button>
            )}
            <ArchiveButton
              small
              archived={archived}
              recordLabel={r.title}
              onArchive={() => archive.archive(r.id)}
              onRestore={() => archive.restore(r.id)}
              describeError={describeError}
            />
          </div>
        ) : (
          <span className="ui-muted">{t.readOnly}</span>
        ),
    },
  ];

  return (
    <Page
      title={t.title}
      description={t.subtitle}
      actions={
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setEditing('new')}>
          {t.add}
        </button>
      }
    >
      <FilterBar
        defs={defs}
        filters={filters}
        tools={<ListTools page="/tasks" filters={filters} exportOf={{ list: 'tasks', title: t.title, ids: rows?.map((r) => r.id) }} />}
      />
      <div className="ui-toolbar">
        {isManagement && (
          <SegmentedControl
            label={t.whose}
            value={scope}
            onChange={setScope}
            options={[
              { value: 'mine', label: t.mine },
              { value: 'everyone', label: t.everyone },
            ]}
          />
        )}
        <ArchivedToggle />
      </div>
      <DataTable
        stackOnPhone
        caption={t.caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={tasks.isPending}
        error={tasks.isError ? t.loadError : null}
        onRetry={() => void tasks.refetch()}
        empty={{ title: t.empty, body: t.emptyBody, action: archived ? undefined : { label: t.add, onClick: () => setEditing('new') } }}
        isArchived={() => archived}
      />
      {editing && <TaskDialog task={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}
