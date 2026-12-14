import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { PRIORITIES, STATUSES } from '../tasks/rules';

/**
 * The Today panel reads three database views. "Mine" asks for is_mine rows;
 * the management team view leaves that out. Each view follows its table's
 * access rules either way.
 */

export type TodayScope = 'mine' | 'team';

const todayTask = z.object({
  id: z.string(),
  person_id: z.string(),
  person_name: z.string(),
  is_mine: z.boolean(),
  title: z.string(),
  priority: z.enum(PRIORITIES),
  status: z.enum(STATUSES),
  due_date: z.string().nullable(),
  tag: z.string().nullable(),
  due_state: z.enum(['overdue', 'today', 'later']).nullable(),
  days_overdue: z.number().nullable(),
});
export type TodayTask = z.infer<typeof todayTask>;

const staleEngagement = z.object({
  id: z.string(),
  track: z.enum(['cb', 'sem']),
  name: z.string().nullable(),
  company_name: z.string(),
  person_id: z.string(),
  person_name: z.string(),
  is_mine: z.boolean(),
  stage_name: z.string(),
  days_since_touch: z.number(),
  next_action: z.string(),
  next_action_date: z.string().nullable(),
});
export type StaleEngagement = z.infer<typeof staleEngagement>;

const time = z.string().nullable().transform((v) => (v ? v.slice(0, 5) : null));
const openMeeting = z.object({
  id: z.string(),
  engagement_id: z.string().nullable(),
  track: z.enum(['cb', 'sem']).nullable(),
  engagement_name: z.string().nullable(),
  company_name: z.string().nullable(),
  type: z.string(),
  date: z.string(),
  start_time: time,
  end_time: time,
  title: z.string(),
  person_id: z.string().nullable(),
  person_name: z.string().nullable(),
  is_mine: z.boolean().nullable(),
});
export type OpenMeeting = z.infer<typeof openMeeting>;

async function read<T>(view: string, scope: TodayScope, schema: z.ZodType<T>, order: string, ascending = true): Promise<T[]> {
  let q = requireSupabase().from(view).select('*');
  if (scope === 'mine') q = q.eq('is_mine', true);
  const { data, error } = await q.order(order, { ascending }).limit(500);
  if (error) throw error;
  return z.array(schema).parse(data);
}

export function useTodayTasks(scope: TodayScope) {
  return useQuery({ queryKey: ['today', 'tasks', scope], queryFn: () => read('today_tasks', scope, todayTask, 'due_date') });
}

export function useTodayStale(scope: TodayScope) {
  return useQuery({
    queryKey: ['today', 'stale', scope],
    queryFn: () => read('today_stale_engagements', scope, staleEngagement, 'days_since_touch', false),
  });
}

export function useTodayMeetings(scope: TodayScope) {
  return useQuery({ queryKey: ['today', 'meetings', scope], queryFn: () => read('today_meetings_without_notes', scope, openMeeting, 'date', false) });
}
