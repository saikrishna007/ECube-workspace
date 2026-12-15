import { describe, expect, it } from 'vitest';
import { navGroupsFor } from './navigation';

const links = (role: 'team' | 'management') => navGroupsFor(role).flatMap((g) => g.items.map((i) => i.to));

describe('menu', () => {
  it('shows Admin to management only', () => {
    expect(links('management')).toContain('/admin');
    expect(links('team')).not.toContain('/admin');
  });
  it('keeps Weekly log, Meetings and the Monday review out of the team menu', () => {
    expect(links('team')).not.toContain('/dashboard');
    expect(links('management')).toContain('/dashboard');
    expect(links('team')).not.toContain('/weekly');
    expect(links('team')).not.toContain('/meetings');
  });
});
