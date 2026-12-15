/**
 * The browser side of AI: asks the Pages Function with the signed-in
 * person's own token. The function and the database do every check.
 */
import { copy } from '../copy/en';
import { requireSupabase } from '../lib/supabase';
import type { AiTestStatus } from './testEndpoint';

export interface AiTestReply {
  status: AiTestStatus;
  message: string;
  result?: { summary: string; words: number };
  ms?: number;
  leftToday?: number;
}

export async function sendAiTest(text: string, fetchFn: typeof fetch = fetch): Promise<AiTestReply> {
  const { data } = await requireSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { status: 'signed_out', message: copy.ai.status.signed_out };
  try {
    const res = await fetchFn('/api/ai/test', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ text }),
    });
    const body = (await res.json()) as Partial<AiTestReply>;
    const status = (body.status ?? 'failed') as AiTestStatus;
    return { ...body, status, message: copy.ai.status[status] ?? copy.ai.status.failed };
  } catch {
    return { status: 'failed', message: copy.ai.status.failed };
  }
}
