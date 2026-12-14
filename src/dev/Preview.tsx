/**
 * Design preview: every shared building block filled with made-up sample data.
 * For reviewing the look only. Not part of the app and not shipped
 * (built from preview.html, not index.html).
 */
import { useMemo, useState } from 'react';
import {
  AppShell,
  BoardCard,
  Card,
  ConfirmDialog,
  DataTable,
  DateField,
  EmptyState,
  ErrorMessage,
  FilterBar,
  FormField,
  MoneyField,
  Page,
  PeoplePicker,
  Section,
  SegmentedControl,
  Select,
  SwimLaneBoard,
  TextArea,
  TextInput,
  useFilters,
  useToast,
  type BoardColumn,
  type Column,
  type FilterDef,
  type MoneyValue,
} from '../ui';
import { formatDate, formatINRCompact } from '../lib/format';

interface SampleDeal {
  id: string;
  company: string;
  service: string;
  stage: string;
  owner: string;
  type: string;
  value: number;
  nextStep: string;
  due: string;
}

const people = [
  { id: 'asha', name: 'Asha (sample)' },
  { id: 'ravi', name: 'Ravi (sample)' },
  { id: 'meera', name: 'Meera (sample)' },
  { id: 'kabir', name: 'Kabir (sample)' },
];
const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? id;

const deals: SampleDeal[] = [
  { id: '1', company: 'Sample Solar Co', service: 'ESG due diligence', stage: 'prospect', owner: 'asha', type: 'corporate', value: 450000, nextStep: 'Intro call', due: '2026-12-18' },
  { id: '2', company: 'Demo Water Ltd', service: 'Impact report', stage: 'discussion', owner: 'asha', type: 'fund', value: 1200000, nextStep: 'Send scope', due: '2026-12-16' },
  { id: '3', company: 'Test Agritech', service: 'Policy set-up', stage: 'proposal', owner: 'ravi', type: 'corporate', value: 800000, nextStep: 'Price follow-up', due: '2026-12-22' },
  { id: '4', company: 'Example Health', service: 'ESG ratings', stage: 'active', owner: 'ravi', type: 'fund', value: 2500000, nextStep: 'Monthly review', due: '2027-01-05' },
  { id: '5', company: 'Mock Mobility', service: 'Board training', stage: 'prospect', owner: 'meera', type: 'corporate', value: 300000, nextStep: 'Find contact', due: '2026-12-20' },
  { id: '6', company: 'Placeholder Foods', service: 'Gap analysis', stage: 'proposal', owner: 'meera', type: 'fund', value: 950000, nextStep: 'Proposal sent', due: '2026-12-15' },
  { id: '7', company: 'Dummy Textiles', service: 'BRSR report', stage: 'completed', owner: 'kabir', type: 'corporate', value: 600000, nextStep: '—', due: '2026-11-30' },
  { id: '8', company: 'Trial Energy', service: 'ESG due diligence', stage: 'active', owner: 'kabir', type: 'fund', value: 1750000, nextStep: 'Site visit', due: '2026-12-19' },
  { id: '9', company: 'Specimen Fintech', service: 'Impact report', stage: 'discussion', owner: 'kabir', type: 'corporate', value: 500000, nextStep: 'Second meeting', due: '2026-12-17' },
];

const stages: BoardColumn[] = [
  { id: 'prospect', title: 'Prospect', tone: 'neutral' },
  { id: 'discussion', title: 'Discussion', tone: 'info' },
  { id: 'proposal', title: 'Proposal', tone: 'accent' },
  { id: 'active', title: 'Active', tone: 'primary' },
  { id: 'completed', title: 'Completed', tone: 'success', muted: true },
];

const total = (items: SampleDeal[]) => (items.length ? formatINRCompact(items.reduce((s, d) => s + d.value, 0)) : null);

const filterDefs: FilterDef[] = [
  { type: 'search', key: 'q', label: 'Search', placeholder: 'Company or service' },
  { type: 'select', key: 'stage', label: 'Stage', options: stages.map((s) => ({ value: s.id, label: s.title })) },
  { type: 'select', key: 'owner', label: 'Owner', options: people.map((p) => ({ value: p.id, label: p.name })) },
  { type: 'date-range', key: 'due', label: 'Next step due' },
];

