// Cloudflare Pages Function: POST /api/ai/search, with the person's Supabase
// token in the Authorization header and {"text": "..."} as the body. The
// model picks one item from a fixed menu; the reply is checked and returned
// as a plan. It never runs a query: the browser runs the plan with the
// person's own login. Never uses the service role key.
import { handleAiSearch } from '../../../src/ai/searchEndpoint';
import type { AiEnv } from '../../../src/ai/server';

interface Context {
  request: Request;
  env: AiEnv;
}

export async function onRequest(context: Context): Promise<Response> {
  return handleAiSearch(context.request, context.env, (url, init) => fetch(url, init));
}
