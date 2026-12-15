/**
 * The browser side of AI: asks the Pages Function with the signed-in
 * person's own token. The function and the database do every check.
 */
import { copy } from '../copy/en';
import { requireSupabase } from '../lib/supabase';
import type { AskRequest } from './ask';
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

export interface AiExtractReply {
  status: AiTestStatus;
  message: string;
  proposalId?: string;
  existing?: boolean;
  leftToday?: number;
}

/** Sends a note to /api/ai/extract; on success a pending suggestion exists with this id. */
export async function sendExtract(text: string, source: 'paste' | 'quick_add', fetchFn: typeof fetch = fetch): Promise<AiExtractReply> {
  const { data } = await requireSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { status: 'signed_out', message: copy.ai.status.signed_out };
  try {
    const res = await fetchFn('/api/ai/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ text, source }),
    });
    const body = (await res.json()) as Partial<AiExtractReply>;
    const status = (body.status ?? 'failed') as AiTestStatus;
    const message = status === 'bad_request' ? copy.ai.paste.tooLong : (copy.ai.status[status] ?? copy.ai.status.failed);
    return { ...body, status, message };
  } catch {
    return { status: 'failed', message: copy.ai.status.failed };
  }
}

/** Posts to an AI endpoint with the signed-in person's token; never throws. */
async function postAi<T extends { status: AiTestStatus; message: string }>(
  path: string,
  body: unknown,
  badRequest: string,
  fetchFn: typeof fetch,
): Promise<T> {
  const { data } = await requireSupabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { status: 'signed_out', message: copy.ai.status.signed_out } as T;
  try {
    const res = await fetchFn(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const reply = (await res.json()) as Partial<T>;
    const status = (reply.status ?? 'failed') as AiTestStatus;
    const message = status === 'bad_request' ? badRequest : (copy.ai.status[status] ?? copy.ai.status.failed);
    return { ...reply, status, message } as T;
  } catch {
    return { status: 'failed', message: copy.ai.status.failed } as T;
  }
}

export interface AiSearchReply {
  status: AiTestStatus;
  message: string;
  /** Checked again with searchAnswerSchema before use. */
  answer?: unknown;
  leftToday?: number;
}

/** Asks /api/ai/search to turn a sentence into one item from the fixed menu. */
export function sendSearch(text: string, fetchFn: typeof fetch = fetch): Promise<AiSearchReply> {
  return postAi<AiSearchReply>('/api/ai/search', { text }, copy.ai.search.tooLong, fetchFn);
}

export interface AiAskEntry {
  n: number;
  id: string;
  date: string;
  type: string;
  title: string;
}

export interface AiAskReply {
  status: AiTestStatus;
  message: string;
  summary?: string;
  used?: AiAskEntry[];
  entries?: AiAskEntry[];
  draft?: { subject: string | null; body: string };
  facts?: { words: string[]; dates: string[]; amounts: number[] };
  today?: string;
  leftToday?: number;
}

/** Ask (summary) or Draft on one deal. */
export function sendAsk(body: AskRequest, fetchFn: typeof fetch = fetch): Promise<AiAskReply> {
  return postAi<AiAskReply>('/api/ai/ask', body, copy.ai.ask.badRequest, fetchFn);
}
