import { formatDate, formatMoney } from '../../lib/format';
import { copy } from '../../copy/en';
import { activityTypeLabel } from '../engagements/display';
import type { SearchPlan } from './run';

/**
 * The filters of an AI search plan as removable chips, so the person sees
 * exactly what was searched and can widen it. Pure; tested in planChips.test.ts.
 */
const c = copy.ai.search.chips;
const trackNames = copy.search.asList.chips.trackNames;

export interface PlanChip {
  key: string;
  label: string;
}

function range(from: string | null, to: string | null): string {
  if (from && to) return from === to ? formatDate(from) : c.between(formatDate(from), formatDate(to));
  if (from) return c.from(formatDate(from));
  return to ? c.to(formatDate(to)) : '';
}

export function chipsFor(plan: SearchPlan): PlanChip[] {
  const out: PlanChip[] = [];
  const add = (key: string, label: string) => out.push({ key, label });
  switch (plan.kind) {
    case 'engagements': {
      if (plan.track) add('track', c.track(trackNames[plan.track]));
      if (plan.stage) add('stage', c.stage(plan.stage));
      if (plan.owner) add('owner', c.owner(plan.owner.name));
      if (plan.company.name) add('company', c.company(plan.company.name));
      else if (plan.company.text) add('company', c.companyWords(plan.company.text));
      if (plan.freshness) add('freshness', c.freshness[plan.freshness]);
      if (plan.staleDaysOver) add('staleDaysOver', c.staleOver(plan.staleDaysOver));
      const cur = plan.currency ?? 'INR';
      if (plan.valueMin !== null) add('valueMin', c.valueMin(formatMoney(plan.valueMin, cur)));
      if (plan.valueMax !== null) add('valueMax', c.valueMax(formatMoney(plan.valueMax, cur)));
      if (plan.sort) add('sort', c.sort[plan.sort]);
      break;
    }
    case 'tasks':
      if (plan.everyone) add('owner', c.everyone);
      else if (plan.owner) add('owner', c.owner(plan.owner.name));
      if (plan.status) add('status', c.status[plan.status]);
      if (plan.priority) add('priority', c.priority(plan.priority));
      if (plan.dueFrom || plan.dueTo) add('due', c.due(range(plan.dueFrom, plan.dueTo)));
      if (plan.overdue) add('overdue', c.overdue);
      break;
    case 'activities':
      if (plan.company.name) add('company', c.company(plan.company.name));
      else if (plan.company.text) add('company', c.companyWords(plan.company.text));
      if (plan.type) add('type', c.type(activityTypeLabel(plan.type)));
      if (plan.from || plan.to) add('period', c.period(range(plan.from, plan.to)));
      if (plan.person) add('person', c.person(plan.person));
      break;
    case 'companies':
      if (plan.nameContains) add('nameContains', c.name(plan.nameContains));
      if (plan.sector) add('sector', c.sector(plan.sector));
      break;
  }
  return out;
}

/**
 * The plan without one filter. A team member's task search keeps its owner
 * (their own tasks are the only ones they may search).
 */
export function withoutChip(plan: SearchPlan, key: string): SearchPlan {
  const none = { id: null, name: null, text: null, choices: [] };
  switch (plan.kind) {
    case 'engagements':
      if (key === 'company') return { ...plan, company: none };
      if (key === 'owner') return { ...plan, owner: null };
      return { ...plan, [key]: null } as SearchPlan;
    case 'tasks':
      if (key === 'owner') return plan;
      if (key === 'due') return { ...plan, dueFrom: null, dueTo: null };
      if (key === 'overdue') return { ...plan, overdue: false };
      return { ...plan, [key]: null } as SearchPlan;
    case 'activities':
      if (key === 'company') return { ...plan, company: none };
      if (key === 'period') return { ...plan, from: null, to: null };
      return { ...plan, [key]: null } as SearchPlan;
    case 'companies':
      return { ...plan, [key]: null } as SearchPlan;
  }
}
