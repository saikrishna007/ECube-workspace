import { useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { formatDate, todayKey } from '../../lib/format';
import { EmptyState, ErrorMessage, ItemList, ItemRow, Loading, Page, Section, SegmentedControl, StatTiles } from '../../ui';
import { copy } from '../../copy/en';
import { AfterNoteDialog } from '../activities/dialogs';
import { activityTypeLabel, engagementText, whenText } from '../activities/display';
import { DueText, PriorityTag } from '../tasks/display';
import { CycleStatusButton, TaskDialog } from '../tasks/TaskDialog';
import { useTodayMeetings, useTodayStale, useTodayTasks, type OpenMeeting, type TodayScope } from './api';

const t = copy.today;

/** Home screen: what needs the signed-in person today. Management can switch to the whole team. */
export function TodayPage() {
  const user = useCurrentUser();
  const location = useLocation();
  const blocked = (location.state as { blocked?: string } | null)?.blocked;
  const [params, setParams] = useSearchParams();
  const isManagement = user.role === 'management';
  const scope: TodayScope = isManagement && params.get('view') === 'team' ? 'team' : 'mine';
  const team = scope === 'team';
  const today = todayKey();

  const tasks = useTodayTasks(scope);
  const stale = useTodayStale(scope);
  const meetings = useTodayMeetings(scope);
  const [addingTask, setAddingTask] = useState(false);
  const [noting, setNoting] = useState<OpenMeeting | null>(null);

  const setScope = (v: TodayScope) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (v === 'team') next.set('view', 'team');
        else next.delete('view');
        return next;
      },
      { replace: true },
    );

  const count = (n: number | undefined) => (n === undefined ? '…' : n);
  const tone = (n: number | undefined) => (n ? 'warning' : 'success') as 'warning' | 'success';

  return (
    <Page
      title={t.title}
      description={t.subtitle(formatDate(today, { weekday: true }))}
      actions={
        isManagement ? (
          <SegmentedControl
            label={t.view}
            value={scope}
            onChange={setScope}
            options={[
              { value: 'mine', label: t.mine },
              { value: 'team', label: t.team },
            ]}
          />
        ) : undefined
      }
    >
      {blocked && (
        <p role="status" className="ui-message ui-message--info">
          {copy.auth.moduleBlocked(blocked)}
        </p>
      )}

      <StatTiles
        label={t.summary}
        items={[
          { label: t.tileTasks, value: count(tasks.data?.length), tone: tone(tasks.data?.length) },
          { label: t.tileStale, value: count(stale.data?.length), tone: tone(stale.data?.length) },
          { label: t.tileMeetings, value: count(meetings.data?.length), tone: tone(meetings.data?.length) },
        ]}
      />

      <Section
        title={t.tasks}
        actions={
          <>
            <Link className="ui-btn ui-btn--small" to="/tasks">
              {t.allTasks}
            </Link>
            <button type="button" className="ui-btn ui-btn--small ui-btn--primary" onClick={() => setAddingTask(true)}>
              {t.addTask}
            </button>
          </>
        }
      >
        <Block query={tasks} empty={t.tasksEmpty} emptyBody={t.tasksEmptyBody}>
          {(rows) => (
            <ItemList label={t.tasks}>
              {rows.map((r) => (
                <ItemRow
                  key={r.id}
                  main={r.title}
                  meta={
                    <>
                      <PriorityTag priority={r.priority} />
                      <DueText task={r} />
                      {r.tag && <span>{r.tag}</span>}
                      {team && <span>{t.owner(r.person_name)}</span>}
                    </>
                  }
                  actions={r.is_mine ? <CycleStatusButton task={r} /> : undefined}
                />
              ))}
            </ItemList>
          )}
        </Block>
      </Section>

      <Section title={t.stale}>
        <p className="ui-muted">{t.staleHint}</p>
        <Block query={stale} empty={t.staleEmpty}>
          {(rows) => (
            <ItemList label={t.stale}>
              {rows.map((r) => (
                <ItemRow
                  key={r.id}
                  main={
                    <Link className="ui-link" to={`/${r.track}/${r.id}`}>
                      {r.name ? `${r.company_name} · ${r.name}` : r.company_name}
                    </Link>
                  }
                  meta={
                    <>
                      <span className="ui-tag ui-tag--danger">{t.staleDays(r.days_since_touch)}</span>
                      <span>{r.stage_name}</span>
                      <span>{r.next_action}</span>
                      {team && <span>{t.owner(r.person_name)}</span>}
                    </>
                  }
                />
              ))}
            </ItemList>
          )}
        </Block>
      </Section>

      <Section title={t.meetings}>
        <p className="ui-muted">{t.meetingsHint}</p>
        <Block query={meetings} empty={t.meetingsEmpty}>
          {(rows) => (
            <ItemList label={t.meetings}>
              {rows.map((r) => {
                const where = engagementText(r);
                return (
                  <ItemRow
                    key={r.id}
                    main={r.title}
                    meta={
                      <>
                        <span className="ui-tag">{activityTypeLabel(r.type)}</span>
                        <span>{whenText(r)}</span>
                        {where && r.engagement_id && r.track && (
                          <Link className="ui-link" to={`/${r.track}/${r.engagement_id}`}>
                            {where}
                          </Link>
                        )}
                        {team && r.person_name && <span>{t.owner(r.person_name)}</span>}
                      </>
                    }
                    actions={
                      r.is_mine || isManagement ? (
                        <button type="button" className="ui-btn ui-btn--small" onClick={() => setNoting(r)}>
                          {t.addNotes}
                        </button>
                      ) : undefined
                    }
                  />
                );
              })}
            </ItemList>
          )}
        </Block>
      </Section>

      {addingTask && <TaskDialog defaultDue={today} onClose={() => setAddingTask(false)} />}
      {noting && <AfterNoteDialog meeting={{ ...noting, after_note: null }} onClose={() => setNoting(null)} />}
    </Page>
  );
}

/** Loading, error and empty states for one Today list. */
function Block<T>({
  query,
  empty,
  emptyBody,
  children,
}: {
  query: { isPending: boolean; isError: boolean; data: T[] | undefined; refetch: () => unknown };
  empty: string;
  emptyBody?: string;
  children: (rows: T[]) => ReactNode;
}) {
  if (query.isPending) return <Loading />;
  if (query.isError || !query.data) return <ErrorMessage message={t.loadError} onRetry={() => void query.refetch()} />;
  if (query.data.length === 0) return <EmptyState title={empty} body={emptyBody} />;
  return <>{children(query.data)}</>;
}
