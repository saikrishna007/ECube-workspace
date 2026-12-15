/**
 * The logic behind POST /api/ai/test (functions/api/ai/test.ts): proves the
 * AI path works end to end without any feature for people yet. Signed-in
 * people only, with their own token; the database applies the on/off switch
 * and the daily limits. Sends the text typed and gets back a one-line summary
 * and a word count, checked against a schema.
 */
import { z } from 'zod';
import { copy } from '../copy/en';
import { aiFor, jsonReply, methodNotAllowed, signedInCaller, type AiEnv, type AiOptions, type EndpointStatus, type FetchLike } from './server';

export type { AiEnv } from './server';

export const TEST_FEATURE = 'test';
export const TEST_MAX_CHARS = 2000;

export const testReplySchema = z.object({
  summary: z.string().trim().min(1).max(300),
  words: z.number().int().min(0),
});

export const testMessages = (text: string) => [
  {
    role: 'system' as const,
    content:
      'You check that an AI connection works. Reply with JSON only, no other words, in exactly this shape: ' +
      '{"summary": "<one short sentence about the text>", "words": <how many words the text has>}',
  },
  { role: 'user' as const, content: text },
];

export type AiTestStatus = EndpointStatus;

const reply = (status: AiTestStatus, extra: Record<string, unknown> = {}) => jsonReply(status, { message: copy.ai.status[status], ...extra });

export async function handleAiTest(request: Request, env: AiEnv, fetchFn: FetchLike, options: AiOptions = {}): Promise<Response> {
  if (request.method !== 'POST') return methodNotAllowed();
  const caller = await signedInCaller(request, env, fetchFn);
  if (caller === 'not_configured') return reply('not_configured');
  if (!caller) return reply('signed_out');

  let text: unknown;
  try {
    text = ((await request.json()) as { text?: unknown }).text;
  } catch {
    text = undefined;
  }
  if (typeof text !== 'string' || text.trim() === '' || text.length > TEST_MAX_CHARS) return reply('bad_request');

  const ai = aiFor(caller, env, fetchFn, options);
  const result = await ai.callModel(TEST_FEATURE, testMessages(text.trim()), testReplySchema, { data: 'ecube', maxTokens: 200 });
  if (result.ok) {
    return reply('ok', { result: result.data, model: result.model, ms: result.ms, attempts: result.attempts, leftToday: result.leftToday });
  }
  return reply(result.reason, result.leftToday === undefined ? {} : { leftToday: result.leftToday });
}
