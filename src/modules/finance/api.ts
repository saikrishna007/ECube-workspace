import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { archiveRecord, describeError, restoreRecord } from '../../lib/records';
import { copy } from '../../copy/en';
import type { SnapshotRow, Source } from './rules';

/**
 * Finance reads and writes. Every total comes from a database view; the
 * Statement of accounts views return nothing to the team.
 */

const num = z.coerce.number();
const maybe = z.coerce.number().nullable();
const months = z.array(z.coerce.number().nullable()).length(12);

const current = z.object({
  id: z.string(),
  source: z.enum(['financials', 'statement_of_accounts']),
  fy_start: z.number(),
  as_of: z.string(),
  fetched_at: z.string(),
  file_name: z.string(),
  is_sample: z.boolean(),
  uploaded_by_name: z.string().nullable(),
  through_no: z.number().nullable(),
  through_month: z.string().nullable(),
  age_days: z.number(),
  stale_days: z.number(),
  is_stale: z.boolean(),
});
export type CurrentSnapshot = z.infer<typeof current>;

function useView<T extends z.ZodTypeAny>(key: string[], view: string, schema: T, order?: string) {
  return useQuery({
    queryKey: ['finance', ...key],
    queryFn: async (): Promise<z.infer<T>[]> => {
      let q = requireSupabase().from(view).select('*');
      if (order) q = q.order(order);
      const { data, error } = await q;
      if (error) throw error;
      return z.array(schema).parse(data);
    },
  });
}

/** The snapshot in use for each sheet the person may see. */
export function useCurrentSnapshots() {
  return useView(['current'], 'snapshot_current', current);
}

const summary = z.object({
  snapshot_id: z.string(),
  revenue_ytd_actual: maybe,
  revenue_ytd_budget: maybe,
  revenue_full_year_budget: maybe,
  revenue_variance: maybe,
  ebitda_ytd_actual: maybe,
  ebitda_ytd_budget: maybe,
  ebitda_variance: maybe,
  cash_balance: maybe,
  cash_month: z.string().nullable(),
  pipeline_value: maybe,
  pipeline_name: z.string().nullable(),
});
export type FinancialsSummary = z.infer<typeof summary>;

export function useFinancialsSummary() {
  return useView(['financials', 'summary'], 'financials_summary', summary);
}

const monthRow = z.object({
  month_no: z.number(),
  month: z.string(),
  revenue_actual: maybe,
  revenue_budget: maybe,
  ebitda_actual: maybe,
  ebitda_budget: maybe,
});
export type FinancialsMonth = z.infer<typeof monthRow>;

export function useFinancialsMonthly() {
  return useView(['financials', 'monthly'], 'financials_monthly', monthRow, 'month_no');
}

const unit = z.object({ name: z.string(), line_no: z.number(), ytd_actual: maybe, ytd_budget: maybe });
export type FinancialsUnit = z.infer<typeof unit>;

export function useFinancialsUnits() {
  return useView(['financials', 'units'], 'financials_units', unit, 'line_no');
}

const deal = z.object({ line_no: z.number(), company: z.string(), engagement: z.string().nullable(), value: num });
export type FinancialsDeal = z.infer<typeof deal>;

export function useFinancialsDeals() {
  return useView(['financials', 'deals'], 'financials_deals', deal, 'line_no');
}

const figures = {
  actual_months: months,
  budget_months: months,
  ytd_actual: maybe,
  ytd_budget: maybe,
  full_year_budget: maybe,
  variance: maybe,
};
const soaLine = z.object({ section: z.string(), line: z.string(), line_no: z.number(), ...figures });
export type SoaLine = z.infer<typeof soaLine>;
const soaTotal = z.object({ key: z.string(), position: z.number(), ...figures });
export type SoaTotal = z.infer<typeof soaTotal>;

export function useSoaLines() {
  return useView(['soa', 'lines'], 'soa_lines', soaLine, 'line_no');
}

export function useSoaTotals() {
  return useView(['soa', 'totals'], 'soa_totals', soaTotal, 'position');
}

const bank = z.object({
  opening_balance: maybe,
  equity_raised: maybe,
  closing_balance: maybe,
  closing_month: z.string().nullable(),
  other_movement: maybe,
});
export type SoaBank = z.infer<typeof bank>;

export function useSoaBank() {
  return useView(['soa', 'bank'], 'soa_bank', bank);
}

const mismatch = z.object({
  kind: z.enum(['cash_balance', 'revenue', 'ebitda', 'deal', 'deal_not_found', 'deal_many', 'deal_no_amount']),
  type: z.string().nullable(),
  month: z.string().nullable(),
  name: z.string().nullable(),
  financials_value: maybe,
  other_value: maybe,
  difference: maybe,
  other_source: z.string(),
  engagement_id: z.string().nullable(),
  track: z.string().nullable(),
});
export type Mismatch = z.infer<typeof mismatch>;

/** Management only; the team gets an empty list from the database. */
export function useMismatches(enabled = true) {
  return useQuery({
    queryKey: ['finance', 'mismatches'],
    enabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('finance_mismatches').select('*');
      if (error) throw error;
      return z.array(mismatch).parse(data);
    },
  });
}

// ---------- Uploads (management) ----------

const upload = z.object({
  id: z.string(),
  source: z.enum(['financials', 'statement_of_accounts']),
  fy_start: z.number(),
  as_of: z.string(),
  file_name: z.string(),
  is_sample: z.boolean(),
  fetched_at: z.string(),
  deleted_at: z.string().nullable(),
  profiles: z.object({ name: z.string() }).nullable(),
});
export type UploadRow = z.infer<typeof upload>;

export function useUploads() {
  return useQuery({
    queryKey: ['finance', 'uploads'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('sheet_snapshots')
        .select('id, source, fy_start, as_of, file_name, is_sample, fetched_at, deleted_at, profiles(name)')
        .order('fetched_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return z.array(upload).parse(data);
    },
  });
}

export interface UploadInput {
  source: Source;
  fy_start: number;
  as_of: string;
  rows: SnapshotRow[];
  file_name: string;
  is_sample: boolean;
}

export function useUploadSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UploadInput) => {
      const { error } = await requireSupabase().from('sheet_snapshots').insert(input);
      if (error) throw error;
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['finance'] }),
  });
}

export function useArchiveSnapshot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, restore }: { id: string; restore: boolean }) => (restore ? restoreRecord('sheet_snapshots', id) : archiveRecord('sheet_snapshots', id)),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['finance'] }),
  });
}

/** Plain words for what the database refused. */
export function uploadErrorMessage(error: unknown): string {
  const e = copy.finance.upload.errors;
  const obj = error && typeof error === 'object' ? (error as { message?: unknown; details?: unknown }) : {};
  const message = String(obj.message ?? '');
  if (message.includes('ECUBE_SNAPSHOT_ROWS')) return e.rows(String(obj.details ?? ''));
  if (message.includes('ECUBE_SNAPSHOT_FUTURE')) return e.future;
  if (message.includes('ECUBE_SNAPSHOT_DATE') || message.includes('sheet_snapshots_as_of')) return e.date;
  if (message.includes('ECUBE_SNAPSHOT_FIXED')) return e.fixed;
  if (/row-level security|permission denied/i.test(message)) return e.notPermitted;
  return describeError(error);
}
