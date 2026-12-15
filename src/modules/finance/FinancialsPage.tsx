import { Link } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { formatINR, formatINRCompact, formatMonth } from '../../lib/format';
import { DataTable, ErrorMessage, Loading, Page, Section, StatTiles, type Column } from '../../ui';
import { BarChart } from '../../ui/BarChart';
import { copy } from '../../copy/en';
import {
  useCurrentSnapshots,
  useFinancialsDeals,
  useFinancialsMonthly,
  useFinancialsSummary,
  useFinancialsUnits,
  useMismatches,
  type CurrentSnapshot,
  type FinancialsDeal,
} from './api';
import { NoSnapshot, SnapshotNote, againstBudget, monthOf, snapshotName } from './display';

const t = copy.finance.financials;
const short = (n: number) => formatINRCompact(n, 1);

/** Revenue, EBITDA, cash and pipeline from the newest Financials snapshot. Every member sees this. */
export function FinancialsPage() {
  const user = useCurrentUser();
  const isManagement = user.role === 'management';
  const snapshots = useCurrentSnapshots();
  const snapshot = snapshots.data?.find((x) => x.source === 'financials');

  return (
    <Page title={t.title} description={t.description}>
      {snapshots.isPending ? (
        <Loading />
      ) : snapshots.isError ? (
        <ErrorMessage message={copy.finance.loadError} onRetry={() => void snapshots.refetch()} />
      ) : !snapshot ? (
        <NoSnapshot source="financials" canUpload={isManagement} />
      ) : (
        <>
          <SnapshotNote snapshot={snapshot} />
          {isManagement && <MismatchNotice />}
          <Figures snapshot={snapshot} />
        </>
      )}
    </Page>
  );
}

function MismatchNotice() {
  const list = useMismatches();
  const n = list.data?.length ?? 0;
  if (n === 0) return null;
  return (
    <p className="ui-message ui-message--info">
      {t.mismatches(n)} <Link to="/accounts#mismatches">{t.mismatchesLink}</Link>
    </p>
  );
}

function Figures({ snapshot }: { snapshot: CurrentSnapshot }) {
  const summary = useFinancialsSummary();
  const monthly = useFinancialsMonthly();
  const units = useFinancialsUnits();
  const deals = useFinancialsDeals();
  const source = t.chartSource(snapshotName(snapshot));

  if (summary.isPending) return <Loading />;
  const f = summary.data?.[0];
  if (summary.isError || !f) return <ErrorMessage message={copy.finance.loadError} onRetry={() => void summary.refetch()} />;

  const through = snapshot.through_no ?? 0;
  const dealColumns: Column<FinancialsDeal>[] = [
    { key: 'company', header: t.dealColumns.company, sortValue: (d) => d.company, render: (d) => d.company },
    { key: 'engagement', header: t.dealColumns.engagement, render: (d) => d.engagement ?? copy.records.noValue },
    { key: 'value', header: t.dealColumns.value, align: 'right', sortValue: (d) => d.value, render: (d) => <span className="ui-num">{formatINR(d.value)}</span> },
  ];

  return (
    <>
      <StatTiles
        label={t.tilesLabel}
        items={[
          {
            label: t.revenue,
            value: f.revenue_ytd_actual !== null ? short(f.revenue_ytd_actual) : copy.records.noValue,
            note: againstBudget(f.revenue_ytd_actual, f.revenue_ytd_budget),
          },
          {
            label: t.ebitda,
            value: f.ebitda_ytd_actual !== null ? short(f.ebitda_ytd_actual) : copy.records.noValue,
            note: againstBudget(f.ebitda_ytd_actual, f.ebitda_ytd_budget),
          },
          {
            label: t.cash,
            value: f.cash_balance !== null ? short(f.cash_balance) : t.notInSheet,
            note: f.cash_month ? t.cashAt(formatMonth(f.cash_month.slice(0, 7))) : undefined,
          },
          {
            label: t.pipeline,
            value: f.pipeline_value !== null ? short(f.pipeline_value) : t.notInSheet,
            note: f.pipeline_name ? t.scenario(f.pipeline_name) : undefined,
          },
        ]}
      />

      <Section>
        {units.isPending ? (
          <Loading />
        ) : units.isError ? (
          <ErrorMessage message={copy.finance.loadError} onRetry={() => void units.refetch()} />
        ) : (
          <BarChart
            title={t.unitsTitle}
            source={source}
            categoryLabel={t.unit}
            series={[
              { key: 'actual', label: t.actual, slot: 'series-6' },
              { key: 'budget', label: t.budget, slot: 'series-3' },
            ]}
            rows={units.data.map((u) => ({
              key: u.name,
              label: u.name,
              fullLabel: u.name,
              values: { actual: u.ytd_actual ?? 0, budget: u.ytd_budget ?? 0 },
            }))}
            format={formatINR}
            axisFormat={short}
          />
        )}
      </Section>

      <Section>
        {monthly.isPending ? (
          <Loading />
        ) : monthly.isError ? (
          <ErrorMessage message={copy.finance.loadError} onRetry={() => void monthly.refetch()} />
        ) : (
          <BarChart
            title={t.monthlyTitle}
            source={source}
            categoryLabel={t.month}
            series={[
              { key: 'actual', label: t.actual, slot: 'series-6' },
              { key: 'budget', label: t.budget, slot: 'series-3' },
            ]}
            rows={monthly.data.map((m) => ({
              key: String(m.month_no),
              label: monthOf(snapshot.fy_start, m.month_no).slice(0, 3),
              fullLabel: monthOf(snapshot.fy_start, m.month_no),
              // Months after the last actual have no actual bar, rather than a zero.
              values: { ...(m.month_no <= through && m.revenue_actual !== null ? { actual: m.revenue_actual } : {}), budget: m.revenue_budget ?? 0 },
            }))}
            format={formatINR}
            axisFormat={short}
          />
        )}
      </Section>

      <Section title={t.dealsTitle}>
        <DataTable
          caption={t.dealsCaption}
          columns={dealColumns}
          rows={deals.data}
          rowKey={(d) => String(d.line_no)}
          loading={deals.isPending}
          error={deals.isError ? copy.finance.loadError : null}
          onRetry={() => void deals.refetch()}
          empty={{ title: t.dealsEmpty }}
        />
      </Section>
    </>
  );
}
