import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  financialYearOf,
  financialYearStarting,
  formatDate,
  formatDateTime,
  formatINR,
  formatINRCompact,
  formatMonth,
  formatNumberIN,
  todayKey,
} from '../../lib/format';
import { DataTable, ErrorMessage, Loading, Page, PrintOnly, Select, StatTiles, Widget, WidgetGrid, type Column } from '../../ui';
import { BarChart } from '../../ui/BarChart';
import { copy } from '../../copy/en';
import { RateHealth, useRateSourceLine } from '../rates/RateHealth';
import { WatcherHealth } from '../watcher/WatcherHealth';
import { useDecidedInWeek, usePendingCount } from '../outside/api';
import { weekOf } from '../outside/rules';
import {
  useCash,
  useCompliance,
  useDashboardYears,
  useDealsNeedingAction,
  useEiPlan,
  useOverdueTasks,
  usePipelineByStage,
  useRevenueBudget,
  type ComplianceRow,
  type DealRow,
} from './api';
import { eiConversion, fyChoices, fyFromParam, links, pipelineChartRows, pipelineConversion, stageIdOf, updatedText, whyText, type Track } from './rules';

const t = copy.dashboard;
const TRACKS: Track[] = ['cb', 'sem'];
const trackName = (track: Track) => t.tracks[track];
const short = (n: number) => formatINRCompact(n, 1);
const count = (n: number) => formatNumberIN(n);
const monthLabel = (iso: string) => formatMonth(iso.slice(0, 7));
const monthShort = (iso: string) => formatMonth(iso.slice(0, 7), { short: true });
const DEALS_SHOWN = 8;

/** The Monday review: one widget per question, each from its own database view. Management only. */
export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const current = financialYearOf(todayKey()).startYear;
  const fy = fyFromParam(params.get('fy'), current);
  const years = useDashboardYears();
  const fyLabel = financialYearStarting(fy).label;

  const setFy = (value: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (Number(value) === current) next.delete('fy');
        else next.set('fy', value);
        return next;
      },
      { replace: true },
    );

  return (
    <Page
      title={t.title}
      description={t.description}
      actions={
        <>
          <label className="ui-inline-field">
            <span>{t.fyLabel}</span>
            <Select
              value={String(fy)}
              onChange={(e) => setFy(e.target.value)}
              options={fyChoices(current, years.data ?? []).map((y) => ({ value: String(y), label: financialYearStarting(y).label }))}
            />
          </label>
          <button type="button" className="ui-btn" onClick={() => window.print()}>
            {t.print}
          </button>
        </>
      }
    >
      <PrintOnly>{t.printed(formatDateTime(new Date()), fyLabel)}</PrintOnly>
      <p className="ui-muted">{t.fyHint}</p>
      <RateHealth />
      <WatcherHealth />
      <WidgetGrid>
        <PipelineWidget />
        <DealsWidget />
        <TasksWidget />
        <RevenueWidget fy={fy} fyLabel={fyLabel} />
        <CashWidget fy={fy} fyLabel={fyLabel} />
        <EiWidget fy={fy} />
        <ComplianceWidget />
        <OutsideWidget />
      </WidgetGrid>
    </Page>
  );
}

/** Loading and error states for one widget's view. */
function Loaded<T>({ query, children }: { query: UseQueryResult<T[]>; children: (rows: T[]) => ReactNode }) {
  if (query.isPending) return <Loading />;
  if (query.isError) return <ErrorMessage message={t.loadError} onRetry={() => void query.refetch()} />;
  return <>{children(query.data)}</>;
}

/** Adds the exchange rate source line under notes about converted amounts. */
function withSource(lines: string[], sourceLine: string | null): string[] {
  return sourceLine ? [...lines, sourceLine] : lines;
}

function Notes({ lines }: { lines: string[] }) {
  return (
    <>
      {lines.map((line) => (
        <p key={line} className="ui-widget__note">
          {line}
        </p>
      ))}
    </>
  );
}

// ---------- Pipeline by stage ----------

