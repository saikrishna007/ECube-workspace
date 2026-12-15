#!/usr/bin/env node
// AI spike (Prompt 20): sends 20 sample notes and 30 sample questions (all
// fake) to one Workers AI model through Cloudflare's REST API and records,
// for each, whether the reply was valid JSON of the expected shape, how long
// it took and how many tokens it used. Writes the results to docs/AI_SPIKE.md.
//
// Sample data only. Never put real names, deals or figures in samples.json.
//
// Usage:
//   CF_ACCOUNT_ID=<account id> CF_API_TOKEN=<Workers AI token> node scripts/ai-spike.mjs [model]
// Read the Neurons used today on the Workers AI dashboard before and after,
// and add both numbers to docs/AI_SPIKE.md.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODEL = process.argv[2] ?? '@cf/google/gemma-4-26b-a4b-it';
const ACCOUNT = process.env.CF_ACCOUNT_ID;
const TOKEN = process.env.CF_API_TOKEN;
// Published price per million tokens (docs, AI plan section 3.2). Estimates; the dashboard is the truth.
const NEURONS_PER_M = { '@cf/google/gemma-4-26b-a4b-it': [9091, 27273], '@cf/qwen/qwen3-30b-a3b-fp8': [4625, 30475], '@cf/meta/llama-3.1-8b-instruct-fp8-fast': [4119, 34868] };
const TIMEOUT_MS = 30000;
// Only for testing this script against a stand-in.
const API = process.env.CF_API_BASE ?? 'https://api.cloudflare.com/client/v4';

if (!ACCOUNT || !TOKEN) {
  console.error('Set CF_ACCOUNT_ID and CF_API_TOKEN first (see the comment at the top).');
  process.exit(1);
}

const samples = JSON.parse(readFileSync(join(ROOT, 'scripts/ai-spike/samples.json'), 'utf8'));

const noteSchema = z.object({
  company: z.string().nullable(),
  contact: z.string().nullable(),
  stage: z.string().nullable(),
  next_action: z.string().nullable(),
  next_action_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  amount: z.number().nullable(),
  currency: z.enum(['INR', 'USD']).nullable(),
  summary: z.string(),
});
const filterSchema = z.object({
  track: z.enum(['cb', 'sem']).nullable(),
  stage: z.string().nullable(),
  owner: z.string().nullable(),
  freshness: z.enum(['fresh', 'ageing', 'stale']).nullable(),
  min_amount_inr: z.number().nullable(),
  due: z.enum(['overdue', 'today', 'tomorrow', 'this_week', 'next_week']).nullable(),
  text: z.string().nullable(),
});

const TODAY = '2026-12-15';
const noteSystem =
  `Today is ${TODAY} (India). You read a note from an investment advisory team and propose updates to one deal. ` +
  'Reply with JSON only, no other words, exactly these keys: ' +
  '{"company": string|null, "contact": string|null, "stage": string|null, "next_action": string|null, ' +
  '"next_action_date": "YYYY-MM-DD"|null, "amount": number|null, "currency": "INR"|"USD"|null, "summary": string}. ' +
  'Amounts in rupees as a plain number (1 crore = 10000000). Use null when the note does not say.';
const filterSystem =
  `Today is ${TODAY} (India). Turn a question about a deals list into a filter. Reply with JSON only, no other words, exactly these keys: ` +
  '{"track": "cb"|"sem"|null, "stage": string|null, "owner": string|null, "freshness": "fresh"|"ageing"|"stale"|null, ' +
  '"min_amount_inr": number|null, "due": "overdue"|"today"|"tomorrow"|"this_week"|"next_week"|null, "text": string|null}. ' +
  'Use null for anything the question does not ask. Put any words you cannot map into "text".';

function replyText(result) {
  if (typeof result?.response === 'string') return result.response;
  if (result?.response && typeof result.response === 'object') return JSON.stringify(result.response);
  const c = result?.choices?.[0]?.message?.content;
  if (typeof c === 'string') return c;
  throw new Error('unexpected reply shape');
}
function extractJson(reply) {
  const text = reply.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  const body = fenced ? fenced[1] : text;
  try {
    return JSON.parse(body);
  } catch {
    const s = body.indexOf('{');
    const e = body.lastIndexOf('}');
    if (s === -1 || e <= s) throw new Error('no JSON');
    return JSON.parse(body.slice(s, e + 1));
  }
}

