import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { archiveRecord, restoreRecord } from '../../lib/records';
import { AREAS, FREQUENCIES, HEALTH_STATES, KINDS, type SourceInput, type TopicInput } from './rules';

/** Outside watcher sources and topics. Management only (database rules, migration 023). */

const sourceRow = z.object({
  id: z.string(),
  name: z.string(),
  area: z.enum(AREAS),
  url: z.string(),
  kind: z.enum(KINDS),
  frequency: z.enum(FREQUENCIES),
  enabled: z.boolean(),
  terms_checked_on: z.string().nullable(),
  notes: z.string().nullable(),
  deleted_at: z.string().nullable(),
});
export type SourceRow = z.infer<typeof sourceRow>;

const healthRow = z.object({
  source_id: z.string(),
  name: z.string(),
  enabled: z.boolean(),
  state: z.enum(HEALTH_STATES),
  ran_at: z.string().nullable(),
  last_success_at: z.string().nullable(),
  last_error: z.string().nullable(),
  items_last_run: z.coerce.number().nullable(),
  entries_seen: z.coerce.number().nullable(),
  newest_entry_at: z.string().nullable(),
  robots_blocked: z.boolean().nullable(),
  outcome: z.string().nullable(),
  late: z.boolean().nullable(),
});
export type HealthRow = z.infer<typeof healthRow>;
const HEALTH_COLUMNS =
  'source_id, name, enabled, state, ran_at, last_success_at, last_error, items_last_run, entries_seen, newest_entry_at, robots_blocked, outcome, late';

const topicRow = z.object({
  id: z.string(),
  topic: z.string(),
  keywords: z.array(z.string()),
  area: z.enum(AREAS),
  owner_id: z.string().nullable(),
  notes: z.string().nullable(),
  deleted_at: z.string().nullable(),
});
export type TopicRow = z.infer<typeof topicRow>;

export function useSources() {
  return useQuery({
    queryKey: ['watcher', 'sources'],
    queryFn: async () => {
      const db = requireSupabase();
      const [sources, health] = await Promise.all([
        db.from('external_sources').select('id, name, area, url, kind, frequency, enabled, terms_checked_on, notes, deleted_at').order('name'),
        db.from('source_health').select(HEALTH_COLUMNS),
      ]);
      if (sources.error) throw sources.error;
      if (health.error) throw health.error;
      const byId = new Map(z.array(healthRow).parse(health.data).map((h) => [h.source_id, h]));
      return z.array(sourceRow).parse(sources.data).map((s) => ({ ...s, health: byId.get(s.id) ?? null }));
    },
  });
}
export type SourceWithHealth = SourceRow & { health: HealthRow | null };

/** Source health alone, for the dashboard warning. Empty for anyone but management. */
export function useSourceHealth(enabled: boolean) {
  return useQuery({
    queryKey: ['watcher', 'health'],
    enabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('source_health').select(HEALTH_COLUMNS).order('name');
      if (error) throw error;
      return z.array(healthRow).parse(data);
    },
  });
}

export function useTopics() {
  return useQuery({
    queryKey: ['watcher', 'topics'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('watch_topics').select('id, topic, keywords, area, owner_id, notes, deleted_at').order('topic');
      if (error) throw error;
      return z.array(topicRow).parse(data);
    },
  });
}

function useWatcherMutation<T>(fn: (input: T) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: ['watcher'] }) });
}

export function useSaveSource() {
  return useWatcherMutation(async ({ id, input }: { id: string | null; input: SourceInput }) => {
    const db = requireSupabase().from('external_sources');
    const { error } = id ? await db.update(input).eq('id', id) : await db.insert(input);
    if (error) throw error;
  });
}

export function useSwitchSource() {
  return useWatcherMutation(async ({ id, enabled }: { id: string; enabled: boolean }) => {
    const { error } = await requireSupabase().from('external_sources').update({ enabled }).eq('id', id);
    if (error) throw error;
  });
}

export function useSaveTopic() {
  return useWatcherMutation(async ({ id, input }: { id: string | null; input: TopicInput }) => {
    const db = requireSupabase().from('watch_topics');
    const { error } = id ? await db.update(input).eq('id', id) : await db.insert(input);
    if (error) throw error;
  });
}

export function useArchiveWatcherRow(table: 'external_sources' | 'watch_topics') {
  return useWatcherMutation(async ({ id, archive }: { id: string; archive: boolean }) => (archive ? archiveRecord(table, id) : restoreRecord(table, id)));
}

const cleanUpResult = z.object({ items: z.coerce.number(), proposals: z.coerce.number() });

export function useCleanUp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await requireSupabase().rpc('watcher_housekeeping');
      if (error) throw error;
      return cleanUpResult.parse(data);
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['watcher'] }),
  });
}
