import { useMemo, useState, type ReactNode } from 'react';
import { Link, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentUser } from '../../app/auth';
import { copy } from '../../copy/en';
import { groupKeys, type GroupKey, type ProposalPayload } from '../../ai/extract';
import { formatDate, formatDateTime } from '../../lib/format';
import { requireSupabase } from '../../lib/supabase';
import {
  DataTable,
  DateField,
  EmptyState,
  ErrorMessage,
  FormField,
  Loading,
  OldNewTable,
  Page,
  ReviewGroup,
  ReviewLayout,
  Section,
  Select,
  TextArea,
  TextInput,
  type Column,
  type OldNewRow,
} from '../../ui';
import { LOG_TYPES } from '../activities/rules';
import { activityTypeLabel } from '../activities/display';
import { useApplyGroup, useProposal, useProposals, useRejectGroup, useReviewLists, type Proposal } from './api';
import {
  checkGroup,
  dealsFor,
  describeApplyError,
  firstDeal,
  initialForm,
  isContact,
  isEdited,
  stageFor,
  type ActivityForm,
  type ContactForm,
  type Deal,
  type GroupForm,
  type NextForm,
  type Role,
  type Stage,
  type StageForm,
} from './logic';

const t = copy.ai.review;
const f = t.fields;
const day = (key: string | null | undefined) => (key ? formatDate(key, { weekday: true }) : '');

export function SuggestionsPage() {
  return (
    <Routes>
      <Route index element={<SuggestionList />} />
      <Route path=":id" element={<ReviewPage />} />
    </Routes>
  );
}

function groupTitle(g: GroupKey): string {
  if (isContact(g)) return t.groups.contact(Number(g.split('_')[1]));
  return t.groups[g as 'activity' | 'next_action' | 'stage_change'];
}

function SuggestionList() {
  const navigate = useNavigate();
  const list = useProposals();
  const lists = useReviewLists();
  const names = useMemo(() => new Map((lists.data?.people ?? []).map((p) => [p.id, p.name])), [lists.data]);
  const columns: Column<Proposal>[] = [
    { key: 'when', header: t.columns.when, render: (r) => formatDateTime(r.createdAt), sortValue: (r) => r.createdAt },
    { key: 'who', header: t.columns.who, render: (r) => names.get(r.createdBy) ?? t.someone, sortValue: (r) => names.get(r.createdBy) ?? '', hideOnNarrow: true },
    {
      key: 'company',
      header: t.columns.company,
      render: (r) => r.payload?.company.match?.name ?? r.payload?.company.text ?? t.noCompany,
      sortValue: (r) => r.payload?.company.match?.name ?? r.payload?.company.text ?? '',
    },
    {
      key: 'parts',
      header: t.columns.parts,
      render: (r) => (r.payload ? groupKeys(r.payload).map(groupTitle).join(', ') || '—' : '—'),
      hideOnNarrow: true,
    },
    { key: 'status', header: t.columns.status, render: (r) => <StatusTag status={r.status} />, sortValue: (r) => r.status },
  ];
  return (
    <Page
      title={t.title}
      description={t.intro}
      actions={
        <Link className="ui-btn ui-btn--primary" to="/paste">
          {t.paste}
        </Link>
      }
    >
      <DataTable
        columns={columns}
        rows={list.data ?? []}
        rowKey={(r) => r.id}
        caption={t.title}
        loading={list.isPending}
        error={list.isError ? describeApplyError(list.error) : undefined}
        onRetry={() => void list.refetch()}
        empty={{ title: t.none }}
        onRowClick={(r) => navigate(`/suggestions/${r.id}`)}
      />
    </Page>
  );
}

function StatusTag({ status }: { status: string }) {
  const tone = status === 'pending' ? 'accent' : status === 'rejected' ? 'info' : 'success';
  return <span className={`ui-tag ui-tag--${tone}`}>{t.statuses[status] ?? status}</span>;
}

function ReviewPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const user = useCurrentUser();
  const role: Role = user.role === 'management' ? 'management' : 'team';
  const proposal = useProposal(id);
  const lists = useReviewLists();
  const reject = useRejectGroup();
  const [rejectError, setRejectError] = useState<string | null>(null);

  if (proposal.isPending || lists.isPending) return <Loading />;
  if (proposal.isError) return <ErrorMessage message={describeApplyError(proposal.error)} onRetry={() => void proposal.refetch()} />;
  if (lists.isError) return <ErrorMessage message={describeApplyError(lists.error)} onRetry={() => void lists.refetch()} />;
  const p = proposal.data;
  const back = { to: '/suggestions', label: t.back };
  if (!p) {
    return (
      <Page title={t.title} back={back}>
        <EmptyState title={t.notFound} />
      </Page>
    );
  }
  const pending = p.status === 'pending';
  const rejectRest = pending ? (
    <button
      type="button"
      className="ui-btn"
      disabled={reject.isPending}
      onClick={() => {
        setRejectError(null);
        reject.mutate({ proposal: p.id, group: null }, { onError: (err) => setRejectError(describeApplyError(err)) });
      }}
    >
      {t.rejectRest}
    </button>
  ) : undefined;

  return (
    <Page title={t.title} back={back} actions={rejectRest}>
      {(location.state as { existing?: boolean } | null)?.existing && <p className="ui-message ui-message--info">{copy.ai.paste.sameNote}</p>}
      {rejectError && <ErrorMessage message={rejectError} />}
      <ReviewLayout sourceTitle={t.sourceTitle} source={p.sourceText}>
        {p.payload ? (
          <ReviewBody proposal={p} payload={p.payload} lists={lists.data} role={role} me={user.id} />
        ) : (
          <p className="ui-message ui-message--warning">{t.unreadable}</p>
        )}
      </ReviewLayout>
    </Page>
  );
}

interface Lists {
  people: { id: string; name: string }[];
  companies: { id: string; name: string; owner_id: string | null }[];
  deals: Deal[];
  stages: Stage[];
}

function useCompanyContacts(companyId: string) {
  return useQuery({
    queryKey: ['ai', 'contacts', companyId],
    enabled: companyId !== '',
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('contacts').select('name').eq('company_id', companyId).is('deleted_at', null);
      if (error) throw error;
      return (data ?? []).map((c) => String(c.name).toLowerCase().trim());
    },
  });
}

