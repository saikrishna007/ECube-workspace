import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';

const person = z.object({ id: z.string(), name: z.string() });
const company = z.object({ id: z.string(), name: z.string() });
const deal = z.object({
  id: z.string(),
  company_id: z.string(),
  company_name: z.string(),
  name: z.string().nullable(),
  track: z.enum(['cb', 'sem']),
  owner_id: z.string(),
  stage_is_terminal: z.boolean().nullable(),
});
export type Deal = z.infer<typeof deal>;

/** What a sentence is matched against: users, companies and deals the reader may see. */
export function useQuickAddLists(enabled: boolean) {
  return useQuery({
    queryKey: ['quickadd', 'lists'],
    enabled,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const sb = requireSupabase();
      const [people, companies, deals] = await Promise.all([
        sb.from('profiles').select('id, name').is('deleted_at', null).order('name'),
        sb.from('companies').select('id, name').is('deleted_at', null).order('name'),
        sb
          .from('engagement_list')
          .select('id, company_id, company_name, name, track, owner_id, stage_is_terminal')
          .is('deleted_at', null)
          .order('company_name'),
      ]);
      for (const r of [people, companies, deals]) if (r.error) throw r.error;
      return {
        people: z.array(person).parse(people.data),
        companies: z.array(company).parse(companies.data),
        deals: z.array(deal).parse(deals.data),
      };
    },
  });
}
