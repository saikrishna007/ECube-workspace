import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { sendSearch } from '../../ai/client';
import { allowedPlan, searchAnswerSchema, soundsLikeRequest, type Plan } from '../../ai/menu';
import { useCurrentUser } from '../../app/auth';
import { formatDate } from '../../lib/format';
import { DataTable, Loading, Section, type Column } from '../../ui';
import { copy } from '../../copy/en';
import { activityTypeLabel } from '../engagements/display';
import { QuickAddDialog } from '../quickadd/QuickAdd';
import { useWordContext } from '../search/api';
import { useAiSwitch } from '../suggestions/api';
import { TaskDialog } from '../tasks/TaskDialog';
import { priorityLabel, statusLabel } from '../tasks/display';
import { DraftAnswer, SummaryAnswer } from './AskPanel';
import { chipsFor, withoutChip } from './planChips';
import { isSearchPlan, useCompanyDeals, usePlanResults, type Rows, type SearchPlan } from './run';

const t = copy.ai.search;

/**
 * The AI step of the search box. The rule-based reading (Prompt 14) always
 * runs first; this asks AI only when the rules set no filters and either the
 * plain search found nothing or the words sound like a request. With AI off,
 * nothing here shows and the plain search works as before.
 */
export function AiSearch({
  q,
  rulesUnderstood,
  plainHits,
  onAnswered,
}: {
  q: string;
  rulesUnderstood: boolean;
  plainHits: number | undefined;
  /** Told when AI gave a usable answer, so the page can drop its empty "Nothing found". */
  onAnswered?: (answered: boolean) => void;
}) {
  const aiOn = useAiSwitch();
  const [askedFor, setAskedFor] = useState<string | null>(null);
  const eligible = aiOn.data === true && !rulesUnderstood && q.length >= 2;
  const auto = eligible && (soundsLikeRequest(q) || plainHits === 0);
  const run = eligible && (auto || askedFor === q);

  const reply = useQuery({
    queryKey: ['ai-search', q],
    enabled: run,
    // One AI call per sentence: going back to the page does not call again.
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    queryFn: () => sendSearch(q),
  });

  const answered = (() => {
    if (!run || reply.data?.status !== 'ok') return false;
    const parsed = searchAnswerSchema.safeParse(reply.data.answer);
    return parsed.success && parsed.data.plan.kind !== 'unknown';
  })();
  useEffect(() => onAnswered?.(answered), [answered, onAnswered]);

  if (!eligible) return null;
  if (!run) {
    if (q.trim().split(/\s+/).length < 3) return null;
    return (
      <Section title={t.title}>
        <p className="ui-muted">{t.intro}</p>
        <p>
          <button type="button" className="ui-btn" onClick={() => setAskedFor(q)}>
            {t.read}
          </button>{' '}
          <span className="ui-muted">{t.readHint}</span>
        </p>
      </Section>
    );
  }
  if (reply.isPending) {
    return (
      <Section title={t.title}>
        <p className="ui-muted" role="status">
          {t.reading}
        </p>
      </Section>
    );
  }
  const r = reply.data;
  if (!r || r.status !== 'ok') {
    return (
      <Section title={t.title}>
        <p className="ui-message ui-message--warning">{t.fallback(r?.message ?? copy.ai.status.failed)}</p>
      </Section>
    );
  }
  const parsed = searchAnswerSchema.safeParse(r.answer);
  if (!parsed.success) {
    return (
      <Section title={t.title}>
        <p className="ui-message ui-message--warning">{t.unreadable}</p>
      </Section>
    );
  }
  return <Answer key={q} sentence={q} plan={parsed.data.plan} notMatched={parsed.data.notMatched} />;
}

function Answer({ sentence, plan: given, notMatched }: { sentence: string; plan: Plan; notMatched: { field: string; words: string }[] }) {
  const user = useCurrentUser();
  const role = user.role === 'management' ? 'management' : 'team';
  // Checked again here: the role's menu decides, whatever the reply said.
  const plan = allowedPlan(given, role, user.id);
  return (
    <Section title={t.title}>
      {notMatched.map((n, i) => (
        <p key={i} className="ui-muted">
          {t.notMatched(t.fieldNames[n.field] ?? n.field, n.words)}
        </p>
      ))}
      <PlanView sentence={sentence} plan={plan} />
    </Section>
  );
}

