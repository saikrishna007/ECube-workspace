import { useMemo, useState } from 'react';
import { describeError } from '../../lib/records';
import { downloadText } from '../../lib/download';
import { addDays, financialYearOf, financialYearStarting, formatDate, formatDateTime, todayKey } from '../../lib/format';
import { Card, ConfirmDialog, DataTable, DateField, ErrorMessage, FileInput, FormField, Section, Select, StatTiles, useToast, type Column } from '../../ui';
import { copy } from '../../copy/en';
import { useArchiveSnapshot, useCurrentSnapshots, useUploadSnapshot, useUploads, uploadErrorMessage, type UploadRow } from './api';
import { monthOf } from './display';
import { LAYOUTS, MAX_FILE_BYTES, SOURCES, checkSheetCsv, issueMessage, templateCsv, type Issue, type Source } from './rules';

const t = copy.finance.upload;
const sheets = copy.finance.sheets;

/** The snapshot date must be in the financial year, or up to a year after it ends, and not in the future. */
export function asOfProblem(asOf: string, fyStart: number, today: string): string | null {
  const fy = financialYearStarting(fyStart);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return t.asOfFuture;
  if (asOf > today) return t.asOfFuture;
  if (asOf < fy.start) return t.asOfBeforeYear(formatDate(fy.start));
  if (asOf > addDays(fy.end, 366)) return t.asOfLate;
  return null;
}

/** Management only: check a sheet export, then save it as a dated snapshot. */
export function FinanceUploadTab() {
  const toast = useToast();
  const today = todayKey();
  const thisYear = financialYearOf(today).startYear;
  const [source, setSource] = useState<Source>('financials');
  const [fyStart, setFyStart] = useState(thisYear);
  const [asOf, setAsOf] = useState(today);
  const [isSample, setIsSample] = useState(false);
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const upload = useUploadSnapshot();

  const dateError = asOfProblem(asOf, fyStart, today);
  // The check runs again whenever the sheet, year or date changes.
  const checked = useMemo(() => (file && !dateError ? checkSheetCsv(source, file.text, { fyStart, asOf }) : null), [file, source, fyStart, asOf, dateError]);
  const canLoad = !!checked && checked.errors.length === 0 && checked.rows.length > 0;

  function reset() {
    setFile(null);
    setFileError(null);
    setSaveError(null);
    setInputKey((k) => k + 1);
  }

  async function onFile(f: File | undefined) {
    setFile(null);
    setFileError(null);
    setSaveError(null);
    if (!f) return;
    if (!/\.csv$/i.test(f.name)) return setFileError(t.notCsv);
    if (f.size > MAX_FILE_BYTES) return setFileError(t.tooBig);
    try {
      setFile({ name: f.name, text: await f.text() });
    } catch {
      setFileError(t.readError);
    }
  }

  async function runLoad() {
    if (!checked || !file) return;
    try {
      await upload.mutateAsync({ source, fy_start: fyStart, as_of: asOf, rows: checked.rows, file_name: file.name, is_sample: isSample });
      toast.show(t.loaded(sheets[source]));
      setConfirming(false);
      reset();
      setIsSample(false);
    } catch (e) {
      setConfirming(false);
      setSaveError(uploadErrorMessage(e));
    }
  }

  const problems = (checked?.errors ?? []).map((issue, i) => ({ ...issue, key: String(i) }));
  const problemColumns: Column<Issue & { key: string }>[] = [{ key: 'problem', header: t.problem, render: (i) => issueMessage(i, LAYOUTS[source]) }];

  return (
    <>
      <Card>
        <p className="ui-muted">{t.intro}</p>
        <p className="ui-muted">{t.layoutNote}</p>
        <div className="ui-form-grid">
          <FormField label={t.sheet}>
            <Select value={source} onChange={(e) => setSource(e.target.value as Source)} options={SOURCES.map((s) => ({ value: s, label: sheets[s] }))} />
          </FormField>
          <FormField label={t.fy}>
            <Select
              value={String(fyStart)}
              onChange={(e) => setFyStart(Number(e.target.value))}
              options={[thisYear, thisYear - 1, thisYear - 2].map((y) => ({ value: String(y), label: financialYearStarting(y).label }))}
            />
          </FormField>
          <FormField label={t.asOf} hint={t.asOfHint} error={dateError}>
            <DateField value={asOf} max={today} onChange={setAsOf} />
          </FormField>
          <FormField label={t.file} hint={t.fileHint} error={fileError}>
            <FileInput key={inputKey} accept=".csv,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} />
          </FormField>
        </div>
        <label className="ui-check">
          <input type="checkbox" checked={isSample} onChange={(e) => setIsSample(e.target.checked)} />
          <span>
            {t.sample} <span className="ui-muted">({t.sampleHint})</span>
          </span>
        </label>
        <div className="ui-form-actions">
          <button type="button" className="ui-btn" onClick={() => downloadText(`${source}.csv`, templateCsv(source))}>
            {t.template}
          </button>
        </div>
      </Card>

      {file && checked && (
        <Section title={file.name}>
          <StatTiles
            label={t.tilesLabel}
            items={[
              { label: t.tiles.rows, value: checked.rows.length },
              { label: t.tiles.through, value: checked.throughNo ? monthOf(fyStart, checked.throughNo) : t.noActuals },
              { label: t.tiles.problems, value: checked.errors.length, tone: checked.errors.length ? 'danger' : 'success' },
            ]}
          />
          {checked.errors.length > 0 ? (
            <>
              <ErrorMessage message={t.fixFirst} />
              <DataTable caption={t.problemsCaption} columns={problemColumns} rows={problems} rowKey={(i) => i.key} pageSize={100} empty={{ title: t.ready }} />
            </>
          ) : (
            <p className="ui-message ui-message--info">{t.ready}</p>
          )}
          {saveError && <ErrorMessage message={saveError} />}
          <div className="ui-form-actions">
            <button type="button" className="ui-btn ui-btn--primary" disabled={!canLoad || upload.isPending} onClick={() => setConfirming(true)}>
              {t.load}
            </button>
          </div>
        </Section>
      )}

      <ConfirmDialog
        open={confirming && !!file}
        title={t.confirmTitle(sheets[source], formatDate(asOf))}
        body={file ? t.confirmBody(file.name) : ''}
        confirmLabel={t.load}
        busy={upload.isPending}
        onConfirm={() => void runLoad()}
        onCancel={() => setConfirming(false)}
      />

      <UploadHistory />
    </>
  );
}

