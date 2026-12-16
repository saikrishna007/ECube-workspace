// Daily exchange rate job: run by .github/workflows/daily-fx.yml.
// Plain Node (22.18 or later runs TypeScript directly); nothing to install.
// Needs SUPABASE_URL, SUPABASE_ANON_KEY, FX_AGENT_EMAIL and FX_AGENT_PASSWORD.
// The logic and its tests live in src/lib/fxJob.ts.
import { runFxJob } from '../../src/lib/fxJob.ts';

const result = await runFxJob({ fetch, env: process.env, now: new Date() });
console.log(result.message);
if (!result.logged) {
  console.log('::warning::This run could not be written to the job log, so the Workspace will say the job has not run.');
}
if (!result.ok) {
  console.log(`::error::${result.message}`);
  process.exit(1);
}
