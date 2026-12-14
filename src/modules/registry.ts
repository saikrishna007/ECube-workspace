/**
 * The twelve modules, their routes and who may open them.
 * Taken from docs/PROJECT_BRIEF.md. The database rules are the real lock;
 * this list only drives navigation and route guards.
 */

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
  | 'tasks';

export interface ModuleDef {
  id: ModuleId;
  title: string;
  path: string;
  access: Access;
  group: 'workspace' | 'management' | 'personal';
}

export const MODULES: readonly ModuleDef[] = [
  { id: 'cb', title: 'CB and advisory BD', path: '/cb', access: 'all', group: 'workspace' },
  { id: 'sem', title: 'SEM BD', path: '/sem', access: 'all', group: 'workspace' },
  { id: 'companies', title: 'Companies', path: '/companies', access: 'all', group: 'workspace' },
  // Financials visibility to the team is still to be confirmed with the SPOC (PROGRESS.md, open issue 2).
  { id: 'financials', title: 'Financials', path: '/financials', access: 'all', group: 'workspace' },
  { id: 'weekly', title: 'Weekly log', path: '/weekly', access: 'management', group: 'management' },
  { id: 'meetings', title: 'Meetings', path: '/meetings', access: 'management', group: 'management' },
  { id: 'accounts', title: 'Statement of accounts', path: '/accounts', access: 'management', group: 'management' },
  { id: 'investors', title: 'Investor conversations', path: '/investors', access: 'management', group: 'management' },
  { id: 'compliance', title: 'Compliance', path: '/compliance', access: 'management', group: 'management' },
  { id: 'candidates', title: 'Candidates', path: '/candidates', access: 'management', group: 'management' },
  { id: 'ei', title: 'EI tracker', path: '/ei', access: 'management', group: 'management' },
  { id: 'tasks', title: 'Personal tasks', path: '/tasks', access: 'own', group: 'personal' },
];

export function getModule(id: ModuleId): ModuleDef {
  const m = MODULES.find((x) => x.id === id);
  if (!m) throw new Error(`Unknown module: ${id}`);
  return m;
}
