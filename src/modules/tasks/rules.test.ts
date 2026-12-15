import { describe, expect, it } from 'vitest';
import { filterTasks, nextStatus, sortTasks, tagsOf, taskInput, type TaskLike } from './rules';

const today = '2026-12-14';
const task = (title: string, over: Partial<TaskLike> = {}): TaskLike => ({ title, priority: 'medium', status: 'todo', due_date: null, tag: null, ...over });

describe('task input', () => {
  it('trims, lower-cases the tag, and empties become null', () => {
    expect(taskInput.parse({ title: '  Send deck ', priority: 'high', status: 'todo', due_date: '', tag: ' BD ' })).toEqual({
      title: 'Send deck',
      priority: 'high',
      status: 'todo',
      due_date: null,
      tag: 'bd',
    });
  });
  it('needs a title and a short tag', () => {
    expect(taskInput.safeParse({ title: ' ', priority: 'high', status: 'todo', due_date: '', tag: '' }).success).toBe(false);
    expect(taskInput.safeParse({ title: 'x', priority: 'high', status: 'todo', due_date: '', tag: 'x'.repeat(31) }).success).toBe(false);
    expect(taskInput.safeParse({ title: 'x', priority: 'urgent', status: 'todo', due_date: '', tag: '' }).success).toBe(false);
  });
});

describe('status cycle', () => {
  it('goes To do, In progress, Done and back', () => {
    expect(nextStatus('todo')).toBe('in_progress');
    expect(nextStatus('in_progress')).toBe('done');
    expect(nextStatus('done')).toBe('todo');
  });
});

describe('task filters', () => {
  const rows = [
    task('overdue', { due_date: '2026-12-10', tag: 'bd' }),
    task('today', { due_date: today, priority: 'high' }),
    task('soon', { due_date: '2026-12-20' }),
    task('far', { due_date: '2027-01-30' }),
    task('none'),
    task('done late', { due_date: '2026-12-01', status: 'done', tag: 'admin' }),
  ];
  const names = (f: Parameters<typeof filterTasks>[1]) => filterTasks(rows, f, today).map((r) => r.title);

  it('filters by due date in India time, ignoring done tasks', () => {
    expect(names({ due: 'overdue' })).toEqual(['overdue']);
    expect(names({ due: 'today' })).toEqual(['today']);
    expect(names({ due: 'week' })).toEqual(['today', 'soon']);
    expect(names({ due: 'none' })).toEqual(['none']);
  });
  it('filters by status, priority, tag and text', () => {
    expect(names({ status: 'open' })).not.toContain('done late');
    expect(names({ status: 'done' })).toEqual(['done late']);
    expect(names({ priority: 'high' })).toEqual(['today']);
    expect(names({ tag: 'bd' })).toEqual(['overdue']);
    expect(names({ q: 'ADMIN' })).toEqual(['done late']);
  });
  it('sorts open first, then by date, then priority', () => {
    const sorted = sortTasks([task('b', { due_date: today }), task('a', { due_date: today, priority: 'high' }), task('n'), task('d', { status: 'done', due_date: '2026-01-01' }), task('o', { due_date: '2026-12-01' })]);
    expect(sorted.map((r) => r.title)).toEqual(['o', 'a', 'b', 'n', 'd']);
  });
  it('lists tags once, sorted', () => {
    expect(tagsOf(rows)).toEqual(['admin', 'bd']);
  });
});

describe('person filter', () => {
  it('keeps one person’s tasks and lists people by name', async () => {
    const { filterTasks, ownersOf } = await import('./rules');
    const rows = [
      { title: 'a', priority: 'low' as const, status: 'todo' as const, due_date: null, tag: null, owner_id: 'p2', owner_name: 'Zara' },
      { title: 'b', priority: 'low' as const, status: 'todo' as const, due_date: null, tag: null, owner_id: 'p1', owner_name: 'Asha' },
    ];
    expect(filterTasks(rows, { owner: 'p1' }, '2026-12-15').map((r) => r.title)).toEqual(['b']);
    expect(ownersOf(rows)).toEqual([{ value: 'p1', label: 'Asha' }, { value: 'p2', label: 'Zara' }]);
  });
});
