import { z } from 'zod';
import { addDays } from '../../lib/format';
import { copy } from '../../copy/en';

/** Rules for personal tasks. Pure, no React. */

export const PRIORITIES = ['high', 'medium', 'low'] as const;
export const STATUSES = ['todo', 'in_progress', 'done'] as const;
export type Priority = (typeof PRIORITIES)[number];
export type Status = (typeof STATUSES)[number];

const e = copy.tasks.errors;

/** To do → In progress → Done → To do. */
export function nextStatus(status: Status): Status {
  return STATUSES[(STATUSES.indexOf(status) + 1) % STATUSES.length];
}

export const taskInput = z.object({
  title: z.string().transform((s) => s.trim()).pipe(z.string().min(1, e.title).max(200, copy.validation.tooLongNamed('task', 200))),
  priority: z.enum(PRIORITIES),
  status: z.enum(STATUSES),
  due_date: z
    .string()
    .refine((s) => s === '' || /^\d{4}-\d{2}-\d{2}$/.test(s), copy.validation.date)
    .transform((s) => (s === '' ? null : s)),
  tag: z
    .string()
    .transform((s) => s.trim().toLowerCase())
    .pipe(z.string().max(30, e.tag))
    .transform((s) => (s === '' ? null : s)),
});
export type TaskInput = z.output<typeof taskInput>;

export interface TaskLike {
  title: string;
  priority: Priority;
  status: Status;
  due_date: string | null;
  tag: string | null;
  owner_name?: string;
  owner_id?: string;
}

export interface TaskFilters {
  q?: string;
  status?: string;
  priority?: string;
  due?: string;
  tag?: string;
  owner?: string;
}

export function filterTasks<T extends TaskLike>(rows: T[], f: TaskFilters, today: string): T[] {
  const q = (f.q ?? '').trim().toLowerCase();
  return rows.filter((r) => {
    if (q && !`${r.title} ${r.tag ?? ''} ${r.owner_name ?? ''}`.toLowerCase().includes(q)) return false;
    if (f.status === 'open' && r.status === 'done') return false;
    if (f.status && f.status !== 'open' && r.status !== f.status) return false;
    if (f.priority && r.priority !== f.priority) return false;
    if (f.tag && r.tag !== f.tag) return false;
    if (f.owner && r.owner_id !== f.owner) return false;
    if (f.due) {
      if (f.due === 'none') return r.due_date === null;
      if (r.due_date === null || r.status === 'done') return false;
      if (f.due === 'overdue' && !(r.due_date < today)) return false;
      if (f.due === 'today' && r.due_date !== today) return false;
      if (f.due === 'week' && !(r.due_date >= today && r.due_date <= addDays(today, 7))) return false;
    }
    return true;
  });
}

const PRIORITY_ORDER: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

/** Open tasks first; then by due date (no date last); then by priority. */
export function sortTasks<T extends TaskLike>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const doneA = a.status === 'done' ? 1 : 0;
    const doneB = b.status === 'done' ? 1 : 0;
    if (doneA !== doneB) return doneA - doneB;
    if (a.due_date !== b.due_date) {
      if (a.due_date === null) return 1;
      if (b.due_date === null) return -1;
      return a.due_date < b.due_date ? -1 : 1;
    }
    if (a.priority !== b.priority) return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    return a.title.localeCompare(b.title, 'en-IN');
  });
}

export function tagsOf(rows: { tag: string | null }[]): string[] {
  return [...new Set(rows.map((r) => r.tag).filter((t): t is string => !!t))].sort();
}

/** People who own at least one of the tasks, by name, for the person filter. */
export function ownersOf(rows: { owner_id: string; owner_name: string }[]): { value: string; label: string }[] {
  const map = new Map<string, string>();
  for (const r of rows) map.set(r.owner_id, r.owner_name);
  return [...map].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'en-IN'));
}
