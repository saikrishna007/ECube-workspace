import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { todayKey } from '../../lib/format';
import { DataTable, Page, SegmentedControl, type Column } from '../../ui';
import { ExportOnly } from '../search/ListTools';
import { copy } from '../../copy/en';
import { useMeetings, type ActivityListRow } from './api';
import { AfterNoteDialog, LogEntryDialog } from './dialogs';
import { activityTypeLabel, CalendarLink, engagementPath, engagementText, whenText } from './display';
import { filterMeetings, sortMeetings, type MeetingView } from './rules';

const t = copy.meetings;
const VIEWS: MeetingView[] = ['upcoming', 'needs_notes', 'past', 'all'];

function viewOf(param: string | null): MeetingView {
  return VIEWS.includes(param as MeetingView) ? (param as MeetingView) : 'upcoming';
}

/** Management only: meetings and calls, with notes written afterwards. */
export function MeetingsPage() {
  const [params, setParams] = useSearchParams();
  const view = viewOf(params.get('show'));
  const meetings = useMeetings();
  const [adding, setAdding] = useState(false);
  const [noting, setNoting] = useState<ActivityListRow | null>(null);

  const setView = (v: MeetingView) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (v === 'upcoming') next.delete('show');
        else next.set('show', v);
        return next;
      },
      { replace: true },
    );

  const rows = meetings.data ? sortMeetings(filterMeetings(meetings.data, view), view) : undefined;

  const columns: Column<ActivityListRow>[] = [
    { key: 'when', header: t.columns.when, render: (r) => whenText(r) },
    {
      key: 'title',
      header: t.columns.title,
      render: (r) => (
        <div>
          <span className="ui-tag">{activityTypeLabel(r.type)}</span> {r.title}
          {r.people.length > 0 && <p className="ui-muted">{r.people.join(', ')}</p>}
        </div>
      ),
    },
    {
      key: 'engagement',
      header: t.columns.engagement,
      render: (r) => {
        const path = engagementPath(r);
        const text = engagementText(r);
        return path && text ? (
          <Link className="ui-link" to={path}>
            {text}
          </Link>
        ) : (
          '—'
        );
      },
      hideOnNarrow: true,
    },
    { key: 'owner', header: t.columns.owner, render: (r) => r.responsible_name ?? '—', hideOnNarrow: true },
    {
      key: 'notes',
      header: t.columns.notes,
      render: (r) =>
        r.after_note ? (
          <span className="ui-tag ui-tag--success">{t.notesDone}</span>
        ) : r.needs_notes ? (
          <span className="ui-tag ui-tag--warning">{t.notesMissing}</span>
        ) : r.is_past ? (
          '—'
        ) : (
          <span className="ui-muted">{t.notesLater}</span>
        ),
    },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (r) => (
        <div className="ui-row-actions">
          {r.is_past ? (
            <button type="button" className="ui-btn ui-btn--small" onClick={() => setNoting(r)}>
              {r.after_note ? t.editNotes : copy.today.addNotes}
            </button>
          ) : (
            <CalendarLink row={r} />
          )}
        </div>
      ),
    },
  ];

  return (
    <Page
      title={t.title}
      description={t.subtitle}
      actions={
        <>
          <ExportOnly list="activities" title={t.title} ids={rows?.map((m) => m.id)} filters={`show=${view}`} />
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => setAdding(true)}>
            {t.add}
          </button>
        </>
      }
    >
      <div className="ui-toolbar">
        <SegmentedControl
          label={t.show}
          value={view}
          onChange={setView}
          options={[
            { value: 'upcoming', label: t.upcoming },
            { value: 'needs_notes', label: t.needsNotes },
            { value: 'past', label: t.past },
            { value: 'all', label: t.all },
          ]}
        />
      </div>
      <DataTable
        caption={t.caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={meetings.isPending}
        error={meetings.isError ? t.loadError : null}
        onRetry={() => void meetings.refetch()}
        empty={{ title: t.empty, body: t.emptyBody, action: { label: t.add, onClick: () => setAdding(true) } }}
      />
      {adding && <LogEntryDialog title={t.add} defaultDate={todayKey()} defaultType="meeting" onClose={() => setAdding(false)} />}
      {noting && <AfterNoteDialog meeting={noting} onClose={() => setNoting(null)} />}
    </Page>
  );
}
