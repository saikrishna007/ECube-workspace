import { describe, expect, it } from 'vitest';
import { chipsFor, withoutChip } from './planChips';
import type { SearchPlan } from './run';

const none = { id: null, name: null, text: null, choices: [] };
const deals: SearchPlan = {
  kind: 'engagements',
  track: 'cb',
  stage: 'Proposal',
  owner: { id: 'u1', name: 'Himani Sample' },
  company: none,
  freshness: 'stale',
  staleDaysOver: 14,
  valueMin: 500000,
  valueMax: null,
  currency: 'INR',
  sort: null,
  limit: 25,
};

describe('AI search chips', () => {
  it('shows every filter of a deal search in plain words', () => {
    expect(chipsFor(deals).map((c) => c.label)).toEqual([
      'List: CB',
      'Stage: Proposal',
      'Owner: Himani Sample',
      'Stale',
      'No activity for over 14 days',
      expect.stringMatching(/^Value at least ₹5/),
    ]);
  });

  it('removes one filter at a time', () => {
    const p = withoutChip(deals, 'owner');
    expect(p).toMatchObject({ owner: null, stage: 'Proposal' });
    expect(chipsFor(withoutChip(p, 'valueMin')).some((c) => c.key === 'valueMin')).toBe(false);
  });

  it('keeps the owner of a task search, and shows dates in en-IN', () => {
    const tasks: SearchPlan = { kind: 'tasks', owner: { id: 'u2', name: 'Team Sample' }, everyone: false, status: 'open', priority: null, dueFrom: '2026-12-14', dueTo: '2026-12-20', overdue: false };
    expect(chipsFor(tasks).map((c) => c.label)).toEqual(['Owner: Team Sample', 'Not done', 'Due 14 Dec 2026 to 20 Dec 2026']);
    expect(withoutChip(tasks, 'owner')).toBe(tasks);
    expect(withoutChip(tasks, 'due')).toMatchObject({ dueFrom: null, dueTo: null });
  });
});
