import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { archiveRecord } from '../../lib/records';

/**
 * US dollar and euro to rupee rates. The database decides which rate is in use
 * (fx_current: the newest stored rate while at most two days old, else the
 * usd_inr setting, else the old rate, marked stale); screens show
 * that rate and where it came from next to rupee figures.
 */

const current = z.object({
  rate: z.coerce.number().nullable(),
  source: z.enum(['rates', 'setting']).nullable(),
  as_of: z.string().nullable(),
  /** The newest stored US dollar rate is older than two days (migration 022). */
  stale: z.boolean().default(false),
  latest_date: z.string().nullable().default(null),
  latest_source: z.string().nullable().default(null),
  latest_reference_date: z.string().nullable().default(null),
});
export type CurrentRate = z.infer<typeof current>;
const NO_RATE: CurrentRate = { rate: null, source: null, as_of: null, stale: false, latest_date: null, latest_source: null, latest_reference_date: null };

export function useCurrentRate() {
  return useQuery({
    queryKey: ['fx', 'current'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('fx_current')
        .select('rate, source, as_of, stale, latest_date, latest_source, latest_reference_date')
        .maybeSingle();
      if (error) throw error;
      const row = data ? current.parse(data) : NO_RATE;
      return row.rate !== null && row.rate > 0 ? row : { ...NO_RATE, stale: row.stale, latest_date: row.latest_date };
    },
    staleTime: 10 * 60_000,
  });
}

const rateRow = z.object({
  id: z.string(),
  rate_date: z.string(),
  base: z.enum(['USD', 'EUR']),
  reference_date: z.string().nullable(),
  rate: z.coerce.number(),
  source: z.string(),
  fetched_at: z.string(),
});
export type RateRow = z.infer<typeof rateRow>;

export function useRates() {
  return useQuery({
    queryKey: ['fx', 'list'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('fx_rates')
        .select('id, rate_date, base, reference_date, rate, source, fetched_at')
        .is('deleted_at', null)
        .order('rate_date', { ascending: false })
        .order('base', { ascending: false })
        .limit(60);
      if (error) throw error;
      return z.array(rateRow).parse(data);
    },
  });
}

const jobRun = z.object({
  id: z.string(),
  ran_at: z.string(),
  ok: z.boolean(),
  message: z.string(),
  reference_date: z.string().nullable(),
  rows_added: z.coerce.number(),
});
export type JobRun = z.infer<typeof jobRun>;

/** The daily rate job's latest runs, newest first. Every member may read them. */
export function useRateJobRuns(limit = 10) {
  return useQuery({
    queryKey: ['fx', 'runs', limit],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('job_runs')
        .select('id, ran_at, ok, message, reference_date, rows_added')
        .eq('job', 'fx_rates')
        .is('deleted_at', null)
        .order('ran_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return z.array(jobRun).parse(data);
    },
    staleTime: 10 * 60_000,
  });
}

/** Everything that shows rupee figures depends on the rate. */
function invalidateRates(qc: ReturnType<typeof useQueryClient>) {
  for (const key of ['fx', 'engagements', 'ei', 'finance', 'settings']) void qc.invalidateQueries({ queryKey: [key] });
}

export function useAddRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { rate_date: string; rate: number; source: string }) => {
      const { error } = await requireSupabase().from('fx_rates').insert(input);
      if (error) throw error;
    },
    onSuccess: () => invalidateRates(qc),
  });
}

export function useArchiveRate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => archiveRecord('fx_rates', id),
    onSuccess: () => invalidateRates(qc),
  });
}
