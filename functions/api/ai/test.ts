// Cloudflare Pages Function: POST /api/ai/test, with the person's Supabase
// token in the Authorization header and {"text": "..."} as the body.
// Proves the AI path works: signed-in people only, AI switched on in Admin,
// within the daily limits (all checked by the database). Needs the Workers AI
// binding named AI in the Pages project settings (docs/DEPLOYMENT.md).
// Never uses the service role key.
import { handleAiTest, type AiEnv } from '../../../src/ai/testEndpoint';

interface Context {
  request: Request;
  env: AiEnv;
}

export async function onRequest(context: Context): Promise<Response> {
  return handleAiTest(context.request, context.env, (url, init) => fetch(url, init));
}
