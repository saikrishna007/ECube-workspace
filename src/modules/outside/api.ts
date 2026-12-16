import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { addDays } from '../../lib/format';
import { KINDS, STATUSES, readRecord, type Decision, type RecordRef } from './rules';

/** Outside changes inbox. Management only: the database (migrations 023 and 026) keeps everyone else out. */

const itemRow = z.object({
  id: z.string(),
  link: z.string(),
  title: z.string().nullable(),
  summary: z.string().nullable(),
  published_at: z.string().nullable(),
  fetched_at: z.string(),
  matched_record: z.unknown().nullable(),
  compliance_item_id: z.string().nullable(),
  external_sources: z.object({ name: z.string() }).nullable(),
});

const proposalRow = z.object({
  id: z.string(),
  kind: z.enum(KINDS),
  status: z.enum(STATUSES),
  payload: z.unknown(),
  reviewed_by: z.string().nullable(),
  reviewed_at: z.string().nullable(),
  decision_note: z.string().nullable(),
  applied_record: z.unknown().nullable(),
  created_at: z.string(),
  external_items: itemRow,
});

export interface OutsideProposal {
  id: string;
  kind: (typeof KINDS)[number];
  status: (typeof STATUSES)[number];
  payload: unknown;
  reviewedBy: string | null;
  reviewedAt: string | null;
  decisionNote: string | null;
  applied: RecordRef | null;
  createdAt: string;
  item: {
    id: string;
    link: string;
    title: string | null;
    summary: string | null;
    publishedAt: string | null;
    fetchedAt: string;
    sourceName: string | null;
    matched: RecordRef | null;
  };
}

const COLUMNS =
  'id, kind, status, payload, reviewed_by, reviewed_at, decision_note, applied_record, created_at, ' +
  'external_items!inner(id, link, title, summary, published_at, fetched_at, matched_record, compliance_item_id, external_sources(name))';

function toProposal(r: z.infer<typeof proposalRow>): OutsideProposal {
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    payload: r.payload,
    reviewedBy: r.reviewed_by,
    reviewedAt: r.reviewed_at,
    decisionNote: r.decision_note,
    applied: readRecord(r.applied_record),
    createdAt: r.created_at,
    item: {
      id: r.external_items.id,
      link: r.external_items.link,
      title: r.external_items.title,
      summary: r.external_items.summary,
      publishedAt: r.external_items.published_at,
      fetchedAt: r.external_items.fetched_at,
      sourceName: r.external_items.external_sources?.name ?? null,
      matched: readRecord(r.external_items.matched_record),
    },
  };
}

/** Suggestions waiting for a decision, oldest first. */
export function usePendingProposals() {
  return useQuery({
    queryKey: ['outside', 'pending'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('external_proposals')
        .select(COLUMNS)
        .eq('status', 'pending')
        .is('deleted_at', null)
        .order('created_at')
        .limit(200);
      if (error) throw error;
      return z.array(proposalRow).parse(data).map(toProposal);
    },
  });
}

/** Every suggestion made since a day (for the board), newest first. */
export function useRecentProposals(sinceKey: string) {
  return useQuery({
    queryKey: ['outside', 'recent', sinceKey],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('external_proposals')
        .select(COLUMNS)
        .is('deleted_at', null)
        .gte('created_at', `${sinceKey}T00:00:00+05:30`)
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      return z.array(proposalRow).parse(data).map(toProposal);
    },
  });
}

/** Suggestions decided in one India-time week (Monday key). */
export function useDecidedInWeek(monday: string, enabled = true) {
  return useQuery({
    queryKey: ['outside', 'week', monday],
    enabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('external_proposals')
        .select(COLUMNS)
        .is('deleted_at', null)
        .neq('status', 'pending')
        .gte('reviewed_at', `${monday}T00:00:00+05:30`)
        .lt('reviewed_at', `${addDays(monday, 7)}T00:00:00+05:30`)
        .order('reviewed_at', { ascending: false });
      if (error) throw error;
      return z.array(proposalRow).parse(data).map(toProposal);
    },
  });
}

const weekRow = z.object({ week_start: z.string(), kind: z.string(), status: z.string(), proposals: z.coerce.number() });

/** Decisions per week from the outside_changes_by_week view (counts are never stored). */
export function useWeeklyCounts(fromMonday: string, enabled = true) {
  return useQuery({
    queryKey: ['outside', 'weekly', fromMonday],
    enabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('outside_changes_by_week').select('week_start, kind, status, proposals').gte('week_start', fromMonday);
      if (error) throw error;
      return z.array(weekRow).parse(data);
    },
  });
}

