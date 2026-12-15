import { describe, expect, it } from 'vitest';
import { countsFor, moduleOfPath } from './visits';

describe('which module an address belongs to', () => {
  it('reads home, search, admin and every module, with or without sub-pages and queries', () => {
    expect(moduleOfPath('/')).toBe('today');
    expect(moduleOfPath('/search?q=solar')).toBe('search');
    expect(moduleOfPath('/admin/monthly')).toBe('admin');
    expect(moduleOfPath('/cb')).toBe('cb');
    expect(moduleOfPath('/cb/00000000-0000-0000-0000-0000000e0001?tab=log')).toBe('cb');
    expect(moduleOfPath('/sem/')).toBe('sem');
    expect(moduleOfPath('/tasks')).toBe('tasks');
    expect(moduleOfPath('/investors/new')).toBe('investors');
  });

  it('ignores pages that are not modules, and look-alike addresses', () => {
    expect(moduleOfPath('/sign-in')).toBeNull();
    expect(moduleOfPath('/health')).toBeNull();
    expect(moduleOfPath('/cbx')).toBeNull();
    expect(moduleOfPath('/administrator')).toBeNull();
  });

  it('never counts a page the person may not open', () => {
    expect(countsFor('investors', 'team')).toBe(false);
    expect(countsFor('admin', 'team')).toBe(false);
    expect(countsFor('investors', 'management')).toBe(true);
    expect(countsFor('cb', 'team')).toBe(true);
    expect(countsFor('today', 'team')).toBe(true);
  });
});
