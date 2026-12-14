import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { describeError } from '../../lib/records';
import { formatDate } from '../../lib/format';
import {
  ArchiveButton,
  ArchivedToggle,
  Card,
  DataTable,
  DetailList,
  EmptyState,
  ErrorMessage,
  Loading,
  Page,
  Section,
  useArchivedView,
  type Column,
} from '../../ui';
import { copy } from '../../copy/en';
import { useArchive, useCompany, useContacts, type ContactRow } from './api';
import { canEditCompany } from './access';
import { ContactDialog } from './ContactDialog';
import { timestampToDateKey } from './rules';
import { CompanyEngagements } from '../engagements/CompanyEngagements';

const t = copy.companies;
const c = copy.contacts;

export function CompanyPage() {
  const { id = '' } = useParams();
  const user = useCurrentUser();
  const company = useCompany(id);
  const [showArchived] = useArchivedView();
  const contacts = useContacts(id, showArchived);
  const companyArchive = useArchive('companies');
  const contactArchive = useArchive('contacts');
  const [editing, setEditing] = useState<ContactRow | 'new' | null>(null);

  if (company.isPending) return <Loading />;
  if (company.isError) return <ErrorMessage message={t.loadError} onRetry={() => void company.refetch()} />;
  const data = company.data;
  if (!data) return <Page title={t.notFoundTitle} description={t.notFoundBody} back={{ to: '/companies', label: t.back }} />;

  const editable = canEditCompany(user, data);
  const archived = data.deleted_at !== null;

  const columns: Column<ContactRow>[] = [
    { key: 'name', header: c.columns.name, sortValue: (r) => r.name },
    { key: 'role', header: c.columns.role, sortValue: (r) => r.role, render: (r) => r.role ?? t.noValue },
    {
      key: 'email',
      header: c.columns.email,
      sortValue: (r) => r.email,
      hideOnNarrow: true,
      render: (r) =>
        r.email ? (
          <a className="ui-link" href={`mailto:${r.email}`}>
            {r.email}
          </a>
        ) : (
          t.noValue
        ),
    },
    {
      key: 'phone',
      header: c.columns.phone,
      hideOnNarrow: true,
      render: (r) =>
        r.phone ? (
          <a className="ui-link" href={`tel:${r.phone.replace(/[^0-9+]/g, '')}`}>
            {r.phone}
          </a>
        ) : (
          t.noValue
        ),
    },
    {
      key: 'last',
      header: c.columns.lastContacted,
      sortValue: (r) => r.last_contacted_at,
      render: (r) => (r.last_contacted_at ? formatDate(timestampToDateKey(r.last_contacted_at)) : c.never),
    },
  ];
  if (editable && !archived) {
    columns.push({
      key: 'actions',
      header: c.columns.actions,
      align: 'right',
      render: (r) => (
        <span className="ui-row-actions">
          {r.deleted_at === null && (
            <button type="button" className="ui-btn ui-btn--small" onClick={() => setEditing(r)}>
              {c.edit}
            </button>
          )}
          <ArchiveButton
            archived={r.deleted_at !== null}
            recordLabel={r.name}
            onArchive={() => contactArchive.archive(r.id)}
            onRestore={() => contactArchive.restore(r.id)}
            describeError={describeError}
          />
        </span>
      ),
    });
  }

  return (
    <Page
      title={data.name}
      description={data.sector ?? undefined}
      back={{ to: '/companies', label: t.back }}
      actions={
        editable && (
          <>
            {!archived && (
              <Link className="ui-btn" to={`/companies/${id}/edit`}>
                {t.edit}
              </Link>
            )}
            <ArchiveButton
              archived={archived}
              recordLabel={data.name}
              onArchive={() => companyArchive.archive(id)}
              onRestore={() => companyArchive.restore(id)}
              describeError={describeError}
            />
          </>
        )
      }
    >
      {archived && <p className="ui-message ui-message--warning">{t.archivedBanner}</p>}
      {!editable && (
        <p className="ui-message ui-message--info">{data.owner_name ? t.readOnly(data.owner_name) : t.readOnlyNoOwner}</p>
      )}

      <Section title={t.details}>
        <Card>
          <DetailList
            items={[
              { label: t.fields.sector, value: data.sector },
              { label: t.fields.owner, value: data.owner_name },
              { label: c.fields.lastContacted, value: data.last_contacted_at ? formatDate(timestampToDateKey(data.last_contacted_at)) : null },
              { label: t.columns.updated, value: formatDate(timestampToDateKey(data.updated_at)) },
              { label: t.fields.notes, value: data.notes, wide: true },
            ]}
          />
        </Card>
      </Section>

      <Section
        title={c.title}
        actions={
          <>
            <ArchivedToggle />
            {editable && !archived && (
              <button type="button" className="ui-btn ui-btn--primary" onClick={() => setEditing('new')}>
                {c.add}
              </button>
            )}
          </>
        }
      >
        <DataTable
          caption={c.caption}
          columns={columns}
          rows={contacts.data}
          rowKey={(r) => r.id}
          loading={contacts.isPending}
          error={contacts.isError ? c.loadError : null}
          onRetry={() => void contacts.refetch()}
          initialSort={{ key: 'name', dir: 'asc' }}
          isArchived={(r) => r.deleted_at !== null}
          empty={
            showArchived
              ? { title: c.emptyArchivedTitle }
              : {
                  title: c.emptyTitle,
                  body: c.emptyBody,
                  action: editable && !archived ? { label: c.add, onClick: () => setEditing('new') } : undefined,
                }
          }
        />
      </Section>

      <CompanyEngagements companyId={id} canAdd={!archived} />
      <Section title={t.activityTitle}>
        <EmptyState title={t.notYet} body={t.activityLater} />
      </Section>

      {editing && <ContactDialog companyId={id} contact={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </Page>
  );
}