function ReviewBody({ proposal, payload, lists, role, me }: { proposal: Proposal; payload: ProposalPayload; lists: Lists; role: Role; me: string }) {
  const [companyId, setCompanyId] = useState(payload.company.match?.id ?? '');
  const choices = dealsFor(lists.deals, companyId, role, me);
  const [dealId, setDealId] = useState(() => firstDeal(choices));
  const deal = lists.deals.find((d) => d.id === dealId) ?? null;
  const contacts = useCompanyContacts(companyId);
  const groups = groupKeys(payload);
  const names = new Map(lists.people.map((x) => [x.id, x.name]));
  const pending = groups.some((g) => !proposal.decisions[g]) && proposal.status === 'pending';
  const needsDeal = groups.some((g) => g === 'next_action' || g === 'stage_change' || g === 'activity');

  const companyNote = payload.company.text
    ? payload.company.match
      ? t.companyRead(payload.company.text)
      : t.companyNotFound(payload.company.text)
    : t.companyNone;

  return (
    <>
      <p className="ui-muted">{t.checkAll}</p>
      {payload.modelUnclear.length > 0 && <p className="ui-muted">{t.modelUnsure(payload.modelUnclear.join(', '))}</p>}
      {groups.length === 0 && <p className="ui-message ui-message--info">{t.nothing}</p>}
      {pending && (
        <Section>
          <div className="ui-form-grid">
            <FormField label={t.company} hint={companyNote}>
              <Select
                value={companyId}
                onChange={(e) => {
                  setCompanyId(e.target.value);
                  setDealId(firstDeal(dealsFor(lists.deals, e.target.value, role, me)));
                }}
                placeholder={t.pickCompany}
                options={[...lists.companies.map((c) => ({ value: c.id, label: c.name }))]}
              />
            </FormField>
            {needsDeal && (
              <FormField label={t.deal} hint={companyId && choices.length === 0 ? t.noDeals : role === 'team' ? t.teamDealHint : undefined}>
                <Select
                  value={dealId}
                  onChange={(e) => setDealId(e.target.value)}
                  placeholder={t.pickDeal}
                  options={choices.map((d) => ({
                    value: d.id,
                    label: `${d.company_name}${d.name ? ` · ${d.name}` : ''} (${d.track.toUpperCase()}, ${d.stage_name})`,
                  }))}
                />
              </FormField>
            )}
          </div>
        </Section>
      )}
      {groups.map((g) => (
        <GroupCard
          // A new deal gives a fresh form (its stage and next action differ).
          key={`${g}:${dealId}`}
          proposal={proposal}
          payload={payload}
          group={g}
          deal={deal}
          companyId={companyId}
          stages={lists.stages}
          role={role}
          names={names}
          duplicateContact={isContact(g) && (contacts.data ?? []).includes(String((payload.groups[g] as { name?: string })?.name ?? '').toLowerCase().trim())}
          // Contacts follow the company's rule: its owner or management (Prompt 5).
          cannotAdd={isContact(g) && companyId !== '' && role === 'team' && lists.companies.find((c) => c.id === companyId)?.owner_id !== me}
        />
      ))}
    </>
  );
}

