import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { restoreRecord } from '../../lib/records';
import { requireSupabase } from '../../lib/supabase';
import type { SettingKey, UserInput } from './rules';
import { AI_SETTING_KEYS, aiDayStart, readAiSettings, type AiSettingKey } from '../../ai/settings';

/** Data access for the admin area. The database allows all of this to management only. */

function useInvalidate(...keys: string[][]) {
  const qc = useQueryClient();
  return async () => {
    await Promise.all([...keys, ['history']].map((k) => qc.invalidateQueries({ queryKey: k })));
  };
}

function assertChanged(data: unknown[] | null) {
  if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
}

// ---------- People ----------

const userRow = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  role: z.enum(['management', 'team']),
  deleted_at: z.string().nullable(),
});
export type UserRow = z.infer<typeof userRow> & { profileId: string | null };

const profileRow = z.object({ id: z.string(), email: z.string(), name: z.string() });
export type ProfileRow = z.infer<typeof profileRow>;

export function useUsers() {
  return useQuery({
    queryKey: ['admin', 'users'],
    queryFn: async (): Promise<UserRow[]> => {
      const db = requireSupabase();
      const [users, profiles] = await Promise.all([
        db.from('allowed_users').select('id, email, name, role, deleted_at').order('name'),
        db.from('profiles').select('id, email, name'),
      ]);
      if (users.error) throw users.error;
      if (profiles.error) throw profiles.error;
      const byEmail = new Map(z.array(profileRow).parse(profiles.data).map((p) => [p.email.toLowerCase(), p.id]));
      return z
        .array(userRow)
        .parse(users.data)
        .map((u) => ({ ...u, profileId: byEmail.get(u.email) ?? null }));
    },
  });
}

/** Everyone who has ever signed in, with whether they can still sign in. */
export function useProfiles() {
  return useQuery({
    queryKey: ['admin', 'profiles'],
    queryFn: async () => {
      const db = requireSupabase();
      const [profiles, users] = await Promise.all([
        db.from('profiles').select('id, email, name').order('name'),
        db.from('allowed_users').select('email').is('deleted_at', null),
      ]);
      if (profiles.error) throw profiles.error;
      if (users.error) throw users.error;
      const live = new Set(z.array(z.object({ email: z.string() })).parse(users.data).map((u) => u.email));
      return z
        .array(profileRow)
        .parse(profiles.data)
        .map((p) => ({ ...p, active: live.has(p.email.toLowerCase()) }));
    },
  });
}

export function useSaveUser() {
  const invalidate = useInvalidate(['admin'], ['people']);
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: UserInput }) => {
      const db = requireSupabase().from('allowed_users');
      // The email is fixed once added, so an edit changes only the name and role.
      const { data, error } = id
        ? await db.update({ name: input.name, role: input.role }).eq('id', id).select('id')
        : await db.insert(input).select('id');
      if (error) throw error;
      assertChanged(data);
    },
    onSuccess: invalidate,
  });
}

export function useSetUserAccess() {
  const invalidate = useInvalidate(['admin'], ['people']);
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const { data, error } = await requireSupabase()
        .from('allowed_users')
        .update({ deleted_at: active ? null : new Date().toISOString() })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      assertChanged(data);
    },
    onSuccess: invalidate,
  });
}

// ---------- Settings ----------

const settingRow = z.object({ key: z.string(), value: z.unknown(), description: z.string() });

export function useSettings() {
  return useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('settings').select('key, value, description').is('deleted_at', null);
      if (error) throw error;
      const out: Partial<Record<string, number | null>> = {};
      for (const row of z.array(settingRow).parse(data)) out[row.key] = typeof row.value === 'number' ? row.value : null;
      return out;
    },
  });
}

export function useSaveSetting() {
  const invalidate = useInvalidate(['admin'], ['engagements'], ['today'], ['settings'], ['companies'], ['ei'], ['fx'], ['finance']);
  return useMutation({
    mutationFn: async ({ key, value }: { key: SettingKey; value: number | null }) => {
      const { data, error } = await requireSupabase().from('settings').update({ value }).eq('key', key).select('key');
      if (error) throw error;
      assertChanged(data);
    },
    onSuccess: invalidate,
  });
}

// ---------- AI settings ----------

