import { useState } from 'react';
import { describeError } from '../../lib/records';
import { ConfirmDialog, DateField, ErrorMessage, FormField, TextInput, useToast } from '../../ui';
import { todayKey } from '../../lib/format';
import { copy } from '../../copy/en';
import { useSaveContact, type ContactRow } from './api';
import { contactInput, fieldErrors, timestampToDateKey } from './rules';

const t = copy.contacts;

/** Add or edit a contact in a dialog. Mount it only while open, so each opening starts fresh. */
export function ContactDialog({
  companyId,
  contact,
  onClose,
}: {
  companyId: string;
  contact: ContactRow | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const save = useSaveContact();
  const [name, setName] = useState(contact?.name ?? '');
  const [role, setRole] = useState(contact?.role ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [phone, setPhone] = useState(contact?.phone ?? '');
  const [lastContacted, setLastContacted] = useState(timestampToDateKey(contact?.last_contacted_at ?? null));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setFormError(null);
    const parsed = contactInput.safeParse({ name, role, email, phone, last_contacted: lastContacted });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ id: contact?.id ?? null, companyId, input: parsed.data });
      toast.show(t.saved(parsed.data.name));
      onClose();
    } catch (e) {
      setFormError(describeError(e));
    }
  }

  return (
    <ConfirmDialog
      open
      title={contact ? t.editTitle(contact.name) : t.addTitle}
      confirmLabel={t.save}
      busy={save.isPending}
      onConfirm={() => void submit()}
      onCancel={onClose}
    >
      <div className="ui-form-grid">
        <FormField label={t.fields.name} required error={errors.name}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={200} />
        </FormField>
        <FormField label={t.fields.role} error={errors.role}>
          <TextInput value={role} onChange={(e) => setRole(e.target.value)} placeholder={t.fields.rolePlaceholder} maxLength={200} />
        </FormField>
        <FormField label={t.fields.email} error={errors.email}>
          <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </FormField>
        <FormField label={t.fields.phone} error={errors.phone}>
          <TextInput type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
        </FormField>
        <FormField label={t.fields.lastContacted} hint={t.fields.lastContactedHint} error={errors.last_contacted}>
          <DateField value={lastContacted} onChange={setLastContacted} max={todayKey()} />
        </FormField>
      </div>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}
