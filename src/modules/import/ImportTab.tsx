import { useState } from 'react';
import { downloadText } from '../../lib/download';
import { formatDateTime, todayKey } from '../../lib/format';
import {
  Card,
  ConfirmDialog,
  DataTable,
  ErrorMessage,
  FileInput,
  FormField,
  Loading,
  Section,
  Select,
  StatTiles,
  useToast,
  type Column,
} from '../../ui';
import { copy } from '../../copy/en';
import { importErrorMessage, useImportCheck, useImportList, useImportLoad, useUndoImport, type ImportRow } from './api';
import {
  IMPORT_KINDS,
  MAX_FILE_BYTES,
  checkCsv,
  issueMessage,
  mergeIssues,
  rowsWithErrors,
  templateCsv,
  type CleanRow,
  type ImportKind,
  type Issue,
} from './rules';

const t = copy.import;

interface Checked {
  fileName: string;
  rows: CleanRow[];
  errors: Issue[];
  warnings: Issue[];
  /** True once the database half of the check has run. */
  dbChecked: boolean;
}

type ProblemRow = Issue & { level: 'error' | 'warning'; key: string };

/**
 * Management only: check a CSV file (nothing changes), then load it in one
 * go when no row has a problem to fix. Past imports can be undone.
 */
export function ImportTab() {
  const toast = useToast();
  const [kind, setKind] = useState<ImportKind>('companies');
  const [checked, setChecked] = useState<Checked | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const check = useImportCheck();
  const load = useImportLoad();

  function reset() {
    setChecked(null);
    setFileError(null);
    setInputKey((k) => k + 1);
  }

  async function onFile(file: File | undefined) {
    setChecked(null);
    setFileError(null);
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) return setFileError(t.notCsv);
    if (file.size > MAX_FILE_BYTES) return setFileError(t.tooBig);
    let text: string;
    try {
      text = await file.text();
    } catch {
      return setFileError(t.readError);
    }
    const local = checkCsv(kind, text, todayKey());
    const base: Checked = { fileName: file.name, ...local, dbChecked: false };
    // A file that cannot be read row by row is not sent to the database.
    if (local.rows.length === 0 || local.errors.some((e) => e.row <= 1)) {
      setChecked({ ...base, dbChecked: true });
      return;
    }
    setChecked(base);
    try {
      const db = await check.mutateAsync({ kind, fileName: file.name, rows: local.rows });
      setChecked({
        ...base,
        errors: mergeIssues(local.errors, db.errors),
        warnings: mergeIssues(local.warnings, db.warnings),
        dbChecked: true,
      });
    } catch (e) {
      setChecked(null);
      setFileError(e && typeof e === 'object' && 'message' in e && String(e.message).includes('NOT_PERMITTED') ? importErrorMessage(e) : t.checkError);
    }
  }

  async function runLoad() {
    if (!checked) return;
    try {
      const result = await load.mutateAsync({ kind, fileName: checked.fileName, rows: checked.rows });
      toast.show(t.loaded(result.added ?? checked.rows.length));
      setConfirming(false);
      reset();
    } catch (e) {
      setConfirming(false);
      setFileError(importErrorMessage(e));
    }
  }

  const words = t.kindsSingular[kind];
  const ready = checked ? checked.rows.length - rowsWithErrors(checked.errors) : 0;
  const canLoad = !!checked && checked.dbChecked && checked.errors.length === 0 && checked.rows.length > 0;
  const problems: ProblemRow[] = checked
    ? [
        ...checked.errors.map((i, n) => ({ ...i, level: 'error' as const, key: `e${n}` })),
        ...checked.warnings.map((i, n) => ({ ...i, level: 'warning' as const, key: `w${n}` })),
      ].sort((a, b) => a.row - b.row || (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1))
    : [];

  const problemColumns: Column<ProblemRow>[] = [
    { key: 'row', header: t.columns.row, render: (r) => (r.row === 0 ? t.wholeFile : r.row === 1 ? t.header : r.row), sortValue: (r) => r.row },
    {
      key: 'problem',
      header: t.columns.problem,
      render: (r) => (
        <>
          {r.field && r.row > 0 && (
            <>
              <span className="ui-muted">{r.field}</span>
              <br />
            </>
          )}
          {issueMessage(r)}
        </>
      ),
    },
    {
      key: 'level',
      header: t.columns.level,
      render: (r) => (r.level === 'error' ? <span className="ui-tag ui-tag--danger">{t.mustFix}</span> : <span className="ui-tag ui-tag--warning">{t.check}</span>),
      sortValue: (r) => (r.level === 'error' ? 0 : 1),
    },
  ];

  return (
    <>
      <Card>
        <p className="ui-muted">{t.intro}</p>
        <p className="ui-lead">{t.approval}</p>
        <div className="ui-form-grid">
          <FormField label={t.kind} hint={t.order}>
            <Select
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as ImportKind);
                reset();
              }}
              options={IMPORT_KINDS.map((k) => ({ value: k, label: t.kinds[k] }))}
            />
          </FormField>
          <FormField label={t.file} hint={t.fileHint} error={fileError}>
            <FileInput key={inputKey} accept=".csv,text/csv" onChange={(e) => void onFile(e.target.files?.[0])} />
          </FormField>
        </div>
        <div className="ui-form-actions">
          <button type="button" className="ui-btn" onClick={() => downloadText(`${kind}.csv`, templateCsv(kind))}>
            {t.template}
          </button>
          <span className="ui-muted">{t.templateHint}</span>
        </div>
      </Card>

      {checked && (
        <Section title={checked.fileName}>
          {!checked.dbChecked ? (
            <Loading label={t.checking} />
          ) : (
            <>
              <StatTiles
                label={t.tilesLabel}
                items={[
                  { label: t.tiles.rows, value: checked.rows.length },
                  { label: t.tiles.ready, value: ready, tone: canLoad ? 'success' : 'neutral' },
                  { label: t.tiles.errors, value: rowsWithErrors(checked.errors) || checked.errors.length, tone: checked.errors.length ? 'danger' : 'neutral' },
                  { label: t.tiles.warnings, value: checked.warnings.length, tone: checked.warnings.length ? 'warning' : 'neutral' },
                ]}
              />
              <DataTable
                caption={t.problemsCaption}
                columns={problemColumns}
                rows={problems}
                rowKey={(r) => r.key}
                empty={{ title: t.noProblemsTitle, body: t.noProblemsBody }}
                pageSize={100}
              />
              {checked.errors.length > 0 && <ErrorMessage message={t.fixFirst} />}
              <div className="ui-form-actions">
                <button type="button" className="ui-btn ui-btn--primary" disabled={!canLoad} onClick={() => setConfirming(true)}>
                  {t.load(checked.rows.length, words)}
                </button>
              </div>
            </>
          )}
        </Section>
      )}

      <ConfirmDialog
        open={confirming && !!checked}
        title={checked ? t.confirmTitle(checked.rows.length, words) : ''}
        body={checked ? t.confirmBody(checked.fileName) : ''}
        confirmLabel={checked ? t.load(checked.rows.length, words) : ''}
        busy={load.isPending}
        onConfirm={() => void runLoad()}
        onCancel={() => setConfirming(false)}
      />

      <ImportHistory />
    </>
  );
}

