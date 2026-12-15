import { Link } from 'react-router-dom';
import { formatAccounting, formatINR, formatINRCompact, formatMonth } from '../../lib/format';
import { DataTable, DetailList, ErrorMessage, Loading, Page, Section, StatementTable, type Column } from '../../ui';
import { BarChart } from '../../ui/BarChart';
import { copy } from '../../copy/en';
import { useCurrentSnapshots, useMismatches, useSoaBank, useSoaLines, useSoaTotals, type CurrentSnapshot, type Mismatch } from './api';
import { NoSnapshot, SnapshotNote, monthOf, snapshotName } from './display';
import { statementColumns, statementRows } from './statement';

const t = copy.finance.accounts;
const mm = copy.finance.mismatch;

/** Management only: the statement of accounts, the bank position and figures that disagree. */
export function AccountsPage() {
  const snapshots = useCurrentSnapshots();
  const snapshot = snapshots.data?.find((x) => x.source === 'statement_of_accounts');
  const financials = snapshots.data?.find((x) => x.source === 'financials');

  return (
    <Page title={t.title} description={t.description}>
      {snapshots.isPending ? (
        <Loading />
      ) : snapshots.isError ? (
        <ErrorMessage message={copy.finance.loadError} onRetry={() => void snapshots.refetch()} />
      ) : (
        <>
          {!snapshot ? (
            <NoSnapshot source="statement_of_accounts" canUpload />
          ) : (
            <>
              <SnapshotNote snapshot={snapshot} />
              <Statement snapshot={snapshot} />
              <Bank />
            </>
          )}
          <Mismatches sameYear={!!snapshot && !!financials && snapshot.fy_start === financials.fy_start} />
        </>
      )}
    </Page>
  );
}

function Statement({ snapshot }: { snapshot: CurrentSnapshot }) {
  const lines = useSoaLines();
  const totals = useSoaTotals();
  if (lines.isPending || totals.isPending) return <Loading />;
  if (lines.isError || totals.isError) {
    return <ErrorMessage message={copy.finance.loadError} onRetry={() => void Promise.all([lines.refetch(), totals.refetch()])} />;
  }
  if (lines.data.length === 0) return <p className="ui-muted">{t.empty}</p>;

  const through = snapshot.through_no ?? 0;
  const months = Array.from({ length: through }, (_, i) => monthOf(snapshot.fy_start, i + 1));
  const ebitda = totals.data.find((x) => x.key === 'ebitda');
  return (
    <>
      <Section title={t.tableTitle}>
        <p className="ui-muted">{t.howToRead}</p>
        <StatementTable
          caption={t.tableCaption(months.at(-1) ?? '—')}
          labelHeader={t.line}
          columns={statementColumns(months.map((m) => m.slice(0, 3)))}
          rows={statementRows(lines.data, totals.data, through)}
          flagColumn="variance"
        />
      </Section>
      {ebitda && (
        <Section>
          <BarChart
            title={t.ebitdaChart}
            source={copy.finance.financials.chartSource(snapshotName(snapshot))}
            categoryLabel={copy.finance.financials.month}
            series={[
              { key: 'actual', label: copy.finance.financials.actual, slot: 'series-6' },
              { key: 'budget', label: copy.finance.financials.budget, slot: 'series-3' },
            ]}
            rows={ebitda.budget_months.map((budget, i) => {
              const actual = ebitda.actual_months[i];
              return {
                key: String(i + 1),
                label: monthOf(snapshot.fy_start, i + 1).slice(0, 3),
                fullLabel: monthOf(snapshot.fy_start, i + 1),
                values: { ...(i < through && actual !== null ? { actual } : {}), ...(budget !== null ? { budget } : {}) },
              };
            })}
            format={formatAccounting}
            axisFormat={(n) => formatINRCompact(n, 1)}
          />
        </Section>
      )}
    </>
  );
}

