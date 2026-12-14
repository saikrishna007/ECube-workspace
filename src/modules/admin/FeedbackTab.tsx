import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../lib/format';
import { DataTable, SegmentedControl, useToast, type Column } from '../../ui';
import { copy } from '../../copy/en';
import { useFeedbackList, useSetFeedbackStatus, type FeedbackRow } from './api';
import { adminErrorMessage } from './rules';

const t = copy.admin.feedback;
type Show = 'new' | 'done' | 'all';

export function FeedbackTab() {
  const feedback = useFeedbackList();
  const setStatus = useSetFeedbackStatus();
  const toast = useToast();
  const [show, setShow] = useState<Show>('new');
  const rows = feedback.data?.filter((r) => show === 'all' || r.status === show);

  const columns: Column<FeedbackRow>[] = [
    { key: 'when', header: t.columns.when, render: (r) => formatDateTime(r.created_at), sortValue: (r) => r.created_at },
    { key: 'who', header: t.columns.who, render: (r) => r.sent_by_name ?? '—', sortValue: (r) => r.sent_by_name },
    {
      key: 'page',
      header: t.columns.page,
      render: (r) =>
        r.page.startsWith('/') ? (
          <Link className="ui-link" to={r.page}>
            {r.page}
          </Link>
        ) : (
          r.page
        ),
      hideOnNarrow: true,
    },
    { key: 'message', header: t.columns.message, render: (r) => <span className="ui-pre">{r.message}</span> },
    {
      key: 'status',
      header: t.columns.status,
      render: (r) => (r.status === 'done' ? <span className="ui-tag ui-tag--success">{t.done}</span> : <span className="ui-tag ui-tag--accent">{t.open}</span>),
    },
    {
      key: 'actions',
      header: t.columns.actions,
      render: (r) => (
        <button
          type="button"
          className="ui-btn ui-btn--small"
          disabled={setStatus.isPending}
          onClick={() =>
            setStatus.mutate(
              { id: r.id, status: r.status === 'done' ? 'new' : 'done' },
              { onSuccess: () => toast.show(t.marked), onError: (e) => toast.show(adminErrorMessage(e), 'error') },
            )
          }
        >
          {r.status === 'done' ? t.reopen : t.markDone}
        </button>
      ),
    },
  ];

  return (
    <>
      <div className="ui-toolbar">
        <SegmentedControl
          label={t.show}
          value={show}
          onChange={setShow}
          options={[
            { value: 'new', label: t.open },
            { value: 'done', label: t.done },
            { value: 'all', label: t.all },
          ]}
        />
      </div>
      <DataTable
        caption={t.caption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={feedback.isPending}
        error={feedback.isError ? copy.admin.loadError : null}
        onRetry={() => void feedback.refetch()}
        empty={{ title: t.empty }}
        initialSort={{ key: 'when', dir: 'desc' }}
      />
    </>
  );
}
