import { useState } from 'react';
import {
  ArchiveButton,
  ArchivedToggle,
  BoardCard,
  ConfirmDialog,
  DataTable,
  DateField,
  ErrorMessage,
  FormField,
  Section,
  Select,
  SwimLaneBoard,
  TextArea,
  TextInput,
  useArchivedView,
  useToast,
  type BoardColumn,
  type Column,
} from '../../ui';
import { copy } from '../../copy/en';
import { formatDate, formatDateTime, toDateKey, todayKey } from '../../lib/format';
import { fieldErrors } from '../companies/rules';
import { usePeople } from '../companies/api';
import {
  useArchiveWatcherRow,
  useCleanUp,
  useSaveSource,
  useSaveTopic,
  useSources,
  useSwitchSource,
  useTopics,
  type SourceWithHealth,
  type TopicRow,
} from './api';
import { AREAS, FREQUENCIES, KINDS, cleanUpText, healthText, sourceInput, topicInput, watcherErrorMessage, type Area, type HealthState } from './rules';

const t = copy.watcher;
const areaOptions = AREAS.map((a) => ({ value: a, label: t.areas[a] }));

/** Admin → Outside watcher (management only): the sources the watcher reads and the topics it keeps. */
export function WatcherTab() {
  return (
    <>
      <p className="ui-muted">{t.intro}</p>
      <HealthSection />
      <ArchivedToggle />
      <SourcesSection />
      <TopicsSection />
      <CleanUpSection />
    </>
  );
}

// ---------- Sources health (Prompt 24b) ----------

const stateOf = (s: SourceWithHealth): HealthState => (s.enabled ? (s.health?.state ?? 'not_run') : 'off');
const sourceHealthText = (s: SourceWithHealth) => healthText(s.health, s.enabled);
const healthColumns: BoardColumn[] = [
  { id: 'failing', title: t.health.states.failing, tone: 'warning' },
  { id: 'quiet', title: t.health.states.quiet, tone: 'accent' },
  { id: 'working', title: t.health.states.working, tone: 'success' },
  { id: 'not_run', title: t.health.states.not_run, tone: 'info' },
];
const STATE_ORDER: Record<HealthState, number> = { failing: 0, quiet: 1, working: 2, not_run: 3, off: 4 };

function HealthSection() {
  const sources = useSources();
  const live = (sources.data ?? []).filter((s) => s.deleted_at === null);
  const on = live.filter((s) => s.enabled);
  const usedAreas = AREAS.filter((a) => on.some((s) => s.area === a));
  const when = (v: string | null | undefined) => (v ? formatDateTime(v) : t.health.never);

  const columns: Column<SourceWithHealth>[] = [
    { key: 'name', header: t.health.columns.name, sortValue: (s) => s.name, render: (s) => <strong>{s.name}</strong> },
    {
      key: 'state',
      header: t.health.columns.state,
      sortValue: (s) => STATE_ORDER[stateOf(s)],
      render: (s) => <span className={`ui-tag ${stateTag(stateOf(s))}`}>{t.health.states[stateOf(s)]}</span>,
    },
    { key: 'lastRun', header: t.health.columns.lastRun, sortValue: (s) => s.health?.ran_at ?? '', render: (s) => when(s.health?.ran_at) },
    { key: 'lastSuccess', header: t.health.columns.lastSuccess, render: (s) => when(s.health?.last_success_at), hideOnNarrow: true },
    {
      key: 'newest',
      header: t.health.columns.newest,
      render: (s) => (s.health?.newest_entry_at ? formatDate(toDateKey(new Date(s.health.newest_entry_at))) : t.health.none),
      hideOnNarrow: true,
    },
    {
      key: 'counts',
      header: t.health.columns.counts,
      align: 'right',
      render: (s) => (s.health?.ran_at ? t.health.counts(s.health.entries_seen ?? 0, s.health.items_last_run ?? 0) : t.health.none),
      hideOnNarrow: true,
    },
    {
      key: 'problem',
      header: t.health.columns.problem,
      render: (s) => (
        <>
          <span className="ui-break">{sourceHealthText(s)}</span>
          {s.health?.robots_blocked && s.enabled && (
            <>
              <br />
              <span className="ui-muted">{t.health.robotsBlocked}</span>
            </>
          )}
        </>
      ),
    },
  ];

  return (
    <Section title={t.health.title}>
      <p className="ui-muted">{t.health.intro}</p>
      {sources.data && on.length === 0 && <p className="ui-muted">{t.health.noneOn}</p>}
      {on.length > 0 && (
        <SwimLaneBoard
          label={t.health.boardLabel}
          columns={healthColumns}
          lanes={usedAreas.map((a) => ({ id: a, title: t.areas[a] }))}
          items={on}
          itemKey={(s) => s.id}
          columnOf={stateOf}
          laneOf={(s) => s.area}
          renderCard={(s) => (
            <BoardCard title={s.name} subtitle={s.health?.robots_blocked ? `${sourceHealthText(s)} ${t.health.robotsBlocked}` : sourceHealthText(s)} />
          )}
        />
      )}
      <DataTable
        caption={t.health.caption}
        columns={columns}
        rows={sources.data ? live : undefined}
        rowKey={(s) => s.id}
        loading={sources.isPending}
        error={sources.isError ? copy.admin.loadError : null}
        onRetry={() => void sources.refetch()}
        empty={{ title: t.health.empty }}
        initialSort={{ key: 'state', dir: 'asc' }}
        stackOnPhone
      />
    </Section>
  );
}

