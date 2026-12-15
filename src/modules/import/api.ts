import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { describeError } from '../../lib/records';
import { requireSupabase } from '../../lib/supabase';
import { copy } from '../../copy/en';
import type { CleanRow, ImportKind, Issue } from './rules';

/**
 * Data access for the import screen. Everything runs as the signed-in person
 * through import_rows(), so the table rules apply; the database allows it to
 * management only.
 */

const issue = z.object({ row: z.number(), field: z.string(), code: z.string(), detail: z.string().nullable().optional() });
const report = z.object({
  errors: z.array(issue),
  warnings: z.array(issue),
  added: z.number().optional(),
  batch_id: z.string().optional(),
});
export type DbReport = { errors: Issue[]; warnings: Issue[]; added?: number };

async function callImport(kind: ImportKind, fileName: string, rows: CleanRow[], dryRun: boolean): Promise<DbReport> {
  const { data, error } = await requireSupabase().rpc('import_rows', { kind, file_name: fileName, rows, dry_run: dryRun });
  if (error) throw error;
  return report.parse(data) as DbReport;
}

/** The database half of the dry run. Changes nothing. */
export function useImportCheck() {
  return useMutation({
    mutationFn: ({ kind, fileName, rows }: { kind: ImportKind; fileName: string; rows: CleanRow[] }) => callImport(kind, fileName, rows, true),
  });
}

/** The load: every row in one transaction, or none. */
export function useImportLoad() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, fileName, rows }: { kind: ImportKind; fileName: string; rows: CleanRow[] }) => callImport(kind, fileName, rows, false),
    onSettled: () => qc.invalidateQueries(),
  });
}

const importRow = z.object({
  id: z.string(),
  kind: z.enum(['companies', 'contacts', 'cb_engagements', 'sem_engagements']),
  file_name: z.string(),
  row_count: z.number(),
  status: z.enum(['loaded', 'undone']),
  created_at: z.string(),
  undone_at: z.string().nullable(),
  created_by_name: z.string().nullable(),
  added_count: z.number(),
  live_count: z.number(),
});
export type ImportRow = z.infer<typeof importRow>;

export function useImportList() {
  return useQuery({
    queryKey: ['imports'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('import_list').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return z.array(importRow).parse(data);
    },
  });
}

export function useUndoImport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, total }: { id: string; total: number }) => {
      const { data, error } = await requireSupabase().rpc('undo_import', { batch: id, expected_total: total });
      if (error) throw error;
      return z.number().parse(data);
    },
    onSettled: () => qc.invalidateQueries(),
  });
}

/** Plain words for a refused load or undo. */
export function importErrorMessage(error: unknown): string {
  const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : '';
  const h = copy.import.history.errors;
  if (message.includes('ECUBE_IMPORT_HAS_CHILDREN')) return h.children;
  if (message.includes('ECUBE_IMPORT_COUNT_CHANGED')) return h.changed;
  if (message.includes('ECUBE_IMPORT_ALREADY_UNDONE')) return h.already;
  if (/ECUBE_IMPORT|check_violation|violates/.test(message)) return copy.import.loadError;
  return describeError(error);
}
