import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useCurrentUser } from '../../app/auth';
import { describeError } from '../../lib/records';
import { todayKey } from '../../lib/format';
import { Card, DateField, ErrorMessage, FormField, Loading, Page, Select, TextArea, TextInput, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { useManagementPeople, useRecord, useRecordList, useSaveRecord } from './api';
import { buildInput, distinctValues, initialValues, type FormValues } from './rules';
import type { BaseRow, RecordDef } from './types';

const r = copy.records;

/** Add a record (no id in the address) or edit one. */
export function RecordFormPage<R extends BaseRow>({ def }: { def: RecordDef<R> }) {
  const { id = '' } = useParams();
  const record = useRecord(def, id);
  const t = def.text;
  if (!id) return <RecordForm def={def} id={null} row={null} />;
  if (record.isPending) return <Loading />;
  if (record.isError) return <ErrorMessage message={t.loadError} onRetry={() => void record.refetch()} />;
  if (!record.data) return <Page title={t.notFoundTitle} description={t.notFoundBody} back={{ to: `/${def.id}`, label: t.back }} />;
  return <RecordForm def={def} id={id} row={record.data} />;
}

function RecordForm<R extends BaseRow>({ def, id, row }: { def: RecordDef<R>; id: string | null; row: R | null }) {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const toast = useToast();
  const people = useManagementPeople();
  const existing = useRecordList(def, false);
  const save = useSaveRecord(def);
  const t = def.text;

  const [values, setValues] = useState<FormValues>(() => initialValues(def.fields, row as Record<string, unknown> | null, user.id));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const set = (key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  };

  // Suggestions for free-text fields such as Type or Role, from records already there.
  const suggestions = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const f of def.fields) {
      if ((f.kind === 'text' || f.kind === 'textarea') && f.suggest) {
        out[f.key] = distinctValues((existing.data ?? []).map((x) => (x as Record<string, unknown>)[f.key] as string | null));
      }
    }
    return out;
  }, [def.fields, existing.data]);

  // Owners: management people, plus the current owner if they are no longer one.
  const ownerOptions = useMemo(() => {
    const list = (people.data ?? []).map((p) => ({ value: p.id, label: p.id === user.id ? `${p.name} (you)` : p.name }));
    if (row?.owner_id && !list.some((o) => o.value === row.owner_id)) list.push({ value: row.owner_id, label: row.owner_name ?? r.noValue });
    return list;
  }, [people.data, row, user.id]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const { data, errors: found } = buildInput(def.fields, values, todayKey());
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    try {
      const savedId = await save.mutateAsync({ id, input: data });
      toast.show(t.saved(def.titleOf({ ...(row ?? {}), ...data } as unknown as R)));
      navigate(`/${def.id}/${savedId}`);
    } catch (err) {
      setFormError(describeError(err));
    }
  }

  const back = id && row ? { to: `/${def.id}/${id}`, label: def.titleOf(row) } : { to: `/${def.id}`, label: t.back };
  const short = def.fields.filter((f) => f.kind !== 'textarea');
  const long = def.fields.filter((f) => f.kind === 'textarea');

  const control = (f: (typeof def.fields)[number]) => {
    const value = values[f.key] ?? '';
    switch (f.kind) {
      case 'text':
        return (
          <TextInput
            value={value}
            onChange={(e) => set(f.key, e.target.value)}
            maxLength={f.max}
            autoComplete="off"
            list={f.suggest ? `${def.id}-${f.key}-list` : undefined}
          />
        );
      case 'url':
        return <TextInput type="url" inputMode="url" value={value} onChange={(e) => set(f.key, e.target.value)} maxLength={f.max} placeholder="https://" />;
      case 'textarea':
        return <TextArea value={value} onChange={(e) => set(f.key, e.target.value)} rows={4} maxLength={f.max} />;
      case 'select':
        return <Select value={value} onChange={(e) => set(f.key, e.target.value)} options={f.options} />;
      case 'date':
        return <DateField value={value} onChange={(next) => set(f.key, next)} max={f.notFuture ? todayKey() : undefined} />;
      case 'owner':
        return <Select value={value} onChange={(e) => set(f.key, e.target.value)} options={ownerOptions} placeholder={r.noOwner} />;
    }
  };

  return (
    <Page title={row ? t.editTitle(def.titleOf(row)) : t.newTitle} back={back}>
      <Card>
        <form onSubmit={onSubmit} noValidate>
          <div className="ui-form-grid">
            {short.map((f) => (
              <FormField
                key={f.key}
                label={f.label}
                required={(f.kind === 'text' && f.required) || f.kind === 'select'}
                hint={f.kind === 'owner' ? r.ownerHint : 'hint' in f ? f.hint : undefined}
                error={errors[f.key]}
              >
                {control(f)}
              </FormField>
            ))}
          </div>
          {Object.entries(suggestions).map(([key, list]) => (
            <datalist key={key} id={`${def.id}-${key}-list`}>
              {list.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          ))}
          <div className="ui-form-stack">
            {long.map((f) => (
              <FormField key={f.key} label={f.label} error={errors[f.key]}>
                {control(f)}
              </FormField>
            ))}
          </div>
          {formError && <ErrorMessage message={formError} />}
          <div className="ui-form-actions">
            <button type="submit" className="ui-btn ui-btn--primary" disabled={save.isPending}>
              {save.isPending ? r.saving : r.save}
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
