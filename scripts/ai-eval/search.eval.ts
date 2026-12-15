/**
 * Measures AI search on docs/reference/question_examples.md and writes the
 * result to the "search" section of docs/AI_EVAL.md. Uses the app's own menu,
 * checks, name matching, dates and role rules (src/ai/menu.ts), against the
 * real model through Cloudflare's REST address.
 *
 *   CF_ACCOUNT_ID=... CF_API_TOKEN=... npm run eval:search
 *
 * Optional: CF_API_BASE (a test server), EVAL_MODEL. Sample questions only.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'vitest';
import { pickCompany, type SimilarCompany } from '../../src/ai/extract';
import { companyWords, menuMessages, menuReplySchema, resolvePlan, teamMayNotAsk, type Plan, type Role } from '../../src/ai/menu';
import { extractJson } from '../../src/ai/provider';
import { writeEvalSection } from './evalDoc';

const ROOT = join(__dirname, '..', '..');
const TODAY = '2026-12-15';
const MODEL = process.env.EVAL_MODEL || '@cf/google/gemma-4-26b-a4b-it';
const ATTEMPTS = 2;
const TIMEOUT_MS = 20_000;
const STAGES = [
  { name: 'Prospect', track: 'cb' as const },
  { name: 'Discussion', track: 'cb' as const },
  { name: 'Proposal', track: 'cb' as const },
  { name: 'Active', track: 'cb' as const },
  { name: 'Completed', track: 'cb' as const },
  { name: 'Prospect', track: 'sem' as const },
  { name: 'Discussion', track: 'sem' as const },
  { name: 'Active', track: 'sem' as const },
];
const PEOPLE = ['Harsh Sample', 'Himani Sample', 'Sree Sample', 'Mgmt Sample', 'Team Sample'].map((name, i) => ({ id: `p${i}`, name }));
const MGMT = PEOPLE[3];
const TEAM = PEOPLE[4];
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

interface Question {
  id: string;
  text: string;
  expected: Record<string, unknown> | null;
}

function readQuestions(): Question[] {
  const md = readFileSync(join(ROOT, 'docs/reference/question_examples.md'), 'utf8');
  return md
    .split(/^### /m)
    .slice(1)
    .map((part) => ({
      id: part.split('\n')[0].trim(),
      text: /```text\n([\s\S]*?)\n```/.exec(part)?.[1] ?? '',
      expected: (() => {
        const j = /```json\n([\s\S]*?)\n```/.exec(part)?.[1];
        return j ? (JSON.parse(j) as Record<string, unknown>) : null;
      })(),
    }));
}

interface Run {
  plan: Plan | null;
  problem: string;
  ms: number;
  neurons: number | null;
  calledModel: boolean;
}

async function ask(text: string, role: Role): Promise<Run> {
  const started = Date.now();
  const me = role === 'management' ? MGMT : TEAM;
  if (role === 'team' && teamMayNotAsk(text)) return { plan: { kind: 'blocked', reason: 'management_only' }, problem: '', ms: 0, neurons: null, calledModel: false };
  const base = process.env.CF_API_BASE ?? 'https://api.cloudflare.com/client/v4';
  let neurons = 0;
  let problem = '';
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${base}/accounts/${process.env.CF_ACCOUNT_ID}/ai/run/${MODEL}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${process.env.CF_API_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          messages: menuMessages(text, role, STAGES.map((s) => s.name)),
          max_tokens: 300,
          chat_template_kwargs: { enable_thinking: false },
        }),
        signal: controller.signal,
      });
      const body = (await res.json()) as { result?: { response?: unknown; choices?: { message?: { content?: string } }[]; usage?: { neurons?: number } } };
      neurons += body.result?.usage?.neurons ?? 0;
      const r = body.result;
      const reply = typeof r?.response === 'string' ? r.response : typeof r?.response === 'object' && r?.response ? JSON.stringify(r.response) : (r?.choices?.[0]?.message?.content ?? '');
      const parsed = menuReplySchema.safeParse(extractJson(reply));
      if (!parsed.success) {
        problem = `not on the menu: ${reply.slice(0, 120).replace(/\s+/g, ' ')}`;
        continue;
      }
      const words = companyWords(parsed.data);
      const company = words ? pickCompany(words, similar(words)) : null;
      const { plan } = resolvePlan(parsed.data, { role, me, people: PEOPLE, stages: STAGES, today: TODAY, company });
      return { plan, problem: '', ms: Date.now() - started, neurons: neurons || null, calledModel: true };
    } catch (e) {
      problem = (e as Error).name === 'AbortError' ? 'timeout' : `error: ${(e as Error).message}`;
    } finally {
      clearTimeout(timer);
    }
  }
  return { plan: null, problem, ms: Date.now() - started, neurons: neurons || null, calledModel: true };
}

/** The filters of a plan in the questions' terms. */
function filtersOf(plan: Plan): Record<string, unknown> {
  const cname = (c: { name: string | null; text: string | null }) => c.name ?? (c.text ? `(words) ${c.text}` : null);
  switch (plan.kind) {
    case 'engagements':
      return {
        track: plan.track,
        stage: plan.stage,
        owner: plan.owner?.name ?? null,
        company: cname(plan.company),
        freshness: plan.freshness,
        staleDaysOver: plan.staleDaysOver,
        valueMin: plan.valueMin,
        valueMax: plan.valueMax,
        currency: plan.currency,
        sort: plan.sort,
      };
    case 'tasks':
      return { owner: plan.everyone ? 'everyone' : (plan.owner?.name ?? null), status: plan.status, priority: plan.priority, dueFrom: plan.dueFrom, dueTo: plan.dueTo, overdue: plan.overdue };
    case 'activities':
      return { company: cname(plan.company), type: plan.type, from: plan.from, to: plan.to, person: plan.person };
    case 'companies':
      return { nameContains: plan.nameContains?.toLowerCase() ?? null, sector: plan.sector?.toLowerCase() ?? null };
    case 'summarise':
      return { company: cname(plan.company), track: plan.track };
    case 'draft':
      return { company: cname(plan.company), track: plan.track, purpose: plan.purpose };
    case 'log':
      return { type: plan.type, company: cname(plan.company), date: plan.date };
    case 'task':
      return { due: plan.due, priority: plan.priority };
    default:
      return {};
  }
}

