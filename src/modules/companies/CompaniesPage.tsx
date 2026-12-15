import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArchivedToggle, DataTable, FilterBar, Page, useArchivedView, useFilters, type Column, type FilterDef } from '../../ui';
import { formatDate } from '../../lib/format';
import { ListTools } from '../search/ListTools';
import { copy } from '../../copy/en';
import { useCompanies, usePeople, type CompanyRow } from './api';
import { filterCompanies, sectorsOf, timestampToDateKey } from './rules';

const t = copy.companies;

function dateOrDash(ts: string | null) {
  return ts ? formatDate(timestampToDateKey(ts)) : t.noValue;
}

export function CompaniesPage() {
  const navigate = useNavigate();
  const [archived] = useArchivedView();
  const companies = useCompanies(archived);
  const people = usePeople();

  const defs: FilterDef[] = useMemo(
    () => [
      { type: 'search', key: 'q', label: t.filters.search, placeholder: t.filters.searchPlaceholder },
      { type: 'select', key: 'sector', label: t.filters.sector, options: sectorsOf(companies.data ?? []).map((s) => ({ value: s, label: s })) },
      {
        type: 'select',
        key: 'owner',
        label: t.filters.owner,
        options: [...(people.data ?? []).map((p) => ({ value: p.id, label: p.name })), { value: 'none', label: t.filters.noOwner }],
      },
    ],
    [companies.data, people.data],
  );
  const filters = useFilters(defs);
  const rows = useMemo(
    () =>
      companies.data
        ? filterCompanies(companies.data, { q: filters.values.q, sector: filters.values.sector, owner: filters.values.owner })
        : undefined,
    [companies.data, filters.values],
  );

  const columns: Column<CompanyRow>[] = [
    {
      key: 'name',
      header: t.columns.name,
      sortValue: (r) => r.name,
      render: (r) => (
        <Link className="ui-link" to={`/companies/${r.id}`} onClick={(e) => e.stopPropagation()}>
          {r.name}
        </Link>
      ),
    },
    { key: 'sector', header: t.columns.sector, sortValue: (r) => r.sector, render: (r) => r.sector ?? t.noValue },
    { key: 'owner', header: t.columns.owner, sortValue: (r) => r.owner_name, render: (r) => r.owner_name ?? t.noValue, hideOnNarrow: true },
    { key: 'contacts', header: t.columns.contacts, align: 'right', sortValue: (r) => r.contact_count, render: (r) => r.contact_count },
    {
      key: 'lastContacted',
      header: t.columns.lastContacted,
      sortValue: (r) => r.last_contacted_at,
      render: (r) => dateOrDash(r.last_contacted_at),
      hideOnNarrow: true,
    },
    { key: 'updated', header: t.columns.updated, sortValue: (r) => r.updated_at, render: (r) => dateOrDash(r.updated_at), hideOnNarrow: true },
  ];

  const filtered = filters.activeCount > 0;
  const empty = archived
    ? { title: t.emptyArchivedTitle }
    : filtered
      ? { title: t.emptyFilteredTitle, body: t.emptyFilteredBody }
      : { title: t.emptyTitle, body: t.emptyBody, action: { label: t.add, onClick: () => navigate('/companies/new') } };

  return (
    <Page
      title={t.title}
      description={t.description}
      actions={
        <>
          <Link className="ui-btn" to="/companies/review">
            {copy.contacts.reviewTitle}
          </Link>
          <Link className="ui-btn ui-btn--primary" to="/companies/new">
            {t.add}
          </Link>
        </>
      }
    >
      <FilterBar
        defs={defs}
        filters={filters}
        tools={<ListTools page="/companies" filters={filters} exportOf={{ list: 'companies', title: t.title, ids: rows?.map((r) => r.id) }} />}
      />
      <ArchivedToggle />
      <DataTable
        caption={t.listCaption}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={companies.isPending}
        error={companies.isError ? t.loadError : null}
        onRetry={() => void companies.refetch()}
        empty={empty}
        initialSort={{ key: 'name', dir: 'asc' }}
        isArchived={(r) => r.deleted_at !== null}
        onRowClick={(r) => navigate(`/companies/${r.id}`)}
      />
    </Page>
  );
}
