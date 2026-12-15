import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';

/**
 * Monday review reads. One database view per widget; every total comes from
 * the view. The views return nothing to anyone but management.
 */

const num = z.coerce.number();
const maybe = z.coerce.number().nullable();
const rateSource = z.enum(['rates', 'setting']).nullable();

const pipelineRow = z.object({
  track: z.enum(['cb', 'sem']),
  stage_id: z.string(),
  stage_name: z.string(),
  stage_position: num,
  is_terminal: z.boolean(),
  deal_count: num,
  value_inr: num,
  no_amount_count: num,
  no_rate_count: num,
  usd_count: num,
  usd_amount: num,
  usd_value_inr: num,
  track_open_count: num,
  track_open_value_inr: num,
  all_usd_count: num,
  all_usd_amount: num,
  all_usd_value_inr: num,
  all_no_rate_count: num,
  all_no_amount_count: num,
  usd_inr: maybe,
  rate_source: rateSource,
  rate_as_of: z.string().nullable(),
  last_updated: z.string().nullable(),
});
export type PipelineRow = z.infer<typeof pipelineRow>;

const dealRow = z.object({
  id: z.string(),
  track: z.enum(['cb', 'sem']),
  company_name: z.string(),
  name: z.string().nullable(),
  owner_id: z.string(),
  owner_name: z.string(),
  stage_name: z.string(),
  freshness: z.string(),
  days_since_touch: maybe,
  next_action: z.string(),
  next_action_date: z.string().nullable(),
  is_stale: z.boolean(),
  is_overdue: z.boolean(),
  days_overdue: maybe,
  track_stale_count: num,
  track_overdue_count: num,
  last_updated: z.string().nullable(),
});
export type DealRow = z.infer<typeof dealRow>;

const taskRow = z.object({
  person_id: z.string(),
  person_name: z.string(),
  overdue_count: num,
  high_count: num,
  oldest_due_date: z.string(),
  most_days_overdue: num,
  total_overdue: num,
  last_updated: z.string().nullable(),
});
export type OverdueTasksRow = z.infer<typeof taskRow>;

const revenueRow = z.object({
  fy_start: num,
  month_no: num,
  month: z.string(),
  revenue_actual: maybe,
  revenue_budget: maybe,
  through_no: maybe,
  ytd_actual: maybe,
  ytd_budget: maybe,
  full_year_budget: maybe,
  ytd_variance: maybe,
  as_of: z.string(),
  is_sample: z.boolean(),
  file_name: z.string(),
  last_updated: z.string(),
});
export type RevenueRow = z.infer<typeof revenueRow>;

const cashRow = z.object({
  fy_start: num,
  cash_balance: maybe,
  cash_month: z.string().nullable(),
  as_of: z.string(),
  is_sample: z.boolean(),
  file_name: z.string(),
  last_updated: z.string(),
});
export type CashRow = z.infer<typeof cashRow>;

const eiRow = z.object({
  fy_start: num,
  month_no: num,
  month: z.string(),
  actual: num,
  planned: num,
  fy_actual: num,
  fy_planned: num,
  fy_no_rate_count: num,
  fy_usd_count: num,
  fy_percent_paid: maybe,
  commitment: maybe,
  usd_inr: maybe,
  rate_source: rateSource,
  rate_as_of: z.string().nullable(),
  last_updated: z.string().nullable(),
});
export type EiRow = z.infer<typeof eiRow>;

const complianceRow = z.object({
  authority: z.string().nullable(),
  overdue_count: num,
  due_soon_count: num,
  first_due_date: z.string().nullable(),
  total_overdue: num,
  total_due_soon: num,
  soon_days: num,
  last_updated: z.string().nullable(),
});
export type ComplianceRow = z.infer<typeof complianceRow>;

export const dashboardKeys = { all: ['dashboard'] as const };

function useView<T extends z.ZodTypeAny>(
  view: string,
  schema: T,
  opts: { fy?: number; order?: { column: string; ascending?: boolean }[] } = {},
) {
  return useQuery({
    queryKey: [...dashboardKeys.all, view, opts.fy ?? null],
    queryFn: async (): Promise<z.infer<T>[]> => {
      let q = requireSupabase().from(view).select('*');
      if (opts.fy !== undefined) q = q.eq('fy_start', opts.fy);
      for (const o of opts.order ?? []) q = q.order(o.column, { ascending: o.ascending ?? true, nullsFirst: false });
      const { data, error } = await q;
      if (error) throw error;
      return z.array(schema).parse(data);
    },
  });
}

export const usePipelineByStage = () =>
  useView('dash_pipeline_by_stage', pipelineRow, { order: [{ column: 'track' }, { column: 'stage_position' }] });

export const useDealsNeedingAction = () =>
  useView('dash_deals_needing_action', dealRow, {
    order: [{ column: 'days_overdue', ascending: false }, { column: 'days_since_touch', ascending: false }],
  });

export const useOverdueTasks = () =>
  useView('dash_overdue_tasks', taskRow, { order: [{ column: 'overdue_count', ascending: false }, { column: 'person_name' }] });

export const useRevenueBudget = (fy: number) => useView('dash_revenue_budget', revenueRow, { fy, order: [{ column: 'month_no' }] });

export const useCash = (fy: number) => useView('dash_cash', cashRow, { fy });

export const useEiPlan = (fy: number) => useView('dash_ei_plan', eiRow, { fy, order: [{ column: 'month_no' }] });

export const useCompliance = () =>
  useView('dash_compliance', complianceRow, { order: [{ column: 'overdue_count', ascending: false }, { column: 'first_due_date' }] });

/** Years that have revenue figures or EI payments, for the year selector. */
export function useDashboardYears() {
  return useQuery({
    queryKey: [...dashboardKeys.all, 'years'],
    queryFn: async (): Promise<number[]> => {
      const sb = requireSupabase();
      const [cash, ei] = await Promise.all([
        sb.from('dash_cash').select('fy_start'),
        sb.from('dash_ei_plan').select('fy_start').eq('month_no', 1),
      ]);
      if (cash.error) throw cash.error;
      if (ei.error) throw ei.error;
      const rows = z.array(z.object({ fy_start: num })).parse([...(cash.data ?? []), ...(ei.data ?? [])]);
      return rows.map((r) => r.fy_start);
    },
  });
}
