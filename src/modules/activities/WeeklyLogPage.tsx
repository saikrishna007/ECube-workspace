import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { addDays, formatDate, formatTimeRange, todayKey } from '../../lib/format';
import { DayColumns, EntryCard, EntryText, ErrorMessage, Loading, Page, type DayColumn } from '../../ui';
import { copy } from '../../copy/en';
import { useWeek, type ActivityListRow } from './api';
import { LogEntryDialog } from './dialogs';
import { activityTypeLabel, areaLabel, engagementPath, engagementText } from './display';
import { groupWeek, weekStart } from './rules';

const t = copy.weekly;
const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

/** Management only: the week's activities, Monday to Friday. */
export function WeeklyLogPage() {
  const [params, setParams] = useSearchParams();
  const today = todayKey();
  const monday = weekStart(params.get('week'), today);
  const week = useWeek(monday);
  const [adding, setAdding] = useState(false);

  const go = (target: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (target) next.set('week', target);
        else next.delete('week');
        return next;
      },
      { replace: true },
    );

  const thisMonday = weekStart(null, today);
  const defaultDate = monday === thisMonday ? today : monday;

  let body;
  if (week.isPending) body = <Loading />;
  else if (week.isError) body = <ErrorMessage message={t.loadError} onRetry={() => void week.refetch()} />;
  else {
    const { days, weekend } = groupWeek(week.data, monday);
    const columns: DayColumn[] = days.map((d, i) => ({
      key: d.date,
      heading: `${WEEKDAY[i]} ${formatDate(d.date).replace(/ \d{4}$/, '')}`,
      sub: d.entries.length > 0 ? t.count(d.entries.length) : undefined,
      current: d.date === today,
      items: d.entries.map((a) => <LogEntry key={a.id} entry={a} />),
      emptyText: t.nothing,
    }));
    if (weekend.length > 0) {
      columns.push({
        key: 'weekend',
        heading: t.weekend,
        sub: t.count(weekend.length),
        items: weekend.map((a) => <LogEntry key={a.id} entry={a} showDate />),
        emptyText: t.nothing,
      });
    }
    body = (
      <>
        <DayColumns columns={columns} label={t.weekOf(formatDate(monday), formatDate(addDays(monday, 4)))} />
      </>
    );
  }

  return (
    <Page
      title={t.title}
      description={t.subtitle}
      actions={
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setAdding(true)}>
          {t.add}
        </button>
      }
    >
      <div className="ui-toolbar">
        <div className="ui-inline">
          <button type="button" className="ui-btn ui-btn--small" onClick={() => go(addDays(monday, -7))}>
            <span aria-hidden="true">← </span>
            {t.previous}
          </button>
          <button type="button" className="ui-btn ui-btn--small" onClick={() => go(null)} disabled={monday === thisMonday}>
            {t.thisWeek}
          </button>
          <button type="button" className="ui-btn ui-btn--small" onClick={() => go(addDays(monday, 7))}>
            {t.next}
            <span aria-hidden="true"> →</span>
          </button>
        </div>
        <p className="ui-lead" aria-live="polite">
          {t.weekOf(formatDate(monday, { weekday: true }), formatDate(addDays(monday, 4), { weekday: true }))}
        </p>
      </div>
      <p className="ui-muted">{t.privateLegend}</p>
      {body}
      {adding && <LogEntryDialog defaultDate={defaultDate} onClose={() => setAdding(false)} />}
    </Page>
  );
}

function LogEntry({ entry, showDate = false }: { entry: ActivityListRow; showDate?: boolean }) {
  const path = engagementPath(entry);
  const where = engagementText(entry);
  const time = formatTimeRange(entry.start_time, entry.end_time);
  const restricted = entry.type === 'investor' || !entry.engagement_id;
  return (
    <EntryCard
      tone={restricted ? 'private' : undefined}
      meta={
        <>
          <span className="ui-tag">{activityTypeLabel(entry.type)}</span>
          {showDate && <span>{formatDate(entry.date, { weekday: true })}</span>}
          {time && <span>{time}</span>}
        </>
      }
      title={entry.title}
    >
      {path && where ? (
        <Link className="ui-link" to={path}>
          {where}
        </Link>
      ) : (
        <EntryText muted>{areaLabel(entry.module_tag)}</EntryText>
      )}
      {entry.note && <EntryText>{entry.note}</EntryText>}
      {entry.after_note && <EntryText>{t.afterNote(entry.after_note)}</EntryText>}
      {entry.people.length > 0 && <EntryText muted>{entry.people.join(', ')}</EntryText>}
    </EntryCard>
  );
}