export function useAiSettings() {
  return useQuery({
    queryKey: ['admin', 'ai-settings'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('settings').select('key, value, description').in('key', [...AI_SETTING_KEYS]).is('deleted_at', null);
      if (error) throw error;
      const out: Record<string, unknown> = {};
      for (const row of z.array(settingRow).parse(data)) out[row.key] = row.value;
      return readAiSettings(out);
    },
  });
}

/** Saves each changed AI setting; the database checks each value again. */
export function useSaveAiSettings() {
  const invalidate = useInvalidate(['admin']);
  return useMutation({
    mutationFn: async (values: Partial<Record<AiSettingKey, boolean | string | number>>) => {
      for (const [key, value] of Object.entries(values)) {
        const { data, error } = await requireSupabase().from('settings').update({ value }).eq('key', key).select('key');
        if (error) throw error;
        assertChanged(data);
      }
    },
    onSuccess: invalidate,
  });
}

/** AI calls everyone made today (management reads all calls). */
export function useAiCallsToday() {
  return useQuery({
    queryKey: ['admin', 'ai-today'],
    queryFn: async () => {
      const { count, error } = await requireSupabase()
        .from('ai_usage')
        .select('id', { count: 'exact', head: true })
        .gte('started_at', aiDayStart().toISOString())
        .is('deleted_at', null);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

// ---------- Archived records ----------

const archivedRow = z.object({
  table_name: z.string(),
  id: z.string(),
  label: z.string(),
  detail: z.string().nullable(),
  deleted_at: z.string(),
  archived_by_name: z.string().nullable(),
});
export type ArchivedRow = z.infer<typeof archivedRow>;

export function useArchivedRecords() {
  return useQuery({
    queryKey: ['admin', 'archived'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('archived_records')
        .select('table_name, id, label, detail, deleted_at, archived_by_name')
        .order('deleted_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return z.array(archivedRow).parse(data);
    },
  });
}

export function useRestoreRecord() {
  const invalidate = useInvalidate(['admin'], ['companies'], ['engagements'], ['activities'], ['today'], ['investors'], ['candidates'], ['compliance'], ['ei']);
  return useMutation({
    mutationFn: async ({ table, id }: { table: string; id: string }) => restoreRecord(table, id),
    onSuccess: invalidate,
  });
}

// ---------- Reassign ----------

export function useReassignCounts(person: string) {
  return useQuery({
    queryKey: ['admin', 'reassign', person],
    enabled: person !== '',
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc('reassign_counts', { person });
      if (error) throw error;
      const row = z
        .array(
          z.object({
            companies: z.coerce.number(),
            engagements: z.coerce.number(),
            investors: z.coerce.number(),
            candidates: z.coerce.number(),
            compliance: z.coerce.number(),
          }),
        )
        .parse(data)[0];
      return row ?? { companies: 0, engagements: 0, investors: 0, candidates: 0, compliance: 0 };
    },
  });
}

export function useReassign() {
  const invalidate = useInvalidate(['admin'], ['companies'], ['engagements'], ['today'], ['investors'], ['candidates'], ['compliance']);
  return useMutation({
    mutationFn: async (args: { from: string; to: string; total: number }) => {
      const { data, error } = await requireSupabase().rpc('reassign_owner', {
        from_person: args.from,
        to_person: args.to,
        expected_total: args.total,
      });
      if (error) throw error;
      return z.coerce.number().parse(data);
    },
    onSuccess: invalidate,
  });
}

// ---------- Feedback ----------

const feedbackRow = z.object({
  id: z.string(),
  page: z.string(),
  message: z.string(),
  status: z.enum(['new', 'done']),
  created_at: z.string(),
  sent_by_name: z.string().nullable(),
});
export type FeedbackRow = z.infer<typeof feedbackRow>;

export function useFeedbackList() {
  return useQuery({
    queryKey: ['admin', 'feedback'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('feedback_list')
        .select('id, page, message, status, created_at, sent_by_name')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return z.array(feedbackRow).parse(data);
    },
  });
}

export function useSetFeedbackStatus() {
  const invalidate = useInvalidate(['admin']);
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'new' | 'done' }) => {
      const { data, error } = await requireSupabase().from('feedback').update({ status }).eq('id', id).select('id');
      if (error) throw error;
      assertChanged(data);
    },
    onSuccess: invalidate,
  });
}
