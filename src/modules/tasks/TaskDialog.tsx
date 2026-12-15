import { useState } from 'react';
import { describeError } from '../../lib/records';
import { ConfirmDialog, DateField, ErrorMessage, FormField, Select, TextInput, useToast } from '../../ui';
import { copy } from '../../copy/en';
import { fieldErrors } from '../companies/rules';
import { useSaveTask, useSetTaskStatus, type TaskRow } from './api';
import { priorityLabel, statusLabel } from './display';
import { nextStatus, PRIORITIES, STATUSES, taskInput, type Priority, type Status } from './rules';

const t = copy.tasks;

/** Add a task, or edit one of your own. */
export function TaskDialog({
  task,
  defaultDue = '',
  defaultTitle = '',
  defaultPriority = 'medium',
  onClose,
}: {
  task?: TaskRow;
  defaultDue?: string;
  defaultTitle?: string;
  defaultPriority?: Priority;
  onClose: () => void;
}) {
  const toast = useToast();
  const save = useSaveTask();
  const [title, setTitle] = useState(task?.title ?? defaultTitle);
  const [priority, setPriority] = useState<Priority>(task?.priority ?? defaultPriority);
  const [status, setStatus] = useState<Status>(task?.status ?? 'todo');
  const [due, setDue] = useState(task?.due_date ?? defaultDue);
  const [tag, setTag] = useState(task?.tag ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setFormError(null);
    const parsed = taskInput.safeParse({ title, priority, status, due_date: due, tag });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    try {
      await save.mutateAsync({ id: task?.id ?? null, input: parsed.data });
      toast.show(t.form.saved);
      onClose();
    } catch (e) {
      setFormError(describeError(e));
    }
  }

  return (
    <ConfirmDialog open title={task ? t.edit : t.add} confirmLabel={t.form.save} busy={save.isPending} onConfirm={() => void submit()} onCancel={onClose}>
      <FormField label={t.form.titleField} required error={errors.title}>
        <TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t.form.titlePlaceholder} maxLength={200} autoFocus />
      </FormField>
      <div className="ui-form-grid">
        <FormField label={t.form.priority} required>
          <Select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} options={PRIORITIES.map((p) => ({ value: p, label: priorityLabel(p) }))} />
        </FormField>
        <FormField label={t.form.status} required>
          <Select value={status} onChange={(e) => setStatus(e.target.value as Status)} options={STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))} />
        </FormField>
        <FormField label={t.form.due} error={errors.due_date}>
          <DateField value={due} onChange={setDue} />
        </FormField>
        <FormField label={t.form.tag} hint={t.form.tagHint} error={errors.tag}>
          <TextInput value={tag} onChange={(e) => setTag(e.target.value)} maxLength={30} />
        </FormField>
      </div>
      {formError && <ErrorMessage message={formError} />}
    </ConfirmDialog>
  );
}

/** One click moves a task on: To do → In progress → Done → To do. */
export function CycleStatusButton({ task }: { task: { id: string; title: string; status: Status } }) {
  const toast = useToast();
  const set = useSetTaskStatus();
  const next = nextStatus(task.status);
  return (
    <button
      type="button"
      className="ui-btn ui-btn--small"
      disabled={set.isPending}
      aria-label={t.cycleLabel(task.title, statusLabel(next))}
      onClick={() =>
        set.mutate(
          { id: task.id, status: next },
          {
            onSuccess: () => toast.show(t.moved(statusLabel(next))),
            onError: (e) => toast.show(describeError(e), 'error'),
          },
        )
      }
    >
      {t.cycle(statusLabel(next))}
    </button>
  );
}
