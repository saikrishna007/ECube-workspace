// Cloudflare Pages Function: POST /api/ai/extract, with the person's Supabase
// token in the Authorization header and {"text": "...", "source": "paste"}
// as the body. Reads a pasted note with AI and saves a pending suggestion;
// it never changes a real record (a person accepts each part on the
// Suggestions screen). Never uses the service role key.
import { handleAiExtract } from '../../../src/ai/extractEndpoint';
import type { AiEnv } from '../../../src/ai/server';

interface Context {
  request: Request;
  env: AiEnv;
}

export async function onRequest(context: Context): Promise<Response> {
  return handleAiExtract(context.request, context.env, (url, init) => fetch(url, init));
}
