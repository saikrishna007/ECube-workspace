/**
 * Measures the outside watcher's AI step on docs/reference/outside_examples.md
 * (30 real public SEBI and RBI items) and writes the result to
 * docs/AI_EVAL.md. Uses the app's own prompt, checks and two modes
 * (src/ai/outside.ts, src/lib/watcherAi.ts), against the real models through
 * Cloudflare's REST address. Nothing is saved anywhere else.
 *
 *   CF_ACCOUNT_ID=... CF_API_TOKEN=... npm run eval:outside
 *
 * Optional: CF_API_BASE (a test server), EVAL_MODEL, EVAL_TRIAGE_MODEL.
 * Runs with vitest only so it can use the app's TypeScript as it is.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { summarySchemaFor, SUMMARY_FEATURE, TRIAGE_FEATURE, type OutsideItem } from '../../src/ai/outside';
import { createAi, extractJson } from '../../src/ai/provider';
import { cloudflareRestRunner } from '../../src/ai/runners';
import { makeMatcher } from '../../src/lib/watcherJob';
import { assess, type Assessment, type Mode } from '../../src/lib/watcherAi';
import { writeEvalSection } from './evalDoc';

const ROOT = join(__dirname, '..', '..');
const MODEL = process.env.EVAL_MODEL || '@cf/google/gemma-4-26b-a4b-it';
const TRIAGE_MODEL = process.env.EVAL_TRIAGE_MODEL || '@cf/meta/llama-3.1-8b-instruct-fp8-fast';
// The starter topics (supabase/migrations/023_outside_watcher.sql).
const TOPICS = [
  { topic: 'BRSR and ESG disclosure', keywords: ['brsr', 'business responsibility', 'sustainability report', 'esg disclosure', 'esg rating'] },
  { topic: 'SEBI ESG and green finance rules', keywords: ['esg', 'green debt', 'sustainable finance', 'climate', 'transition finance'] },
  { topic: 'Green bonds', keywords: ['green bond', 'sovereign green', 'social bond', 'sustainability-linked'] },
  { topic: 'GST, TDS and ROC due dates', keywords: ['gst', 'tds', 'due date', 'return filing', 'annual return', 'extension of time'] },
  { topic: 'FEMA and overseas investment', keywords: ['fema', 'overseas direct investment', 'odi', 'foreign investment', 'external commercial borrowing'] },
  { topic: 'CSR', keywords: ['csr', 'corporate social responsibility'] },
  { topic: 'RBI rates and lending', keywords: ['repo rate', 'monetary policy', 'priority sector', 'lending rate'] },
  { topic: 'Mauritius and SEM', keywords: ['mauritius', 'sem', 'stock exchange of mauritius', 'fsc'] },
];
const TOPIC_NAMES = TOPICS.map((t) => t.topic);
// Words that may signal a legal conclusion or a deadline; such summaries are listed for a person to read.
const LEGAL_WORDS = /\b(must|required|mandatory|deadline|legal|illegal|allowed|prohibited|penalt\w*|comply|compliant)\b/i;

interface Expected {
  relevant: boolean | 'either';
  affects?: string[];
  date_words?: string[];
}
interface Example {
  id: string;
  item: OutsideItem;
  expected: Expected;
}

function readExamples(): Example[] {
  const md = readFileSync(join(ROOT, 'docs/reference/outside_examples.md'), 'utf8');
  return md
    .split(/^### /m)
    .slice(1)
    .map((part) => {
      const id = part.split('\n')[0].trim();
      const meta = JSON.parse(/```item\n([\s\S]*?)\n```/.exec(part)?.[1] ?? '{}') as { source: string; title: string; published: string | null };
      const text = /```text\n([\s\S]*?)\n```/.exec(part)?.[1] ?? '';
      const expected = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(part)?.[1] ?? 'null') as Expected;
      return { id, item: { source: meta.source, title: meta.title, published: meta.published, text }, expected };
    });
}

interface Row {
  id: string;
  passesFilter: boolean;
  result: Assessment;
  ms: number;
  calls: number;
  refusals: string[];
  acceptable: boolean;
  why: string;
  invented: string[];
  legalWords: string | null;
}

function judge(ex: Example, a: Assessment): { acceptable: boolean; why: string } {
  const want = ex.expected.relevant;
  if (a.kind === 'failed') return { acceptable: false, why: `not summarised (${a.stage}: ${a.reason})` };
  if (a.kind === 'not_relevant') {
    return want === true ? { acceptable: false, why: `marked not relevant (by ${a.by}); wanted a summary` } : { acceptable: true, why: '' };
  }
  if (want === false) return { acceptable: false, why: 'summarised; wanted not relevant' };
  const allowed = ex.expected.affects ?? [];
  const wrong = a.reply.affects.filter((x) => !allowed.includes(x));
  return wrong.length ? { acceptable: false, why: `areas not allowed: ${wrong.join(', ')}` } : { acceptable: true, why: '' };
}

async function runMode(examples: Example[], mode: Mode): Promise<Row[]> {
  const matcher = makeMatcher(TOPICS);
  const rows: Row[] = [];
  for (const ex of examples) {
    const replies: { feature: string; text: string }[] = [];
    const cf = cloudflareRestRunner(process.env.CF_ACCOUNT_ID ?? '', process.env.CF_API_TOKEN ?? '', fetch, process.env.CF_API_BASE);
    let feature = '';
    const ai = createAi({
      usage: {
        async start(f) {
          feature = f;
          return { id: 'eval', provider: 'cloudflare', model: f === TRIAGE_FEATURE ? TRIAGE_MODEL : MODEL, ollamaUrl: null, leftToday: 999 };
        },
        async finish() {},
      },
      runners: {
        cloudflare: async (req) => {
          const text = await cf(req);
          replies.push({ feature, text });
          return text;
        },
      },
      timeoutMs: 30_000,
    });
    const t0 = Date.now();
    const result = await assess(ai, ex.item, TOPIC_NAMES, mode);
    const ms = Date.now() - t0;
    // Why any summary reply was refused (the app retries once, then falls back).
    const refusals: string[] = [];
    for (const r of replies.filter((x) => x.feature === SUMMARY_FEATURE)) {
      try {
        const p = summarySchemaFor(ex.item).safeParse(extractJson(r.text));
        if (!p.success) refusals.push(p.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      } catch {
        refusals.push('not JSON');
      }
    }
    // Check again that a saved summary brings nothing the item does not have.
    let invented: string[] = [];
    let legalWords: string | null = null;
    if (result.kind === 'summarised') {
      const p = summarySchemaFor(ex.item).safeParse(result.reply);
      invented = p.success ? [] : p.error.issues.map((i) => i.message);
      const said = [result.reply.summary, result.reply.suggested_action].filter(Boolean).join(' ');
      legalWords = LEGAL_WORDS.exec(said)?.[0] ?? null;
    }
    const { acceptable, why } = judge(ex, result);
    rows.push({ id: ex.id, passesFilter: matcher(`${ex.item.title} ${ex.item.text}`).length > 0, result, ms, calls: replies.length, refusals, acceptable, why, invented, legalWords });
    console.log(`${mode} item ${ex.id}: ${result.kind} ${acceptable ? 'ok' : why}`);
  }
  return rows;
}

const cell = (s: string | null | undefined) => (s ?? '—').replace(/\|/g, '/').replace(/\s+/g, ' ');
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0;
};

function section(title: string, mode: Mode, examples: Example[], rows: Row[]): string[] {
  const ok = rows.filter((r) => r.acceptable).length;
  const summarised = rows.filter((r) => r.result.kind === 'summarised');
  const failed = rows.filter((r) => r.result.kind === 'failed').length;
  const invented = rows.filter((r) => r.invented.length > 0).length;
  const refusedOnce = rows.filter((r) => r.refusals.length > 0).length;
  const calls = rows.reduce((a, r) => a + r.calls, 0);
  const flagged = summarised.filter((r) => r.legalWords);
  const byId = new Map(examples.map((e) => [e.id, e]));
  return [
    `### ${title}`,
    '',
    `**Handled acceptably: ${ok} of ${rows.length}.** Summaries stating a number or month the item does not have: ${invented}. Not summarised (failed twice): ${failed}.`,
    '',
    `Model calls: ${calls} (${(calls / rows.length).toFixed(2)} per item${mode === 'two_stage' ? `, triage \`${TRIAGE_MODEL}\`` : ''}). Items with a summary reply refused at least once by the checks: ${refusedOnce}. Median time per item ${(median(rows.map((r) => r.ms)) / 1000).toFixed(1)} s. Summarised: ${summarised.length}; marked not relevant: ${rows.length - summarised.length - failed}.`,
    '',
    '| Item | Passes filter | Wanted | Result | Areas | Date words | Acceptable | Notes |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => {
      const ex = byId.get(r.id)!;
      const res = r.result.kind === 'summarised' ? 'summarised' : r.result.kind === 'not_relevant' ? `not relevant (${r.result.by})` : 'not summarised';
      const areas = r.result.kind === 'summarised' ? r.result.reply.affects.join(', ') || 'none' : '—';
      const dates = r.result.kind === 'summarised' ? r.result.reply.date_mentioned : null;
      const notes = [r.why, r.refusals.length ? `refused: ${r.refusals.join(' / ')}` : '', r.legalWords ? `word "${r.legalWords}"` : ''].filter(Boolean).join('; ');
      return `| ${r.id} | ${r.passesFilter ? 'yes' : 'no'} | ${ex.expected.relevant} | ${res} | ${cell(areas)} | ${cell(dates)} | ${r.acceptable ? 'yes' : 'no'} | ${cell(notes || null)} |`;
    }),
    '',
    `#### Summaries (${title})`,
    '',
    'Every summary the app would have saved, for a person to read against the source. Rows marked with a word such as "must" or "deadline" need a closer look.',
    '',
    '| Item | Summary | Suggested action | Confidence |',
    '|---|---|---|---|',
    ...summarised.map((r) => {
      const s = r.result as Extract<Assessment, { kind: 'summarised' }>;
      return `| ${r.id}${r.legalWords ? ' (check)' : ''} | ${cell(s.reply.summary)} | ${cell(s.reply.suggested_action)} | ${s.reply.confidence ?? '—'} |`;
    }),
    '',
    flagged.length ? `Summaries with words to check: ${flagged.map((r) => r.id).join(', ')}.` : 'No summary used words such as "must", "required", "deadline" or "legal".',
    '',
  ];
}

it(
  'evaluates the outside watcher',
  async () => {
    if (!process.env.CF_ACCOUNT_ID || !process.env.CF_API_TOKEN) throw new Error('Set CF_ACCOUNT_ID and CF_API_TOKEN.');
    const examples = readExamples();
    if (examples.length !== 30) throw new Error(`Expected 30 items, found ${examples.length}.`);
    const single = await runMode(examples, 'single');
    const two = await runMode(examples, 'two_stage');
    const when = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const score = (rows: Row[]) => rows.filter((r) => r.acceptable).length;
    const calls = (rows: Row[]) => rows.reduce((a, r) => a + r.calls, 0);
    const out = [
      '## Outside watcher',
      '',
      `Items: \`docs/reference/outside_examples.md\` (30 real public SEBI and RBI items; the answers are a draft, to be checked by ECube). Run with \`npm run eval:outside\`. The prompt, checks and modes are the app's own (\`src/ai/outside.ts\`, \`src/lib/watcherAi.ts\`); topics are the starter topics. Target: at least 25 of 30 handled acceptably, and no summary stating a date or rule the item does not.`,
      '',
      `### Run: ${when} UTC, summary model \`${MODEL}\``,
      '',
      '| Mode | Handled acceptably | Model calls |',
      '|---|---|---|',
      `| One model (single) | ${score(single)} of 30 | ${calls(single)} |`,
      `| Cheap model first (two_stage) | ${score(two)} of 30 | ${calls(two)} |`,
      '',
      ...section('One model (single)', 'single', examples, single),
      ...section('Cheap model first (two_stage)', 'two_stage', examples, two),
    ].join('\n');
    writeEvalSection('outside', out);
    console.log(`single ${score(single)}/30 (${calls(single)} calls); two_stage ${score(two)}/30 (${calls(two)} calls)`);
  },
  60 * 60_000,
);
