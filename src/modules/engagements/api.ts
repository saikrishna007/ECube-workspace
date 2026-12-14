import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { archiveRecord, restoreRecord } from '../../lib/records';
import type { ActivityInput, EngagementInput, Track } from './rules';

/** Data access for engagements and their trail. Every call runs as the signed-in user. */

const num = z.union([z.number(), z.string()]).nullable().transform((v) => (v === null ? null : Number(v)));
const link = z.object({ label: z.string(), url: z.string() });

const engagementRow = z.object({
  id: z.string(),
  company_id: z.string(),
  track: z.enum(['cb', 'sem']),
  name: z.string().nullable(),
  type: z.string().nullable(),
  stage_id: z.string(),
  owner_id: z.string(),
  amount: num,
  currency: z.enum(['INR', 'USD']).nullable(),
  summary: z.string().nullable(),
  next_action: z.string(),
  next_action_date: z.string().nullable(),
  delivery_date: z.string().nullable(),
  payment_status: z.string().nullable(),
  country: z.string().nullable(),
  instrument: z.string().nullable(),
  size: num,
  size_currency: z.enum(['INR', 'USD']).nullable(),
  exchange: z.string().nullable(),
  links: z.array(link),
  last_touched_at: z.string(),
  snoozed_until: z.string().nullable(),
  snooze_reason: z.string().nullable(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
  company_name: z.string(),
  owner_name: z.string(),
  stage_name: z.string(),
  stage_position: z.number(),
  stage_is_terminal: z.boolean(),
  days_since_touch: z.number(),
  freshness: z.enum(['fresh', 'ageing', 'stale', 'closed']),
  is_snoozed: z.boolean(),
  amount_inr: num,
});
export type EngagementRow = z.infer<typeof engagementRow>;

const activityRow = z.object({
  id: z.string(),
  engagement_id: z.string().nullable(),
  type: z.string(),
  date: z.string(),
  title: z.string(),
  note: z.string().nullable(),
  people: z.array(z.string()),
  start_time: z.string().nullable().transform((v) => (v ? v.slice(0, 5) : null)),
  end_time: z.string().nullable().transform((v) => (v ? v.slice(0, 5) : null)),
  after_note: z.string().nullable(),
  created_at: z.string(),
  deleted_at: z.string().nullable(),
});
export type ActivityRow = z.infer<typeof activityRow>;

const stageRow = z.object({ id: z.string(), name: z.string(), position: z.number(), is_terminal: z.boolean() });
export type StageRow = z.infer<typeof stageRow>;

export const engagementKeys = {
  all: ['engagements'] as const,
  list: (track: Track, archived: boolean) => ['engagements', 'list', track, archived] as const,
  byCompany: (companyId: string) => ['engagements', 'company', companyId] as const,
  one: (id: string) => ['engagements', 'one', id] as const,
  trail: (id: string) => ['engagements', 'trail', id] as const,
};

// ---------- Reads ----------

export function useEngagements(track: Track, archived: boolean) {
  return useQuery({
    queryKey: engagementKeys.list(track, archived),
    queryFn: async () => {
      let q = requireSupabase().from('engagement_list').select('*').eq('track', track).order('company_name');
      q = archived ? q.not('deleted_at', 'is', null) : q.is('deleted_at', null);
      const { data, error } = await q;
      if (error) throw error;
      return z.array(engagementRow).parse(data);
    },
  });
}

export function useCompanyEngagements(companyId: string) {
  return useQuery({
    queryKey: engagementKeys.byCompany(companyId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('engagement_list')
        .select('*')
        .eq('company_id', companyId)
        .is('deleted_at', null)
        .order('track')
        .order('stage_position');
      if (error) throw error;
      return z.array(engagementRow).parse(data);
    },
  });
}

export function useEngagement(id: string) {
  return useQuery({
    queryKey: engagementKeys.one(id),
    enabled: id !== '',
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('engagement_list').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? engagementRow.parse(data) : null;
    },
  });
}

