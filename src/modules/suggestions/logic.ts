/**
 * Suggestions screen rules: the first version of each part's form (from the
 * proposal), checking a form before Accept, and whether the person changed
 * anything (recorded as "edited"). Pure, no React.
 */
import { z } from 'zod';
import { copy } from '../../copy/en';
import { describeError } from '../../lib/records';
import { LOG_TYPES, type LogType } from '../activities/rules';
import type { GroupKey, ProposalPayload } from '../../ai/extract';

export type Role = 'management' | 'team';
export type Outcome = 'accepted' | 'edited' | 'rejected';

export interface Decision {
  outcome: Outcome;
  by: string;
  at: string;
  record: string | null;
}

export interface Deal {
  id: string;
  company_id: string;
  company_name: string;
  name: string | null;
  track: 'cb' | 'sem';
  owner_id: string;
  stage_id: string;
  stage_name: string;
  stage_position: number;
  stage_is_terminal: boolean | null;
  next_action: string;
  next_action_date: string | null;
}

export interface Stage {
  id: string;
  name: string;
  track: 'cb' | 'sem';
  position: number;
}

export interface ActivityForm {
  type: string;
  date: string;
  title: string;
  note: string;
}
export interface NextForm {
  text: string;
  date: string;
}
export interface StageForm {
  stageId: string;
  reason: string;
}
export interface ContactForm {
  name: string;
  role: string;
  email: string;
  phone: string;
}
export type GroupForm = ActivityForm | NextForm | StageForm | ContactForm;

const e = copy.ai.review.errors;

export const isContact = (g: GroupKey) => g.startsWith('contact_');

/** Deals this person may change: all for management, their own for the team. Open deals first. */
export function dealsFor(deals: Deal[], companyId: string, role: Role, me: string): Deal[] {
  return deals
    .filter((d) => d.company_id === companyId && (role === 'management' || d.owner_id === me))
    .sort((a, b) => Number(Boolean(a.stage_is_terminal)) - Number(Boolean(b.stage_is_terminal)) || a.stage_position - b.stage_position);
}

/** The deal to start with: only when there is exactly one open deal to choose. */
export function firstDeal(deals: Deal[]): string {
  const open = deals.filter((d) => !d.stage_is_terminal);
  return open.length === 1 ? open[0].id : '';
}

/** The stage the note names, in the deal's track: same name, ignoring case and spaces. */
export function stageFor(name: string, track: 'cb' | 'sem' | null, stages: Stage[]): Stage | null {
  if (!track) return null;
  const k = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const want = k(name);
  if (!want) return null;
  const inTrack = stages.filter((s) => s.track === track);
  return inTrack.find((s) => k(s.name) === want) ?? inTrack.find((s) => k(s.name).startsWith(want) || want.startsWith(k(s.name))) ?? null;
}

/** The form for a part, as the suggestion has it. */
export function initialForm(p: ProposalPayload, g: GroupKey, deal: Deal | null, stages: Stage[]): GroupForm {
  if (g === 'activity') {
    const a = p.groups.activity!;
    return { type: a.type ?? '', date: a.date ?? '', title: a.title, note: a.note ?? '' };
  }
  if (g === 'next_action') {
    const n = p.groups.next_action!;
    return { text: n.text, date: n.date ?? '' };
  }
  if (g === 'stage_change') {
    const s = p.groups.stage_change!;
    return { stageId: stageFor(s.to, deal?.track ?? null, stages)?.id ?? '', reason: s.reason ?? '' };
  }
  const c = p.groups[g]!;
  if (!('name' in c)) throw new Error(`Not a contact: ${g}`);
  return { name: c.name, role: c.role ?? '', email: c.email ?? '', phone: c.phone ?? '' };
}

/** Whether the person changed the form from the suggestion. */
export function isEdited(form: GroupForm, initial: GroupForm): boolean {
  const norm = (f: GroupForm) => JSON.stringify(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v).trim()])));
  return norm(form) !== norm(initial);
}

export type Checked = { ok: true; vals: Record<string, unknown> } | { ok: false; errors: Record<string, string> };

const line = (max: number) => z.string().transform((s) => s.replace(/\s+/g, ' ').trim()).pipe(z.string().max(max, copy.validation.tooLong(max)));
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^[0-9+()\- ]{6,25}$/;

