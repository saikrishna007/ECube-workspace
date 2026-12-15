import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import type { AuditRow } from './rules';

/** Change history reads. The database lets only management read it. */

const json = z.record(z.string(), z.unknown()).nullable();
const auditRow = z.object({
  id: z.number(),
  table_name: z.string(),
  record_id: z.string(),
  action: z.enum(['insert', 'update', 'archive', 'restore', 'reassign', 'export']),
  changed_by: z.string().nullable(),
  changed_by_name: z.string().nullable(),
  changed_at: z.string(),
  changed_fields: z.array(z.string()),
  old_values: json,
  new_values: json,
});

export function useRecordHistory(table: string, id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['history', table, id],
    enabled,
    queryFn: async (): Promise<AuditRow[]> => {
      const { data, error } = await requireSupabase()
        .from('audit_list')
        .select('id, table_name, record_id, action, changed_by, changed_by_name, changed_at, changed_fields, old_values, new_values')
        .eq('table_name', table)
        .eq('record_id', id)
        .order('changed_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      return z.array(auditRow).parse(data);
    },
  });
}

export function useTableHistory(tables: string[]) {
  return useQuery({
    queryKey: ['history', 'tables', ...tables],
    queryFn: async (): Promise<AuditRow[]> => {
      const { data, error } = await requireSupabase()
        .from('audit_list')
        .select('id, table_name, record_id, action, changed_by, changed_by_name, changed_at, changed_fields, old_values, new_values')
        .in('table_name', tables)
        .order('changed_at', { ascending: false })
        .limit(300);
      if (error) throw error;
      return z.array(auditRow).parse(data);
    },
  });
}

/** Names for ids that appear in history: people, stages and companies, archived ones included. */
export function useNameLookups(enabled = true) {
  return useQuery({
    queryKey: ['history', 'names'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const db = requireSupabase();
      const [people, stages, companies] = await Promise.all([
        db.from('profiles').select('id, name'),
        db.from('stages').select('id, name'),
        db.from('companies').select('id, name'),
      ]);
      for (const r of [people, stages, companies]) if (r.error) throw r.error;
      const toMap = (rows: unknown) => new Map(z.array(z.object({ id: z.string(), name: z.string() })).parse(rows).map((r) => [r.id, r.name]));
      return { people: toMap(people.data), stages: toMap(stages.data), companies: toMap(companies.data) };
    },
  });
}
