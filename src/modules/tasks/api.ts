import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { archiveRecord, restoreRecord } from '../../lib/records';
import { requireSupabase } from '../../lib/supabase';
import { PRIORITIES, STATUSES, type Status, type TaskInput } from './rules';

/** Data access for personal tasks. The database shows each member only their own; management reads all. */

const taskRow = z.object({
  id: z.string(),
  owner_id: z.string(),
  owner_name: z.string(),
  is_mine: z.boolean(),
  title: z.string(),
  priority: z.enum(PRIORITIES),
  status: z.enum(STATUSES),
  due_date: z.string().nullable(),
  tag: z.string().nullable(),
  due_state: z.enum(['overdue', 'today', 'later']).nullable(),
  days_overdue: z.number().nullable(),
  deleted_at: z.string().nullable(),
});
export type TaskRow = z.infer<typeof taskRow>;

export type TaskScope = 'mine' | 'everyone';

export const taskKeys = {
  all: ['tasks'] as const,
  list: (scope: TaskScope, archived: boolean) => ['tasks', scope, archived] as const,
};

export function useTasks(scope: TaskScope, archived: boolean) {
  return useQuery({
    queryKey: taskKeys.list(scope, archived),
    queryFn: async () => {
      let q = requireSupabase()
        .from('task_list')
        .select('id, owner_id, owner_name, is_mine, title, priority, status, due_date, tag, due_state, days_overdue, deleted_at');
      if (scope === 'mine') q = q.eq('is_mine', true);
      q = archived ? q.not('deleted_at', 'is', null) : q.is('deleted_at', null);
      const { data, error } = await q.order('due_date', { nullsFirst: false }).limit(2000);
      if (error) throw error;
      return z.array(taskRow).parse(data);
    },
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return async () => {
    await Promise.all([qc.invalidateQueries({ queryKey: taskKeys.all }), qc.invalidateQueries({ queryKey: ['today'] })]);
  };
}

function assertChanged(data: unknown[] | null) {
  if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
}

export function useSaveTask() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: TaskInput }) => {
      const db = requireSupabase().from('tasks');
      // The owner is always the person signed in; the database fills it in.
      const { data, error } = id ? await db.update(input).eq('id', id).select('id') : await db.insert(input).select('id');
      if (error) throw error;
      assertChanged(data);
    },
    onSuccess: invalidate,
  });
}

export function useSetTaskStatus() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Status }) => {
      const { data, error } = await requireSupabase().from('tasks').update({ status }).eq('id', id).select('id');
      if (error) throw error;
      assertChanged(data);
    },
    onSuccess: invalidate,
  });
}

export function useArchiveTask() {
  const invalidate = useInvalidate();
  return {
    archive: async (id: string) => {
      await archiveRecord('tasks', id);
      await invalidate();
    },
    restore: async (id: string) => {
      await restoreRecord('tasks', id);
      await invalidate();
    },
  };
}
