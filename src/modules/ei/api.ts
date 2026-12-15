import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { archiveRecord, restoreRecord } from '../../lib/records';
import { EI_KINDS, type PaymentInput } from './rules';

/** EI tracker reads and writes. The database lets only management see any of it. */

const payment = z.object({
  id: z.string(),
  investee: z.string(),
  month: z.string(),
  amount: z.coerce.number(),
  currency: z.enum(['INR', 'USD']),
  kind: z.enum(EI_KINDS),
  notes: z.string().nullable(),
  fy_start: z.number(),
  amount_inr: z.coerce.number().nullable(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
});
export type PaymentRow = z.infer<typeof payment>;

const summary = z.object({
  fy_start: z.number(),
  commitment: z.coerce.number().nullable(),
  disbursed: z.coerce.number(),
  planned: z.coerce.number(),
  percent_disbursed: z.coerce.number().nullable(),
  missing_rate: z.coerce.number(),
  actual_count: z.coerce.number(),
});
export type EiSummary = z.infer<typeof summary>;

const monthly = z.object({ month: z.string(), actual: z.coerce.number(), planned: z.coerce.number() });
export type EiMonth = z.infer<typeof monthly>;

export function useEiSummary() {
  return useQuery({
    queryKey: ['ei', 'summary'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('ei_summary').select('*').maybeSingle();
      if (error) throw error;
      return data ? summary.parse(data) : null;
    },
  });
}

export function useEiMonthly() {
  return useQuery({
    queryKey: ['ei', 'monthly'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('ei_monthly').select('*').order('month');
      if (error) throw error;
      return z.array(monthly).parse(data);
    },
  });
}

export function useEiPayments(archived: boolean) {
  return useQuery({
    queryKey: ['ei', 'list', archived],
    queryFn: async () => {
      let q = requireSupabase().from('ei_list').select('*').order('month', { ascending: false }).order('investee');
      q = archived ? q.not('deleted_at', 'is', null) : q.is('deleted_at', null);
      const { data, error } = await q;
      if (error) throw error;
      return z.array(payment).parse(data);
    },
  });
}

function useInvalidate() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: ['ei'] }), qc.invalidateQueries({ queryKey: ['admin'] })]);
}

export function useSavePayment() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: PaymentInput }) => {
      const db = requireSupabase().from('ei_disbursements');
      const { data, error } = id ? await db.update(input).eq('id', id).select('id') : await db.insert(input).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
    },
    onSuccess: invalidate,
  });
}

export function useArchivePayment() {
  const invalidate = useInvalidate();
  return {
    archive: async (id: string) => {
      await archiveRecord('ei_disbursements', id);
      await invalidate();
    },
    restore: async (id: string) => {
      await restoreRecord('ei_disbursements', id);
      await invalidate();
    },
  };
}
