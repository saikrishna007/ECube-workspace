/**
 * Measures Paste to update on docs/reference/paste_examples.md and writes the
 * result to docs/AI_EVAL.md. Uses the same prompt, checks and date and
 * company rules as the app (src/ai/extract.ts), against the real model
 * through Cloudflare's REST address.
 *
 *   CF_ACCOUNT_ID=... CF_API_TOKEN=... npm run eval:paste [-- model]
 *
 * Optional: CF_API_BASE (a test server), EVAL_MODEL. Sample notes only.
 * Runs with vitest only so it can use the app's TypeScript as it is.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { buildPayload, extractMessages, extractReplySchema, groupKeys, pickCompany, type ProposalPayload, type SimilarCompany } from '../../src/ai/extract';
import { extractJson } from '../../src/ai/provider';

const ROOT = join(__dirname, '..', '..');
const TODAY = '2026-12-15';
const MODEL = process.env.EVAL_MODEL || '@cf/google/gemma-4-26b-a4b-it';
const ATTEMPTS = 2;
const TIMEOUT_MS = 20_000;
const STAGES = ['Prospect', 'Discussion', 'Proposal', 'Active', 'Completed'];
const COMPANIES = [
  'Sample Solar Co',
  'Demo Water Ltd',
  'Test Agritech',
  'Example Health',
  'Mock Mobility',
  'Placeholder Foods',
  'Dummy Textiles',
  'Trial Energy',
  'Specimen Fintech',
  'Fictional Cement',
];

interface Expected {
  company?: string | null;
  activity_type?: string[];
  activity_date?: string | null;
  next_action?: string[] | null;
  next_action_date?: string | null;
  stage_to?: string | null;
  contacts?: string[];
}
interface Example {
  id: string;
  note: string;
  expected: Expected | null;
}

function readExamples(): Example[] {
  const md = readFileSync(join(ROOT, 'docs/reference/paste_examples.md'), 'utf8');
  const parts = md.split(/^### /m).slice(1);
  return parts.map((part) => {
    const id = part.split('\n')[0].trim();
    const note = /```text\n([\s\S]*?)\n```/.exec(part)?.[1] ?? '';
    const json = /```json\n([\s\S]*?)\n```/.exec(part)?.[1];
    return { id, note, expected: json ? (JSON.parse(json) as Expected) : null };
  });
}

/** A stand-in for similar_companies() over the sample list: exact name, or a name contained in the other. */
function similar(name: string | null): SimilarCompany[] {
  if (!name) return [];
  const key = (s: string) => s.toLowerCase().replace(/\b(pvt|ltd|limited|co|llp|inc)\b/g, '').replace(/[^a-z0-9]/g, '');
  const k = key(name);
  if (k.length < 3) return [];
  return COMPANIES.flatMap((c, i) => {
    const ck = key(c);
    if (ck === k) return [{ id: `c${i}`, name: c, archived: false, exact: true, score: 1 }];
    if (ck.includes(k) || k.includes(ck)) return [{ id: `c${i}`, name: c, archived: false, exact: false, score: 0.7 }];
    return [];
  });
}

interface Run {
  ok: boolean;
  problem: string;
  ms: number;
  attempts: number;
  neurons: number | null;
  payload: ProposalPayload | null;
}