function PipelineWidget() {
  const query = usePipelineByStage();
  const sourceLine = useRateSourceLine();
  const rows = query.data ?? [];
  const first = rows[0];
  const series = TRACKS.map((track, i) => ({ key: track, label: trackName(track), slot: i === 0 ? ('series-6' as const) : ('series-3' as const) }));
  const linkOf = (row: { key: string }, track: string) => {
    const id = stageIdOf(rows, row.key, track);
    return id ? links.stage(track as Track, id) : undefined;
  };

  return (
    <Widget title={t.pipeline.title} source={t.pipeline.source(updatedText(first?.last_updated))} wide>
      <Loaded query={query}>
        {(data) => (
          <>
            <StatTiles
              label={t.pipeline.tilesLabel}
              items={TRACKS.flatMap((track) => {
                const r = data.find((x) => x.track === track);
                return [
                  { label: t.pipeline.openDeals(trackName(track)), value: count(r?.track_open_count ?? 0), note: t.pipeline.openNote, to: `/${track}?view=list` },
                  { label: t.pipeline.openValue(trackName(track)), value: short(r?.track_open_value_inr ?? 0), note: t.pipeline.openNote, to: `/${track}?view=list` },
                ];
              })}
            />
            <div className="ui-widget__pair">
              <BarChart
                bare
                title={t.pipeline.countTitle}
                source=""
                categoryLabel={t.pipeline.stage}
                series={series}
                rows={pipelineChartRows(data, 'deal_count')}
                format={count}
                axisFormat={count}
                wholeNumbers
                linkOf={linkOf}
              />
              <BarChart
                bare
                title={t.pipeline.valueTitle}
                source=""
                categoryLabel={t.pipeline.stage}
                series={series}
                rows={pipelineChartRows(data, 'value_inr')}
                format={formatINR}
                axisFormat={short}
                linkOf={linkOf}
              />
            </div>
            {first && <Notes lines={withSource(pipelineConversion(first), first.all_usd_count > 0 ? sourceLine : null)} />}
          </>
        )}
      </Loaded>
    </Widget>
  );
}

// ---------- Deals needing action ----------

function DealsWidget() {
  const query = useDealsNeedingAction();
  const columns: Column<DealRow>[] = [
    {
      key: 'company',
      header: t.deals.columns.company,
      render: (d) => <Link to={links.deal(d.track, d.id)}>{d.name ? `${d.company_name} · ${d.name}` : d.company_name}</Link>,
    },
    { key: 'track', header: t.deals.columns.track, render: (d) => trackName(d.track), hideOnNarrow: true },
    { key: 'owner', header: t.deals.columns.owner, render: (d) => d.owner_name, hideOnNarrow: true },
    { key: 'why', header: t.deals.columns.why, render: (d) => whyText(d) },
  ];
  return (
    <Widget title={t.deals.title} source={t.deals.source(updatedText(query.data?.[0]?.last_updated))}>
      <Loaded query={query}>
        {(data) => (
          <>
            <StatTiles
              label={t.deals.tilesLabel}
              items={TRACKS.flatMap((track) => {
                const r = data.find((x) => x.track === track);
                const stale = r?.track_stale_count ?? 0;
                const overdue = r?.track_overdue_count ?? 0;
                return [
                  { label: t.deals.stale(trackName(track)), value: count(stale), tone: stale > 0 ? ('warning' as const) : undefined, to: links.stale(track) },
                  { label: t.deals.overdue(trackName(track)), value: count(overdue), tone: overdue > 0 ? ('danger' as const) : undefined, to: links.nextOverdue(track) },
                ];
              })}
            />
            <DataTable caption={t.deals.caption} columns={columns} rows={data.slice(0, DEALS_SHOWN)} rowKey={(d) => d.id} empty={{ title: t.deals.none }} />
            {data.length > DEALS_SHOWN && <p className="ui-widget__note">{t.deals.more(data.length - DEALS_SHOWN)}</p>}
          </>
        )}
      </Loaded>
    </Widget>
  );
}

// ---------- Overdue tasks by person ----------

function TasksWidget() {
  const query = useOverdueTasks();
  return (
    <Widget title={t.tasks.title} source={t.tasks.source(updatedText(query.data?.[0]?.last_updated))}>
      <Loaded query={query}>
        {(data) =>
          data.length === 0 ? (
            <p className="ui-muted">{t.tasks.none}</p>
          ) : (
            <>
              <p className="ui-widget__note">
                <Link to={links.overdueTasks()}>{t.tasks.total(data[0].total_overdue)}</Link>
              </p>
              <BarChart
                bare
                title={t.tasks.chartTitle}
                source=""
                categoryLabel={t.tasks.person}
                series={[{ key: 'overdue', label: t.tasks.series, slot: 'series-6' }]}
                rows={data.map((p) => ({ key: p.person_id, label: p.person_name, fullLabel: p.person_name, values: { overdue: p.overdue_count } }))}
                format={count}
                axisFormat={count}
                wholeNumbers
                linkOf={(row) => links.overdueTasks(row.key)}
              />
            </>
          )
        }
      </Loaded>
    </Widget>
  );
}

// ---------- Revenue against budget ----------

