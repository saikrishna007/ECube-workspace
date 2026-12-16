// Outside watcher, daily fetch: run by .github/workflows/daily-watch.yml.
// Plain Node (22.18 or later runs TypeScript directly) plus fast-xml-parser and zod.
// Needs SUPABASE_URL, SUPABASE_ANON_KEY, WATCH_AGENT_EMAIL and WATCH_AGENT_PASSWORD;
// CF_ACCOUNT_ID and CF_AI_TOKEN for the AI summary (without them, items get title-and-link suggestions).
// The logic and its tests live in src/lib/watcherJob.ts and src/lib/watcherAi.ts.
import { runWatcher } from '../../src/lib/watcherJob.ts';

const result = await runWatcher({ fetch, env: process.env, now: new Date() });
for (const r of result.reports) {
  console.log(`${r.name}: ${r.outcome}. ${r.note}${r.robots_blocked ? ' (robots rules file blocked by the site; feed read without rules)' : ''}`);
  if (r.outcome !== 'ok') console.log(`::warning::${r.name}: ${r.last_error ?? r.outcome}`);
}
console.log(result.message);
if (result.ok && !result.logged) {
  console.log('::warning::Some status lines could not be written, so the Workspace may show an old state.');
}
if (!result.ok || !result.logged) {
  console.log(`::error::${result.message}`);
  process.exit(1);
}