function Bank() {
  const bank = useSoaBank();
  if (bank.isPending) return <Loading />;
  if (bank.isError) return <ErrorMessage message={copy.finance.loadError} onRetry={() => void bank.refetch()} />;
  const b = bank.data[0];
  const money = (n: number | null | undefined) => (n === null || n === undefined ? copy.records.noValue : formatINR(n));
  return (
    <Section title={t.bankTitle}>
      {!b || (b.opening_balance === null && b.closing_balance === null) ? (
        <p className="ui-muted">{t.noBank}</p>
      ) : (
        <DetailList
          items={[
            { label: t.opening, value: <span className="ui-num">{money(b.opening_balance)}</span> },
            { label: t.equity, value: <span className="ui-num">{money(b.equity_raised)}</span> },
            {
              label: b.closing_month ? t.closing(monthText(b.closing_month)) : t.closingNone,
              value: <span className="ui-num">{money(b.closing_balance)}</span>,
            },
            {
              label: t.other,
              value: (
                <>
                  <span className="ui-num">{money(b.other_movement)}</span>
                  <br />
                  <span className="ui-muted">{t.otherHint}</span>
                </>
              ),
              wide: true,
            },
          ]}
        />
      )}
    </Section>
  );
}

function monthText(date: string | null): string {
  return date ? formatMonth(date.slice(0, 7)) : '';
}

/** "Cash balance, Aug 2026" and the like. */
export function mismatchLabel(x: Mismatch): string {
  const type = mm.types[x.type ?? ''] ?? '';
  switch (x.kind) {
    case 'cash_balance':
      return mm.kinds.cash_balance(monthText(x.month));
    case 'revenue':
      return mm.kinds.revenue(monthText(x.month), type);
    case 'ebitda':
      return mm.kinds.ebitda(monthText(x.month), type);
    default:
      return mm.kinds.deal(x.name ?? '');
  }
}

function Mismatches({ sameYear }: { sameYear: boolean }) {
  const list = useMismatches();
  const money = (n: number | null) => (n === null ? copy.records.noValue : formatAccounting(n));
  const columns: Column<Mismatch & { key: string }>[] = [
    { key: 'what', header: mm.columns.what, render: (x) => mismatchLabel(x) },
    { key: 'financials', header: mm.columns.financials, align: 'right', render: (x) => <span className="ui-num">{money(x.financials_value)}</span> },
    {
      key: 'other',
      header: mm.columns.other,
      render: (x) => {
        if (x.kind === 'deal_not_found') return mm.notFound;
        if (x.kind === 'deal_many') return mm.many;
        const where = x.other_source === 'workspace' ? mm.workspace : mm.soa;
        return (
          <>
            <span className="ui-num">{money(x.other_value)}</span>
            <br />
            <span className="ui-muted">
              {where}
              {x.engagement_id && x.track && (
                <>
                  {' · '}
                  <Link to={`/${x.track}/${x.engagement_id}`}>{mm.open}</Link>
                </>
              )}
            </span>
            {x.kind === 'deal_no_amount' && (
              <>
                <br />
                <span className="ui-muted">{mm.noAmount}</span>
              </>
            )}
          </>
        );
      },
    },
    { key: 'difference', header: mm.columns.difference, align: 'right', hideOnNarrow: true, render: (x) => <span className="ui-num">{money(x.difference)}</span> },
  ];
  const rows = (list.data ?? []).map((x, i) => ({ ...x, key: `${x.kind}-${x.type}-${x.month}-${x.name}-${i}` }));
  return (
    <Section id="mismatches" title={mm.title}>
      <p className="ui-muted">{mm.intro}</p>
      {!sameYear && <p className="ui-muted">{mm.otherYear}</p>}
      <DataTable
        caption={mm.caption}
        columns={columns}
        rows={rows}
        rowKey={(x) => x.key}
        loading={list.isPending}
        error={list.isError ? copy.finance.loadError : null}
        onRetry={() => void list.refetch()}
        empty={{ title: mm.none }}
      />
    </Section>
  );
}