function ImportHistory() {
  const list = useImportList();
  const undo = useUndoImport();
  const toast = useToast();
  const [target, setTarget] = useState<ImportRow | null>(null);
  const h = t.history;

  async function runUndo() {
    if (!target) return;
    try {
      const n = await undo.mutateAsync({ id: target.id, total: target.live_count });
      toast.show(h.undoDone(n));
    } catch (e) {
      toast.show(importErrorMessage(e), 'error');
    }
    setTarget(null);
  }

  const columns: Column<ImportRow>[] = [
    { key: 'when', header: h.columns.when, render: (r) => formatDateTime(r.created_at), sortValue: (r) => r.created_at },
    { key: 'who', header: h.columns.who, render: (r) => r.created_by_name ?? '—', hideOnNarrow: true },
    { key: 'kind', header: h.columns.kind, render: (r) => t.kinds[r.kind] },
    { key: 'file', header: h.columns.file, render: (r) => r.file_name, hideOnNarrow: true },
    { key: 'rows', header: h.columns.rows, render: (r) => r.added_count, align: 'right', hideOnNarrow: true },
    { key: 'live', header: h.columns.live, render: (r) => r.live_count, align: 'right' },
    {
      key: 'status',
      header: h.columns.status,
      render: (r) => (r.status === 'undone' ? <span className="ui-tag">{h.undone}</span> : <span className="ui-tag ui-tag--success">{h.loaded}</span>),
    },
    {
      key: 'actions',
      header: h.columns.actions,
      render: (r) =>
        r.status === 'loaded' && r.live_count > 0 ? (
          <button type="button" className="ui-btn ui-btn--small" onClick={() => setTarget(r)}>
            {h.undo}
          </button>
        ) : null,
    },
  ];

  return (
    <Section title={h.caption}>
      <DataTable
        caption={h.caption}
        columns={columns}
        rows={list.data}
        rowKey={(r) => r.id}
        loading={list.isPending}
        error={list.isError ? copy.admin.loadError : null}
        onRetry={() => void list.refetch()}
        empty={{ title: h.empty }}
      />
      <ConfirmDialog
        open={!!target}
        title={target ? h.undoTitle(target.live_count) : ''}
        body={target ? h.undoBody(target.file_name) : ''}
        confirmLabel={target ? h.undoConfirm(target.live_count) : ''}
        tone="danger"
        busy={undo.isPending}
        onConfirm={() => void runUndo()}
        onCancel={() => setTarget(null)}
      />
    </Section>
  );
}