function PlanView({ sentence, plan }: { sentence: string; plan: Plan }) {
  if (plan.kind === 'blocked') return <p className="ui-message ui-message--info">{t.blocked[plan.reason]}</p>;
  if (plan.kind === 'unknown') return <p className="ui-message ui-message--info">{t.unknown}</p>;
  if (isSearchPlan(plan)) return <SearchView plan={plan} />;
  if (plan.kind === 'summarise' || plan.kind === 'draft') return <RecordView plan={plan} />;
  return <DoView sentence={sentence} plan={plan} />;
}

// ---------- Searches ----------

function SearchView({ plan: first }: { plan: SearchPlan }) {
  const [plan, setPlan] = useState(first);
  const chips = chipsFor(plan);
  const results = usePlanResults(plan);
  const words = useWordContext();
  const listLink = useMemo(() => {
    if (plan.kind !== 'engagements' || !plan.track) return null;
    const p = new URLSearchParams();
    if (plan.owner) p.set('owner', plan.owner.id);
    const stage = words.data?.stages.find((s) => s.name === plan.stage && s.track === plan.track);
    if (stage) p.set('stage', stage.id);
    if (plan.freshness) p.set('freshness', plan.freshness);
    p.set('view', 'list');
    return `/${plan.track}?${p.toString()}`;
  }, [plan, words.data]);

  return (
    <>
      <p className="ui-muted">
        {t.understood}: {t.kinds[plan.kind]}
      </p>
      {chips.length > 0 && (
        <ul className="ui-chips" aria-label={t.understood}>
          {chips.map((ch) => {
            const fixed = plan.kind === 'tasks' && ch.key === 'owner';
            return (
              <li key={ch.key} className="ui-chip">
                <span>{ch.label}</span>
                {!fixed && (
                  <button type="button" className="ui-chip__remove" aria-label={t.removeChip(ch.label)} onClick={() => setPlan(withoutChip(plan, ch.key))}>
                    ×
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ResultTable rows={results.data} loading={results.isPending} error={results.isError ? t.loadError : null} onRetry={() => void results.refetch()} />
      {results.data && (
        <p className="ui-muted" role="status">
          {t.results(results.data.rows.length)} {results.data.rows.length >= (plan.kind === 'engagements' ? plan.limit : 50) ? t.capped(results.data.rows.length) : ''}
        </p>
      )}
      {listLink && plan.kind === 'engagements' && plan.track && (
        <p>
          <Link className="ui-btn" to={listLink}>
            {t.openList(copy.search.asList.chips.trackNames[plan.track])}
          </Link>
        </p>
      )}
    </>
  );
}

type Row = { id: string; cells: Record<string, string>; link: string | null };

function tableOf(rows: Rows): { columns: string[]; rows: Row[] } {
  const col = t.columns;
  switch (rows.kind) {
    case 'engagements':
      return {
        columns: [col.company, col.deal, col.stage, col.owner, col.next],
        rows: rows.rows.map((r) => ({
          id: r.id,
          link: `/${r.track}/${r.id}`,
          cells: {
            [col.company]: r.company_name,
            [col.deal]: r.name ?? '',
            [col.stage]: r.stage_name,
            [col.owner]: r.owner_name,
            [col.next]: [r.next_action, r.next_action_date ? formatDate(r.next_action_date) : null].filter(Boolean).join(', '),
          },
        })),
      };
    case 'tasks':
      return {
        columns: [col.title, col.due, col.status, col.priority],
        rows: rows.rows.map((r) => ({
          id: r.id,
          link: '/tasks',
          cells: {
            [col.title]: r.title,
            [col.due]: r.due_date ? formatDate(r.due_date) : '',
            [col.status]: statusLabel(r.status as Parameters<typeof statusLabel>[0]),
            [col.priority]: priorityLabel(r.priority as Parameters<typeof priorityLabel>[0]),
          },
        })),
      };
    case 'activities':
      return {
        columns: [col.date, col.kind, col.entry, col.company],
        rows: rows.rows.map((r) => ({
          id: r.id,
          link: r.engagement_id && r.track ? `/${r.track}/${r.engagement_id}` : null,
          cells: { [col.date]: formatDate(r.date), [col.kind]: activityTypeLabel(r.type), [col.entry]: r.title, [col.company]: r.company_name ?? '' },
        })),
      };
    case 'companies':
      return {
        columns: [col.name, col.sector],
        rows: rows.rows.map((r) => ({ id: r.id, link: `/companies/${r.id}`, cells: { [col.name]: r.name, [col.sector]: r.sector ?? '' } })),
      };
  }
}

function ResultTable({ rows, loading, error, onRetry }: { rows: Rows | undefined; loading: boolean; error: string | null; onRetry: () => void }) {
  const table = rows ? tableOf(rows) : { columns: [], rows: [] };
  const columns: Column<Row>[] = table.columns.map((name, i) => ({
    key: name,
    header: name,
    sortValue: (r) => r.cells[name],
    render: (r) => (i === 0 && r.link ? <Link to={r.link}>{r.cells[name] || '—'}</Link> : r.cells[name] || '—'),
  }));
  return (
    <DataTable
      columns={columns}
      rows={rows ? table.rows : undefined}
      rowKey={(r) => r.id}
      caption={t.title}
      loading={loading}
      error={error}
      onRetry={onRetry}
      empty={{ title: t.none }}
      stackOnPhone
    />
  );
}

// ---------- Ask and Draft from the box ----------

function RecordView({ plan }: { plan: Extract<Plan, { kind: 'summarise' | 'draft' }> }) {
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const company = picked ?? (plan.company.id && plan.company.name ? { id: plan.company.id, name: plan.company.name } : null);
  if (!company) {
    if (plan.company.choices.length === 0) return <p className="ui-message ui-message--info">{t.noCompany}</p>;
    return (
      <>
        <p>{t.whichCompany}</p>
        <div className="ui-answer__row">
          {plan.company.choices.map((ch) => (
            <button key={ch.id} type="button" className="ui-btn" onClick={() => setPicked(ch)}>
              {ch.name}
            </button>
          ))}
        </div>
      </>
    );
  }
  return <DealChoice plan={plan} company={company} />;
}

function DealChoice({ plan, company }: { plan: Extract<Plan, { kind: 'summarise' | 'draft' }>; company: { id: string; name: string } }) {
  const deals = useCompanyDeals(company.id, plan.track);
  const [chosen, setChosen] = useState<string | null>(null);
  if (deals.isPending) return <Loading />;
  if (deals.isError) return <p className="ui-message ui-message--warning">{t.loadError}</p>;
  const open = deals.data.filter((d) => !d.stage_is_terminal);
  const list = open.length ? open : deals.data;
  if (list.length === 0) return <p className="ui-message ui-message--info">{t.noDeal(company.name)}</p>;
  const only = list.length === 1 ? list[0] : null;
  const deal = only ?? list.find((d) => d.id === chosen) ?? null;
  const heading = plan.kind === 'summarise' ? t.summaryFor(company.name) : t.draftFor(company.name);
  return (
    <>
      <h3>{heading}</h3>
      {!only && (
        <>
          <p>{t.chooseDeal}</p>
          <div className="ui-answer__row">
            {list.map((d) => (
              <button key={d.id} type="button" className={`ui-btn${chosen === d.id ? ' ui-btn--primary' : ''}`} aria-pressed={chosen === d.id} onClick={() => setChosen(d.id)}>
                {`${copy.search.asList.chips.trackNames[d.track]}: ${d.name ?? d.company_name} (${d.stage_name})`}
              </button>
            ))}
          </div>
        </>
      )}
      {deal &&
        (plan.kind === 'summarise' ? (
          <SummaryAnswer key={deal.id} engagementId={deal.id} dealLink={`/${deal.track}/${deal.id}`} auto />
        ) : (
          <DraftAnswer
            key={deal.id}
            engagementId={deal.id}
            dealLink={`/${deal.track}/${deal.id}`}
            initial={{ purpose: plan.purpose, tone: plan.tone, topic: plan.topic }}
            auto
          />
        ))}
    </>
  );
}

// ---------- Do requests: filled forms, saved only by the person ----------

function DoView({ sentence, plan }: { sentence: string; plan: Extract<Plan, { kind: 'log' | 'task' }> }) {
  const [open, setOpen] = useState(false);
  const isLog = plan.kind === 'log';
  return (
    <>
      <h3>{isLog ? t.logTitle : t.taskTitle}</h3>
      <p className="ui-muted">{isLog ? t.logBody : t.taskBody}</p>
      <p>
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setOpen(true)}>
          {t.checkAndSave}
        </button>
      </p>
      {open && plan.kind === 'log' && (
        <QuickAddDialog
          onClose={() => setOpen(false)}
          prefill={{ sentence, type: plan.type, title: plan.title, date: plan.date, companyId: plan.company.id }}
        />
      )}
      {open && plan.kind === 'task' && (
        <TaskDialog onClose={() => setOpen(false)} defaultTitle={plan.title ?? ''} defaultDue={plan.due ?? ''} defaultPriority={plan.priority} />
      )}
    </>
  );
}