function RevenueWidget({ fy, fyLabel }: { fy: number; fyLabel: string }) {
  const query = useRevenueBudget(fy);
  const first = query.data?.[0];
  const source = first ? t.revenue.source(first.file_name, formatDate(first.as_of), formatDateTime(first.last_updated)) : t.revenue.noSource;
  return (
    <Widget title={t.revenue.title} source={source}>
      <Loaded query={query}>
        {(data) => {
          const r = data[0];
          if (!r) return <p className="ui-muted">{t.revenue.none(fyLabel)}</p>;
          const v = r.ytd_variance;
          const through = data.find((m) => m.month_no === r.through_no);
          return (
            <>
              {r.is_sample && <p className="ui-message ui-message--info">{t.revenue.sample}</p>}
              <StatTiles
                label={t.revenue.tilesLabel}
                items={[
                  {
                    label: t.revenue.ytd,
                    value: r.ytd_actual !== null ? short(r.ytd_actual) : copy.records.noValue,
                    note: through ? t.revenue.through(monthLabel(through.month)) : undefined,
                    to: links.financials,
                  },
                  { label: t.revenue.budget, value: r.ytd_budget !== null ? short(r.ytd_budget) : copy.records.noValue, to: links.financials },
                  {
                    label: t.revenue.variance,
                    value: v === null ? copy.records.noValue : `${v > 0 ? '+' : v < 0 ? '−' : ''}${short(Math.abs(v))}`,
                    tone: v === null || v === 0 ? undefined : v > 0 ? 'success' : 'danger',
                    note: v === null ? copy.finance.financials.noBudget : v > 0 ? copy.finance.accounts.verdicts.favourable : v < 0 ? copy.finance.accounts.verdicts.unfavourable : undefined,
                    to: links.financials,
                  },
                  { label: t.revenue.fullYear, value: r.full_year_budget !== null ? short(r.full_year_budget) : copy.records.noValue, to: links.financials },
                ]}
              />
              <BarChart
                bare
                title={t.revenue.chartTitle}
                source=""
                categoryLabel={t.revenue.month}
                series={[
                  { key: 'actual', label: t.revenue.actual, slot: 'series-6' },
                  { key: 'budget', label: t.revenue.budgetSeries, slot: 'series-3' },
                ]}
                rows={data.map((m) => ({
                  key: String(m.month_no),
                  label: monthShort(m.month),
                  fullLabel: monthLabel(m.month),
                  values: {
                    ...(m.revenue_actual !== null ? { actual: m.revenue_actual } : {}),
                    ...(m.revenue_budget !== null ? { budget: m.revenue_budget } : {}),
                  },
                }))}
                format={formatINR}
                axisFormat={short}
                linkOf={() => links.financials}
              />
            </>
          );
        }}
      </Loaded>
    </Widget>
  );
}

// ---------- Cash balance ----------

function CashWidget({ fy, fyLabel }: { fy: number; fyLabel: string }) {
  const query = useCash(fy);
  const r = query.data?.[0];
  const source = r ? t.revenue.source(r.file_name, formatDate(r.as_of), formatDateTime(r.last_updated)) : t.revenue.noSource;
  return (
    <Widget title={t.cash.title} source={source}>
      <Loaded query={query}>
        {(data) => {
          const c = data[0];
          if (!c) return <p className="ui-muted">{t.cash.none(fyLabel)}</p>;
          return (
            <>
              {c.is_sample && <p className="ui-message ui-message--info">{t.revenue.sample}</p>}
              <StatTiles
                label={t.cash.tilesLabel}
                items={[
                  {
                    label: t.cash.balance,
                    value: c.cash_balance !== null ? formatINR(c.cash_balance) : t.cash.notInSheet,
                    note: c.cash_month ? t.cash.at(monthLabel(c.cash_month)) : undefined,
                    to: links.financials,
                  },
                ]}
              />
            </>
          );
        }}
      </Loaded>
    </Widget>
  );
}

// ---------- EI disbursed against plan ----------

function EiWidget({ fy }: { fy: number }) {
  const query = useEiPlan(fy);
  const sourceLine = useRateSourceLine();
  return (
    <Widget title={t.ei.title} source={t.ei.source(updatedText(query.data?.[0]?.last_updated))}>
      <Loaded query={query}>
        {(data) => {
          const r = data[0];
          if (!r) return <p className="ui-muted">{copy.ei.chartEmpty}</p>;
          return (
            <>
              <StatTiles
                label={t.ei.tilesLabel}
                items={[
                  {
                    label: t.ei.disbursed,
                    value: short(r.fy_actual),
                    note: r.fy_percent_paid !== null ? t.ei.percent(formatNumberIN(r.fy_percent_paid, 1)) : undefined,
                    meter: r.fy_percent_paid ?? undefined,
                    to: links.ei,
                  },
                  { label: t.ei.planned, value: short(r.fy_planned), to: links.ei },
                  { label: t.ei.commitment, value: r.commitment !== null ? short(r.commitment) : t.ei.notSet, to: links.ei },
                ]}
              />
              <BarChart
                bare
                title={t.ei.chartTitle}
                source=""
                categoryLabel={t.ei.month}
                series={[
                  { key: 'actual', label: t.ei.actual, slot: 'series-6' },
                  { key: 'planned', label: t.ei.plannedSeries, slot: 'series-3' },
                ]}
                rows={data.map((m) => ({
                  key: String(m.month_no),
                  label: monthShort(m.month),
                  fullLabel: monthLabel(m.month),
                  values: { actual: m.actual, planned: m.planned },
                }))}
                format={formatINR}
                axisFormat={short}
                linkOf={() => links.ei}
              />
              <Notes lines={withSource(eiConversion(r), r.fy_usd_count > 0 ? sourceLine : null)} />
            </>
          );
        }}
      </Loaded>
    </Widget>
  );
}

