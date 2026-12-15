import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { payloadSchema, PROPOSAL_TYPE, type GroupKey } from '../../ai/extract';
import type { Deal, Decision, Stage } from './logic';

const decision = z.object({
  outcome: z.enum(['accepted', 'edited', 'rejected']),
  by: z.string(),
  at: z.string(),
  record: z.string().nullable(),
});

const proposalRow = z.object({
  id: z.string(),
  status: z.enum(['pending', 'accepted', 'edited', 'rejected']),
  created_at: z.string(),
  created_by: z.string(),
  model: z.string(),
  source_text: z.string(),
  payload: z.unknown(),
  decisions: z.record(z.string(), decision),
});

export interface Proposal {
  id: string;
  status: 'pending' | 'accepted' | 'edited' | 'rejected';
  createdAt: string;
  createdBy: string;
  model: string;
  sourceText: string;
  /** Null when the stored suggestion cannot be read (then it can only be rejected). */
  payload: z.infer<typeof payloadSchema> | null;
  decisions: Record<string, Decision>;
}

function toProposal(row: unknown): Proposal {
  const r = proposalRow.parse(row);
  const p = payloadSchema.safeParse(r.payload);
  return {
    id: r.id,
    status: r.status,
    createdAt: r.created_at,
    createdBy: r.created_by,
    model: r.model,
    sourceText: r.source_text,
    payload: p.success ? p.data : null,
    decisions: r.decisions,
  };
}

const COLUMNS = 'id, status, created_at, created_by, model, source_text, payload, decisions';

/** Own suggestions, or everyone's for management (row level security decides). Newest first. */
export function useProposals() {
  return useQuery({
    queryKey: ['ai', 'proposals'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('ai_proposals')
        .select(COLUMNS)
        .eq('type', PROPOSAL_TYPE)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []).map(toProposal);
    },
  });
}

export function useProposal(id: string) {
  return useQuery({
    queryKey: ['ai', 'proposals', id],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('ai_proposals').select(COLUMNS).eq('id', id).eq('type', PROPOSAL_TYPE).is('deleted_at', null).maybeSingle();
      if (error) throw error;
      return data ? toProposal(data) : null;
    },
  });
}

const deal = z.object({
  id: z.string(),
  company_id: z.string(),
  company_name: z.string(),
  name: z.string().nullable(),
  track: z.enum(['cb', 'sem']),
  owner_id: z.string(),
  stage_id: z.string(),
  stage_name: z.string(),
  stage_position: z.number(),
  stage_is_terminal: z.boolean().nullable(),
  next_action: z.string(),
  next_action_date: z.string().nullable(),
});
const stage = z.object({ id: z.string(), name: z.string(), track: z.enum(['cb', 'sem']), position: z.number() });
const named = z.object({ id: z.string(), name: z.string() });

/** What a suggestion is checked against: people, companies, deals and stages the reader may see. */
export function useReviewLists() {
  return useQuery({
    queryKey: ['ai', 'review-lists'],
    staleTime: 60_000,
    queryFn: async () => {
      const sb = requireSupabase();
      const [people, companies, deals, stages] = await Promise.all([
        sb.from('profiles').select('id, name').order('name'),
        sb.from('companies').select('id, name, owner_id').is('deleted_at', null).order('name'),
        sb
          .from('engagement_list')
          .select('id, company_id, company_name, name, track, owner_id, stage_id, stage_name, stage_position, stage_is_terminal, next_action, next_action_date')
          .is('deleted_at', null),
        sb.from('stages').select('id, name, track, position').eq('active', true).is('deleted_at', null).order('position'),
      ]);
      for (const r of [people, companies, deals, stages]) if (r.error) throw r.error;
      return {
        people: z.array(named).parse(people.data),
        companies: z.array(named.extend({ owner_id: z.string().nullable() })).parse(companies.data),
        deals: z.array(deal).parse(deals.data) as Deal[],
        stages: z.array(stage).parse(stages.data) as Stage[],
      };
    },
  });
}

/** Whether AI is switched on (members may read settings). */
export function useAiSwitch() {
  return useQuery({
    queryKey: ['ai', 'enabled'],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('settings').select('value').eq('key', 'ai_enabled').is('deleted_at', null).maybeSingle();
      if (error) throw error;
      return data?.value === true || data?.value === 'true';
    },
  });
}

/** After a part is saved, every list that might show it is read again. */
function useRefreshAll() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
}

export function useApplyGroup() {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: async (a: { proposal: string; group: GroupKey; vals: Record<string, unknown>; edited: boolean; engagement: string | null; company: string | null }) => {
      const { error } = await requireSupabase().rpc('ai_apply_group', {
        proposal: a.proposal,
        grp: a.group,
        vals: a.vals,
        edited: a.edited,
        engagement: a.engagement,
        company: a.company,
      });
      if (error) throw error;
    },
    onSettled: refresh,
  });
}

export function useRejectGroup() {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: async (a: { proposal: string; group: GroupKey | null }) => {
      const { error } = await requireSupabase().rpc('ai_reject_group', { proposal: a.proposal, grp: a.group });
      if (error) throw error;
    },
    onSettled: refresh,
  });
}
