import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { describeError } from '../../lib/records';
import {
  Card,
  DateField,
  ErrorMessage,
  FormField,
  Loading,
  MoneyField,
  Page,
  Select,
  TextArea,
  TextInput,
  useToast,
  type MoneyValue,
} from '../../ui';
import { useCurrentRate } from '../rates/api';
import { rateText } from '../rates/RateNote';
import { copy } from '../../copy/en';
import { usePeople } from '../companies/api';
import { fieldErrors } from '../companies/rules';
import {
  engagementErrorMessage,
  useCompanyOptions,
  useEngagement,
  useSaveEngagement,
  useStages,
  type EngagementRow,
} from './api';
import { canEditEngagement } from './access';
import { CB_TYPES, INSTRUMENTS, PAYMENT_STATUSES, engagementInput, type Link as LinkValue, type Track } from './rules';

const t = copy.engagements;
const f = t.fields;

/** Add (no id) or edit (with id) an engagement on one track. */
export function EngagementFormPage({ track }: { track: Track }) {
  const { id = '' } = useParams();
  const engagement = useEngagement(id);
  if (!id) return <EngagementForm track={track} initial={null} />;
  if (engagement.isPending) return <Loading />;
  if (engagement.isError) return <ErrorMessage message={t.loadError} onRetry={() => void engagement.refetch()} />;
  if (!engagement.data || engagement.data.track !== track) {
    return <Page title={t.notFoundTitle} description={t.notFoundBody} back={{ to: `/${track}`, label: t.tracks[track].title }} />;
  }
  return <EngagementForm track={track} initial={engagement.data} />;
}

function money(amount: number | null, currency: 'INR' | 'USD' | null, fallback: 'INR' | 'USD'): MoneyValue {
  return { amount: amount === null ? '' : String(amount), currency: currency ?? fallback };
}