async function run(system, user, schema, maxTokens) {
  const t0 = Date.now();
  const out = { ok: false, json: false, ms: 0, inTokens: null, outTokens: null, neurons: null, error: null };
  try {
    const res = await fetch(`${API}/accounts/${ACCOUNT}/ai/run/${MODEL}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      // Thinking off: with it on, Gemma 4 spends every token reasoning and the answer is empty (first run in docs/AI_SPIKE.md).
      body: JSON.stringify({
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
        max_tokens: maxTokens,
        ...(process.env.SPIKE_THINKING === '1' ? {} : { chat_template_kwargs: { enable_thinking: false } }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    out.ms = Date.now() - t0;
    const body = await res.json();
    if (!res.ok || body.success === false) {
      out.error = `HTTP ${res.status} ${(body.errors ?? []).map((e) => e.code + ' ' + e.message).join('; ')}`.slice(0, 160);
      return out;
    }
    const usage = body.result?.usage;
    out.inTokens = usage?.prompt_tokens ?? null;
    out.outTokens = usage?.completion_tokens ?? null;
    // Workers AI reports the Neurons each call used.
    out.neurons = typeof usage?.neurons === 'number' ? usage.neurons : null;
    let parsed;
    try {
      parsed = extractJson(replyText(body.result));
      out.json = true;
    } catch {
      out.error = 'not JSON';
      return out;
    }
    const check = schema.safeParse(parsed);
    out.ok = check.success;
    if (!check.success) out.error = 'wrong shape: ' + check.error.issues.map((i) => i.path.join('.') + ' ' + i.code).slice(0, 3).join(', ');
  } catch (e) {
    out.ms = Date.now() - t0;
    out.error = e.name === 'TimeoutError' ? 'timeout' : String(e.message).slice(0, 120);
  }
  return out;
}

const rows = [];
for (const [i, note] of samples.notes.entries()) {
  const r = await run(noteSystem, note, noteSchema, 400);
  rows.push({ kind: 'note', n: i + 1, ...r });
  console.log(`note ${i + 1}: ${r.ok ? 'valid' : 'INVALID'} ${r.ms} ms ${r.inTokens ?? '?'}/${r.outTokens ?? '?'} tokens ${r.error ?? ''}`);
}
for (const [i, q] of samples.questions.entries()) {
  const r = await run(filterSystem, q, filterSchema, 150);
  rows.push({ kind: 'question', n: i + 1, ...r });
  console.log(`question ${i + 1}: ${r.ok ? 'valid' : 'INVALID'} ${r.ms} ms ${r.inTokens ?? '?'}/${r.outTokens ?? '?'} tokens ${r.error ?? ''}`);
}

const [inRate, outRate] = NEURONS_PER_M[MODEL] ?? [null, null];
// The Neurons Workers AI reported; if a reply leaves them out, an estimate from tokens at the published rate.
const neurons = (r) => r.neurons ?? (inRate && r.inTokens != null && r.outTokens != null ? (r.inTokens * inRate + r.outTokens * outRate) / 1e6 : null);
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '—');
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : null;
};
const p90 = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.ceil(s.length * 0.9) - 1)] : null;
};
function summary(kind) {
  const rs = rows.filter((r) => kind === 'all' || r.kind === kind);
  const ns = rs.map(neurons).filter((x) => x != null);
  const ins = rs.map((r) => r.inTokens).filter((x) => x != null);
  const outs = rs.map((r) => r.outTokens).filter((x) => x != null);
  const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const f = (x, d = 0) => (x == null ? '—' : x.toFixed(d));
  return `| ${kind === 'all' ? 'All' : kind === 'note' ? 'Notes to fields' : 'Questions to filters'} | ${rs.length} | ${pct(rs.filter((r) => r.json).length, rs.length)} | ${pct(rs.filter((r) => r.ok).length, rs.length)} | ${f(median(rs.map((r) => r.ms)) / 1000, 1)} s | ${f(p90(rs.map((r) => r.ms)) / 1000, 1)} s | ${f(avg(ins))} / ${f(avg(outs))} | ${f(avg(ns), 1)} | ${f(ns.reduce((a, b) => a + b, 0), 0)} |`;
}

const when = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const detail = rows
  .map((r) => `| ${r.kind} ${r.n} | ${r.json ? 'yes' : 'no'} | ${r.ok ? 'yes' : 'no'} | ${(r.ms / 1000).toFixed(1)} | ${r.inTokens ?? '—'} / ${r.outTokens ?? '—'} | ${neurons(r)?.toFixed(1) ?? '—'} | ${r.error ?? ''} |`)
  .join('\n');
const report = `## Run: ${when}, model \`${MODEL}\`

| Kind | Calls | JSON | Valid (right shape) | Median time | 90th percentile | Tokens in / out (average) | Neurons per call | Neurons in all |
|---|---|---|---|---|---|---|---|---|
${summary('note')}
${summary('question')}
${summary('all')}

Neurons are the figures Workers AI reported with each reply (where a reply left them out: estimated from its tokens at ${inRate ?? '?'} in, ${outRate ?? '?'} out per million). Thinking: ${process.env.SPIKE_THINKING === '1' ? 'on' : 'off'}.

**Dashboard, Neurons used today:** before ______, after ______, difference ______ (for ${rows.length} calls: ______ per call).

<details><summary>Every call</summary>

| Call | JSON | Valid | Seconds | Tokens in / out | Neurons | Problem |
|---|---|---|---|---|---|---|
${detail}

</details>
`;
// Each run is added at the end of docs/AI_SPIKE.md, so earlier runs stay for comparison.
const target = join(ROOT, 'docs/AI_SPIKE.md');
let before = '';
try {
  before = readFileSync(target, 'utf8');
} catch {
  before = '# AI spike\n\nRuns of `scripts/ai-spike.mjs`, newest last.\n';
}
writeFileSync(target, `${before.trimEnd()}\n\n${report}`);
console.log(`\nAdded this run to docs/AI_SPIKE.md (${rows.filter((r) => r.ok).length} of ${rows.length} valid).`);