function errorsOf(err: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of err.issues) out[String(i.path[0] ?? 'form')] ??= i.message;
  return out;
}

/**
 * Checks a part before it is saved and gives the values ai_apply_group()
 * expects. The database checks access and every rule again.
 */
export function checkGroup(
  g: GroupKey,
  form: GroupForm,
  ctx: { role: Role; deal: Deal | null; companyId: string; stages: Stage[] },
): Checked {
  if (g === 'activity') {
    const f = form as ActivityForm;
    const errors: Record<string, string> = {};
    if (!(LOG_TYPES as readonly string[]).includes(f.type)) errors.type = e.type;
    else if (f.type === 'investor' && ctx.role === 'team') errors.type = e.teamInvestor;
    if (!DATE.test(f.date)) errors.date = e.date;
    const title = line(200).safeParse(f.title);
    if (!title.success || title.data === '') errors.title = title.success ? e.title : title.error.issues[0].message;
    if (f.note.trim().length > 5000) errors.note = copy.validation.tooLong(5000);
    if (f.type === 'investor' && ctx.deal) errors.deal = e.investorNoDeal;
    if (f.type !== 'investor' && !ctx.deal) errors.deal = e.dealNeeded;
    if (Object.keys(errors).length) return { ok: false, errors };
    return { ok: true, vals: { type: f.type as LogType, date: f.date, title: title.success ? title.data : '', note: f.note.trim(), people: [] } };
  }
  if (g === 'next_action') {
    const f = form as NextForm;
    const parsed = z
      .object({
        text: line(300).pipe(z.string().min(1, e.nextText)),
        date: z.string().refine((d) => d === '' || DATE.test(d), e.date),
      })
      .safeParse(f);
    const errors = parsed.success ? {} : errorsOf(parsed.error);
    if (!ctx.deal) errors.deal = e.dealNeeded;
    if (!parsed.success || !ctx.deal) return { ok: false, errors };
    return { ok: true, vals: { text: parsed.data.text, date: parsed.data.date } };
  }
  if (g === 'stage_change') {
    const f = form as StageForm;
    const errors: Record<string, string> = {};
    if (!ctx.deal) errors.deal = e.dealNeeded;
    const stage = ctx.stages.find((s) => s.id === f.stageId && s.track === ctx.deal?.track);
    if (!stage) errors.stageId = e.stage;
    const reason = f.reason.trim();
    if (/[\r\n]/.test(reason) || reason.length > 200) errors.reason = e.reasonLine;
    if (stage && ctx.deal && stage.id === ctx.deal.stage_id) errors.stageId = e.sameStage;
    if (stage && ctx.deal && stage.position < ctx.deal.stage_position && reason === '') errors.reason = e.reasonBack;
    if (Object.keys(errors).length) return { ok: false, errors };
    return { ok: true, vals: { stage_id: f.stageId, reason } };
  }
  const f = form as ContactForm;
  const errors: Record<string, string> = {};
  const name = f.name.replace(/\s+/g, ' ').trim();
  if (!name || name.length > 200) errors.name = e.name;
  if (f.role.trim().length > 200) errors.role = copy.validation.tooLong(200);
  const email = f.email.trim().toLowerCase();
  if (email && !EMAIL.test(email)) errors.email = e.email;
  const phone = f.phone.trim();
  if (phone && !PHONE.test(phone)) errors.phone = e.phone;
  if (!ctx.companyId) errors.company = e.companyNeeded;
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, vals: { name, role: f.role.trim(), email, phone } };
}

/** Plain words for what the database said. */
export function describeApplyError(err: unknown): string {
  const message = err instanceof Error ? err.message : typeof err === 'object' && err && 'message' in err ? String((err as { message: unknown }).message) : '';
  const known: Record<string, string> = {
    ECUBE_AI_GROUP_DONE: e.done,
    ECUBE_AI_PROPOSAL_NOT_FOUND: e.notFound,
    ECUBE_AI_WRONG_DEAL: e.wrongDeal,
    ECUBE_AI_DEAL_NEEDED: e.dealNeeded,
    ECUBE_AI_COMPANY_NEEDED: e.companyNeeded,
    ECUBE_STAGE_BACK_NEEDS_REASON: e.reasonBack,
    ECUBE_REASON_ONE_LINE: e.reasonLine,
    ECUBE_STAGE_INACTIVE: e.stage,
  };
  return known[message] ?? describeError(err);
}
