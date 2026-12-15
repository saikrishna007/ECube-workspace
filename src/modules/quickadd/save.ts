import { copy } from '../../copy/en';
import { formatTime } from '../../lib/format';
import { fieldErrors } from '../companies/rules';
import { logEntryInput, type LogEntryInput, type LogType } from '../activities/rules';
import { taskInput, type TaskInput } from '../tasks/rules';
import type { Deal } from './api';
import type { ReadResult } from './parse';

/** The confirm screen's fields. Every one starts from the sentence and can be changed. */
export interface QuickForm {
  saveAs: 'meeting' | 'task';
  type: LogType;
  title: string;
  date: string;
  start: string;
  end: string;
  people: string[];
  others: string;
  companyId: string;
  dealId: string;
}

export type Role = 'management' | 'team';

const c = copy.quickAdd.check;

/** Deals a person may link a meeting to: all for management, their own for the team. */
export function linkableDeals(deals: Deal[], role: Role, me: string): Deal[] {
  return role === 'management' ? deals : deals.filter((d) => d.owner_id === me);
}

/** The first form from what was read. A team member with no deal to link to starts on a personal task. */
export function formFrom(r: ReadResult, deals: Deal[], role: Role, me: string): QuickForm {
  const company = r.company;
  const mine = linkableDeals(deals, role, me);
  const openForCompany = company ? mine.filter((d) => d.company_id === company.id && !d.stage_is_terminal) : [];
  const dealId = openForCompany.length === 1 && r.type !== 'investor' ? openForCompany[0].id : '';
  const teamCannotMeet = role === 'team' && (r.type === 'investor' || dealId === '');
  return {
    saveAs: teamCannotMeet ? 'task' : 'meeting',
    type: role === 'team' && r.type === 'investor' ? 'call' : r.type,
    title: r.title,
    date: r.date ?? '',
    start: r.start ?? '',
    end: r.end ?? '',
    people: r.people.map((p) => p.name),
    others: r.outsideNames.join(', '),
    companyId: company?.id ?? '',
    dealId,
  };
}

export type SavePlan =
  | { kind: 'meeting'; input: LogEntryInput }
  | { kind: 'task'; input: TaskInput }
  | { kind: 'invalid'; errors: Record<string, string> };

/** Checks the form and turns it into what is saved. The database checks access again. */
export function planSave(f: QuickForm, deals: Deal[], role: Role, me: string): SavePlan {
  if (!f.date) return { kind: 'invalid', errors: { date: c.dateNeeded } };
  if (f.saveAs === 'task') {
    const ok = (t: string) => /^\d{2}:\d{2}/.test(t);
    const when = ok(f.start) ? ` (${formatTime(f.start)}${ok(f.end) ? `–${formatTime(f.end)}` : ''})` : '';
    const parsed = taskInput.safeParse({ title: `${f.title.trim()}${when}`, priority: 'medium', status: 'todo', due_date: f.date, tag: '' });
    return parsed.success ? { kind: 'task', input: parsed.data } : { kind: 'invalid', errors: fieldErrors(parsed.error) };
  }
  if (role === 'team') {
    if (f.type === 'investor') return { kind: 'invalid', errors: { type: c.teamNoInvestor } };
    if (!linkableDeals(deals, role, me).some((d) => d.id === f.dealId)) return { kind: 'invalid', errors: { engagement_id: c.teamNeedsDeal } };
  }
  const deal = deals.find((d) => d.id === f.dealId);
  const parsed = logEntryInput.safeParse({
    type: f.type,
    date: f.date,
    start_time: f.start,
    end_time: f.end,
    title: f.title,
    note: '',
    people: f.people,
    others: f.others,
    module_tag: f.type === 'investor' ? 'investors' : (deal?.track ?? 'general'),
    engagement_id: f.type === 'investor' ? '' : f.dealId,
  });
  return parsed.success ? { kind: 'meeting', input: parsed.data } : { kind: 'invalid', errors: fieldErrors(parsed.error) };
}
