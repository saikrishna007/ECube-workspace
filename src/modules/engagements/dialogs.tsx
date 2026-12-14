import { useState } from 'react';
import { describeError } from '../../lib/records';
import { addDays, formatDate, todayKey } from '../../lib/format';
import { ConfirmDialog, DateField, ErrorMessage, FormField, PeoplePicker, Select, TextArea, TextInput, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { usePeople } from '../companies/api';
import { fieldErrors } from '../companies/rules';
import { engagementErrorMessage, useAddActivity, useChangeStage, useSnooze, useStages, type EngagementRow } from './api';
import { activityTypeLabel } from './display';
import { isMeetingType } from '../activities/rules';
import { ACTIVITY_TYPES, activityInput, isBackwardMove, snoozeErrors, stageReasonError } from './rules';

const t = copy.engagements;

/** Move to another stage. Moving back asks for a one-line reason, saved in the trail. */
export function StageDialog({ engagement, onClose }: { engagement: EngagementRow; onClose: () => void }) {
  const toast = useToast();
  const stages = useStages(engagement.track);
  const change = useChangeStage();
  const [stageId, setStageId] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const target = stages.data?.find((s) => s.id === stageId);
  const backward = target ? isBackwardMove(engagement.stage_position, target.position) : false;

  async function submit() {
    setFormError(null);
    if (!target) {
      setError(t.errors.stage);
      return;
    }
    const reasonError = stageReasonError(reason, backward);
    if (reasonError) {
      setError(reasonError);
      return;
    }
    setError(null);
    try {
      await change.mutateAsync({ id: engagement.id, stageId: target.id, reason: backward ? reason.trim() : null });
      toast.show(t.stage.saved(target.name));
      onClose();
    } catch (e) {
      setFormError(engagementErrorMessage(e, describeError));
    }
  }

  return (
    <ConfirmDialog open title={t.stage.title} confirmLabel={t.stage.save} busy={change.isPending} onConfirm={() => void submit()} onCancel={onClose}>
      <FormField label={t.stage.label} required error={!backward ? error : null}>
        <Select
          value={stageId}
          onChange={(e) => setStageId(e.target.value)}
          placeholder={engagement.stage_name}
          options={(stages.data ?? []).filter((s) => s.id !== engagement.stage_id).map((s) => ({ value: s.id, label: s.name }))}
        />
      </FormField>
      {backward && (
        <FormField label={t.stage.reason} required hint={t.stage.reasonHint} error={error}>
          <TextInput value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} autoFocus />
        </FormField>
      )}
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}

/** Snooze the stale warning until a date, with a reason. */
export function SnoozeDialog({ engagement, onClose }: { engagement: EngagementRow; onClose: () => void }) {
  const toast = useToast();
  const snooze = useSnooze();
  const today = todayKey();
  const [until, setUntil] = useState(addDays(today, 14));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setFormError(null);
    const found = snoozeErrors(until, reason, today);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    try {
      await snooze.mutateAsync({ id: engagement.id, until, reason: reason.trim() });
      toast.show(t.snooze.saved(formatDate(until)));
      onClose();
    } catch (e) {
      setFormError(engagementErrorMessage(e, describeError));
    }
  }

  return (
    <ConfirmDialog
      open
      title={t.snooze.title}
      body={t.snooze.body}
      confirmLabel={t.snooze.save}
      busy={snooze.isPending}
      onConfirm={() => void submit()}
      onCancel={onClose}
    >
      <FormField label={t.snooze.until} required error={errors.until}>
        <DateField value={until} onChange={setUntil} min={addDays(today, 1)} max={addDays(today, 90)} />
      </FormField>
      <FormField label={t.snooze.reason} required error={errors.reason}>
        <TextInput value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
      </FormField>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}

/** Add a call, meeting or note to the trail. */
export function ActivityDialog({ engagement, onClose }: { engagement: EngagementRow; onClose: () => void }) {
  const toast = useToast();
  const add = useAddActivity();
  const people = usePeople();
  const [type, setType] = useState<(typeof ACTIVITY_TYPES)[number]>('call');
  const [date, setDate] = useState(todayKey());
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [who, setWho] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const peopleList = (people.data ?? []).map((p) => ({ id: p.name, name: p.name }));

  async function submit() {
    setFormError(null);
    const parsed = activityInput.safeParse({ type, date, start_time: start, end_time: end, title, note, people: who });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await add.mutateAsync({ engagementId: engagement.id, track: engagement.track, input: parsed.data });
      toast.show(t.activity.saved);
      onClose();
    } catch (e) {
      setFormError(describeError(e));
    }
  }

  return (
    <ConfirmDialog open title={t.activity.title} confirmLabel={t.activity.save} busy={add.isPending} onConfirm={() => void submit()} onCancel={onClose}>
      <div className="ui-form-grid">
        <FormField label={t.activity.type} required>
          <Select
            value={type}
            onChange={(e) => setType(e.target.value as (typeof ACTIVITY_TYPES)[number])}
            options={ACTIVITY_TYPES.map((v) => ({ value: v, label: activityTypeLabel(v) }))}
          />
        </FormField>
        <FormField label={t.activity.date} required hint={t.activity.dateHint} error={errors.date}>
          <DateField value={date} onChange={setDate} />
        </FormField>
      </div>
      {isMeetingType(type) && (
        <div className="ui-form-grid">
          <FormField label={t.activity.start} hint={t.activity.timeHint} error={errors.start_time}>
            <TextInput type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </FormField>
          <FormField label={t.activity.end} error={errors.end_time}>
            <TextInput type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </FormField>
        </div>
      )}
      <FormField label={t.activity.titleField} required error={errors.title}>
        <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.activity.titlePlaceholder} maxLength={200} autoFocus />
      </FormField>
      <FormField label={t.activity.note} error={errors.note}>
        <TextArea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={5000} />
      </FormField>
      {peopleList.length > 0 && <PeoplePicker legend={t.activity.people} people={peopleList} value={who} onChange={setWho} />}
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}
