import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatDateTime } from '../../lib/format';
import { ConfirmDialog, DataTable, SegmentedControl, useToast, type Column } from '../../ui';
import { copy } from '../../copy/en';
import { useArchivedRecords, useRestoreRecord, type ArchivedRow } from './api';
import { adminErrorMessage, isRestorable, RESTORABLE } from './rules';

const t = copy.admin.archived;
type Kind = 'all' | (typeof RESTORABLE)[number];

/** Where an archived record opens, when it has its own page. */
function pathOf(r: ArchivedRow): string | null {
  if (r.table_name === 'companies') return `/companies/${r.id}`;
  if (r.table_name === 'engagements') return `/${(r.detail ?? '').toLowerCase() === 'sem' ? 'sem' : 'cb'}/${r.id}`;
  if (r.table_name === 'investor_conversations') return `/investors/${r.id}`;
  if (r.table_name === 'candidates') return `/candidates/${r.id}`;
  if (r.table_name === 'compliance_items') return `/compliance/${r.id}`;
  if (r.table_name === 'ei_disbursements') return '/ei?archived=1';
  return null;
}

export function ArchivedTab() {
  const archived = useArchivedRecords();
  const restore = useRestoreRecord();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const kind = (['all', ...RESTORABLE] as string[]).includes(params.get('kind') ?? '') ? (params.get('kind') as Kind) : 'all';
  const [confirming, setConfirming] = useState<ArchivedRow | null>(null);

  const setKind = (k: Kind) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (k === 'all') next.delete('kind');
        else next.set('kind', k);
        return next;
      },
      { replace: true },
    );

  const rows = archived.data?.filter((r) => kind === 'all' || r.table_name === kind);

  async function run() {
    if (!confirming || !isRestorable(confirming.table_name)) return;
    try {
      await restore.mutateAsync({ table: confirming.table_name, id: confirming.id });
      toast.show(t.restored(confirming.label));
      setConfirming(null);
    } catch (e) {
      toast.show(adminErrorMessage(e), 'error');
    }
  }

  const columns: Column<ArchivedRow>[] = [
    {
      key: 'what',
      header: t.columns.what,
      render: (r) => {
        const path = pathOf(r);
        return path ? (
          <Link className="ui-link" to={path}>
            {r.label}
          </Link>
        ) : (
          r.label
        );
      },
      sortValue: (r) => r.label,
    },
    { key: 'kind', header: t.columns.kind, render: (r) => t.kinds[r.table_name] ?? r.table_name, sortValue: (r) => r.table_name },
    { key: 'detail', header: t.columns.detail, render: (r) => r.detail ?? '—', hideOnNarrow: true },
    { key: 'when', header: t.columns.when, render: (r) => formatDateTime(r.deleted_at), sortValue: (r) => r.deleted_at },
    { key: 'by', header: t.columns.by, render: (r) => r.archived_by_name ?? '—', hideOnNarrow: true },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (r) => (
        <button type="button" className="ui-btn ui-btn--small" onClick={() => setConfirming(r)} aria-label={`${t.restore}: ${r.label}`}>
          {t.restore}
        </button>
      ),
    },
  ];

  return (
    <>
      <p className="ui-muted">{t.intro}</p>
      <div className="ui-toolbar">
        <SegmentedControl
          label={t.filter}
          value={kind}
          onChange={setKind}
          options={[{ value: 'all', label: copy.meetings.all }, ...RESTORABLE.map((k) => ({ value: k, label: t.kinds[k] }))]}
        />
      </div>
      <DataTable
        caption={t.caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => `${r.table_name}:${r.id}`}
        loading={archived.isPending}
        error={archived.isError ? copy.admin.loadError : null}
        onRetry={() => void archived.refetch()}
        empty={{ title: t.empty }}
        initialSort={{ key: 'when', dir: 'desc' }}
      />
      <ConfirmDialog
        open={confirming !== null}
        title={confirming ? t.restoreTitle(confirming.label) : ''}
        body={t.restoreBody}
        confirmLabel={t.restore}
        busy={restore.isPending}
        onConfirm={() => void run()}
        onCancel={() => setConfirming(null)}
      />
    </>
  );
}
