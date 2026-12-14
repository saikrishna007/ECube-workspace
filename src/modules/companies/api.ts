import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { archiveRecord, restoreRecord } from '../../lib/records';
import type { CompanyInput, ContactInput } from './rules';
import { dateKeyToTimestamp } from './rules';

/** Data access for companies and contacts. Every call runs as the signed-in user, so the database rules apply. */

const companyRow = z.object({
  id: z.string(),
  name: z.string(),
  sector: z.string().nullable(),
  notes: z.string().nullable(),
  owner_id: z.string().nullable(),
  owner_name: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
  contact_count: z.coerce.number(),
  last_contacted_at: z.string().nullable(),
});
export type CompanyRow = z.infer<typeof companyRow>;

const contactRow = z.object({
  id: z.string(),
  company_id: z.string(),
  name: z.string(),
  role: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  last_contacted_at: z.string().nullable(),
  updated_at: z.string(),
  deleted_at: z.string().nullable(),
});
export type ContactRow = z.infer<typeof contactRow>;

const reviewRow = contactRow.extend({
  company: z.object({ name: z.string(), owner_id: z.string().nullable(), deleted_at: z.string().nullable() }),
});
export type ReviewRow = z.infer<typeof reviewRow>;

const similarRow = z.object({
  id: z.string(),
  name: z.string(),
  archived: z.boolean(),
  exact: z.boolean(),
  score: z.coerce.number(),
});
export type SimilarCompany = z.infer<typeof similarRow>;

const person = z.object({ id: z.string(), name: z.string() });
export type Person = z.infer<typeof person>;

const CONTACT_COLUMNS = 'id, company_id, name, role, email, phone, last_contacted_at, updated_at, deleted_at';

export const companyKeys = {
  all: ['companies'] as const,
  list: (archived: boolean) => ['companies', 'list', archived] as const,
  one: (id: string) => ['companies', 'one', id] as const,
  contacts: (id: string, archived: boolean) => ['companies', 'contacts', id, archived] as const,
  review: ['companies', 'review'] as const,
  similar: (q: string, exclude: string | null) => ['companies', 'similar', q, exclude] as const,
};

// ---------- Reads ----------

export function useCompanies(archived: boolean) {
  return useQuery({
    queryKey: companyKeys.list(archived),
    queryFn: async () => {
      let q = requireSupabase().from('company_summary').select('*').order('name');
      q = archived ? q.not('deleted_at', 'is', null) : q.is('deleted_at', null);
      const { data, error } = await q;
      if (error) throw error;
      return z.array(companyRow).parse(data);
    },
  });
}

export function useCompany(id: string) {
  return useQuery({
    queryKey: companyKeys.one(id),
    enabled: id !== '',
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('company_summary').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? companyRow.parse(data) : null;
    },
  });
}

export function useContacts(companyId: string, archived: boolean) {
  return useQuery({
    queryKey: companyKeys.contacts(companyId, archived),
    queryFn: async () => {
      let q = requireSupabase().from('contacts').select(CONTACT_COLUMNS).eq('company_id', companyId).order('name');
      q = archived ? q.not('deleted_at', 'is', null) : q.is('deleted_at', null);
      const { data, error } = await q;
      if (error) throw error;
      return z.array(contactRow).parse(data);
    },
  });
}

/** Live contacts at live companies, oldest contact first. The page applies the months setting. */
export function useReviewContacts() {
  return useQuery({
    queryKey: companyKeys.review,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('contacts')
        .select(`${CONTACT_COLUMNS}, company:companies!inner(name, owner_id, deleted_at)`)
        .is('deleted_at', null)
        .is('company.deleted_at', null)
        .order('last_contacted_at', { ascending: true, nullsFirst: true });
      if (error) throw error;
      return z.array(reviewRow).parse(data);
    },
  });
}

/** Months after which a contact needs review. Falls back to six if the setting is missing. */
export function useReviewMonths() {
  return useQuery({
    queryKey: ['settings', 'contact_review_months'],
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from('settings')
        .select('value')
        .eq('key', 'contact_review_months')
        .maybeSingle();
      if (error) throw error;
      const n = Number(data?.value);
      return Number.isFinite(n) && n > 0 ? n : 6;
    },
    staleTime: 10 * 60_000,
  });
}

/** People who can own records. */
export function usePeople() {
  return useQuery({
    queryKey: ['people'],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('profiles').select('id, name').is('deleted_at', null).order('name');
      if (error) throw error;
      return z.array(person).parse(data);
    },
    staleTime: 10 * 60_000,
  });
}

/** Close existing names while typing. Needs three or more characters. */
export function useSimilarCompanies(search: string, exclude: string | null) {
  const q = search.trim();
  return useQuery({
    queryKey: companyKeys.similar(q, exclude),
    enabled: q.length >= 3,
    queryFn: async () => {
      const { data, error } = await requireSupabase().rpc('similar_companies', { search: q, exclude });
      if (error) throw error;
      return z.array(similarRow).parse(data);
    },
    staleTime: 30_000,
  });
}

// ---------- Writes ----------

function useInvalidateCompanies() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: companyKeys.all });
}

export function useSaveCompany() {
  const invalidate = useInvalidateCompanies();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: CompanyInput }): Promise<string> => {
      const db = requireSupabase().from('companies');
      const { data, error } = id
        ? await db.update(input).eq('id', id).select('id')
        : await db.insert(input).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
      return data[0].id as string;
    },
    onSuccess: invalidate,
  });
}

export function useSaveContact() {
  const invalidate = useInvalidateCompanies();
  return useMutation({
    mutationFn: async ({ id, companyId, input }: { id: string | null; companyId: string; input: ContactInput }) => {
      const { last_contacted, ...rest } = input;
      const row = { ...rest, company_id: companyId, last_contacted_at: dateKeyToTimestamp(last_contacted) };
      const db = requireSupabase().from('contacts');
      const { data, error } = id ? await db.update(row).eq('id', id).select('id') : await db.insert(row).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
    },
    onSuccess: invalidate,
  });
}

export function useArchive(table: 'companies' | 'contacts') {
  const invalidate = useInvalidateCompanies();
  return {
    archive: async (id: string) => {
      await archiveRecord(table, id);
      await invalidate();
    },
    restore: async (id: string) => {
      await restoreRecord(table, id);
      await invalidate();
    },
  };
}
