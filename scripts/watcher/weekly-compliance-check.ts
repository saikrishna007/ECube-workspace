// Weekly compliance check: run by .github/workflows/weekly-compliance-check.yml.
// Plain Node (22.18 or later runs TypeScript directly) plus fast-xml-parser (shared code) and zod.
// Needs SUPABASE_URL, SUPABASE_ANON_KEY, WATCH_AGENT_EMAIL and WATCH_AGENT_PASSWORD (the watcher's account).
// The logic and its tests live in src/lib/complianceCheck.ts.
import { runComplianceCheck } from '../../src/lib/complianceCheck.ts';

const result = await runComplianceCheck({ fetch, env: process.env, now: new Date() });
for (const r of result.reports) {
  console.log(`Compliance item ${r.id}: ${r.outcome}. ${r.note}`);
  if (r.outcome === 'blocked' || r.outcome === 'failed') console.log(`::notice::Compliance item ${r.id}: ${r.note}`);
}
console.log(result.message);
if (!result.ok) {
  console.log(`::error::${result.message}`);
  process.exit(1);
}