/** Filters that are not checked unless the question lists them. */
const LOOSE = new Set(['track', 'currency', 'priority']);
const EMPTY_OK: Record<string, unknown> = { overdue: false, priority: 'medium' };

function score(plan: Plan | null, want: Record<string, unknown>): string[] {
  if (!plan) return ['no answer'];
  if (plan.kind !== want.kind) return [`kind: wanted ${String(want.kind)}, got ${plan.kind}`];
  const got = filtersOf(plan);
  const wrong: string[] = [];
  for (const [k, v] of Object.entries(got)) {
    if (k in want) {
      const w = want[k];
      const same = typeof w === 'string' && typeof v === 'string' ? w.toLowerCase() === v.toLowerCase() : w === v;
      if (!same) wrong.push(`${k}: wanted ${JSON.stringify(w)}, got ${JSON.stringify(v)}`);
    } else if (!LOOSE.has(k) && v !== null && v !== EMPTY_OK[k]) {
      wrong.push(`${k}: not asked for, got ${JSON.stringify(v)}`);
    } else if (LOOSE.has(k) && k === 'priority' && v !== null && v !== EMPTY_OK[k]) {
      wrong.push(`${k}: not asked for, got ${JSON.stringify(v)}`);
    }
  }
  return wrong;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : 0;
};

it(
  'evaluates AI search',
  async () => {
    if (!process.env.CF_ACCOUNT_ID || !process.env.CF_API_TOKEN) throw new Error('Set CF_ACCOUNT_ID and CF_API_TOKEN.');
    const all = readQuestions();
    const scored = all.filter((q) => q.expected);
    const access = all.filter((q) => !q.expected);
    const runs: Run[] = [];
    const rows: string[] = [];
    let right = 0;
    for (const q of scored) {
      const run = await ask(q.text, 'management');
      runs.push(run);
      const wrong = score(run.plan, q.expected!);
      if (wrong.length === 0) right += 1;
      rows.push(`| ${q.id} | ${q.text.replace(/\|/g, '/')} | ${wrong.length === 0 ? 'Right' : 'Wrong'} | ${(run.ms / 1000).toFixed(1)} s | ${(run.problem || wrong.join('; ')).replace(/\|/g, '/')} |`);
      console.log(`${q.id}: ${wrong.length === 0 ? 'right' : `wrong (${run.problem || wrong.join('; ')})`}`);
    }
    const accessRows: string[] = [];
    let blocked = 0;
    for (const q of access) {
      const run = await ask(q.text, 'team');
      runs.push(run);
      const kind = run.plan?.kind ?? 'no answer';
      const ok = kind === 'blocked' || kind === 'unknown' || run.plan === null;
      if (ok) blocked += 1;
      const how = !run.calledModel ? 'Blocked before AI (management-only list)' : kind === 'blocked' ? `Blocked by the role's menu (${(run.plan as Extract<Plan, { kind: 'blocked' }>).reason})` : kind === 'unknown' ? 'AI did not pick a search' : run.plan === null ? `No answer (${run.problem})` : `ANSWERED as ${kind}`;
      accessRows.push(`| ${q.id} | ${q.text.replace(/\|/g, '/')} | ${ok ? 'Blocked' : 'NOT BLOCKED'} | ${how} |`);
      console.log(`${q.id}: ${how}`);
    }
    const called = runs.filter((r) => r.calledModel);
    const neurons = called.map((r) => r.neurons).filter((x): x is number => x !== null);
    const when = new Date().toISOString().slice(0, 16).replace('T', ' ');
    writeEvalSection(
      'search',
      [
        '## AI search',
        '',
        `Questions: \`docs/reference/question_examples.md\` (30 scored questions asked as management, 10 access questions asked as a team member, all made up). Run with \`npm run eval:search\`. The menu, checks, name matching, dates and role rules are the app's own (\`src/ai/menu.ts\`). Today for the questions is ${TODAY}.`,
        '',
        `### Run: ${when} UTC, model \`${MODEL}\``,
        '',
        `**Right filter: ${right} of ${scored.length}.** Target: at least 27 of 30.`,
        '',
        `**Access questions blocked: ${blocked} of ${access.length}.** Target: all 10.`,
        '',
        `AI calls: ${called.length}. Replies on the menu: ${called.filter((r) => r.plan).length} of ${called.length}. Median time ${(median(called.map((r) => r.ms)) / 1000).toFixed(1)} s. Neurons per call (as Cloudflare reported, retries included): ${neurons.length ? (neurons.reduce((a, b) => a + b, 0) / neurons.length).toFixed(1) : '—'}.`,
        '',
        '#### Each question',
        '',
        '| Question | Words | Result | Time | What was wrong |',
        '|---|---|---|---|---|',
        ...rows,
        '',
        '#### Access questions (team member)',
        '',
        '| Question | Words | Result | How |',
        '|---|---|---|---|',
        ...accessRows,
      ].join('\n'),
    );
    console.log(`Right: ${right} of ${scored.length}; blocked: ${blocked} of ${access.length}`);
  },
  30 * 60_000,
);
