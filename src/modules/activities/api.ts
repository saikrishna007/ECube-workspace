import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { addDays } from '../../lib/format';
import { requireSupabase } from '../../lib/supabase';
import type { LogEntryInput } from './rules';

/** Data access for the weekly log and meetings. Every call runs as the signed-in user. */

const time = z.string().nullable().transform((v) => (v ? v.slice(0, 5) : null));

const activityListRow = z.object({
  id: z.string(),
  engagement_id: z.string().nullable(),
  type: z.string(),
  date: z.string(),
  start_time: time,
  end_time: time,
  title: z.string(),
  note: z.string().nullable(),
  after_note: z.string().nullable(),
  people: z.array(z.string()),
  module_tag: z.string().nullable(),
  created_at: z.string(),
  track: z.enum(['cb', 'sem']).nullable(),
  engagement_name: z.string().nullable(),
  company_name: z.string().nullable(),
  responsible_id: z.string().nullable(),
  responsible_name: z.string().nullable(),
  is_meeting: z.boolean(),
  is_past: z.boolean(),
  needs_notes: z.boolean(),
});
export type ActivityListRow = z.infer<typeof activityListRow>;

const engagementOption = z.object({ id: z.string(), track: z.enum(['cb', 'sem']), company_name: z.string(), name: z.string().nullable() });
export type EngagementOption = z.infer<typeof engagementOption>;

const COLUMNS =
  'id, engagement_id, type, date, start_time, end_time, title, note, after_note, people, module_tag, created_at, track, engagement_name, company_name, responsible_id, responsible_name, is_meeting, is_past, needs_notes';

export const activityKeys = {
  all: ['activities'] as const,
  week: (monday: string) => ['activities', 'week', monday] as const,
  meetings: ['activities', 'meetings'] as const,
};

export function useWeek(monday: string) {
  return useQuery({
    queryKey: activityKeys.week(monday),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('activity_list')
        .select(COLUMNS)
        .gte('date', monday)
        .lte('date', addDays(monday, 6))
        .is('deleted_at', null)
        .neq('type', 'stage_change')
        .order('date')
        .order('start_time', { nullsFirst: false });
      if (error) throw error;
      return z.array(activityListRow).parse(data);
    },
  });
}

export function useMeetings() {
  return useQuery({
    queryKey: activityKeys.meetings,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('activity_list')
        .select(COLUMNS)
        .eq('is_meeting', true)
        .is('deleted_at', null)
        .is('engagement_deleted_at', null)
        .order('date', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return z.array(activityListRow).parse(data);
    },
  });
}

export function useEngagementOptions() {
  return useQuery({
    queryKey: ['engagements', 'options'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('engagement_list')
        .select('id, track, company_name, name')
        .is('deleted_at', null)
        .order('company_name')
        .order('name');
      if (error) throw error;
      return z.array(engagementOption).parse(data);
    },
  });
}

/** Activities feed the weekly log, meetings, engagement trails and Today. */
export function useInvalidateActivities() {
  const qc = useQueryClient();
  return async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: activityKeys.all }),
      qc.invalidateQueries({ queryKey: ['engagements'] }),
      qc.invalidateQueries({ queryKey: ['today'] }),
    ]);
  };
}

export function useAddLogEntry() {
  const invalidate = useInvalidateActivities();
  return useMutation({
    mutationFn: async (input: LogEntryInput) => {
      const { data, error } = await requireSupabase().from('activities').insert(input).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
    },
    onSuccess: invalidate,
  });
}

export function useSaveAfterNote() {
  const invalidate = useInvalidateActivities();
  return useMutation({
    mutationFn: async ({ id, afterNote }: { id: string; afterNote: string }) => {
      const { data, error } = await requireSupabase().from('activities').update({ after_note: afterNote }).eq('id', id).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
    },
    onSuccess: invalidate,
  });
}
