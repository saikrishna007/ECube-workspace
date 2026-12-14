import { formatDate } from '../../lib/format';
import { copy } from '../../copy/en';
import type { Priority, Status } from './rules';

const t = copy.tasks;

export function priorityLabel(p: Priority): string {
  return t.priorities[p];
}
export function statusLabel(s: Status): string {
  return t.statuses[s];
}

export function PriorityTag({ priority }: { priority: Priority }) {
  const tone = priority === 'high' ? ' ui-tag--danger' : priority === 'medium' ? ' ui-tag--accent' : '';
  return <span className={`ui-tag${tone}`}>{priorityLabel(priority)}</span>;
}

export function StatusTag({ status }: { status: Status }) {
  const tone = status === 'done' ? ' ui-tag--success' : status === 'in_progress' ? ' ui-tag--info' : '';
  return <span className={`ui-tag${tone}`}>{statusLabel(status)}</span>;
}

/** Due date with an Overdue or Due today marker. */
export function DueText({ task }: { task: { due_date: string | null; due_state: string | null; days_overdue: number | null } }) {
  if (!task.due_date) return <span className="ui-muted">{t.noDate}</span>;
  return (
    <span className="ui-inline">
      <span>{formatDate(task.due_date, { weekday: true })}</span>
      {task.due_state === 'overdue' && <span className="ui-tag ui-tag--warning">{t.overdueBy(task.days_overdue ?? 1)}</span>}
      {task.due_state === 'today' && <span className="ui-tag ui-tag--primary">{t.due.today}</span>}
    </span>
  );
}
