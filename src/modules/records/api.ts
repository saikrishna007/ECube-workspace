import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { archiveRecord, restoreRecord } from '../../lib/records';
import type { BaseRow, RecordDef } from './types';

/**
 * Data access for the management record modules. Every call runs as the
 * signed-in user, so the database rules apply: the team gets nothing back.
 */

export function useRecordList<R extends BaseRow>(def: RecordDef<R>, archived: boolean) {
  return useQuery({
    queryKey: [def.id, 'list', archived],
    queryFn: async () => {
      let q = requireSupabase().from(def.view).select('*');
      q = archived ? q.not('deleted_at', 'is', null) : q.is('deleted_at', null);
      const { data, error } = await q;
      if (error) throw error;
      return z.array(def.schema).parse(data);
    },
  });
}

export function useRecord<R extends BaseRow>(def: RecordDef<R>, id: string) {
  return useQuery({
    queryKey: [def.id, 'one', id],
    enabled: id !== '',
    queryFn: async () => {
      const { data, error } = await requireSupabase().from(def.view).select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? def.schema.parse(data) : null;
    },
  });
}

function useInvalidate(id: string) {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: [id] }), qc.invalidateQueries({ queryKey: ['history'] }), qc.invalidateQueries({ queryKey: ['admin'] })]);
}

/** Adds (id null) or changes a record. Returns its id. */
export function useSaveRecord<R extends BaseRow>(def: RecordDef<R>) {
  const invalidate = useInvalidate(def.id);
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: Record<string, unknown> }): Promise<string> => {
      const db = requireSupabase().from(def.table);
      const { data, error } = id ? await db.update(input).eq('id', id).select('id') : await db.insert(input).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
      return data[0].id as string;
    },
    onSuccess: invalidate,
  });
}

export function useArchiveRecord<R extends BaseRow>(def: RecordDef<R>) {
  const invalidate = useInvalidate(def.id);
  return {
    archive: async (id: string) => {
      await archiveRecord(def.table, id);
      await invalidate();
    },
    restore: async (id: string) => {
      await restoreRecord(def.table, id);
      await invalidate();
    },
  };
}

const person = z.object({ id: z.string(), name: z.string(), email: z.string() });
export type ManagementPerson = { id: string; name: string };

/** People who can own management records: management members who can still sign in. */
export function useManagementPeople() {
  return useQuery({
    queryKey: ['people', 'management'],
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<ManagementPerson[]> => {
      const db = requireSupabase();
      const [profiles, users] = await Promise.all([
        db.from('profiles').select('id, name, email').is('deleted_at', null).order('name'),
        db.from('allowed_users').select('email').eq('role', 'management').is('deleted_at', null),
      ]);
      if (profiles.error) throw profiles.error;
      if (users.error) throw users.error;
      const managers = new Set(z.array(z.object({ email: z.string() })).parse(users.data).map((u) => u.email));
      return z
        .array(person)
        .parse(profiles.data)
        .filter((p) => managers.has(p.email.toLowerCase()))
        .map(({ id, name }) => ({ id, name }));
    },
  });
}
