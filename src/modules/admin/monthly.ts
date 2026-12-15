/**
 * Admin → Monthly check: database size against the free limit, the largest
 * tables, each person's last sign-in and last visit, and how many people
 * opened each module in recent weeks. Reads monthly_check() and
 * usage_weekly, both management only. Pure helpers first, then the reads.
 */
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { addDays, formatNumberIN, mondayOf } from '../../lib/format';
import { requireSupabase } from '../../lib/supabase';
import type { VisitModule } from '../../app/visits';

/** Monday keys of the last n weeks, oldest first, ending with this week. */
export function lastWeeks(today: string, n: number): string[] {
  const thisWeek = mondayOf(today);
  return Array.from({ length: n }, (_, i) => addDays(thisWeek, -7 * (n - 1 - i)));
}

/** "12.4 MB", "820 KB", in Indian number style. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = Math.round((bytes / (1024 * 1024)) * 10) / 10;
    return `${formatNumberIN(mb, Number.isInteger(mb) ? 0 : 1)} MB`;
  }
  if (bytes >= 1024) return `${formatNumberIN(Math.round(bytes / 1024))} KB`;
  return `${formatNumberIN(bytes)} bytes`;
}

/** Share of the free database limit used, 0 to 100, and how worried to be. */
export function sizeLevel(bytes: number, limit: number): { percent: number; tone: 'success' | 'warning' | 'danger' } {
  const percent = limit > 0 ? Math.min(100, Math.round((bytes / limit) * 1000) / 10) : 0;
  return { percent, tone: percent >= 90 ? 'danger' : percent >= 70 ? 'warning' : 'success' };
}

export interface UsageRow {
  week_start: string;
  module: string;
  people: number;
  visits: number;
}

export interface UsageLine {
  module: VisitModule;
  /** People who opened it in each week, in the order of the weeks given. */
  people: number[];
  visits: number[];
}

/** One line per module in the order given, with each week's people and visits; missing weeks are 0. */
export function usageGrid(rows: UsageRow[], weeks: string[], modules: VisitModule[]): UsageLine[] {
  const at = new Map(rows.map((r) => [`${r.module}|${r.week_start}`, r]));
  return modules.map((module) => ({
    module,
    people: weeks.map((w) => at.get(`${module}|${w}`)?.people ?? 0),
    visits: weeks.map((w) => at.get(`${module}|${w}`)?.visits ?? 0),
  }));
}

const monthlyShape = z.object({
  database_bytes: z.coerce.number(),
  limit_bytes: z.coerce.number(),
  largest_tables: z.array(z.object({ table: z.string(), bytes: z.coerce.number() })),
  people: z.array(
    z.object({
      name: z.string(),
      role: z.enum(['management', 'team']),
      active: z.boolean(),
      last_sign_in: z.string().nullable(),
      last_visit: z.string().nullable(),
    }),
  ),
});
export type MonthlyCheck = z.infer<typeof monthlyShape>;

export function useMonthlyCheck() {
  return useQuery({
    queryKey: ['admin', 'monthly'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc('monthly_check');
      if (error) throw error;
      return monthlyShape.parse(data);
    },
  });
}

const usageShape = z.array(z.object({ week_start: z.string(), module: z.string(), people: z.coerce.number(), visits: z.coerce.number() }));

export function useWeeklyUsage(fromWeek: string) {
  return useQuery({
    queryKey: ['admin', 'usage', fromWeek],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('usage_weekly').select('week_start, module, people, visits').gte('week_start', fromWeek);
      if (error) throw error;
      return usageShape.parse(data);
    },
  });
}