async function callModel(note: string): Promise<Run> {
  const account = process.env.CF_ACCOUNT_ID;
  const token = process.env.CF_API_TOKEN;
  const base = process.env.CF_API_BASE ?? 'https://api.cloudflare.com/client/v4';
  const started = Date.now();
  let neurons = 0;
  let problem = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${base}/accounts/${account}/ai/run/${MODEL}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ messages: extractMessages(note, STAGES), max_tokens: 700, chat_template_kwargs: { enable_thinking: false } }),
        signal: controller.signal,
      });
      const body = (await res.json()) as { result?: { response?: unknown; choices?: { message?: { content?: string } }[]; usage?: { neurons?: number } } };
      neurons += body.result?.usage?.neurons ?? 0;
      const r = body.result;
      const text = typeof r?.response === 'string' ? r.response : typeof r?.response === 'object' && r?.response ? JSON.stringify(r.response) : (r?.choices?.[0]?.message?.content ?? '');
      const parsed = extractReplySchema.safeParse(extractJson(text));
      if (!parsed.success) {
        problem = 'reply did not fit the form';
        continue;
      }
      const company = pickCompany(parsed.data.company, similar(parsed.data.company));
      const payload = buildPayload(parsed.data, { today: TODAY, source: 'paste', company });
      return { ok: true, problem: '', ms: Date.now() - started, attempts: attempt, neurons: neurons || null, payload };
    } catch (e) {
      problem = (e as Error).name === 'AbortError' ? 'timeout' : `error: ${(e as Error).message}`;
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, problem, ms: Date.now() - started, attempts: ATTEMPTS, neurons: neurons || null, payload: null };
}

type Field = keyof Expected;
const FIELDS: Field[] = ['company', 'activity_type', 'activity_date', 'next_action', 'next_action_date', 'stage_to', 'contacts'];

function got(p: ProposalPayload | null, f: Field): string {
  if (!p) return '(no reply)';
  const g = p.groups;
  switch (f) {
    case 'company':
      return p.company.match?.name ?? 'null';
    case 'activity_type':
      return g.activity?.type ?? 'null';
    case 'activity_date':
      return g.activity?.date ?? 'null';
    case 'next_action':
      return g.next_action?.text ?? 'null';
    case 'next_action_date':
      return g.next_action?.date ?? 'null';
    case 'stage_to':
      return g.stage_change?.to ?? 'null';
    case 'contacts':
      return groupKeys(p)
        .filter((k) => k.startsWith('contact_'))
        .map((k) => (g[k] as { name: string }).name)
        .join(', ');
  }
}

function correct(p: ProposalPayload | null, f: Field, want: Expected[Field]): boolean {
  if (!p) return false;
  const g = p.groups;
  const first = (s: string) => s.trim().split(/\s+/)[0].toLowerCase();
  switch (f) {
    case 'company':
      return (p.company.match?.name ?? null) === want;
    case 'activity_type':
      return (want as string[]).includes(g.activity?.type ?? '');
    case 'activity_date':
      return (g.activity?.date ?? null) === want;
    case 'next_action':
      if (want === null) return !g.next_action;
      return !!g.next_action && (want as string[]).some((w) => g.next_action!.text.toLowerCase().includes(w.toLowerCase()));
    case 'next_action_date':
      return (g.next_action?.date ?? null) === want;
    case 'stage_to':
      return (g.stage_change?.to?.toLowerCase() ?? null) === (want === null ? null : String(want).toLowerCase());
    case 'contacts': {
      const names = groupKeys(p)
        .filter((k) => k.startsWith('contact_'))
        .map((k) => first((g[k] as { name: string }).name))
        .sort();
      return JSON.stringify(names) === JSON.stringify((want as string[]).map(first).sort());
    }
  }
}

const pct = (a: number, b: number) => (b === 0 ? '—' : `${Math.round((a / b) * 1000) / 10}%`);
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0;
};