/** How many suggestions wait now. */
export function usePendingCount(enabled = true) {
  return useQuery({
    queryKey: ['outside', 'pending-count'],
    enabled,
    queryFn: async () => {
      const { count, error } = await requireSupabase()
        .from('external_proposals')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'pending')
        .is('deleted_at', null);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

// ---------- Names of matched and applied records ----------

export interface RecordName {
  name: string;
  track?: string | null;
  dueDate?: string | null;
}

const named = z.object({ id: z.string(), name: z.string().nullable() });

/** Names for record references, looked up per table in one query each. */
export function useRecordNames(refs: (RecordRef | null)[]) {
  const ids = (table: string) => [...new Set(refs.filter((r): r is RecordRef => r?.table === table).map((r) => r.id))].sort();
  const compliance = ids('compliance_items');
  const companies = ids('companies');
  const deals = ids('engagements');
  const investors = ids('investor_conversations');
  return useQuery({
    queryKey: ['outside', 'names', compliance, companies, deals, investors],
    queryFn: async () => {
      const db = requireSupabase();
      const out = new Map<string, RecordName>();
      const tasks: PromiseLike<void>[] = [];
      if (compliance.length) {
        tasks.push(
          db
            .from('compliance_items')
            .select('id, title, due_date')
            .in('id', compliance)
            .then(({ data, error }) => {
              if (error) throw error;
              for (const r of z.array(z.object({ id: z.string(), title: z.string(), due_date: z.string().nullable() })).parse(data))
                out.set(`compliance_items:${r.id}`, { name: r.title, dueDate: r.due_date });
            }),
        );
      }
      if (companies.length) {
        tasks.push(
          db
            .from('companies')
            .select('id, name')
            .in('id', companies)
            .then(({ data, error }) => {
              if (error) throw error;
              for (const r of z.array(named).parse(data)) out.set(`companies:${r.id}`, { name: r.name ?? '' });
            }),
        );
      }
      if (deals.length) {
        tasks.push(
          db
            .from('engagement_list')
            .select('id, track, company_name, name')
            .in('id', deals)
            .then(({ data, error }) => {
              if (error) throw error;
              const row = z.object({ id: z.string(), track: z.string(), company_name: z.string().nullable(), name: z.string().nullable() });
              for (const r of z.array(row).parse(data))
                out.set(`engagements:${r.id}`, { name: [r.company_name, r.name].filter(Boolean).join(': '), track: r.track });
            }),
        );
      }
      if (investors.length) {
        tasks.push(
          db
            .from('investor_conversations')
            .select('id, name')
            .in('id', investors)
            .then(({ data, error }) => {
              if (error) throw error;
              for (const r of z.array(named).parse(data)) out.set(`investor_conversations:${r.id}`, { name: r.name ?? '' });
            }),
        );
      }
      await Promise.all(tasks);
      return out;
    },
  });
}

// ---------- Records a note can go on, when the rules found none ----------

export interface TargetOption {
  group: 'compliance' | 'deals';
  value: string;
  label: string;
}

/** Live compliance items and deals, for the record picker. */
export function useNoteTargets(enabled: boolean) {
  return useQuery({
    queryKey: ['outside', 'targets'],
    enabled,
    queryFn: async () => {
      const db = requireSupabase();
      const [items, deals] = await Promise.all([
        db.from('compliance_items').select('id, title').is('deleted_at', null).order('title').limit(500),
        db.from('engagement_list').select('id, company_name, name, track').is('deleted_at', null).order('company_name').limit(500),
      ]);
      if (items.error) throw items.error;
      if (deals.error) throw deals.error;
      const compliance = z
        .array(z.object({ id: z.string(), title: z.string() }))
        .parse(items.data)
        .map((r): TargetOption => ({ group: 'compliance', value: `compliance_items:${r.id}`, label: r.title }));
      const engagements = z
        .array(z.object({ id: z.string(), company_name: z.string().nullable(), name: z.string().nullable() }))
        .parse(deals.data)
        .map((r): TargetOption => ({ group: 'deals', value: `engagements:${r.id}`, label: [r.company_name, r.name].filter(Boolean).join(': ') }));
      const out = [...compliance, ...engagements];
      return out;
    },
  });
}

// ---------- Deciding ----------

export function useDecide() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: Decision | { decision: 'reject'; details: { reason?: string } } }) => {
      const { data, error } = await requireSupabase().rpc('decide_outside_proposal', {
        proposal_id: id,
        decision: decision.decision,
        details: decision.details,
      });
      if (error) throw error;
      return z.object({ status: z.enum(STATUSES) }).passthrough().parse(data);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['outside'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['tasks'] });
    },
  });
}