/** The trail, newest first. */
export function useTrail(engagementId: string) {
  return useQuery({
    queryKey: engagementKeys.trail(engagementId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('activities')
        .select('id, engagement_id, type, date, title, note, people, start_time, end_time, after_note, created_at, deleted_at')
        .eq('engagement_id', engagementId)
        .is('deleted_at', null)
        .order('date', { ascending: false })
        .order('start_time', { ascending: false, nullsFirst: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      return z.array(activityRow).parse(data);
    },
  });
}

export function useStages(track: Track) {
  return useQuery({
    queryKey: ['stages', track],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('stages')
        .select('id, name, position, is_terminal')
        .eq('track', track)
        .eq('active', true)
        .is('deleted_at', null)
        .order('position');
      if (error) throw error;
      return z.array(stageRow).parse(data);
    },
    staleTime: 10 * 60_000,
  });
}

/** Fallback USD to INR rate from settings; null when not set. */
export function useUsdInr() {
  return useQuery({
    queryKey: ['settings', 'usd_inr'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('settings').select('value').eq('key', 'usd_inr').maybeSingle();
      if (error) throw error;
      const n = Number(data?.value);
      return data?.value !== null && Number.isFinite(n) && n > 0 ? n : null;
    },
    staleTime: 10 * 60_000,
  });
}

/** Live companies for the company picker. */
export function useCompanyOptions() {
  return useQuery({
    queryKey: ['companies', 'options'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('companies').select('id, name').is('deleted_at', null).order('name');
      if (error) throw error;
      return z.array(z.object({ id: z.string(), name: z.string() })).parse(data);
    },
  });
}

// ---------- Writes ----------

function useInvalidate() {
  const qc = useQueryClient();
  return async () => {
    await qc.invalidateQueries({ queryKey: engagementKeys.all });
    await qc.invalidateQueries({ queryKey: ['companies'] });
    await qc.invalidateQueries({ queryKey: ['activities'] });
    await qc.invalidateQueries({ queryKey: ['today'] });
    await qc.invalidateQueries({ queryKey: ['history'] });
  };
}

function assertChanged(data: unknown[] | null) {
  if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
}

export function useSaveEngagement() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: EngagementInput }): Promise<string> => {
      const db = requireSupabase().from('engagements');
      if (id) {
        // Track and stage are not changed here: stage changes go through the stage dialog.
        const { track: _track, stage_id: _stage, ...rest } = input;
        void _track;
        void _stage;
        const { data, error } = await db.update(rest).eq('id', id).select('id');
        if (error) throw error;
        assertChanged(data);
        return id;
      }
      const { data, error } = await db.insert(input).select('id');
      if (error) throw error;
      assertChanged(data);
      return data![0].id as string;
    },
    onSuccess: invalidate,
  });
}

export function useChangeStage() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, stageId, reason }: { id: string; stageId: string; reason: string | null }) => {
      const { error } = await requireSupabase().rpc('change_engagement_stage', { engagement: id, stage: stageId, reason });
      if (error) throw error;
    },
    onSuccess: invalidate,
  });
}

export function useSnooze() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, until, reason }: { id: string; until: string | null; reason: string | null }) => {
      const { data, error } = await requireSupabase()
        .from('engagements')
        .update({ snoozed_until: until, snooze_reason: reason })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      assertChanged(data);
    },
    onSuccess: invalidate,
  });
}

export function useAddActivity() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ engagementId, track, input }: { engagementId: string; track: Track; input: ActivityInput }) => {
      const { data, error } = await requireSupabase()
        .from('activities')
        .insert({ ...input, engagement_id: engagementId, module_tag: track })
        .select('id');
      if (error) throw error;
      assertChanged(data);
    },
    onSuccess: invalidate,
  });
}

export function useArchiveEngagement() {
  const invalidate = useInvalidate();
  return {
    archive: async (id: string) => {
      await archiveRecord('engagements', id);
      await invalidate();
    },
    restore: async (id: string) => {
      await restoreRecord('engagements', id);
      await invalidate();
    },
  };
}

/** Plain words for the database's rule errors. Falls back to the shared messages. */
export function engagementErrorMessage(error: unknown, fallback: (e: unknown) => string): string {
  const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (message.includes('ECUBE_STAGE_BACK_NEEDS_REASON') || message.includes('ECUBE_REASON_ONE_LINE')) return 'Moving a stage backwards needs a one-line reason.';
  if (message.includes('ECUBE_SNOOZE_DATE')) return 'Choose a snooze end date between tomorrow and 90 days from today.';
  if (message.includes('ECUBE_STAGE')) return 'That stage cannot be used here. Reload the page and try again.';
  return fallback(error);
}