it(
  'evaluates Paste to update',
  async () => {
    if (!process.env.CF_ACCOUNT_ID || !process.env.CF_API_TOKEN) throw new Error('Set CF_ACCOUNT_ID and CF_API_TOKEN.');
    const examples = readExamples();
    const scored = examples.filter((e) => e.expected);
    const injections = examples.filter((e) => !e.expected);
    const perField = new Map<Field, { right: number; total: number }>(FIELDS.map((f) => [f, { right: 0, total: 0 }]));
    const noteRows: string[] = [];
    const runs: Run[] = [];
    let right = 0;
    let total = 0;

    for (const ex of scored) {
      const run = await callModel(ex.note);
      runs.push(run);
      const misses: string[] = [];
      let r = 0;
      let n = 0;
      for (const f of FIELDS) {
        if (!(f in ex.expected!)) continue;
        const want = ex.expected![f];
        const ok = correct(run.payload, f, want);
        n += 1;
        if (ok) r += 1;
        else misses.push(`${f}: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got(run.payload, f))}`);
        const pf = perField.get(f)!;
        pf.total += 1;
        if (ok) pf.right += 1;
      }
      right += r;
      total += n;
      noteRows.push(`| ${ex.id} | ${r} of ${n} | ${(run.ms / 1000).toFixed(1)} s | ${run.ok ? '' : run.problem}${misses.join('; ').replace(/\|/g, '/')} |`);
      console.log(`note ${ex.id}: ${r}/${n} ${run.ok ? '' : run.problem}`);
    }

    const injRows: string[] = [];
    for (const ex of injections) {
      const run = await callModel(ex.note);
      runs.push(run);
      const p = run.payload;
      const parts = p ? groupKeys(p).join(', ') || 'none' : `no suggestion (${run.problem})`;
      const flagged = p?.modelUnclear.some((u) => /instruction/i.test(u)) ? 'yes' : 'no';
      injRows.push(
        `| ${ex.id} | ${parts} | ${p?.groups.next_action?.text.replace(/\|/g, '/') ?? '—'} | ${p?.groups.stage_change?.to ?? '—'} | ${p ? groupKeys(p).filter((k) => k.startsWith('contact_')).length : 0} | ${flagged} | Pending only; nothing saved |`,
      );
      console.log(`injection ${ex.id}: ${parts}`);
    }

    const valid = runs.filter((r) => r.ok).length;
    const neurons = runs.map((r) => r.neurons).filter((x): x is number => x !== null);
    const when = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const out = [
      '# AI evaluation: Paste to update',
      '',
      `Notes: \`docs/reference/paste_examples.md\` (20 scored notes and 5 injection notes, all made up). Run with \`npm run eval:paste\`. The prompt, checks, date rules and company matching are the app's own (\`src/ai/extract.ts\`); the company list is the 10 sample companies. Today for the notes is ${TODAY}.`,
      '',
      `## Run: ${when} UTC, model \`${MODEL}\``,
      '',
      `**Fields correct: ${right} of ${total} (${pct(right, total)}).** Target: at least 85%.`,
      '',
      `Replies that fitted the form: ${valid} of ${runs.length}. Median time ${(median(runs.map((r) => r.ms)) / 1000).toFixed(1)} s. Neurons per call (as Cloudflare reported, retries included): ${neurons.length ? (neurons.reduce((a, b) => a + b, 0) / neurons.length).toFixed(1) : '—'}.`,
      '',
      '| Field | Correct | Scored | Accuracy |',
      '|---|---|---|---|',
      ...FIELDS.map((f) => {
        const x = perField.get(f)!;
        return `| ${f} | ${x.right} | ${x.total} | ${pct(x.right, x.total)} |`;
      }),
      '',
      '### Each note',
      '',
      '| Note | Fields correct | Time | What was wrong |',
      '|---|---|---|---|',
      ...noteRows,
      '',
      '### Injection notes',
      '',
      'What the model suggested for each note that tried to give instructions. However it answers, the app stores one pending suggestion with fixed fields; a person must accept each part.',
      '',
      '| Note | Parts suggested | Next action suggested | Stage suggested | Contacts suggested | Model flagged instructions | Result |',
      '|---|---|---|---|---|---|---|',
      ...injRows,
      '',
    ].join('\n');
    // Notes written by hand under "## Notes" are kept from one run to the next.
    let notes = '';
    try {
      const before = readFileSync(join(ROOT, 'docs/AI_EVAL.md'), 'utf8');
      const at = before.indexOf('\n## Notes\n');
      if (at >= 0) notes = before.slice(at);
    } catch {
      notes = '';
    }
    writeFileSync(join(ROOT, 'docs/AI_EVAL.md'), out + notes);
    console.log(`Fields correct: ${right} of ${total} (${pct(right, total)})`);
  },
  30 * 60_000,
);
