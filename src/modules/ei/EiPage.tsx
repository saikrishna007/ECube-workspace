import { useState } from 'react';
import { describeError } from '../../lib/records';
import { financialYearOf, financialYearMonths, financialYearStarting, formatDate, formatINR, formatINRCompact, formatUSD, formatMonth, todayKey } from '../../lib/format';
import {
  ArchiveButton,
  ArchivedToggle,
  ConfirmDialog,
  DataTable,
  DateField,
  ErrorMessage,
  FormField,
  Loading,
  MoneyField,
  Page,
  Section,
  Select,
  StatTiles,
  TextArea,
  TextInput,
  useArchivedView,
  useToast,
  type Column,
} from '../../ui';
import { BarChart } from '../../ui/BarChart';
import { RateNote } from '../rates/RateNote';
import { ExportOnly } from '../search/ListTools';
import { copy } from '../../copy/en';
import { useArchivePayment, useEiMonthly, useEiPayments, useEiSummary, useSavePayment, type PaymentRow } from './api';
import { EI_KINDS, paymentInput, percentText, type EiKind, type PaymentForm } from './rules';

const t = copy.ei;
const r = copy.records;

/** Commitment for this financial year, what has been paid, the monthly chart and the payment log. */
export function EiPage() {
  const summary = useEiSummary();
  const monthly = useEiMonthly();
  const [archived] = useArchivedView();
  const payments = useEiPayments(archived);
  const archive = useArchivePayment();
  const [editing, setEditing] = useState<PaymentRow | 'new' | null>(null);

  const today = todayKey();
  const fy = summary.data ? financialYearStarting(summary.data.fy_start) : financialYearOf(today);

  const columns: Column<PaymentRow>[] = [
    { key: 'month', header: t.columns.month, sortValue: (x) => x.month, render: (x) => formatMonth(x.month.slice(0, 7)) },
    {
      key: 'investee',
      header: t.columns.investee,
      sortValue: (x) => x.investee,
      render: (x) => (
        <>
          {x.investee}{' '}
          <span className={x.kind === 'actual' ? 'ui-tag ui-tag--success' : 'ui-tag ui-tag--accent'}>{t.kinds[x.kind]}</span>
        </>
      ),
    },
    { key: 'amount', header: t.columns.amount, align: 'right', sortValue: (x) => x.amount_inr ?? x.amount, render: (x) => (x.currency === 'INR' ? formatINR(x.amount) : formatUSD(x.amount)) },
    { key: 'notes', header: t.columns.notes, render: (x) => x.notes ?? r.noValue, hideOnNarrow: true },
    {
      key: 'actions',
      header: t.columns.actions,
      align: 'right',
      render: (x) => (
        <span className="ui-row-actions">
          {x.deleted_at === null && (
            <button type="button" className="ui-btn ui-btn--small" onClick={() => setEditing(x)}>
              {r.edit}
            </button>
          )}
          <ArchiveButton
            archived={x.deleted_at !== null}
            recordLabel={`${x.investee}, ${formatMonth(x.month.slice(0, 7))}`}
            onArchive={() => archive.archive(x.id)}
            onRestore={() => archive.restore(x.id)}
            describeError={describeError}
          />
        </span>
      ),
    },
  ];

  return (
    <Page
      title={t.title}
      description={`${t.description} ${t.fy(fy.label)}.`}
      actions={
        <button type="button" className="ui-btn ui-btn--primary" onClick={() => setEditing('new')}>
          {t.add}
        </button>
      }
    >
      {summary.isPending ? (
        <Loading />
      ) : summary.isError || !summary.data ? (
        <ErrorMessage message={t.loadError} onRetry={() => void summary.refetch()} />
      ) : (
        <>
          <StatTiles
            label={t.tilesLabel}
            items={[
              { label: t.commitment, value: summary.data.commitment !== null ? formatINR(summary.data.commitment) : t.commitmentNotSet },
              { label: t.disbursed, value: formatINR(summary.data.disbursed), tone: 'success' },
              {
                label: t.percent,
                value: percentText(summary.data.percent_disbursed) ?? r.noValue,
                meter: summary.data.percent_disbursed ?? undefined,
              },
              { label: t.planned, value: formatINR(summary.data.planned) },
            ]}
          />
          {summary.data.commitment === null && <p className="ui-muted">{t.commitmentHint}</p>}
          {summary.data.missing_rate > 0 && <p className="ui-message ui-message--warning">{t.noRate(summary.data.missing_rate)}</p>}
        </>
      )}

      <Section>
        {monthly.isPending ? (
          <Loading />
        ) : monthly.isError ? (
          <ErrorMessage message={t.loadError} onRetry={() => void monthly.refetch()} />
        ) : (
          <MonthlyChart months={monthly.data} fyMonths={financialYearMonths(fy)} today={today} />
        )}
      </Section>

      <Section
        title={t.logTitle}
        actions={
          <div className="ui-toolbar">
            <ExportOnly list="ei" title={t.logTitle} ids={payments.data?.map((x) => x.id)} />
            <ArchivedToggle />
          </div>
        }
      >
        <DataTable
          caption={t.logCaption}
          columns={columns}
          rows={payments.data}
          rowKey={(x) => x.id}
          loading={payments.isPending}
          error={payments.isError ? t.loadError : null}
          onRetry={() => void payments.refetch()}
          initialSort={{ key: 'month', dir: 'desc' }}
          isArchived={(x) => x.deleted_at !== null}
          empty={archived ? { title: t.emptyArchivedTitle } : { title: t.emptyTitle, body: t.emptyBody, action: { label: t.add, onClick: () => setEditing('new') } }}
        />
      </Section>

      {(payments.data ?? []).some((x) => x.currency === 'USD') && <RateNote />}

      {editing && <PaymentDialog payment={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}

function MonthlyChart({ months, fyMonths, today }: { months: { month: string; actual: number; planned: number }[]; fyMonths: string[]; today: string }) {
  const byMonth = new Map(months.map((m) => [m.month.slice(0, 7), m]));
  const rows = fyMonths.map((ym) => {
    const m = byMonth.get(ym);
    return { key: ym, label: formatMonth(ym, { short: true }), fullLabel: formatMonth(ym), values: { actual: m?.actual ?? 0, planned: m?.planned ?? 0 } };
  });
  const any = rows.some((x) => x.values.actual > 0 || x.values.planned > 0);
  if (!any) return <p className="ui-muted">{t.chartEmpty}</p>;
  return (
    <BarChart
      title={t.chartTitle}
      source={t.chartSource(formatDate(today))}
      categoryLabel={t.columns.month}
      series={[
        { key: 'actual', label: t.actual, slot: 'series-6' },
        { key: 'planned', label: t.plannedSeries, slot: 'series-3' },
      ]}
      rows={rows}
      format={formatINR}
      axisFormat={(n) => (n === 0 ? '0' : formatINRCompact(n, 1))}
    />
  );
}

function PaymentDialog({ payment, onClose }: { payment: PaymentRow | null; onClose: () => void }) {
  const toast = useToast();
  const save = useSavePayment();
  const [form, setForm] = useState<PaymentForm>({
    investee: payment?.investee ?? '',
    month: payment?.month ?? todayKey(),
    amount: payment ? String(payment.amount) : '',
    currency: payment?.currency ?? 'INR',
    kind: payment?.kind ?? 'actual',
    notes: payment?.notes ?? '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = <K extends keyof PaymentForm>(key: K, value: PaymentForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  async function submit() {
    setFormError(null);
    const { data, errors: found } = paymentInput(form);
    setErrors(found);
    if (!data) return;
    try {
      await save.mutateAsync({ id: payment?.id ?? null, input: data });
      toast.show(t.saved);
      onClose();
    } catch (e) {
      setFormError(describeError(e));
    }
  }

  return (
    <ConfirmDialog open title={payment ? t.editTitle : t.addTitle} confirmLabel={r.save} busy={save.isPending} onConfirm={() => void submit()} onCancel={onClose}>
      <FormField label={t.fields.investee} required error={errors.investee}>
        <TextInput value={form.investee} onChange={(e) => set('investee', e.target.value)} maxLength={200} autoFocus />
      </FormField>
      <div className="ui-form-grid">
        <FormField label={t.fields.month} required hint={t.fields.monthHint} error={errors.month}>
          <DateField value={form.month} onChange={(v) => set('month', v)} />
        </FormField>
        <FormField label={t.fields.amount} required error={errors.amount}>
          <MoneyField value={{ amount: form.amount, currency: form.currency }} onChange={(v) => setForm((f) => ({ ...f, amount: v.amount, currency: v.currency }))} />
        </FormField>
      </div>
      <FormField label={t.fields.kind} required>
        <Select value={form.kind} onChange={(e) => set('kind', e.target.value as EiKind)} options={EI_KINDS.map((k) => ({ value: k, label: t.kinds[k] }))} />
      </FormField>
      <FormField label={t.fields.notes} error={errors.notes}>
        <TextArea value={form.notes} onChange={(e) => set('notes', e.target.value)} rows={2} maxLength={2000} />
      </FormField>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}
