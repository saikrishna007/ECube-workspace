/**
 * Notes which modules each person opens, for the monthly check (Admin →
 * Monthly check). At most one note per person, module and day: the database
 * ignores repeats, and this file avoids even asking twice. Only person,
 * module and day are kept. A failed note (offline, for example) is ignored.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { todayKey } from '../lib/format';
import { requireSupabase } from '../lib/supabase';
import { canSee } from '../modules/access';
import { MODULES, type ModuleId, type Role } from '../modules/registry';

export type VisitModule = ModuleId | 'today' | 'search' | 'admin';

/** The module an address belongs to, or null (sign-in, health, unknown pages). */
export function moduleOfPath(path: string): VisitModule | null {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (clean === '/') return 'today';
  if (clean === '/search') return 'search';
  if (clean === '/admin' || clean.startsWith('/admin/')) return 'admin';
  const m = MODULES.find((x) => clean === x.path || clean.startsWith(`${x.path}/`));
  return m ? m.id : null;
}

/** Whether this person may open it, so a blocked address is never counted. */
export function countsFor(module: VisitModule, role: Role): boolean {
  if (module === 'today' || module === 'search') return true;
  if (module === 'admin') return role === 'management';
  return canSee(module, role);
}

const noted = new Set<string>();

/** Forget what was noted (sign-out, tests). */
export function forgetVisits(): void {
  noted.clear();
}

export function useNoteVisits(user: { id: string; role: Role }): void {
  const { pathname } = useLocation();
  useEffect(() => {
    const module = moduleOfPath(pathname);
    if (!module || !countsFor(module, user.role)) return;
    const key = `${user.id}|${module}|${todayKey()}`;
    if (noted.has(key)) return;
    noted.add(key);
    void Promise.resolve(requireSupabase().rpc('note_visit', { module_name: module })).then(
      ({ error }) => {
        if (error) noted.delete(key);
      },
      () => noted.delete(key),
    );
  }, [pathname, user.id, user.role]);
}