function EngagementForm({ track, initial }: { track: Track; initial: EngagementRow | null }) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const companies = useCompanyOptions();
  const stages = useStages(track);
  const people = usePeople();
  const usdInr = useCurrentRate();
  const save = useSaveEngagement();
  const isManagement = user.role === 'management';

  const [companyId, setCompanyId] = useState(initial?.company_id ?? params.get('company') ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState(initial?.type ?? '');
  const [stageId, setStageId] = useState(initial?.stage_id ?? '');
  const [ownerId, setOwnerId] = useState(initial?.owner_id ?? user.id);
  const [amount, setAmount] = useState<MoneyValue>(money(initial?.amount ?? null, initial?.currency ?? null, 'INR'));
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [nextAction, setNextAction] = useState(initial?.next_action ?? '');
  const [nextDate, setNextDate] = useState(initial?.next_action_date ?? '');
  const [deliveryDate, setDeliveryDate] = useState(initial?.delivery_date ?? '');
  const [payment, setPayment] = useState(initial?.payment_status ?? '');
  const [country, setCountry] = useState(initial?.country ?? '');
  const [instrument, setInstrument] = useState(initial?.instrument ?? '');
  const [size, setSize] = useState<MoneyValue>(money(initial?.size ?? null, initial?.size_currency ?? null, 'USD'));
  const [exchange, setExchange] = useState(initial?.exchange ?? '');
  const [links, setLinks] = useState<LinkValue[]>(initial?.links ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  if (initial && !canEditEngagement(user, initial)) {
    return (
      <Page title={t.editTitle(initial.company_name)} back={{ to: `/${track}/${initial.id}`, label: initial.company_name }}>
        <p className="ui-message ui-message--info">{t.detail.readOnly(initial.owner_name)}</p>
      </Page>
    );
  }

  // New engagements start at the first stage.
  const firstStage = stages.data?.[0]?.id ?? '';
  const effectiveStage = stageId || (initial ? '' : firstStage);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = engagementInput.safeParse({
      track,
      company_id: companyId,
      name,
      type,
      stage_id: initial?.stage_id ?? effectiveStage,
      owner_id: ownerId,
      amount: amount.amount,
      currency: amount.currency,
      summary,
      next_action: nextAction,
      next_action_date: nextDate,
      delivery_date: deliveryDate,
      payment_status: payment,
      country,
      instrument,
      size: size.amount,
      size_currency: size.currency,
      exchange,
      links,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      const savedId = await save.mutateAsync({ id: initial?.id ?? null, input: parsed.data });
      const companyName = companies.data?.find((c) => c.id === parsed.data.company_id)?.name ?? '';
      toast.show(t.saved(companyName));
      navigate(`/${track}/${savedId}`);
    } catch (err) {
      setFormError(engagementErrorMessage(err, describeError));
    }
  }

  const back = initial ? { to: `/${track}/${initial.id}`, label: initial.company_name } : { to: `/${track}`, label: t.tracks[track].title };
  const rate = usdInr.data?.rate ?? null;
  const rateNote = usdInr.data && usdInr.data.rate !== null ? rateText(usdInr.data) : undefined;

  return (
    <Page title={initial ? t.editTitle(initial.company_name) : t.newTitle} description={initial ? undefined : t.tracks[track].title} back={back}>
      <Card>
        <form onSubmit={onSubmit} noValidate>
          <div className="ui-form-grid">
            <FormField label={f.company} required hint={initial ? undefined : f.companyHint} error={errors.company_id}>
              <Select
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
                options={(companies.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
                placeholder={f.companyPlaceholder}
              />
            </FormField>
            <FormField label={f.name} hint={f.nameHint} error={errors.name}>
              <TextInput value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            </FormField>
            {track === 'cb' ? (
              <FormField label={f.type} error={errors.type}>
                <Select value={type} onChange={(e) => setType(e.target.value)} options={CB_TYPES.map((v) => ({ value: v, label: t.types[v] }))} placeholder={f.notSet} />
              </FormField>
            ) : (
              <FormField label={f.instrument} error={errors.instrument}>
                <Select
                  value={instrument}
                  onChange={(e) => setInstrument(e.target.value)}
                  options={INSTRUMENTS.map((v) => ({ value: v, label: t.instruments[v] }))}
                  placeholder={f.notSet}
                />
              </FormField>
            )}
            {!initial && (
              <FormField label={f.stage} required error={errors.stage_id}>
                <Select
                  value={effectiveStage}
                  onChange={(e) => setStageId(e.target.value)}
                  options={(stages.data ?? []).map((s) => ({ value: s.id, label: s.name }))}
                />
              </FormField>
            )}
            <FormField label={f.owner} required hint={isManagement ? undefined : f.ownerHint} error={errors.owner_id}>
              <Select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                options={(people.data ?? []).map((p) => ({ value: p.id, label: p.id === user.id ? `${p.name} (you)` : p.name }))}
                disabled={!isManagement}
              />
            </FormField>
            <FormField label={f.amount} hint={f.amountHint} error={errors.amount}>
              <MoneyField value={amount} onChange={setAmount} usdInr={rate} rateNote={rateNote} />
            </FormField>
            {track === 'sem' && (
              <>
                <FormField label={f.country} error={errors.country}>
                  <TextInput value={country} onChange={(e) => setCountry(e.target.value)} maxLength={80} />
                </FormField>
                <FormField label={f.size} error={errors.size}>
                  <MoneyField value={size} onChange={setSize} usdInr={rate} rateNote={rateNote} />
                </FormField>
                <FormField label={f.exchange} error={errors.exchange}>
                  <TextInput value={exchange} onChange={(e) => setExchange(e.target.value)} maxLength={120} placeholder="SEM, Mauritius" />
                </FormField>
              </>
            )}
            {track === 'cb' && (
              <>
                <FormField label={f.deliveryDate} error={errors.delivery_date}>
                  <DateField value={deliveryDate} onChange={setDeliveryDate} />
                </FormField>
                <FormField label={f.payment} error={errors.payment_status}>
                  <Select
                    value={payment}
                    onChange={(e) => setPayment(e.target.value)}
                    options={PAYMENT_STATUSES.map((v) => ({ value: v, label: t.payment[v] }))}
                    placeholder={f.notSet}
                  />
                </FormField>
              </>
            )}
          </div>

          <div className="ui-form-grid ui-form-stack">
            <FormField label={f.nextAction} required error={errors.next_action}>
              <TextInput value={nextAction} onChange={(e) => setNextAction(e.target.value)} maxLength={300} />
            </FormField>
            <FormField label={f.nextActionDate} error={errors.next_action_date}>
              <DateField value={nextDate} onChange={setNextDate} />
            </FormField>
          </div>

          <div className="ui-form-stack">
            <FormField label={f.summary} error={errors.summary}>
              <TextArea value={summary} onChange={(e) => setSummary(e.target.value)} rows={3} maxLength={2000} />
            </FormField>
          </div>

          <fieldset className="ui-fieldset ui-form-stack">
            <legend className="ui-field__label">{f.links}</legend>
            {links.map((l, i) => (
              <div className="ui-link-row" key={i}>
                <TextInput aria-label={`${f.linkLabel} ${i + 1}`} placeholder={f.linkLabel} value={l.label} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <TextInput aria-label={`${f.linkUrl} ${i + 1}`} placeholder={f.linkUrl} value={l.url} type="url" onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                <button type="button" className="ui-btn ui-btn--small ui-btn--ghost" onClick={() => setLinks(links.filter((_, j) => j !== i))}>
                  {f.removeLink}
                </button>
              </div>
            ))}
            {errors.links && <p className="ui-field__error">{errors.links}</p>}
            {links.length < 20 && (
              <button type="button" className="ui-btn ui-btn--small" onClick={() => setLinks([...links, { label: '', url: '' }])}>
                {f.addLink}
              </button>
            )}
          </fieldset>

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
