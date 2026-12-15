// Cloudflare Pages Function: POST /api/ai/ask, with the person's Supabase
// token in the Authorization header and {"engagementId", "mode"} as the body.
// Reads one deal and its last five log entries with that token and returns a
// short summary or an editable draft. Saves nothing and sends nothing.
// Never uses the service role key.
import { handleAiAsk } from '../../../src/ai/askEndpoint';
import type { AiEnv } from '../../../src/ai/server';

interface Context {
  request: Request;
  env: AiEnv;
}

export async function onRequest(context: Context): Promise<Response> {
  return handleAiAsk(context.request, context.env, (url, init) => fetch(url, init));
}
