import { useMemo, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { copy } from '../../copy/en';
import { addDays, formatDate, formatDateTime, formatNumberIN, todayKey } from '../../lib/format';
import { BarChart } from '../../ui/BarChart';
import {
  BoardCard,
  Card,
  ConfirmDialog,
  DateField,
  DetailList,
  EmptyState,
  ErrorMessage,
  FormField,
  ItemList,
  ItemRow,
  Loading,
  Page,
  Section,
  Select,
  StatTiles,
  SwimLaneBoard,
  Tabs,
  TextArea,
  TextInput,
  useToast,
} from '../../ui';
import { usePeople } from '../companies/api';
import {
  useDecide,
  useDecidedInWeek,
  useNoteTargets,
  usePendingCount,
  usePendingProposals,
  useRecentProposals,
  useRecordNames,
  useWeeklyCounts,
  type OutsideProposal,
  type RecordName,
} from './api';
import {
  KINDS,
  PRIORITIES,
  STATUSES,
  applyChoices,
  buildDecision,
  errorCode,
  initialForm,
  lastWeeks,
  missing,
  needsSourceCheck,
  readPayload,
  recordLink,
  weekOf,
  weeklySeries,
  type ApplyAs,
  type DecisionForm,
  type Priority,
  type ProposalForForm,
  type RecordRef,
} from './rules';

const t = copy.outsideInbox;
const affectsLabel = (key: string) => (copy.watcher.affects as Record<string, string>)[key] ?? key;
const TABS = ['inbox', 'board', 'digest'] as const;

/** Outside changes: management only (the route guard and the database both keep the team out). */
export function OutsidePage() {
  const location = useLocation();
  const current = TABS.find((k) => location.pathname.startsWith(`/outside/${k}`)) ?? 'inbox';
  const pending = usePendingCount();
  return (
    <Page title={t.title} description={t.description}>
      <Tabs
        label={t.tabsLabel}
        items={TABS.map((key) => ({
          key,
          label: t.tabs[key],
          to: `/outside/${key}`,
          active: current === key,
          count: key === 'inbox' ? pending.data : undefined,
        }))}
      />
      <Routes>
        <Route index element={<Navigate to="inbox" replace />} />
        <Route path="inbox" element={<Inbox />} />
        <Route path="board" element={<Board />} />
        <Route path="digest" element={<Digest />} />
        <Route path="*" element={<Navigate to="inbox" replace />} />
      </Routes>
    </Page>
  );
}

const forForm = (p: OutsideProposal): ProposalForForm => ({
  kind: p.kind,
  payload: p.payload,
  title: p.item.title,
  summary: p.item.summary,
  matched: p.item.matched,
});

function RecordLabel({ record: r, names }: { record: RecordRef | null; names: Map<string, RecordName> | undefined }) {
  if (!r) return <span className="ui-muted">{t.fields.noMatch}</span>;
  const n = names?.get(`${r.table}:${r.id}`);
  const label = r.table === 'tasks' || r.table === 'activities' ? t.matchedTables[r.table] : `${t.matchedTables[r.table]}: ${n?.name ?? '…'}`;
  const to = recordLink(r, { track: n?.track });
  return to ? (
    <Link className="ui-link" to={to}>
      {label}
    </Link>
  ) : (
    <span>{t.matchedTables[r.table]}</span>
  );
}

function SourceLink({ p }: { p: OutsideProposal }) {
  return (
    <a className="ui-link" href={p.item.link} target="_blank" rel="noopener noreferrer">
      {p.item.sourceName ?? new URL(p.item.link).hostname}
    </a>
  );
}

// ---------- Inbox ----------

function Inbox() {
  const list = usePendingProposals();
  const names = useRecordNames(list.data?.map((p) => p.item.matched) ?? []);
  const [accepting, setAccepting] = useState<OutsideProposal | null>(null);
  const [rejecting, setRejecting] = useState<OutsideProposal | null>(null);

  if (list.isLoading) return <Loading />;
  if (list.isError) return <ErrorMessage message={t.loadError} onRetry={() => void list.refetch()} />;
  const items = list.data ?? [];
  if (items.length === 0) return <EmptyState title={t.emptyTitle} body={t.emptyBody} />;

  return (
    <>
      <div className="ui-stack" role="list" aria-label={t.tabs.inbox}>
        {items.map((p) => (
          <div role="listitem" key={p.id}>
            <ProposalCard p={p} names={names.data} onAccept={() => setAccepting(p)} onReject={() => setRejecting(p)} />
          </div>
        ))}
      </div>
      {accepting && <AcceptDialog p={accepting} names={names.data} onClose={() => setAccepting(null)} />}
      {rejecting && <RejectDialog p={rejecting} onClose={() => setRejecting(null)} />}
    </>
  );
}

function ProposalCard({
  p,
  names,
  onAccept,
  onReject,
}: {
  p: OutsideProposal;
  names: Map<string, RecordName> | undefined;
  onAccept: () => void;
  onReject: () => void;
}) {
  const v = readPayload(p.payload);
  const isDates = v.datesAdded.length > 0 || v.datesRemoved.length > 0;
  const label = isDates ? t.labels.datesChanged : v.summarised === false ? t.labels.notSummarised : v.summarised ? t.labels.ai : (v.label ?? t.labels.ai);
  const compliance = needsSourceCheck(forForm(p), initialForm(forForm(p), ''));
  const details: { label: string; value: React.ReactNode; wide?: boolean }[] = [
    { label: t.fields.source, value: <SourceLink p={p} /> },
    { label: t.fields.fetched, value: formatDateTime(p.item.fetchedAt) },
  ];
  if (p.item.publishedAt) details.push({ label: t.fields.published, value: formatDateTime(p.item.publishedAt) });
  details.push({ label: t.fields.matched, value: <RecordLabel record={p.item.matched} names={names} /> });
  if (v.summary) details.push({ label: `${t.fields.summary} (${t.labels.ai})`, value: v.summary, wide: true });
  if (v.summarised === false && v.reason) details.push({ label: t.labels.notSummarised, value: t.notSummarisedWhy[v.reason] ?? v.reason, wide: true });
  if (v.affects.length) details.push({ label: t.fields.affects, value: v.affects.map(affectsLabel).join(', '), wide: true });
  if (v.suggestedAction) details.push({ label: t.fields.suggested, value: v.suggestedAction, wide: true });
  if (v.dateMentioned) details.push({ label: t.fields.dateWords, value: `${v.dateMentioned} (${t.fields.dateWordsNote})`, wide: true });
  if (v.unclear.length) details.push({ label: t.fields.unclear, value: v.unclear.join(' · '), wide: true });
  if (v.confidence) details.push({ label: t.fields.confidence, value: t.confidence[v.confidence] ?? v.confidence });
  if (v.datesAdded.length) details.push({ label: t.fields.datesAdded, value: v.datesAdded.join(' · '), wide: true });
  if (v.datesRemoved.length) details.push({ label: t.fields.datesRemoved, value: v.datesRemoved.join(' · '), wide: true });

  return (
    <Card>
      <article aria-label={p.item.title ?? t.kinds[p.kind]}>
        <p className="ui-inline">
          <span className="ui-tag ui-tag--info">{label}</span>
          <span className="ui-tag ui-tag--primary">{t.kinds[p.kind]}</span>
        </p>
        <h3>{p.item.title ?? t.kinds[p.kind]}</h3>
        {compliance && <p className="ui-tag ui-tag--warning ui-tag--block">{t.complianceWarning}</p>}
        {p.kind === 'rate_change' && <p className="ui-muted">{t.rateChangeNote}</p>}
        <DetailList items={details} />
        <p className="ui-inline">
          <button type="button" className="ui-btn ui-btn--primary" onClick={onAccept}>
            {t.accept}
          </button>
          <button type="button" className="ui-btn" onClick={onReject}>
            {t.reject}
          </button>
        </p>
      </article>
    </Card>
  );
}

function useDecisionToast() {
  const toast = useToast();
  return {
    done: (status: string) => toast.show(status === 'edited' ? t.edited : status === 'rejected' ? t.rejected : t.accepted),
    message: (e: unknown) => t.errors[errorCode(e) ?? ''] ?? t.saveFailed,
  };
}

function AcceptDialog({ p, names, onClose }: { p: OutsideProposal; names: Map<string, RecordName> | undefined; onClose: () => void }) {
  const me = useCurrentUser();
  const pf = forForm(p);
  const [form, setForm] = useState<DecisionForm>(() => initialForm(pf, me.id));
  const [error, setError] = useState<string | null>(null);
  const decide = useDecide();
  const feedback = useDecisionToast();
  const people = usePeople();
  const targets = useNoteTargets(form.applyAs === 'note');
  const v = readPayload(p.payload);
  const set = <K extends keyof DecisionForm>(k: K, value: DecisionForm[K]) => setForm((f) => ({ ...f, [k]: value }));
  const gaps = missing(pf, form);
  const compliance = needsSourceCheck(pf, form);
  const choices = applyChoices(p.kind, form.complianceItemId !== '');
  const currentDue = names?.get(`compliance_items:${form.complianceItemId}`)?.dueDate;

  const targetOptions = useMemo(() => {
    const opts = (targets.data ?? []).map((o) => ({ value: o.value, label: `${t.targetGroups[o.group]}: ${o.label}` }));
    const matched = p.item.matched;
    if (form.target && !opts.some((o) => o.value === form.target) && matched) {
      const n = names?.get(`${matched.table}:${matched.id}`);
      opts.unshift({ value: form.target, label: `${t.matchedTables[matched.table]}: ${n?.name ?? '…'}` });
    }
    return opts;
  }, [targets.data, form.target, p.item.matched, names]);

  const submit = () => {
    if (gaps.length) {
      setError(t.errors[gaps[0]] ?? null);
      return;
    }
    setError(null);
    decide.mutate(
      { id: p.id, decision: buildDecision(pf, form, me.id) },
      {
        onSuccess: (r) => {
          feedback.done(r.status);
          onClose();
        },
        onError: (e) => {
          const code = errorCode(e);
          setError(feedback.message(e));
          if (code === 'ECUBE_PROPOSAL_DECIDED' || code === 'ECUBE_PROPOSAL_NOT_FOUND') onClose();
        },
      },
    );
  };

  return (
    <ConfirmDialog
      open
      title={t.acceptTitle}
      body={t.acceptIntro}
      confirmLabel={t.accept}
      busy={decide.isPending}
      confirmDisabled={gaps.includes('READ_SOURCE')}
      onConfirm={submit}
      onCancel={onClose}
    >
      <div className="ui-stack">
        <p>
          <SourceLink p={p} />
        </p>
        {compliance && <p className="ui-tag ui-tag--warning ui-tag--block">{t.complianceWarning}</p>}
        <FormField label={t.applyAs}>
          <Select
            value={form.applyAs}
            onChange={(e) => set('applyAs', e.target.value as ApplyAs)}
            options={choices.map((c) => ({ value: c, label: t.applyAsOptions[c] }))}
          />
        </FormField>

        {form.applyAs === 'note' && (
          <>
            <FormField label={t.noteText} hint={t.noteHint} required>
              <TextArea rows={4} maxLength={2000} value={form.noteText} onChange={(e) => set('noteText', e.target.value)} />
            </FormField>
            <FormField label={t.target} hint={t.targetHint} required>
              <Select
                value={form.target}
                onChange={(e) => set('target', e.target.value)}
                placeholder={targets.isLoading ? t.loadingTargets : t.pickTarget}
                options={targetOptions}
              />
            </FormField>
          </>
        )}

        {form.applyAs === 'task' && (
          <>
            <FormField label={t.taskTitle} required>
              <TextInput maxLength={200} value={form.taskTitle} onChange={(e) => set('taskTitle', e.target.value)} />
            </FormField>
            <FormField label={t.taskOwner} required>
              <Select
                value={form.taskOwner}
                onChange={(e) => set('taskOwner', e.target.value)}
                options={(people.data ?? []).map((x) => ({ value: x.id, label: x.name }))}
              />
            </FormField>
            <FormField label={t.taskDue} hint={v.dateMentioned ? `${t.fields.dateWords}: ${v.dateMentioned}. ${t.fields.dateWordsNote}` : undefined}>
              <DateField value={form.taskDue} onChange={(d) => set('taskDue', d)} />
            </FormField>
            <FormField label={t.taskPriority}>
              <Select
                value={form.taskPriority}
                onChange={(e) => set('taskPriority', e.target.value as Priority)}
                options={PRIORITIES.map((x) => ({ value: x, label: t.priorities[x] }))}
              />
            </FormField>
          </>
        )}

        {form.applyAs === 'date_change' && (
          <>
            <p>
              <RecordLabel record={{ table: 'compliance_items', id: form.complianceItemId }} names={names} />
              {currentDue !== undefined && <> · {t.currentDue(currentDue ? formatDate(currentDue) : '—')}</>}
            </p>
            {(v.datesAdded.length > 0 || v.dateMentioned) && (
              <p className="ui-muted">
                {v.datesAdded.length > 0 ? `${t.fields.datesAdded}: ${v.datesAdded.join(' · ')}` : `${t.fields.dateWords}: ${v.dateMentioned}`}
              </p>
            )}
            <FormField label={t.newDueDate} hint={t.newDueDateHint} required>
              <DateField value={form.newDueDate} onChange={(d) => set('newDueDate', d)} />
            </FormField>
          </>
        )}

        {compliance && (
          <label className="ui-check">
            <input type="checkbox" checked={form.readSource} onChange={(e) => set('readSource', e.target.checked)} />
            {t.readSource}
          </label>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </ConfirmDialog>
  );
}

function RejectDialog({ p, onClose }: { p: OutsideProposal; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const decide = useDecide();
  const feedback = useDecisionToast();
  return (
    <ConfirmDialog
      open
      title={t.rejectTitle}
      body={t.rejectBody}
      confirmLabel={t.reject}
      tone="danger"
      busy={decide.isPending}
      onCancel={onClose}
      onConfirm={() =>
        decide.mutate(
          { id: p.id, decision: { decision: 'reject', details: reason.trim() ? { reason: reason.trim() } : {} } },
          {
            onSuccess: (r) => {
              feedback.done(r.status);
              onClose();
            },
            onError: (e) => setError(feedback.message(e)),
          },
        )
      }
    >
      <FormField label={t.rejectReason}>
        <TextArea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </FormField>
      {error && <p role="alert">{error}</p>}
    </ConfirmDialog>
  );
}

// ---------- Board ----------

const COLUMN_TONE = { pending: 'warning', accepted: 'success', edited: 'info', rejected: 'neutral' } as const;

function Board() {
  const since = useMemo(() => addDays(todayKey(), -90), []);
  const list = useRecentProposals(since);
  const people = usePeople();
  if (list.isLoading) return <Loading />;
  if (list.isError) return <ErrorMessage message={t.loadError} onRetry={() => void list.refetch()} />;
  const items = list.data ?? [];
  const nameOf = (id: string | null) => people.data?.find((x) => x.id === id)?.name ?? '';
  return (
    <Section title={t.tabs.board}>
      <p className="ui-muted">{t.board.intro}</p>
      {items.length === 0 ? (
        <EmptyState title={t.board.empty} />
      ) : (
        <SwimLaneBoard
          label={t.board.label}
          columns={STATUSES.map((s) => ({ id: s, title: t.statuses[s], tone: COLUMN_TONE[s], muted: s === 'rejected' }))}
          lanes={KINDS.filter((k) => items.some((p) => p.kind === k)).map((k) => ({ id: k, title: t.kinds[k] }))}
          items={items}
          itemKey={(p) => p.id}
          columnOf={(p) => p.status}
          laneOf={(p) => p.kind}
          renderCard={(p) => (
            <BoardCard
              title={p.item.title ?? t.kinds[p.kind]}
              subtitle={p.item.sourceName ?? undefined}
              meta={p.reviewedAt ? t.digest.by(nameOf(p.reviewedBy), formatDate(weekDay(p.reviewedAt))) : formatDate(weekDay(p.createdAt))}
            />
          )}
        />
      )}
    </Section>
  );
}

const weekDay = (instant: string) => todayKey(new Date(instant));

// ---------- Weekly digest ----------

function Digest() {
  const [params, setParams] = useSearchParams();
  const thisMonday = weekOf(new Date());
  const asked = params.get('week');
  const monday = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= thisMonday ? weekOf(`${asked}T12:00:00+05:30`) : thisMonday;
  const weeks = lastWeeks(monday, 8);
  const decided = useDecidedInWeek(monday);
  const counts = useWeeklyCounts(weeks[0]);
  const pending = usePendingCount();
  const people = usePeople();
  const names = useRecordNames(decided.data?.map((p) => p.applied) ?? []);
  const nameOf = (id: string | null) => people.data?.find((x) => x.id === id)?.name ?? '';
  const go = (key: string) => setParams(key === thisMonday ? {} : { week: key });

  const series = weeklySeries(counts.data ?? [], weeks);
  const thisWeek = series[series.length - 1];
  const verified = (decided.data ?? []).filter((p) => p.status === 'accepted' || p.status === 'edited');

  return (
    <Section
      title={t.digest.title(formatDate(monday), formatDate(addDays(monday, 6)))}
      actions={
        <span className="ui-inline">
          <button type="button" className="ui-btn" onClick={() => go(addDays(monday, -7))}>
            {t.digest.previous}
          </button>
          {monday !== thisMonday && (
            <button type="button" className="ui-btn" onClick={() => go(addDays(monday, 7))}>
              {t.digest.next}
            </button>
          )}
          {monday !== thisMonday && (
            <button type="button" className="ui-btn" onClick={() => go(thisMonday)}>
              {t.digest.thisWeek}
            </button>
          )}
          <button type="button" className="ui-btn" onClick={() => window.print()}>
            {t.digest.print}
          </button>
        </span>
      }
    >
      <p className="ui-muted">{t.digest.intro}</p>
      <StatTiles
        label={t.digest.tilesLabel}
        items={[
          { label: t.digest.tiles.verified, value: formatNumberIN(thisWeek?.verified ?? 0), tone: 'success' },
          { label: t.digest.tiles.rejected, value: formatNumberIN(thisWeek?.rejected ?? 0) },
          { label: t.digest.tiles.waiting, value: formatNumberIN(pending.data ?? 0), tone: (pending.data ?? 0) > 0 ? 'warning' : undefined, to: '/outside/inbox' },
        ]}
      />
      {decided.isLoading ? (
        <Loading />
      ) : decided.isError ? (
        <ErrorMessage message={t.loadError} onRetry={() => void decided.refetch()} />
      ) : verified.length === 0 ? (
        <EmptyState title={t.digest.none} />
      ) : (
        <ItemList label={t.digest.tiles.verified}>
          {verified.map((p) => (
            <ItemRow
              key={p.id}
              main={
                <>
                  <strong>{p.item.title ?? t.kinds[p.kind]}</strong> · <span className="ui-tag ui-tag--success">{t.statuses[p.status]}</span>
                  <br />
                  {t.fields.applied}: <RecordLabel record={p.applied} names={names.data} /> · {t.fields.source}: <SourceLink p={p} />
                </>
              }
              meta={p.reviewedAt ? t.digest.by(nameOf(p.reviewedBy), formatDateTime(p.reviewedAt)) : undefined}
            />
          ))}
        </ItemList>
      )}
      {counts.isError ? (
        <ErrorMessage message={t.loadError} onRetry={() => void counts.refetch()} />
      ) : (
        <BarChart
          title={t.digest.chartTitle}
          source={t.digest.chartSource(formatDateTime(new Date()))}
          categoryLabel={t.digest.chartCategory}
          series={[
            { key: 'verified', label: t.digest.series.verified, slot: 'series-6' },
            { key: 'rejected', label: t.digest.series.rejected, slot: 'series-3' },
          ]}
          rows={series.map((s) => ({
            key: s.week,
            label: formatDate(s.week).replace(/ \d{4}$/, ''),
            fullLabel: formatDate(s.week),
            values: { verified: s.verified, rejected: s.rejected },
          }))}
          format={(n) => formatNumberIN(n)}
          axisFormat={(n) => formatNumberIN(n)}
          linkOf={(row) => `/outside/digest?week=${row.key}`}
          wholeNumbers
        />
      )}
    </Section>
  );
}
