import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { describeError } from '../../lib/records';
import { useDebounced } from '../../lib/useDebounced';
import { Card, ErrorMessage, FormField, Loading, Page, Select, TextArea, TextInput, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { useCompanies, useCompany, usePeople, useSaveCompany, useSimilarCompanies } from './api';
import { canEditCompany } from './access';
import { companyInput, fieldErrors, sectorsOf } from './rules';

const t = copy.companies;

/** Add a company (no id) or edit one (with id). */
export function CompanyFormPage() {
  const { id = null } = useParams();
  const company = useCompany(id ?? '');

  if (!id) return <CompanyForm id={null} initial={null} />;
  if (company.isPending) return <Loading />;
  if (company.isError) return <ErrorMessage message={t.loadError} onRetry={() => void company.refetch()} />;
  if (!company.data) return <Page title={t.notFoundTitle} description={t.notFoundBody} back={{ to: '/companies', label: t.back }} />;
  return <CompanyForm id={id} initial={company.data} />;
}

interface Initial {
  name: string;
  sector: string | null;
  notes: string | null;
  owner_id: string | null;
  owner_name: string | null;
}

function CompanyForm({ id, initial }: { id: string | null; initial: Initial | null }) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const toast = useToast();
  const people = usePeople();
  const all = useCompanies(false);
  const save = useSaveCompany();
  const isManagement = user.role === 'management';

  const [name, setName] = useState(initial?.name ?? '');
  const [sector, setSector] = useState(initial?.sector ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [ownerId, setOwnerId] = useState<string>(initial ? (initial.owner_id ?? '') : user.id);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const typed = useDebounced(name, 300);
  const similar = useSimilarCompanies(typed, id);
  const matches = similar.data ?? [];
  const exact = matches.find((m) => m.exact);

  // Clear a name error as soon as the name changes.
  useEffect(() => setErrors((e) => ({ ...e, name: '' })), [name]);

  const sectors = useMemo(() => sectorsOf(all.data ?? []), [all.data]);
  const ownerOptions = (people.data ?? []).map((p) => ({ value: p.id, label: p.id === user.id ? `${p.name} (you)` : p.name }));

  if (initial && !canEditCompany(user, initial)) {
    return (
      <Page title={t.editTitle(initial.name)} back={{ to: `/companies/${id}`, label: initial.name }}>
        <p className="ui-message ui-message--info">{initial.owner_name ? t.readOnly(initial.owner_name) : t.readOnlyNoOwner}</p>
      </Page>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = companyInput.safeParse({ name, sector, notes, owner_id: ownerId || null });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    if (exact) {
      setErrors({ name: t.exactBlock });
      return;
    }
    try {
      const savedId = await save.mutateAsync({ id, input: parsed.data });
      toast.show(t.saved(parsed.data.name));
      navigate(`/companies/${savedId}`);
    } catch (err) {
      setFormError(describeError(err));
    }
  }

  const title = initial ? t.editTitle(initial.name) : t.newTitle;
  const back = id ? { to: `/companies/${id}`, label: initial?.name ?? t.back } : { to: '/companies', label: t.back };

  return (
    <Page title={title} back={back}>
      <Card>
        <form onSubmit={onSubmit} noValidate>
          <div className="ui-form-grid">
            <FormField label={t.fields.name} required error={errors.name || (exact ? t.exactBlock : null)}>
              <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={200} />
            </FormField>
            <FormField label={t.fields.sector} hint={t.fields.sectorHint} error={errors.sector}>
              <TextInput value={sector} onChange={(e) => setSector(e.target.value)} list="company-sectors" maxLength={100} />
            </FormField>
            <FormField label={t.fields.owner} hint={isManagement ? undefined : t.fields.ownerHint} error={errors.owner_id}>
              <Select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                options={ownerOptions}
                placeholder={t.fields.noOwner}
                disabled={!isManagement}
              />
            </FormField>
          </div>
          <datalist id="company-sectors">
            {sectors.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>

          {matches.length > 0 && !exact && (
            <div className="ui-message ui-message--warning" role="status">
              <div>
                {t.similarTitle}
                <ul className="ui-matches">
                  {matches.map((m) => (
                    <li key={m.id}>
                      <Link className="ui-link" to={`/companies/${m.id}`}>
                        {m.name}
                      </Link>
                      {m.archived && ` (${t.archivedMatch})`}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          {exact && (
            <p className="ui-message ui-message--warning" role="status">
              <Link className="ui-link" to={`/companies/${exact.id}`}>
                {exact.name}
              </Link>
              {exact.archived ? ` (${t.archivedMatch})` : ''}
            </p>
          )}

          <div className="ui-form-stack">
            <FormField label={t.fields.notes} error={errors.notes}>
              <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} maxLength={5000} />
            </FormField>
          </div>

          {formError && <ErrorMessage message={formError} />}
          <div className="ui-form-actions">
            <button type="submit" className="ui-btn ui-btn--primary" disabled={save.isPending}>
              {save.isPending ? t.saving : t.save}
            </button>
            <Link className="ui-btn" to={back.to}>
              {copy.ui.cancel}
            </Link>
          </div>
        </form>
      </Card>
    </Page>
  );
}