export function Preview() {
  const toast = useToast();
  const [lanesBy, setLanesBy] = useState<'owner' | 'type'>('owner');
  const [dialog, setDialog] = useState(false);
  const [date, setDate] = useState('2026-12-18');
  const [money, setMoney] = useState<MoneyValue>({ amount: '30000', currency: 'USD' });
  const [team, setTeam] = useState<string[]>(['asha']);
  const filters = useFilters(filterDefs);

  const rows = useMemo(() => {
    const v = filters.values;
    return deals.filter(
      (d) =>
        (!v.q || `${d.company} ${d.service}`.toLowerCase().includes(v.q.toLowerCase())) &&
        (!v.stage || d.stage === v.stage) &&
        (!v.owner || d.owner === v.owner) &&
        (!v.due_from || d.due >= v.due_from) &&
        (!v.due_to || d.due <= v.due_to),
    );
  }, [filters.values]);

  const columns: Column<SampleDeal>[] = [
    { key: 'company', header: 'Company', sortValue: (d) => d.company },
    { key: 'service', header: 'Service', sortValue: (d) => d.service, hideOnNarrow: true },
    { key: 'stage', header: 'Stage', sortValue: (d) => d.stage, render: (d) => stages.find((s) => s.id === d.stage)?.title },
    { key: 'owner', header: 'Owner', sortValue: (d) => nameOf(d.owner), render: (d) => nameOf(d.owner) },
    { key: 'value', header: 'Value', align: 'right', sortValue: (d) => d.value, render: (d) => formatINRCompact(d.value) },
    { key: 'due', header: 'Next step due', sortValue: (d) => d.due, render: (d) => formatDate(d.due) },
  ];

  const lanes =
    lanesBy === 'owner'
      ? people.map((p) => ({ id: p.id, title: p.name }))
      : [
          { id: 'corporate', title: 'Corporates' },
          { id: 'fund', title: 'Funds' },
        ];

  return (
    <AppShell
      groups={[
        { label: 'My work', audience: 'Only you', items: [{ to: '/', label: 'Design preview' }] },
        { label: 'Workspace', audience: 'All team', items: [{ to: '/cb', label: 'CB and advisory BD' }, { to: '/companies', label: 'Companies' }] },
        { label: 'Management', audience: 'Management only', items: [{ to: '/investors', label: 'Investor conversations' }] },
      ]}
      user={{ name: 'Sample Manager', roleLabel: 'Management' }}
      onSignOut={() => toast.show('Sign-out is off in the preview.', 'info')}
    >
      <Page
        title="Design preview"
        description="Every shared building block, filled with made-up sample data. Nothing here is real."
        actions={
          <button type="button" className="ui-btn ui-btn--primary" onClick={() => toast.show('Saved (sample).')}>
            Add engagement
          </button>
        }
      >
        <Section
          title="Swim-lane board: stage columns × lanes"
          actions={
            <SegmentedControl
              label="Lanes by"
              value={lanesBy}
              onChange={setLanesBy}
              options={[
                { value: 'owner', label: 'Owner' },
                { value: 'type', label: 'Type' },
              ]}
            />
          }
        >
          <SwimLaneBoard
            label="Sample pipeline"
            columns={stages}
            lanes={lanes}
            items={deals}
            itemKey={(d) => d.id}
            columnOf={(d) => d.stage}
            laneOf={(d) => (lanesBy === 'owner' ? d.owner : d.type)}
            summarise={total}
            onCardClick={(d) => toast.show(`Would open ${d.company}.`, 'info')}
            renderCard={(d) => (
              <BoardCard
                title={d.company}
                subtitle={d.service}
                meta={formatINRCompact(d.value)}
                tags={
                  d.due < '2026-12-17' && d.stage !== 'completed' ? (
                    <span className="ui-tag ui-tag--warning">Due {formatDate(d.due)}</span>
                  ) : (
                    <span className="ui-tag">{d.nextStep}</span>
                  )
                }
              />
            )}
          />
        </Section>

        <Section title="Table with filters (filters live in the page address)">
          <FilterBar defs={filterDefs} filters={filters} />
          <DataTable
            caption="Sample engagements"
            columns={columns}
            rows={rows}
            rowKey={(d) => d.id}
            initialSort={{ key: 'due', dir: 'asc' }}
            isArchived={(d) => d.stage === 'completed'}
            onRowClick={(d) => toast.show(`Would open ${d.company}.`, 'info')}
            empty={{ title: 'No engagements match these filters', body: 'Clear a filter to see more.' }}
          />
        </Section>

        <Section title="Form fields">
          <Card>
            <div className="ui-form-grid">
              <FormField label="Company" required>
                <TextInput defaultValue="Sample Solar Co" />
              </FormField>
              <FormField label="Stage">
                <Select options={stages.map((s) => ({ value: s.id, label: s.title }))} defaultValue="proposal" />
              </FormField>
              <FormField label="Next step due" hint="Shown the Indian way, with the weekday.">
                <DateField value={date} onChange={setDate} />
              </FormField>
              <FormField label="Fee" hint="Sample rate: 1 USD = ₹84.">
                <MoneyField value={money} onChange={setMoney} usdInr={84} />
              </FormField>
              <FormField label="Notes" error="Notes must be under 2,000 characters (sample error).">
                <TextArea rows={3} defaultValue="Sample note." />
              </FormField>
              <PeoplePicker legend="Team" people={people} value={team} onChange={setTeam} />
            </div>
          </Card>
        </Section>

        <Section title="Messages, tags and dialogs">
          <Card>
            <p>
              <span className="ui-tag">Neutral</span> <span className="ui-tag ui-tag--primary">Active</span>{' '}
              <span className="ui-tag ui-tag--accent">Proposal</span> <span className="ui-tag ui-tag--info">Discussion</span>{' '}
              <span className="ui-tag ui-tag--success">Completed</span> <span className="ui-tag ui-tag--warning">Overdue</span>{' '}
              <span className="ui-tag ui-tag--danger">Blocked</span>
            </p>
            <p className="ui-message ui-message--info">Investor conversations is for management only. (Sample notice.)</p>
            <ErrorMessage message="Could not load engagements. Check the internet connection." onRetry={() => toast.show('Retried (sample).', 'info')} />
            <p>
              <button type="button" className="ui-btn ui-btn--danger" onClick={() => setDialog(true)}>
                Archive a sample record
              </button>{' '}
              <button type="button" className="ui-btn" onClick={() => toast.show('Something went wrong (sample).', 'error')}>
                Show an error notice
              </button>
            </p>
          </Card>
          <EmptyState title="No companies yet" body="Add one, or import the sheet once real data is ready." action={{ label: 'Add company', onClick: () => toast.show('Would open the form.', 'info') }} />
        </Section>

        <ConfirmDialog
          open={dialog}
          title="Archive Sample Solar Co?"
          body="It will be hidden from lists. You can restore it from Show archived."
          confirmLabel="Archive"
          tone="danger"
          onConfirm={() => {
            setDialog(false);
            toast.show('Sample Solar Co archived.');
          }}
          onCancel={() => setDialog(false)}
        />
      </Page>
    </AppShell>
  );
}
