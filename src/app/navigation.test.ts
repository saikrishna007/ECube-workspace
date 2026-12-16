import { describe, expect, it } from 'vitest';
import { navGroupsFor } from './navigation';

const links = (role: 'team' | 'management') => navGroupsFor(role).flatMap((g) => g.items.map((i) => i.to));

describe('menu', () => {
  it('shows Admin to management only', () => {
    expect(links('management')).toContain('/admin');
    expect(links('team')).not.toContain('/admin');
    expect(links('management')).toContain('/outside');
    expect(links('team')).not.toContain('/outside');
  });
  it('keeps Weekly log, Meetings and the Monday review out of the team menu', () => {
    expect(links('team')).not.toContain('/dashboard');
    expect(links('management')).toContain('/dashboard');
    expect(links('team')).not.toContain('/weekly');
    expect(links('team')).not.toContain('/meetings');
  });
  it('offers Paste an update and Suggestions to both roles', () => {
    for (const role of ['team', 'management'] as const) {
      expect(links(role)).toContain('/paste');
      expect(links(role)).toContain('/suggestions');
    }
  });
});