function stateTag(state: HealthState): string {
  if (state === 'working') return 'ui-tag--success';
  if (state === 'failing') return 'ui-tag--warning';
  if (state === 'quiet') return 'ui-tag--accent';
  if (state === 'not_run') return 'ui-tag--info';
  return '';
}

// ---------- Sources ----------

function SourcesSection() {
  const sources = useSources();
  const switcher = useSwitchSource();
  const archive = useArchiveWatcherRow('external_sources');
  const toast = useToast();
  const [showArchived] = useArchivedView();
  const [editing, setEditing] = useState<SourceWithHealth | 'new' | null>(null);
  const rows = (sources.data ?? []).filter((s) => showArchived || s.deleted_at === null);

  async function toggle(s: SourceWithHealth) {
    try {
      await switcher.mutateAsync({ id: s.id, enabled: !s.enabled });
      toast.show(s.enabled ? t.sources.switchedOff(s.name) : t.sources.switchedOn(s.name));
    } catch (e) {
      toast.show(watcherErrorMessage(e), 'error');
    }
  }

  const columns: Column<SourceWithHealth>[] = [
    {
      key: 'name',
      header: t.sources.columns.name,
      sortValue: (s) => s.name,
      render: (s) => (
        <>
          <strong>{s.name}</strong>
          <br />
          <span className="ui-muted">{t.areas[s.area]}</span>
        </>
      ),
    },
    { key: 'address', header: t.sources.columns.address, render: (s) => <span className="ui-break">{s.url}</span>, hideOnNarrow: true },
    { key: 'how', header: t.sources.columns.how, render: (s) => `${t.kinds[s.kind]}, ${t.frequencies[s.frequency].toLowerCase()}`, hideOnNarrow: true },
    {
      key: 'state',
      header: t.sources.columns.state,
      sortValue: (s) => (s.enabled ? 0 : 1),
      render: (s) => <span className={`ui-tag ${s.enabled ? 'ui-tag--success' : ''}`}>{s.enabled ? t.sources.on : t.sources.off}</span>,
    },
    { key: 'terms', header: t.sources.columns.terms, render: (s) => (s.terms_checked_on ? formatDate(s.terms_checked_on) : t.sources.notChecked) },
    { key: 'health', header: t.sources.columns.health, render: sourceHealthText, hideOnNarrow: true },
    {
      key: 'actions',
      header: t.sources.columns.actions,
      align: 'right',
      render: (s) => (
        <div className="ui-row-actions">
          {s.deleted_at === null && (
            <>
              <button type="button" className="ui-btn ui-btn--small" onClick={() => setEditing(s)} aria-label={`${t.sources.edit}: ${s.name}`}>
                {t.sources.edit}
              </button>
              <button
                type="button"
                className="ui-btn ui-btn--small"
                disabled={switcher.isPending}
                onClick={() => void toggle(s)}
                aria-label={`${s.enabled ? t.sources.switchOff : t.sources.switchOn}: ${s.name}`}
              >
                {s.enabled ? t.sources.switchOff : t.sources.switchOn}
              </button>
            </>
          )}
          <ArchiveButton
            small
            archived={s.deleted_at !== null}
            recordLabel={s.name}
            onArchive={() => archive.mutateAsync({ id: s.id, archive: true })}
            onRestore={() => archive.mutateAsync({ id: s.id, archive: false })}
            describeError={watcherErrorMessage}
          />
        </div>
      ),
    },
  ];

  return (
    <Section title={t.sources.title}>
      <p className="ui-muted">{t.sources.intro}</p>
      <div className="ui-toolbar">
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setEditing('new')}>
          {t.sources.add}
        </button>
      </div>
      <DataTable
        caption={t.sources.caption}
        columns={columns}
        rows={sources.data ? rows : undefined}
        rowKey={(s) => s.id}
        loading={sources.isPending}
        error={sources.isError ? copy.admin.loadError : null}
        onRetry={() => void sources.refetch()}
        empty={{ title: t.sources.empty }}
        isArchived={(s) => s.deleted_at !== null}
      />
      {editing && <SourceDialog source={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function SourceDialog({ source, onClose }: { source: SourceWithHealth | null; onClose: () => void }) {
  const save = useSaveSource();
  const toast = useToast();
  const f = t.sources.fields;
  const [form, setForm] = useState({
    name: source?.name ?? '',
    area: source?.area ?? ('regulation' as Area),
    url: source?.url ?? '',
    kind: source?.kind ?? ('rss' as const),
    frequency: source?.frequency ?? ('daily' as const),
    enabled: source?.enabled ?? false,
    terms_checked_on: source?.terms_checked_on ?? '',
    notes: source?.notes ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  async function submit() {
    setFormError(null);
    const parsed = sourceInput(todayKey()).safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ id: source?.id ?? null, input: parsed.data });
      toast.show(t.sources.saved);
      onClose();
    } catch (e) {
      setFormError(watcherErrorMessage(e));
    }
  }

  return (
    <ConfirmDialog
      open
      title={source ? t.sources.editTitle : t.sources.addTitle}
      confirmLabel={t.sources.save}
      busy={save.isPending}
      onConfirm={() => void submit()}
      onCancel={onClose}
    >
      <FormField label={f.name} required error={errors.name}>
        <TextInput value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={120} autoFocus />
      </FormField>
      <FormField label={f.area} required>
        <Select value={form.area} onChange={(e) => set('area', e.target.value as Area)} options={areaOptions} />
      </FormField>
      <FormField label={f.url} required hint={f.urlHint} error={errors.url}>
        <TextInput type="url" inputMode="url" value={form.url} onChange={(e) => set('url', e.target.value)} maxLength={500} />
      </FormField>
      <FormField label={f.kind} required>
        <Select value={form.kind} onChange={(e) => set('kind', e.target.value as 'rss' | 'api')} options={KINDS.map((k) => ({ value: k, label: t.kinds[k] }))} />
      </FormField>
      <FormField label={f.frequency} required>
        <Select
          value={form.frequency}
          onChange={(e) => set('frequency', e.target.value as 'daily' | 'weekly')}
          options={FREQUENCIES.map((k) => ({ value: k, label: t.frequencies[k] }))}
        />
      </FormField>
      <FormField label={f.terms} hint={f.termsHint} error={errors.terms_checked_on}>
        <DateField value={form.terms_checked_on} max={todayKey()} onChange={(d) => set('terms_checked_on', d)} />
      </FormField>
      <label className="ui-check">
        <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
        <span>{f.enabled}</span>
      </label>
      {errors.enabled && <ErrorMessage message={errors.enabled} />}
      <FormField label={f.notes} hint={f.notesHint} error={errors.notes}>
        <TextArea value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={1000} />
      </FormField>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}

// ---------- Topics ----------

function TopicsSection() {
  const topics = useTopics();
  const people = usePeople();
  const archive = useArchiveWatcherRow('watch_topics');
  const [showArchived] = useArchivedView();
  const [editing, setEditing] = useState<TopicRow | 'new' | null>(null);
  const rows = (topics.data ?? []).filter((x) => showArchived || x.deleted_at === null);
  const ownerName = (id: string | null) => (id ? (people.data?.find((p) => p.id === id)?.name ?? '—') : t.topics.noOwner);

  const columns: Column<TopicRow>[] = [
    { key: 'topic', header: t.topics.columns.topic, sortValue: (x) => x.topic, render: (x) => <strong>{x.topic}</strong> },
    { key: 'area', header: t.topics.columns.area, sortValue: (x) => x.area, render: (x) => t.areas[x.area] },
    { key: 'keywords', header: t.topics.columns.keywords, render: (x) => x.keywords.join(', ') },
    { key: 'owner', header: t.topics.columns.owner, render: (x) => ownerName(x.owner_id), hideOnNarrow: true },
    {
      key: 'actions',
      header: t.topics.columns.actions,
      align: 'right',
      render: (x) => (
        <div className="ui-row-actions">
          {x.deleted_at === null && (
            <button type="button" className="ui-btn ui-btn--small" onClick={() => setEditing(x)} aria-label={`${t.topics.edit}: ${x.topic}`}>
              {t.topics.edit}
            </button>
          )}
          <ArchiveButton
            small
            archived={x.deleted_at !== null}
            recordLabel={x.topic}
            onArchive={() => archive.mutateAsync({ id: x.id, archive: true })}
            onRestore={() => archive.mutateAsync({ id: x.id, archive: false })}
            describeError={watcherErrorMessage}
          />
        </div>
      ),
    },
  ];

  return (
    <Section title={t.topics.title}>
      <p className="ui-muted">{t.topics.intro}</p>
      <div className="ui-toolbar">
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setEditing('new')}>
          {t.topics.add}
        </button>
      </div>
      <DataTable
        caption={t.topics.caption}
        columns={columns}
        rows={topics.data ? rows : undefined}
        rowKey={(x) => x.id}
        loading={topics.isPending}
        error={topics.isError ? copy.admin.loadError : null}
        onRetry={() => void topics.refetch()}
        empty={{ title: t.topics.empty }}
        isArchived={(x) => x.deleted_at !== null}
      />
      {editing && <TopicDialog topic={editing === 'new' ? null : editing} people={people.data ?? []} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function TopicDialog({ topic, people, onClose }: { topic: TopicRow | null; people: { id: string; name: string }[]; onClose: () => void }) {
  const save = useSaveTopic();
  const toast = useToast();
  const f = t.topics.fields;
  const [form, setForm] = useState({
    topic: topic?.topic ?? '',
    keywords: topic?.keywords.join(', ') ?? '',
    area: topic?.area ?? ('regulation' as Area),
    owner_id: topic?.owner_id ?? '',
    notes: topic?.notes ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  async function submit() {
    setFormError(null);
    const parsed = topicInput.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ id: topic?.id ?? null, input: parsed.data });
      toast.show(t.topics.saved);
      onClose();
    } catch (e) {
      setFormError(watcherErrorMessage(e));
    }
  }

  return (
    <ConfirmDialog open title={topic ? t.topics.editTitle : t.topics.addTitle} confirmLabel={t.topics.save} busy={save.isPending} onConfirm={() => void submit()} onCancel={onClose}>
      <FormField label={f.topic} required error={errors.topic}>
        <TextInput value={form.topic} onChange={(e) => set('topic', e.target.value)} maxLength={120} autoFocus />
      </FormField>
      <FormField label={f.keywords} required hint={f.keywordsHint} error={errors.keywords}>
        <TextArea value={form.keywords} onChange={(e) => set('keywords', e.target.value)} maxLength={2000} />
      </FormField>
      <FormField label={f.area} required>
        <Select value={form.area} onChange={(e) => set('area', e.target.value as Area)} options={areaOptions} />
      </FormField>
      <FormField label={f.owner} hint={f.ownerHint} error={errors.owner_id}>
        <Select value={form.owner_id} onChange={(e) => set('owner_id', e.target.value)} placeholder={t.topics.noOwner} options={people.map((p) => ({ value: p.id, label: p.name }))} />
      </FormField>
      <FormField label={f.notes} error={errors.notes}>
        <TextArea value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={1000} />
      </FormField>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}

// ---------- Clean-up ----------

function CleanUpSection() {
  const clean = useCleanUp();
  const toast = useToast();
  async function run() {
    try {
      toast.show(cleanUpText(await clean.mutateAsync()));
    } catch (e) {
      toast.show(watcherErrorMessage(e), 'error');
    }
  }
  return (
    <Section title={t.cleanUp.title}>
      <p className="ui-muted">{t.cleanUp.intro}</p>
      <div className="ui-toolbar">
        <button type="button" className="ui-btn" disabled={clean.isPending} onClick={() => void run()}>
          {clean.isPending ? t.cleanUp.busy : t.cleanUp.button}
        </button>
      </div>
    </Section>
  );
}
