import { Link, useNavigate } from 'react-router-dom';
import { DataTable, Section, type Column } from '../../ui';
import { copy } from '../../copy/en';
import { useCompanyEngagements, type EngagementRow } from './api';
import { FreshnessTag, valueText } from './display';

const t = copy.engagements;

/** Engagements section on a company page: both pipelines, with quick add links. */
export function CompanyEngagements({ companyId, canAdd }: { companyId: string; canAdd: boolean }) {
  const navigate = useNavigate();
  const engagements = useCompanyEngagements(companyId);

  const columns: Column<EngagementRow>[] = [
    {
      key: 'name',
      header: t.columns.company,
      sortValue: (r) => r.name,
      render: (r) => (
        <Link className="ui-link" to={`/${r.track}/${r.id}`} onClick={(e) => e.stopPropagation()}>
          {r.name ?? r.next_action}
        </Link>
      ),
    },
    { key: 'track', header: t.trackColumn, sortValue: (r) => r.track, render: (r) => t.tracks[r.track].title },
    { key: 'stage', header: t.columns.stage, sortValue: (r) => r.stage_position, render: (r) => r.stage_name },
    { key: 'owner', header: t.columns.owner, sortValue: (r) => r.owner_name, render: (r) => r.owner_name, hideOnNarrow: true },
    { key: 'value', header: t.columns.value, align: 'right', sortValue: (r) => r.amount_inr, render: (r) => valueText(r.amount, r.currency) },
    { key: 'freshness', header: t.columns.freshness, sortValue: (r) => r.days_since_touch, render: (r) => <FreshnessTag row={r} /> },
  ];

  return (
    <Section
      title={t.companySection}
      actions={
        canAdd && (
          <>
            <Link className="ui-btn" to={`/cb/new?company=${companyId}`}>
              {t.addCb}
            </Link>
            <Link className="ui-btn" to={`/sem/new?company=${companyId}`}>
              {t.addSem}
            </Link>
          </>
        )
      }
    >
      <DataTable
        caption={t.companyCaption}
        columns={columns}
        rows={engagements.data}
        rowKey={(r) => r.id}
        loading={engagements.isPending}
        error={engagements.isError ? t.loadError : null}
        onRetry={() => void engagements.refetch()}
        onRowClick={(r) => navigate(`/${r.track}/${r.id}`)}
        empty={{ title: t.companyEmpty }}
      />
    </Section>
  );
}
