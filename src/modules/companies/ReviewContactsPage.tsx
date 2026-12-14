import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DataTable, Page, type Column } from '../../ui';
import { formatDate } from '../../lib/format';
import { copy } from '../../copy/en';
import { useReviewContacts, useReviewMonths, type ReviewRow } from './api';
import { needsReview, reviewCutoff, timestampToDateKey } from './rules';

const c = copy.contacts;

/** Contacts not touched in the set number of months (six by default), or never. */
export function ReviewContactsPage() {
  const navigate = useNavigate();
  const months = useReviewMonths();
  const contacts = useReviewContacts();
  const monthCount = months.data ?? 6;

  const rows = useMemo(() => {
    if (!contacts.data) return undefined;
    const cutoff = reviewCutoff(monthCount);
    return contacts.data.filter((r) => needsReview(r.last_contacted_at, cutoff));
  }, [contacts.data, monthCount]);

  const columns: Column<ReviewRow>[] = [
    { key: 'name', header: c.columns.name, sortValue: (r) => r.name },
    {
      key: 'company',
      header: c.columns.company,
      sortValue: (r) => r.company.name,
      render: (r) => (
        <Link className="ui-link" to={`/companies/${r.company_id}`} onClick={(e) => e.stopPropagation()}>
          {r.company.name}
        </Link>
      ),
    },
    { key: 'role', header: c.columns.role, sortValue: (r) => r.role, render: (r) => r.role ?? copy.companies.noValue, hideOnNarrow: true },
    {
      key: 'last',
      header: c.columns.lastContacted,
      // Never contacted counts as the oldest, so it sorts first.
      sortValue: (r) => r.last_contacted_at ?? '0000',
      render: (r) => (r.last_contacted_at ? formatDate(timestampToDateKey(r.last_contacted_at)) : c.never),
    },
  ];

  return (
    <Page
      title={c.reviewTitle}
      description={c.reviewDescription(monthCount)}
      back={{ to: '/companies', label: copy.companies.back }}
      actions={rows && rows.length > 0 ? <span className="ui-tag ui-tag--warning">{c.reviewCount(rows.length)}</span> : undefined}
    >
      <DataTable
        caption={c.reviewCaption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={contacts.isPending}
        error={contacts.isError ? c.loadError : null}
        onRetry={() => void contacts.refetch()}
        initialSort={{ key: 'last', dir: 'asc' }}
        onRowClick={(r) => navigate(`/companies/${r.company_id}`)}
        empty={{ title: c.reviewEmptyTitle, body: c.reviewEmptyBody }}
      />
    </Page>
  );
}
