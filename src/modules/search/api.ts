import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import type { ExportList } from './exportLists';
import type { ExportRow } from './exporting';

/** Search, saved views and export. Every read uses the signed-in user's own access. */

const hit = z.object({
  kind: z.enum(['company', 'contact', 'engagement', 'activity', 'investor', 'candidate', 'compliance']),
  id: z.string(),
  title: z.string(),
  detail: z.string().nullable(),
  snippet: z.string().nullable(),
  track: z.enum(['cb', 'sem']).nullable(),
  link_id: z.string().nullable(),
  on_date: z.string().nullable(),
  rank: z.coerce.number(),
});
export type SearchHit = z.infer<typeof hit>;

export function useSearch(q: string) {
  const text = q.trim();
  return useQuery({
    queryKey: ['search', text],
    enabled: text.length >= 2,
    staleTime: 30_000,
    queryFn: async (): Promise<SearchHit[]> => {
      const { data, error } = await requireSupabase().rpc('search_all', { q: text });
      if (error) throw error;
      return z.array(hit).parse(data);
    },
  });
}

/** Everyone who can own a deal, and every stage, for reading words as filters. */
export function useWordContext() {
  return useQuery({
    queryKey: ['search', 'words'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const sb = requireSupabase();
      const [people, stages] = await Promise.all([
        sb.from('profiles').select('id, name').is('deleted_at', null).order('name'),
        sb.from('stages').select('id, name, track').eq('active', true).is('deleted_at', null).order('position'),
      ]);
      if (people.error) throw people.error;
      if (stages.error) throw stages.error;
      return {
        people: z.array(z.object({ id: z.string(), name: z.string() })).parse(people.data),
        stages: z.array(z.object({ id: z.string(), name: z.string(), track: z.enum(['cb', 'sem']) })).parse(stages.data),
      };
    },
  });
}

const savedView = z.object({ id: z.string(), page: z.string(), name: z.string(), query: z.string() });
export type SavedView = z.infer<typeof savedView>;

const viewsKey = (page: string) => ['saved_views', page] as const;

export function useSavedViews(page: string) {
  return useQuery({
    queryKey: viewsKey(page),
    queryFn: async (): Promise<SavedView[]> => {
      const { data, error } = await requireSupabase()
        .from('saved_views')
        .select('id, page, name, query')
        .eq('page', page)
        .is('deleted_at', null)
        .order('name');
      if (error) throw error;
      return z.array(savedView).parse(data);
    },
  });
}

export function useSaveView(page: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; query: string }) => {
      const { error } = await requireSupabase().from('saved_views').insert({ page, name: input.name.trim(), query: input.query });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: viewsKey(page) }),
  });
}

export function useArchiveView(page: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await requireSupabase().from('saved_views').update({ deleted_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: viewsKey(page) }),
  });
}

/** The rows of a list for a file, from the database (management only; recorded in the history). */
export async function exportRows(list: ExportList, ids: string[], format: 'csv' | 'xlsx', filters: string): Promise<ExportRow[]> {
  const { data, error } = await requireSupabase().rpc('export_rows', { list, ids, file_format: format, filters });
  if (error) throw error;
  return z.array(z.record(z.string(), z.unknown())).parse(data);
}
