// Cloudflare Pages Function: GET or HEAD /api/health.
// Point a free uptime monitor here (docs/DEPLOYMENT.md, "Uptime check").
// 200 means sign-in and the database both answer; 503 means one does not.
// Reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from the Pages project's
// environment variables (the same two the build uses). Nothing else.
import { checkHealth, healthResponse, type HealthEnv } from '../../src/lib/healthCheck';

interface Context {
  request: Request;
  env: HealthEnv;
}

export async function onRequest(context: Context): Promise<Response> {
  const method = context.request.method;
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const report = await checkHealth(context.env, (url, init) => fetch(url, init));
  return healthResponse(report, method === 'HEAD');
}
