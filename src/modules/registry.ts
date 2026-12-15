/**
 * The twelve modules, plus the Monday review dashboard, their routes and who may open them.
 * Taken from docs/PROJECT_BRIEF.md. The database rules are the real lock;
 * this list only drives navigation and route guards.
 */

import { copy } from '../copy/en';

export type Role = 'management' | 'team';

/** all: every signed-in user. management: management only. own: everyone, own rows only. */
export type Access = 'all' | 'management' | 'own';

export type ModuleId =
  | 'cb'
  | 'sem'
  | 'companies'
  | 'financials'
  | 'weekly'
  | 'meetings'
  | 'accounts'
  | 'investors'
  | 'compliance'
  | 'candidates'
  | 'ei'
  | 'tasks'
  | 'dashboard';

export interface ModuleDef {
  id: ModuleId;
  title: string;
  path: string;
  access: Access;
  group: 'workspace' | 'management' | 'personal';
}

export const MODULES: readonly ModuleDef[] = [
  { id: 'cb', title: copy.nav.modules.cb, path: '/cb', access: 'all', group: 'workspace' },
  { id: 'sem', title: copy.nav.modules.sem, path: '/sem', access: 'all', group: 'workspace' },
  { id: 'companies', title: copy.nav.modules.companies, path: '/companies', access: 'all', group: 'workspace' },
  // Financials: every member reads it (agreed in Prompt 12). Statement of accounts: management only.
  { id: 'financials', title: copy.nav.modules.financials, path: '/financials', access: 'all', group: 'workspace' },
  // The Monday review dashboard (Prompt 13): management only.
  { id: 'dashboard', title: copy.nav.modules.dashboard, path: '/dashboard', access: 'management', group: 'management' },
  { id: 'weekly', title: copy.nav.modules.weekly, path: '/weekly', access: 'management', group: 'management' },
  { id: 'meetings', title: copy.nav.modules.meetings, path: '/meetings', access: 'management', group: 'management' },
  { id: 'accounts', title: copy.nav.modules.accounts, path: '/accounts', access: 'management', group: 'management' },
  { id: 'investors', title: copy.nav.modules.investors, path: '/investors', access: 'management', group: 'management' },
  { id: 'compliance', title: copy.nav.modules.compliance, path: '/compliance', access: 'management', group: 'management' },
  { id: 'candidates', title: copy.nav.modules.candidates, path: '/candidates', access: 'management', group: 'management' },
  { id: 'ei', title: copy.nav.modules.ei, path: '/ei', access: 'management', group: 'management' },
  { id: 'tasks', title: copy.nav.modules.tasks, path: '/tasks', access: 'own', group: 'personal' },
];

export function getModule(id: ModuleId): ModuleDef {
  const m = MODULES.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown module: ${id}`);
  return m;
}