// ---------- Compliance due and overdue ----------

function ComplianceWidget() {
  const query = useCompliance();
  const columns: Column<ComplianceRow>[] = [
    { key: 'authority', header: t.compliance.columns.authority, render: (c) => c.authority ?? t.compliance.noAuthority },
    {
      key: 'overdue',
      header: t.compliance.columns.overdue,
      align: 'right',
      render: (c) => (c.overdue_count > 0 ? <Link to={links.compliance('overdue', c.authority)}>{count(c.overdue_count)}</Link> : count(0)),
    },
    {
      key: 'soon',
      header: t.compliance.columns.dueSoon,
      align: 'right',
      render: (c) => (c.due_soon_count > 0 ? <Link to={links.compliance('due_soon', c.authority)}>{count(c.due_soon_count)}</Link> : count(0)),
    },
    { key: 'first', header: t.compliance.columns.first, render: (c) => (c.first_due_date ? formatDate(c.first_due_date) : copy.records.noValue), hideOnNarrow: true },
  ];
  return (
    <Widget title={t.compliance.title} source={t.compliance.source(updatedText(query.data?.[0]?.last_updated))}>
      <Loaded query={query}>
        {(data) => {
          const overdue = data[0]?.total_overdue ?? 0;
          const soon = data[0]?.total_due_soon ?? 0;
          return (
            <>
              <StatTiles
                label={t.compliance.tilesLabel}
                items={[
                  { label: t.compliance.overdue, value: count(overdue), tone: overdue > 0 ? 'danger' : undefined, to: links.compliance('overdue') },
                  {
                    label: t.compliance.dueSoon,
                    value: count(soon),
                    tone: soon > 0 ? 'warning' : undefined,
                    note: data[0] ? t.compliance.dueSoonNote(data[0].soon_days) : undefined,
                    to: links.compliance('due_soon'),
                  },
                ]}
              />
              <DataTable
                caption={t.compliance.caption}
                columns={columns}
                rows={data}
                rowKey={(c) => c.authority ?? ''}
                empty={{ title: t.compliance.none }}
              />
            </>
          );
        }}
      </Loaded>
    </Widget>
  );
}

// ---------- Outside changes this week (verified only) ----------

const OUTSIDE_SHOWN = 5;

function OutsideWidget() {
  const monday = weekOf(new Date());
  const week = useDecidedInWeek(monday);
  const pending = usePendingCount();
  const verified = (week.data ?? []).filter((p) => p.status === 'accepted' || p.status === 'edited');
  return (
    <Widget
      title={t.outside.title}
      source={t.outside.source(formatDateTime(new Date()))}
      actions={
        <Link className="ui-link" to="/outside/digest">
          {t.outside.digest}
        </Link>
      }
    >
      {week.isPending ? (
        <Loading />
      ) : week.isError ? (
        <ErrorMessage message={t.loadError} onRetry={() => void week.refetch()} />
      ) : (
        <>
          <StatTiles
            label={t.outside.title}
            items={[
              { label: copy.outsideInbox.digest.tiles.verified, value: count(verified.length), tone: verified.length > 0 ? 'success' : undefined, to: '/outside/digest' },
              {
                label: copy.outsideInbox.digest.tiles.waiting,
                value: count(pending.data ?? 0),
                tone: (pending.data ?? 0) > 0 ? 'warning' : undefined,
                to: '/outside/inbox',
              },
            ]}
          />
          {verified.length === 0 ? (
            <p className="ui-muted">{t.outside.none}</p>
          ) : (
            <div className="ui-stack" role="list">
              {verified.slice(0, OUTSIDE_SHOWN).map((p) => (
                <div role="listitem" key={p.id}>
                  <a className="ui-link" href={p.item.link} target="_blank" rel="noopener noreferrer">
                    {p.item.title ?? copy.outsideInbox.kinds[p.kind]}
                  </a>{' '}
                  <span className="ui-muted">· {copy.outsideInbox.statuses[p.status]}</span>
                </div>
              ))}
            </div>
          )}
          <p className="ui-muted">
            {t.outside.pending(pending.data ?? 0)} <Link className="ui-link" to="/outside/inbox">{t.outside.open}</Link>
          </p>
        </>
      )}
    </Widget>
  );
}
