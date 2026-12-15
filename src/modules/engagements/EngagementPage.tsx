import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { describeError } from '../../lib/records';
import { formatDate, formatTimeRange, todayKey } from '../../lib/format';
import { ArchiveButton, Card, DetailList, EmptyState, ErrorMessage, Loading, Page, Section, Tabs, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { useArchiveEngagement, useEngagement, useSnooze, useTrail, type EngagementRow } from './api';
import { canEditEngagement } from './access';
import { EngagementHistory } from './EngagementHistory';
import { DealAssistant } from '../assistant/AskPanel';
import { ActivityDialog, SnoozeDialog, StageDialog } from './dialogs';
import { FreshnessTag, activityTypeLabel, instrumentLabel, paymentLabel, typeLabel, valueText, valueWithRupees } from './display';
import type { Track } from './rules';

const t = copy.engagements;
const d = t.detail;

type DialogName = 'stage' | 'snooze' | 'activity' | null;

export function EngagementPage({ track }: { track: Track }) {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const engagement = useEngagement(id);
  const [dialog, setDialog] = useState<DialogName>(null);
  const trackTitle = t.tracks[track].title;

  if (engagement.isPending) return <Loading />;
  if (engagement.isError) return <ErrorMessage message={t.loadError} onRetry={() => void engagement.refetch()} />;
  const e = engagement.data;
  if (!e || e.track !== track) {
    return <Page title={t.notFoundTitle} description={e ? t.wrongTrack : t.notFoundBody} back={{ to: `/${track}`, label: trackTitle }} />;
  }
  return (
    <EngagementView
      e={e}
      track={track}
      trackTitle={trackTitle}
      editable={canEditEngagement(user, e)}
      canSeeHistory={user.role === 'management'}
      dialog={dialog}
      setDialog={setDialog}
    />
  );
}

function EngagementView({
  e,
  track,
  trackTitle,
  editable,
  canSeeHistory,
  dialog,
  setDialog,
}: {
  e: EngagementRow;
  track: Track;
  trackTitle: string;
  editable: boolean;
  /** Change history is management only, as in the database. */
  canSeeHistory: boolean;
  dialog: DialogName;
  setDialog: (d: DialogName) => void;
}) {
  const toast = useToast();
  const trail = useTrail(e.id);
  const [params] = useSearchParams();
  const showHistory = canSeeHistory && params.get('tab') === 'history';
  const archive = useArchiveEngagement();
  const snooze = useSnooze();
  const archived = e.deleted_at !== null;
  const canAct = editable && !archived;
  const today = todayKey();
  const overdue = e.next_action_date !== null && e.next_action_date < today && !e.stage_is_terminal;

  async function endSnooze() {
    try {
      await snooze.mutateAsync({ id: e.id, until: null, reason: null });
      toast.show(t.snooze.ended);
    } catch (err) {
      toast.show(describeError(err), 'error');
    }
  }

  const fields =
    track === 'cb'
      ? [
          { label: t.fields.type, value: typeLabel(e.type) },
          { label: t.fields.stage, value: e.stage_name },
          { label: t.fields.owner, value: e.owner_name },
          { label: t.fields.amount, value: valueWithRupees(e) },
          { label: t.fields.deliveryDate, value: e.delivery_date ? formatDate(e.delivery_date) : null },
          { label: t.fields.payment, value: paymentLabel(e.payment_status) },
        ]
      : [
          { label: t.fields.country, value: e.country },
          { label: t.fields.instrument, value: instrumentLabel(e.instrument) },
          { label: t.fields.size, value: valueText(e.size, e.size_currency) },
          { label: t.fields.exchange, value: e.exchange },
          { label: t.fields.stage, value: e.stage_name },
          { label: t.fields.owner, value: e.owner_name },
          { label: t.fields.amount, value: valueWithRupees(e) },
        ];

  return (
    <Page
      title={e.name ? `${e.company_name} · ${e.name}` : e.company_name}
      description={
        <span className="ui-inline">
          <span className="ui-tag ui-tag--primary">{e.stage_name}</span>
          <FreshnessTag row={e} />
          <span>{t.freshness.days(e.days_since_touch)}</span>
        </span>
      }
      back={{ to: `/${track}`, label: trackTitle }}
      actions={
        editable && (
          <>
            {canAct && (
              <button type="button" className="ui-btn ui-btn--primary" onClick={() => setDialog('stage')}>
                {t.stage.button}
              </button>
            )}
            {canAct && !e.stage_is_terminal &&
              (e.is_snoozed ? (
                <button type="button" className="ui-btn" onClick={() => void endSnooze()}>
                  {t.snooze.end}
                </button>
              ) : (
                <button type="button" className="ui-btn" onClick={() => setDialog('snooze')}>
                  {t.snooze.button}
                </button>
              ))}
            {canAct && (
              <Link className="ui-btn" to={`/${track}/${e.id}/edit`}>
                {t.edit}
              </Link>
            )}
            <ArchiveButton
              archived={archived}
              recordLabel={e.company_name}
              onArchive={() => archive.archive(e.id)}
              onRestore={() => archive.restore(e.id)}
              describeError={describeError}
            />
          </>
        )
      }
    >
      {archived && <p className="ui-message ui-message--warning">{d.archivedBanner}</p>}
      {!editable && <p className="ui-message ui-message--info">{d.readOnly(e.owner_name)}</p>}
      {e.is_snoozed && e.snoozed_until && e.snooze_reason && (
        <p className="ui-message ui-message--info">{t.snooze.note(formatDate(e.snoozed_until), e.snooze_reason)}</p>
      )}

      <Section title={d.nextStep}>
        <Card>
          <p className="ui-lead">{e.next_action}</p>
          <p className="ui-muted">
            {e.next_action_date ? formatDate(e.next_action_date, { weekday: true }) : d.noDate}{' '}
            {overdue && <span className="ui-tag ui-tag--warning">{d.overdue}</span>}
          </p>
        </Card>
      </Section>

      <Section title={copy.ai.ask.panelTitle}>
        <DealAssistant engagementId={e.id} />
      </Section>

      <Section title={d.fields}>
        <Card>
          <DetailList
            items={[
              {
                label: t.fields.company,
                value: (
                  <Link className="ui-link" to={`/companies/${e.company_id}`}>
                    {e.company_name}
                  </Link>
                ),
              },
              ...fields,
              { label: t.fields.summary, value: e.summary, wide: true },
            ]}
          />
        </Card>
      </Section>

      <Section title={d.links}>
        <Card>
          {e.links.length === 0 ? (
            <p className="ui-muted">{d.noLinks}</p>
          ) : (
            <ul className="ui-plain-list">
              {e.links.map((l) => (
                <li key={l.url}>
                  <a className="ui-link" href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Section>

      {canSeeHistory && (
        <Tabs
          label={copy.history.tabsLabel}
          items={[
            { key: 'trail', label: copy.history.tabTrail, to: `/${track}/${e.id}`, active: !showHistory },
            { key: 'history', label: copy.history.tabHistory, to: `/${track}/${e.id}?tab=history`, active: showHistory },
          ]}
        />
      )}
      {showHistory ? (
        <EngagementHistory id={e.id} />
      ) : (
        <Section
          title={d.trail}
          actions={
            canAct && (
              <button type="button" className="ui-btn ui-btn--primary" onClick={() => setDialog('activity')}>
                {t.activity.add}
              </button>
            )
          }
        >
          {trail.isPending ? (
            <Loading />
          ) : trail.isError ? (
            <ErrorMessage message={d.trailError} onRetry={() => void trail.refetch()} />
          ) : trail.data.length === 0 ? (
            <EmptyState
              title={d.trailEmpty}
              body={d.trailEmptyBody}
              action={canAct ? { label: t.activity.add, onClick: () => setDialog('activity') } : undefined}
            />
          ) : (
            <ol className="ui-trail" aria-label={d.trailCaption}>
              {trail.data.map((a) => (
                <li key={a.id} className="ui-trail__item" data-kind={a.type === 'stage_change' ? 'system' : 'activity'}>
                  <div className="ui-trail__head">
                    <span className="ui-trail__date">
                      {formatDate(a.date)}
                      {a.start_time && ` · ${formatTimeRange(a.start_time, a.end_time)}`}
                    </span>
                    <span className="ui-tag">{activityTypeLabel(a.type)}</span>
                    <span className="ui-trail__title">{a.title}</span>
                  </div>
                  {a.note && <p className="ui-trail__note">{a.note}</p>}
                  {a.after_note && (
                    <p className="ui-trail__note">
                      <strong>{t.activity.afterNote}: </strong>
                      {a.after_note}
                    </p>
                  )}
                  {a.people.length > 0 && <p className="ui-trail__people">{a.people.join(', ')}</p>}
                </li>
              ))}
            </ol>
          )}
        </Section>
      )}

      {dialog === 'stage' && <StageDialog engagement={e} onClose={() => setDialog(null)} />}
      {dialog === 'snooze' && <SnoozeDialog engagement={e} onClose={() => setDialog(null)} />}
      {dialog === 'activity' && <ActivityDialog engagement={e} onClose={() => setDialog(null)} />}
    </Page>
  );
}
