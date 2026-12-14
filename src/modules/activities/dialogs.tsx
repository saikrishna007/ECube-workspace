import { useState } from 'react';
import { describeError } from '../../lib/records';
import { formatDate } from '../../lib/format';
import { ConfirmDialog, DateField, ErrorMessage, FormField, PeoplePicker, Select, TextArea, TextInput, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { usePeople } from '../companies/api';
import { fieldErrors } from '../companies/rules';
import { useAddLogEntry, useEngagementOptions, useSaveAfterNote } from './api';
import { activityTypeLabel, areaLabel } from './display';
import { AREAS, LOG_TYPES, afterNoteInput, isMeetingType, logEntryInput, type Area, type LogType } from './rules';

const t = copy.weekly.form;

/** Add an entry to the weekly log. Linked entries also go into the engagement's trail. */
export function LogEntryDialog({
  defaultDate,
  defaultType = 'meeting',
  onClose,
  title = t.title,
}: {
  defaultDate: string;
  defaultType?: LogType;
  onClose: () => void;
  title?: string;
}) {
  const toast = useToast();
  const add = useAddLogEntry();
  const people = usePeople();
  const engagements = useEngagementOptions();
  const [type, setType] = useState<LogType>(defaultType);
  const [date, setDate] = useState(defaultDate);
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [entryTitle, setEntryTitle] = useState('');
  const [area, setArea] = useState<Area>('general');
  const [engagementId, setEngagementId] = useState('');
  const [note, setNote] = useState('');
  const [who, setWho] = useState<string[]>([]);
  const [others, setOthers] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const meeting = isMeetingType(type);
  const peopleList = (people.data ?? []).map((p) => ({ id: p.name, name: p.name }));
  const engagementOptions = [
    { value: '', label: t.engagementNone },
    ...(engagements.data ?? []).map((e) => ({ value: e.id, label: `${e.company_name} · ${e.name ?? ''} (${e.track.toUpperCase()})` })),
  ];

  function chooseEngagement(id: string) {
    setEngagementId(id);
    const chosen = engagements.data?.find((e) => e.id === id);
    if (chosen) setArea(chosen.track);
  }

  async function submit() {
    setFormError(null);
    const parsed = logEntryInput.safeParse({
      type,
      date,
      start_time: start,
      end_time: end,
      title: entryTitle,
      note,
      people: who,
      others,
      module_tag: area,
      engagement_id: engagementId,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await add.mutateAsync(parsed.data);
      toast.show(copy.weekly.form.saved);
      onClose();
    } catch (e) {
      setFormError(describeError(e));
    }
  }

  return (
    <ConfirmDialog open title={title} confirmLabel={t.save} busy={add.isPending} onConfirm={() => void submit()} onCancel={onClose}>
      <div className="ui-form-grid">
        <FormField label={t.type} required>
          <Select value={type} onChange={(e) => setType(e.target.value as LogType)} options={LOG_TYPES.map((v) => ({ value: v, label: activityTypeLabel(v) }))} />
        </FormField>
        <FormField label={t.date} required error={errors.date}>
          <DateField value={date} onChange={setDate} />
        </FormField>
      </div>
      {meeting && (
        <div className="ui-form-grid">
          <FormField label={t.start} hint={t.timeHint} error={errors.start_time}>
            <TextInput type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </FormField>
          <FormField label={t.end} error={errors.end_time}>
            <TextInput type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </FormField>
        </div>
      )}
      <FormField label={t.titleField} required error={errors.title}>
        <TextInput value={entryTitle} onChange={(e) => setEntryTitle(e.target.value)} placeholder={t.titlePlaceholder} maxLength={200} autoFocus />
      </FormField>
      <FormField label={t.engagement} hint={t.engagementHint} error={errors.engagement_id}>
        <Select value={engagementId} onChange={(e) => chooseEngagement(e.target.value)} options={engagementOptions} />
      </FormField>
      <FormField label={t.moduleTag} required>
        <Select value={area} onChange={(e) => setArea(e.target.value as Area)} options={AREAS.map((a) => ({ value: a, label: areaLabel(a) }))} />
      </FormField>
      <FormField label={t.note} error={errors.note}>
        <TextArea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={5000} />
      </FormField>
      {peopleList.length > 0 && <PeoplePicker legend={t.people} people={peopleList} value={who} onChange={setWho} />}
      <FormField label={t.others} hint={t.othersHint}>
        <TextInput value={others} onChange={(e) => setOthers(e.target.value)} maxLength={500} />
      </FormField>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}

/** Write what was agreed once a meeting is over. */
export function AfterNoteDialog({
  meeting,
  onClose,
}: {
  meeting: { id: string; title: string; date: string; after_note: string | null };
  onClose: () => void;
}) {
  const n = copy.meetings.notes;
  const toast = useToast();
  const save = useSaveAfterNote();
  const [text, setText] = useState(meeting.after_note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setFormError(null);
    const parsed = afterNoteInput.safeParse(text);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? n.required);
      return;
    }
    setError(null);
    try {
      await save.mutateAsync({ id: meeting.id, afterNote: parsed.data });
      toast.show(n.saved);
      onClose();
    } catch (e) {
      setFormError(describeError(e));
    }
  }

  return (
    <ConfirmDialog
      open
      title={n.title}
      body={`${meeting.title} · ${formatDate(meeting.date, { weekday: true })}`}
      confirmLabel={n.save}
      busy={save.isPending}
      onConfirm={() => void submit()}
      onCancel={onClose}
    >
      <FormField label={n.field} required error={error ?? undefined}>
        <TextArea value={text} onChange={(e) => setText(e.target.value)} rows={5} maxLength={5000} autoFocus />
      </FormField>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}
