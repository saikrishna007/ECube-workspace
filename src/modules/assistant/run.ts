import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { todayKey } from '../../lib/format';
import { requireSupabase } from '../../lib/supabase';
import { RESULT_LIMIT, RESULT_MAX, type Plan } from '../../ai/menu';

/**
 * Runs a checked search plan with the signed-in person's own login. Each kind
 * has one fixed query: the plan only fills in its filters, so nothing the
 * model wrote can become a query. The database rules apply as usual.
 */

export interface ResultRow {
  id: string;
  title: string;
  detail: string;
  link: string | null;
}

export type SearchPlan = Extract<Plan, { kind: 'engagements' | 'tasks' | 'activities' | 'companies' }>;

export function isSearchPlan(plan: Plan): plan is SearchPlan {
  return plan.kind === 'engagements' || plan.kind === 'tasks' || plan.kind === 'activities' || plan.kind === 'companies';
}

/** Escapes words used inside a PostgREST "ilike" pattern. */
const like = (s: string) => `%${s.replace(/[%_\\,()]/g, ' ').trim()}%`;

const dealRow = z.object({
  id: z.string(),
  track: z.enum(['cb', 'sem']),
  name: z.string().nullable(),
  company_name: z.string(),
  stage_name: z.string(),
  owner_name: z.string(),
  freshness: z.string().nullable(),
  amount: z.coerce.number().nullable(),
  currency: z.string().nullable(),
  next_action: z.string().nullable(),
  next_action_date: z.string().nullable(),
});
const taskRow = z.object({ id: z.string(), title: z.string(), status: z.string(), priority: z.string(), due_date: z.string().nullable(), owner_id: z.string() });
const activityRow = z.object({
  id: z.string(),
  type: z.string(),
  date: z.string(),
  title: z.string(),
  track: z.enum(['cb', 'sem']).nullable(),
  engagement_id: z.string().nullable(),
  company_name: z.string().nullable(),
});
const companyRow = z.object({ id: z.string(), name: z.string(), sector: z.string().nullable() });

export type Rows =
  | { kind: 'engagements'; rows: z.infer<typeof dealRow>[] }
  | { kind: 'tasks'; rows: z.infer<typeof taskRow>[] }
  | { kind: 'activities'; rows: z.infer<typeof activityRow>[] }
  | { kind: 'companies'; rows: z.infer<typeof companyRow>[] };

export async function runPlan(plan: SearchPlan, today = todayKey()): Promise<Rows> {
  const sb = requireSupabase();
  switch (plan.kind) {
    case 'engagements': {
      let q = sb
        .from('engagement_list')
        .select('id, track, name, company_name, stage_name, owner_name, freshness, amount, currency, next_action, next_action_date')
        .is('deleted_at', null);
      if (plan.track) q = q.eq('track', plan.track);
      if (plan.stage) q = q.eq('stage_name', plan.stage);
      if (plan.owner) q = q.eq('owner_id', plan.owner.id);
      if (plan.company.id) q = q.eq('company_id', plan.company.id);
      else if (plan.company.text) q = q.ilike('company_name', like(plan.company.text));
      if (plan.freshness) q = q.eq('freshness', plan.freshness);
      if (plan.staleDaysOver) q = q.gt('days_since_touch', plan.staleDaysOver);
      // A currency named: compare in that currency. Otherwise compare the value in rupees.
      const amountCol = plan.currency ? 'amount' : 'amount_inr';
      if (plan.currency && (plan.valueMin !== null || plan.valueMax !== null)) q = q.eq('currency', plan.currency);
      if (plan.valueMin !== null) q = q.gte(amountCol, plan.valueMin);
      if (plan.valueMax !== null) q = q.lte(amountCol, plan.valueMax);
      if (plan.sort === 'value') q = q.order('amount_inr', { ascending: false, nullsFirst: false });
      else if (plan.sort === 'last_touched') q = q.order('last_touched_at', { ascending: true });
      else q = q.order('next_action_date', { ascending: true, nullsFirst: false });
      const { data, error } = await q.limit(Math.min(plan.limit, RESULT_MAX));
      if (error) throw error;
      return { kind: 'engagements', rows: z.array(dealRow).parse(data) };
    }
    case 'tasks': {
      let q = sb.from('tasks').select('id, title, status, priority, due_date, owner_id').is('deleted_at', null);
      if (plan.owner) q = q.eq('owner_id', plan.owner.id);
      if (plan.status === 'open') q = q.neq('status', 'done');
      else if (plan.status) q = q.eq('status', plan.status);
      if (plan.priority) q = q.eq('priority', plan.priority);
      if (plan.dueFrom) q = q.gte('due_date', plan.dueFrom);
      if (plan.dueTo) q = q.lte('due_date', plan.dueTo);
      if (plan.overdue) q = q.lt('due_date', today).neq('status', 'done');
      const { data, error } = await q.order('due_date', { ascending: true, nullsFirst: false }).limit(RESULT_MAX);
      if (error) throw error;
      return { kind: 'tasks', rows: z.array(taskRow).parse(data) };
    }
    case 'activities': {
      let q = sb.from('activity_list').select('id, type, date, title, track, engagement_id, company_name');
      if (plan.company.name) q = q.eq('company_name', plan.company.name);
      else if (plan.company.text) q = q.ilike('company_name', like(plan.company.text));
      if (plan.type) q = q.eq('type', plan.type);
      if (plan.from) q = q.gte('date', plan.from);
      if (plan.to) q = q.lte('date', plan.to);
      if (plan.person) q = q.contains('people', [plan.person]);
      const { data, error } = await q.order('date', { ascending: false }).limit(RESULT_MAX);
      if (error) throw error;
      return { kind: 'activities', rows: z.array(activityRow).parse(data) };
    }
    case 'companies': {
      let q = sb.from('companies').select('id, name, sector').is('deleted_at', null);
      if (plan.nameContains) q = q.ilike('name', like(plan.nameContains));
      if (plan.sector) q = q.ilike('sector', like(plan.sector));
      const { data, error } = await q.order('name').limit(RESULT_MAX);
      if (error) throw error;
      return { kind: 'companies', rows: z.array(companyRow).parse(data) };
    }
  }
}

export function usePlanResults(plan: SearchPlan | null) {
  return useQuery({
    queryKey: ['ai-plan', plan],
    enabled: plan !== null,
    staleTime: 30_000,
    queryFn: () => runPlan(plan as SearchPlan),
  });
}

export { RESULT_LIMIT };

/** Open deals of one company the person can see, for Ask and Draft. */
export function useCompanyDeals(companyId: string | null, track: 'cb' | 'sem' | null) {
  return useQuery({
    queryKey: ['ai-company-deals', companyId, track],
    enabled: companyId !== null,
    staleTime: 30_000,
    queryFn: async () => {
      let q = requireSupabase()
        .from('engagement_list')
        .select('id, track, name, company_name, stage_name, stage_is_terminal')
        .eq('company_id', companyId as string)
        .is('deleted_at', null);
      if (track) q = q.eq('track', track);
      const { data, error } = await q.order('stage_is_terminal').order('updated_at', { ascending: false });
      if (error) throw error;
      return z
        .array(z.object({ id: z.string(), track: z.enum(['cb', 'sem']), name: z.string().nullable(), company_name: z.string(), stage_name: z.string(), stage_is_terminal: z.boolean() }))
        .parse(data);
    },
  });
}
