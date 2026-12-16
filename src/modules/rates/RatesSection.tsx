import { useState } from 'react';
import { describeError } from '../../lib/records';
import { formatDate, formatDateTime, formatNumberIN, todayKey } from '../../lib/format';
import { ArchiveButton, DataTable, DateField, FormField, Section, TextInput, useToast, type Column } from '../../ui';
import { copy } from '../../copy/en';
import { useAddRate, useArchiveRate, useCurrentRate, useRateJobRuns, useRates, type JobRun, type RateRow } from './api';
import { RateHealth } from './RateHealth';
import { rateText } from './RateNote';
import { parseRateInput, rateErrorMessage } from './rules';

const t = copy.rates;

/** Management: add a dollar rate by hand, see stored rates, archive a wrong one. */
export function RatesSection() {
  const rates = useRates();
  const current = useCurrentRate();
  const add = useAddRate();
  const archive = useArchiveRate();
  const runs = useRateJobRuns();
  const toast = useToast();
  const [form, setForm] = useState<{ date: string; rate: string; source: string }>({ date: todayKey(), rate: '', source: t.defaultSource });
  const [errors, setErrors] = useState<Partial<Record<'date' | 'rate' | 'source' | 'form', string>>>({});

  async function submit() {
    const parsed = parseRateInput(form, todayKey());
    if (!parsed.ok) {
      setErrors({ [parsed.field]: parsed.error });
      return;
    }
    setErrors({});
    try {
      await add.mutateAsync(parsed.value);
      toast.show(t.added);
      setForm((f) => ({ ...f, rate: '' }));
    } catch (e) {
      setErrors({ form: rateErrorMessage(e, describeError) });
    }
  }

  const inUseDate = current.data?.source === 'rates' ? current.data.as_of : null;
  const columns: Column<RateRow>[] = [
    {
      key: 'date',
      header: t.columns.date,
      sortValue: (r) => r.rate_date,
      render: (r) => (
        <>
          {formatDate(r.rate_date)} {r.base === 'USD' && r.rate_date === inUseDate && <span className="ui-tag ui-tag--success">{t.inUse}</span>}
        </>
      ),
    },
    { key: 'currency', header: t.columns.currency, sortValue: (r) => r.base, render: (r) => t.currency[r.base] },
    { key: 'rate', header: t.columns.rate, align: 'right', render: (r) => <span className="ui-num">{formatNumberIN(r.rate, 2)}</span> },
    {
      key: 'bankDate',
      header: t.columns.bankDate,
      render: (r) => (r.reference_date ? formatDate(r.reference_date) : '—'),
      hideOnNarrow: true,
    },
    { key: 'source', header: t.columns.source, render: (r) => <span title={formatDateTime(r.fetched_at)}>{r.source}</span>, hideOnNarrow: true },
    {
      key: 'actions',
      header: t.columns.actions,
      align: 'right',
      render: (r) => (
        <ArchiveButton
          archived={false}
          recordLabel={`${t.currency[r.base]} ${formatNumberIN(r.rate, 2)}, ${formatDate(r.rate_date)}`}
          onArchive={() => archive.mutateAsync(r.id)}
          onRestore={() => Promise.resolve()}
          describeError={describeError}
        />
      ),
    },
  ];

  const runColumns: Column<JobRun>[] = [
    { key: 'when', header: t.job.columns.when, render: (r) => formatDateTime(r.ran_at) },
    {
      key: 'result',
      header: t.job.columns.result,
      render: (r) => <span className={`ui-tag ${r.ok ? 'ui-tag--success' : 'ui-tag--warning'}`}>{r.ok ? t.job.ok : t.job.notOk}</span>,
    },
    { key: 'said', header: t.job.columns.said, render: (r) => r.message, hideOnNarrow: true },
  ];

  return (
    <Section title={t.title}>
      <p className="ui-muted">{t.intro}</p>
      {current.data && <p className="ui-lead">{rateText(current.data)}</p>}
      <form
        className="ui-form-grid"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        aria-label={t.add}
      >
        <FormField label={t.fields.date} error={errors.date}>
          <DateField value={form.date} max={todayKey()} onChange={(date) => setForm((f) => ({ ...f, date }))} />
        </FormField>
        <FormField label={t.fields.rate} hint={t.fields.rateHint} error={errors.rate}>
          <TextInput inputMode="decimal" value={form.rate} onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))} />
        </FormField>
        <FormField label={t.fields.source} hint={t.fields.sourceHint} error={errors.source}>
          <TextInput value={form.source} maxLength={120} onChange={(e) => setForm((f) => ({ ...f, source: e.target.value }))} />
        </FormField>
        <div className="ui-form-actions">
          <button type="submit" className="ui-btn ui-btn--primary" disabled={add.isPending}>
            {add.isPending ? copy.ui.saving : t.add}
          </button>
        </div>
        {errors.form && <p className="ui-message ui-message--error" role="alert">{errors.form}</p>}
      </form>
      <DataTable
        caption={t.caption}
        columns={columns}
        rows={rates.data}
        rowKey={(r) => r.id}
        loading={rates.isPending}
        error={rates.isError ? copy.admin.loadError : null}
        onRetry={() => void rates.refetch()}
        empty={{ title: t.empty }}
      />
      <h3>{t.job.title}</h3>
      <p className="ui-muted">{t.job.intro}</p>
      <RateHealth />
      <DataTable
        caption={t.job.caption}
        columns={runColumns}
        rows={runs.data}
        rowKey={(r) => r.id}
        loading={runs.isPending}
        error={runs.isError ? copy.admin.loadError : null}
        onRetry={() => void runs.refetch()}
        empty={{ title: t.job.empty }}
      />
    </Section>
  );
}
