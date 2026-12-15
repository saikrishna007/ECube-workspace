import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { archiveRecord } from '../../lib/records';

/**
 * US dollar to rupee rates. The database decides which rate is in use
 * (fx_current: the newest stored rate, else the usd_inr setting); screens show
 * that rate and where it came from next to rupee figures.
 */

const current = z.object({
  rate: z.coerce.number().nullable(),
  source: z.enum(['rates', 'setting']).nullable(),
  as_of: z.string().nullable(),
});
export type CurrentRate = z.infer<typeof current>;

export function useCurrentRate() {
  return useQuery({
    queryKey: ['fx', 'current'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('fx_current').select('rate, source, as_of').maybeSingle();
      if (error) throw error;
      const row = data ? current.parse(data) : { rate: null, source: null, as_of: null };
      return row.rate !== null && row.rate > 0 ? row : { rate: null, source: null, as_of: null };
    },
    staleTime: 10 * 60_000,
  });
}

const rateRow = z.object({
  id: z.string(),
  rate_date: z.string(),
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
        .select('id, rate_date, rate, source, fetched_at')
        .is('deleted_at', null)
        .order('rate_date', { ascending: false })
        .limit(30);
      if (error) throw error;
      return z.array(rateRow).parse(data);
    },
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
