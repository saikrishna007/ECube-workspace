import { DemoBar, SegmentedControl } from '../ui';
import { copy } from '../copy/en';
import { formatDate, toDateKey } from '../lib/format';
import { DEMO_PEOPLE, DEMO_ROLE_KEY, demoRole, type DemoRole } from './config';
import { RECORDED_AT } from './recorded';
import { seedDemoSession } from './session';

const t = copy.demo;

/** The demo's strip: what this is, who you are, and a switch between management and a team member. */
export function DemoBanner() {
  const role = demoRole();
  const choose = (next: DemoRole) => {
    try {
      localStorage.setItem(DEMO_ROLE_KEY, next);
    } catch {
      return;
    }
    seedDemoSession(next);
    window.location.hash = '#/';
    window.location.reload();
  };
  return (
    <DemoBar message={t.banner(formatDate(toDateKey(new Date(RECORDED_AT))))} detail={`${t.person(DEMO_PEOPLE[role].name)}. ${t.tryOut[role]}`}>
      <span>{t.viewAs}</span>
      <SegmentedControl
        label={t.viewAs}
        value={role}
        onChange={choose}
        options={[
          { value: 'management', label: t.roles.management },
          { value: 'team', label: t.roles.team },
        ]}
      />
    </DemoBar>
  );
}
