import { MODULES, type ModuleDef, type ModuleId, type Role } from './registry';

/**
 * Whether a role may open a module. Drives the menu and the route guard.
 * This is convenience only: the database rules are the real lock.
 */
export function canSee(module: ModuleId | ModuleDef, role: Role | null | undefined): boolean {
  if (!role) return false;
  const def = typeof module === 'string' ? MODULES.find((m) => m.id === module) : module;
  if (!def) return false;
  switch (def.access) {
    case 'all':
    case 'own':
      return true;
    case 'management':
      return role === 'management';
  }
}

/** Modules a role may open, in menu order. */
export function visibleModules(role: Role | null | undefined): ModuleDef[] {
  return MODULES.filter((m) => canSee(m, role));
}