function UploadHistory() {
  const uploads = useUploads();
  const current = useCurrentSnapshots();
  const change = useArchiveSnapshot();
  const toast = useToast();
  const [target, setTarget] = useState<UploadRow | null>(null);
  const inUse = new Set((current.data ?? []).map((c) => c.id));
  const restoring = target?.deleted_at !== null && target !== null;

  async function run() {
    if (!target) return;
    try {
      await change.mutateAsync({ id: target.id, restore: restoring });
      toast.show(restoring ? t.restored : t.archived);
    } catch (e) {
      toast.show(describeError(e), 'error');
    }
    setTarget(null);
  }

  const columns: Column<UploadRow>[] = [
    { key: 'uploaded', header: t.columns.uploaded, sortValue: (r) => r.fetched_at, render: (r) => formatDateTime(r.fetched_at) },
    { key: 'by', header: t.columns.by, render: (r) => r.profiles?.name ?? '—', hideOnNarrow: true },
    {
      key: 'sheet',
      header: t.columns.sheet,
      render: (r) => (
        <>
          {sheets[r.source]} {r.is_sample && <span className="ui-tag ui-tag--warning">{t.sampleTag}</span>}
        </>
      ),
    },
    { key: 'fy', header: t.columns.fy, render: (r) => financialYearStarting(r.fy_start).label },
    { key: 'asOf', header: t.columns.asOf, sortValue: (r) => r.as_of, render: (r) => formatDate(r.as_of) },
    { key: 'file', header: t.columns.file, render: (r) => r.file_name, hideOnNarrow: true },
    {
      key: 'status',
      header: t.columns.status,
      render: (r) =>
        r.deleted_at ? (
          <span className="ui-tag">{t.archivedStatus}</span>
        ) : inUse.has(r.id) ? (
          <span className="ui-tag ui-tag--success">{t.inUse}</span>
        ) : (
          <span className="ui-tag ui-tag--info">{t.kept}</span>
        ),
    },
    {
      key: 'actions',
      header: t.columns.actions,
      align: 'right',
      render: (r) => (
        <button type="button" className="ui-btn ui-btn--small" onClick={() => setTarget(r)}>
          {r.deleted_at ? t.restore : t.archive}
        </button>
      ),
    },
  ];

  return (
    <Section title={t.history}>
      <DataTable
        caption={t.historyCaption}
        columns={columns}
        rows={uploads.data}
        rowKey={(r) => r.id}
        loading={uploads.isPending}
        error={uploads.isError ? copy.admin.loadError : null}
        onRetry={() => void uploads.refetch()}
        isArchived={(r) => r.deleted_at !== null}
        empty={{ title: t.historyEmpty }}
      />
      <ConfirmDialog
        open={!!target}
        title={target ? (restoring ? t.restoreTitle(target.file_name) : t.archiveTitle(target.file_name)) : ''}
        body={restoring ? t.restoreBody : t.archiveBody}
        confirmLabel={restoring ? t.restore : t.archive}
        busy={change.isPending}
        onConfirm={() => void run()}
        onCancel={() => setTarget(null)}
      />
    </Section>
  );
}
