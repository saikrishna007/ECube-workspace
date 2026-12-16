import type { NavGroup } from '../ui';
import { visibleModules } from '../modules/access';
import type { Role } from '../modules/registry';
import { copy } from '../copy/en';

/** Menu groups for a role. Each group says who can see its data. */
export function navGroupsFor(role: Role): NavGroup[] {
  const mods = visibleModules(role);
  const pick = (group: string) => mods.filter((m) => m.group === group).map((m) => ({ to: m.path, label: m.title }));

  const groups: NavGroup[] = [
    {
      label: copy.nav.personal,
      audience: copy.nav.audienceOwn,
      items: [
        { to: '/', label: copy.nav.home },
        ...pick('personal'),
        // Paste to update (Prompt 21): each person's own suggestions; management sees all on the Suggestions page.
        { to: '/paste', label: copy.nav.paste },
        { to: '/suggestions', label: copy.nav.suggestions },
      ],
    },
    { label: copy.nav.workspace, audience: copy.nav.audienceAll, items: pick('workspace') },
  ];
  const management = pick('management');
  if (role === 'management') {
    // Outside changes inbox (Prompt 24d): suggestions from outside sources, decided by management.
    management.push({ to: '/outside', label: copy.nav.outside });
    management.push({ to: '/admin', label: copy.nav.admin });
  }
  if (management.length > 0) {
    groups.push({ label: copy.nav.management, audience: copy.nav.audienceManagement, items: management });
  }
  return groups;
}
