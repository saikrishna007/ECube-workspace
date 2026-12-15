import { useState } from 'react';
import { useCurrentUser } from '../../app/auth';
import { describeError } from '../../lib/records';
import { todayKey } from '../../lib/format';
import { ConfirmDialog, ErrorMessage, FormField, TextInput, useToast, type useFilters } from '../../ui';
import { copy } from '../../copy/en';
import { exportRows, useArchiveView, useSaveView, useSavedViews } from './api';
import { EXPORT_COLUMNS, type ExportList } from './exportLists';
import { buildCsv, buildXlsx, downloadBlob, fileNameFor } from './exporting';

const t = copy.search;

/**
 * Saved views and export for a list page, shown at the end of its filter bar.
 * Export appears for management only; the database refuses anyone else too.
 */
export function ListTools({
  page,
  filters,
  exportOf,
}: {
  /** The list's address, e.g. /cb. Saved views are kept per page. */
  page: string;
  filters: ReturnType<typeof useFilters>;
  exportOf?: { list: ExportList; title: string; ids: string[] | undefined };
}) {
  const user = useCurrentUser();
  return (
    <>
      <SavedViews page={page} filters={filters} />
      {exportOf && user.role === 'management' && <ExportButtons {...exportOf} filters={filters.query} />}
    </>
  );
}

function SavedViews({ page, filters }: { page: string; filters: ReturnType<typeof useFilters> }) {
  const views = useSavedViews(page);
  const save = useSaveView(page);
  const archive = useArchiveView(page);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [managing, setManaging] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const list = views.data ?? [];
  const current = list.find((v) => v.query === filters.query && filters.query !== '');

  async function submit() {
    const clean = name.trim();
    if (!clean || clean.length > 60) {
      setError(t.views.nameError);
      return;
    }
    if (list.some((v) => v.name.toLowerCase() === clean.toLowerCase())) {
      setError(t.views.duplicate);
      return;
    }
    try {
      await save.mutateAsync({ name: clean, query: filters.query });
      toast.show(t.views.saved(clean));
      setSaving(false);
      setName('');
    } catch (e) {
      setError(describeError(e));
    }
  }

  return (
    <>
      <label className="ui-inline-field">
        <span className="ui-sr-only">{t.views.label}</span>
        <select
          className="ui-input ui-select"
          value={current?.id ?? ''}
          onChange={(e) => {
            const v = list.find((x) => x.id === e.target.value);
            if (v) filters.apply(v.query);
          }}
          disabled={list.length === 0}
        >
          <option value="">{list.length === 0 ? t.views.none : t.views.label}</option>
          {list.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="ui-btn ui-btn--small"
        onClick={() => {
          setError(null);
          setSaving(true);
        }}
        disabled={filters.activeCount === 0}
        title={filters.activeCount === 0 ? t.views.needFilters : undefined}
      >
        {t.views.save}
      </button>
      {list.length > 0 && (
        <button type="button" className="ui-btn ui-btn--small ui-btn--ghost" onClick={() => setManaging(true)}>
          {t.views.manage}
        </button>
      )}

      <ConfirmDialog
        open={saving}
        title={t.views.saveTitle}
        body={t.views.saveBody}
        confirmLabel={t.views.save}
        busy={save.isPending}
        onConfirm={() => void submit()}
        onCancel={() => setSaving(false)}
      >
        <FormField label={t.views.name} required error={error ?? undefined}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t.views.namePlaceholder} autoFocus />
        </FormField>
      </ConfirmDialog>

      <ConfirmDialog open={managing} title={t.views.manageTitle} confirmLabel={t.views.done} cancelLabel={t.views.close} onConfirm={() => setManaging(false)} onCancel={() => setManaging(false)}>
        <ul className="ui-saved-list">
          {list.map((v) => (
            <li key={v.id} className="ui-saved-list__row">
              <span>{v.name}</span>
              <button
                type="button"
                className="ui-btn ui-btn--small"
                disabled={archive.isPending}
                aria-label={t.views.removeLabel(v.name)}
                onClick={() =>
                  archive.mutate(v.id, {
                    onSuccess: () => toast.show(t.views.removed(v.name)),
                    onError: (e) => toast.show(describeError(e)),
                  })
                }
              >
                {t.views.remove}
              </button>
            </li>
          ))}
        </ul>
        {list.length === 0 && <p className="ui-muted">{t.views.none}</p>}
      </ConfirmDialog>
    </>
  );
}

/** CSV and Excel buttons for a list without a filter bar. Shown to management only. */
export function ExportOnly({ list, title, ids, filters = '' }: { list: ExportList; title: string; ids: string[] | undefined; filters?: string }) {
  const user = useCurrentUser();
  if (user.role !== 'management') return null;
  return <ExportButtons list={list} title={title} ids={ids} filters={filters} />;
}

function ExportButtons({ list, title, ids, filters }: { list: ExportList; title: string; ids: string[] | undefined; filters: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState<'csv' | 'xlsx' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(format: 'csv' | 'xlsx') {
    if (!ids) return;
    setBusy(format);
    setError(null);
    try {
      const rows = await exportRows(list, ids, format, filters);
      const columns = EXPORT_COLUMNS[list];
      const name = fileNameFor(title, todayKey(), format);
      const blob = format === 'csv' ? new Blob([buildCsv(rows, columns)], { type: 'text/csv;charset=utf-8' }) : await buildXlsx(rows, columns, title);
      downloadBlob(blob, name);
      toast.show(t.export.done(rows.length, name));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  const disabled = !ids || ids.length === 0 || busy !== null;
  return (
    <>
      <button type="button" className="ui-btn ui-btn--small" disabled={disabled} onClick={() => void run('csv')} aria-label={t.export.csvLabel(ids?.length ?? 0)}>
        {busy === 'csv' ? t.export.working : t.export.csv}
      </button>
      <button type="button" className="ui-btn ui-btn--small" disabled={disabled} onClick={() => void run('xlsx')} aria-label={t.export.xlsxLabel(ids?.length ?? 0)}>
        {busy === 'xlsx' ? t.export.working : t.export.xlsx}
      </button>
      {error && <ErrorMessage message={error} />}
    </>
  );
}