function GroupCard({
  proposal,
  payload,
  group,
  deal,
  companyId,
  stages,
  role,
  names,
  duplicateContact,
  cannotAdd,
}: {
  proposal: Proposal;
  payload: ProposalPayload;
  group: GroupKey;
  deal: Deal | null;
  companyId: string;
  stages: Stage[];
  role: Role;
  names: Map<string, string>;
  duplicateContact: boolean;
  cannotAdd: boolean;
}) {
  const initial = useMemo(() => initialForm(payload, group, deal, stages), [payload, group, deal, stages]);
  const [form, setForm] = useState<GroupForm>(initial);
  const [editing, setEditing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const apply = useApplyGroup();
  const reject = useRejectGroup();
  const busy = apply.isPending || reject.isPending;
  const decided = proposal.decisions[group];
  const unclear = (field: string) => (payload.unclear.includes(`${group}.${field}`) ? t.unclear : null);

  function accept(useForm: GroupForm) {
    if (busy) return;
    setMessage(null);
    const checked = checkGroup(group, useForm, { role, deal: group === 'activity' && (useForm as ActivityForm).type === 'investor' ? null : deal, companyId, stages });
    if (!checked.ok) {
      setErrors(checked.errors);
      setEditing(true);
      setMessage(t.needsInput);
      return;
    }
    setErrors({});
    const investor = group === 'activity' && (useForm as ActivityForm).type === 'investor';
    apply.mutate(
      {
        proposal: proposal.id,
        group,
        vals: checked.vals,
        edited: isEdited(useForm, initial),
        engagement: isContact(group) || investor ? null : (deal?.id ?? null),
        company: companyId || null,
      },
      { onError: (err) => setMessage(describeApplyError(err)) },
    );
  }

  let state: 'pending' | 'accepted' | 'rejected' = 'pending';
  let status: ReactNode = null;
  if (decided) {
    state = decided.outcome === 'rejected' ? 'rejected' : 'accepted';
    const who = names.get(decided.by) ?? t.someone;
    status = <span className={`ui-tag ui-tag--${state === 'rejected' ? 'info' : 'success'}`}>{t.decided[decided.outcome](who, formatDateTime(decided.at))}</span>;
  }
  const open = !decided && proposal.status === 'pending';

  const actions = open ? (
    editing ? (
      <>
        <button type="button" className="ui-btn ui-btn--primary" disabled={busy} aria-busy={apply.isPending} onClick={() => accept(form)}>
          {apply.isPending ? t.saving : t.saveEdit}
        </button>
        <button
          type="button"
          className="ui-btn"
          disabled={busy}
          onClick={() => {
            setEditing(false);
            setForm(initial);
            setErrors({});
            setMessage(null);
          }}
        >
          {t.cancelEdit}
        </button>
      </>
    ) : (
      <>
        <button type="button" className="ui-btn ui-btn--primary" disabled={busy || cannotAdd} aria-busy={apply.isPending} onClick={() => accept(initial)}>
          {apply.isPending ? t.saving : t.accept}
        </button>
        <button type="button" className="ui-btn" disabled={busy || cannotAdd} onClick={() => setEditing(true)}>
          {t.edit}
        </button>
        <button
          type="button"
          className="ui-btn ui-btn--ghost"
          disabled={busy}
          onClick={() => {
            setMessage(null);
            reject.mutate({ proposal: proposal.id, group }, { onError: (err) => setMessage(describeApplyError(err)) });
          }}
        >
          {t.reject}
        </button>
      </>
    )
  ) : undefined;

  return (
    <ReviewGroup title={groupTitle(group)} state={state} status={status} actions={actions}>
      {editing && open ? (
        <GroupFields group={group} form={form} setForm={setForm} errors={errors} deal={deal} stages={stages} role={role} />
      ) : (
        <OldNewTable
          fieldLabel={t.field}
          newLabel={t.suggested}
          // Once decided, "Now" would show the saved value, not the one before: leave it out.
          oldLabel={open && (group === 'next_action' || group === 'stage_change') ? t.now : undefined}
          rows={rowsFor(group, payload, initial, deal, stages, unclear)}
        />
      )}
      {duplicateContact && open && <p className="ui-message ui-message--warning">{t.alreadyContact}</p>}
      {cannotAdd && open && <p className="ui-message ui-message--info">{t.cannotAddContact}</p>}
      {errors.deal && <p className="ui-message ui-message--error">{errors.deal}</p>}
      {errors.company && <p className="ui-message ui-message--error">{errors.company}</p>}
      {message && (
        <p className={`ui-message ${message === t.needsInput ? 'ui-message--warning' : 'ui-message--error'}`} role="alert">
          {message}
        </p>
      )}
    </ReviewGroup>
  );
}

function rowsFor(
  group: GroupKey,
  payload: ProposalPayload,
  form: GroupForm,
  deal: Deal | null,
  stages: Stage[],
  unclear: (field: string) => string | null,
): OldNewRow[] {
  if (group === 'activity') {
    const a = payload.groups.activity!;
    const v = form as ActivityForm;
    const dateNote = a.date ? (a.date_text ? t.dateWords(a.date_text) : null) : a.date_text ? t.dateNotRead(a.date_text) : t.noDate;
    return [
      { label: f.type, value: v.type ? activityTypeLabel(v.type) : '', unclear: unclear('type') },
      {
        label: f.date,
        value: v.date ? `${day(v.date)}${dateNote ? ` · ${dateNote}` : ''}` : (dateNote ?? ''),
        unclear: unclear('date') ?? (v.date ? null : t.unclear),
      },
      { label: f.title, value: v.title },
      { label: f.note, value: v.note },
    ];
  }
  if (group === 'next_action') {
    const n = payload.groups.next_action!;
    const v = form as NextForm;
    return [
      { label: f.text, old: deal?.next_action ?? '', value: v.text },
      {
        label: f.nextDate,
        old: day(deal?.next_action_date),
        value: v.date ? `${day(v.date)}${n.date_text ? ` · ${t.dateWords(n.date_text)}` : ''}` : n.date_text ? t.dateNotRead(n.date_text) : '',
        unclear: unclear('date'),
      },
    ];
  }
  if (group === 'stage_change') {
    const s = payload.groups.stage_change!;
    const v = form as StageForm;
    const chosen = stages.find((x) => x.id === v.stageId) ?? stageFor(s.to, deal?.track ?? null, stages);
    return [
      { label: f.stage, old: deal?.stage_name ?? '', value: chosen ? chosen.name : s.to, unclear: chosen ? null : deal ? t.stageNotFound(s.to) : t.errors.dealNeeded },
      { label: f.reason, value: v.reason },
    ];
  }
  const c = form as ContactForm;
  return [
    { label: f.name, value: c.name },
    { label: f.role, value: c.role },
    { label: f.email, value: c.email, unclear: unclear('email') },
    { label: f.phone, value: c.phone, unclear: unclear('phone') },
  ];
}

function GroupFields({
  group,
  form,
  setForm,
  errors,
  deal,
  stages,
  role,
}: {
  group: GroupKey;
  form: GroupForm;
  setForm: (f: GroupForm) => void;
  errors: Record<string, string>;
  deal: Deal | null;
  stages: Stage[];
  role: Role;
}) {
  const set = (patch: Partial<GroupForm>) => setForm({ ...form, ...patch } as GroupForm);
  if (group === 'activity') {
    const v = form as ActivityForm;
    const kinds = LOG_TYPES.filter((k) => role === 'management' || k !== 'investor');
    return (
      <>
        <div className="ui-form-grid">
          <FormField label={f.type} required error={errors.type}>
            <Select value={v.type} onChange={(e) => set({ type: e.target.value })} placeholder="" options={kinds.map((k) => ({ value: k, label: activityTypeLabel(k) }))} />
          </FormField>
          <FormField label={f.date} required error={errors.date}>
            <DateField value={v.date} onChange={(d) => set({ date: d })} />
          </FormField>
        </div>
        <FormField label={f.title} required error={errors.title}>
          <TextInput value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={200} />
        </FormField>
        <FormField label={f.note} error={errors.note}>
          <TextArea value={v.note} onChange={(e) => set({ note: e.target.value })} maxLength={5000} />
        </FormField>
      </>
    );
  }
  if (group === 'next_action') {
    const v = form as NextForm;
    return (
      <div className="ui-form-grid">
        <FormField label={f.text} required error={errors.text}>
          <TextInput value={v.text} onChange={(e) => set({ text: e.target.value })} maxLength={300} />
        </FormField>
        <FormField label={f.nextDate} error={errors.date}>
          <DateField value={v.date} onChange={(d) => set({ date: d })} />
        </FormField>
      </div>
    );
  }
  if (group === 'stage_change') {
    const v = form as StageForm;
    const options = stages.filter((s) => s.track === deal?.track).map((s) => ({ value: s.id, label: s.name }));
    return (
      <div className="ui-form-grid">
        <FormField label={f.stage} required error={errors.stageId}>
          <Select value={v.stageId} onChange={(e) => set({ stageId: e.target.value })} placeholder="" options={options} />
        </FormField>
        <FormField label={f.reason} error={errors.reason}>
          <TextInput value={v.reason} onChange={(e) => set({ reason: e.target.value })} maxLength={200} />
        </FormField>
      </div>
    );
  }
  const v = form as ContactForm;
  return (
    <>
      <div className="ui-form-grid">
        <FormField label={f.name} required error={errors.name}>
          <TextInput value={v.name} onChange={(e) => set({ name: e.target.value })} maxLength={200} />
        </FormField>
        <FormField label={f.role} error={errors.role}>
          <TextInput value={v.role} onChange={(e) => set({ role: e.target.value })} maxLength={200} />
        </FormField>
      </div>
      <div className="ui-form-grid">
        <FormField label={f.email} error={errors.email}>
          <TextInput type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} maxLength={200} />
        </FormField>
        <FormField label={f.phone} error={errors.phone}>
          <TextInput value={v.phone} onChange={(e) => set({ phone: e.target.value })} maxLength={25} />
        </FormField>
      </div>
    </>
  );
}
