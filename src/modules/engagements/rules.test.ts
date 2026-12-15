import { describe, expect, it } from 'vitest';
import {
  activityInput,
  engagementInput,
  filterEngagements,
  freshnessTone,
  isBackwardMove,
  linksInput,
  rupeeTotal,
  snoozeErrors,
  stageReasonError,
} from './rules';

const base = {
  track: 'cb' as const,
  company_id: 'c1',
  name: '',
  type: 'bespoke',
  stage_id: 's1',
  owner_id: 'o1',
  amount: '',
  currency: 'INR' as const,
  summary: '',
  next_action: 'Call the CFO',
  next_action_date: '',
  delivery_date: '',
  payment_status: '',
  country: '',
  instrument: '',
  size: '',
  size_currency: 'USD' as const,
  exchange: '',
  links: [],
};

describe('engagement form', () => {
  it('requires company, stage, owner and next step', () => {
    const r = engagementInput.safeParse({ ...base, company_id: '', stage_id: '', owner_id: '', next_action: '  ' });
    expect(r.success).toBe(false);
    const paths = r.error!.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(['company_id', 'stage_id', 'owner_id', 'next_action']));
  });

  it('keeps currency only when there is an amount', () => {
    expect(engagementInput.parse(base).currency).toBeNull();
    const v = engagementInput.parse({ ...base, amount: '4,50,000' });
    expect(v.amount).toBe(450000);
    expect(v.currency).toBe('INR');
    expect(engagementInput.safeParse({ ...base, amount: 'abc' }).success).toBe(false);
  });

  it('clears the other track’s fields', () => {
    const cb = engagementInput.parse({ ...base, country: 'Kenya', instrument: 'debt', size: '100' });
    expect([cb.country, cb.instrument, cb.size, cb.size_currency]).toEqual([null, null, null, null]);
    const sem = engagementInput.parse({ ...base, track: 'sem', type: 'bespoke', payment_status: 'paid', delivery_date: '2026-12-20', size: '30000000' });
    expect([sem.type, sem.payment_status, sem.delivery_date]).toEqual([null, null, null]);
    expect(sem.size_currency).toBe('USD');
  });
});

describe('links', () => {
  it('drops empty rows and refuses half-filled or non-https ones', () => {
    expect(linksInput.parse([{ label: '', url: '' }])).toEqual([]);
    expect(linksInput.safeParse([{ label: 'Proposal', url: 'http://example.com' }]).success).toBe(false);
    expect(linksInput.safeParse([{ label: '', url: 'https://example.com' }]).success).toBe(false);
    expect(linksInput.parse([{ label: ' Proposal ', url: 'https://drive.example.com/x' }])).toEqual([
      { label: 'Proposal', url: 'https://drive.example.com/x' },
    ]);
  });
});

describe('stage changes', () => {
  it('needs a one-line reason only when moving back', () => {
    expect(isBackwardMove(3, 2)).toBe(true);
    expect(isBackwardMove(2, 3)).toBe(false);
    expect(stageReasonError('', false)).toBeNull();
    expect(stageReasonError('  ', true)).not.toBeNull();
    expect(stageReasonError('one\ntwo', true)).not.toBeNull();
    expect(stageReasonError('Client asked to rescope', true)).toBeNull();
  });
});

describe('snooze', () => {
  it('needs a reason and an end date from tomorrow to 90 days ahead', () => {
    const today = '2026-12-14';
    expect(snoozeErrors('', 'x', today).until).toBeDefined();
    expect(snoozeErrors('2026-12-14', 'x', today).until).toBeDefined();
    expect(snoozeErrors('2026-12-15', 'x', today)).toEqual({});
    expect(snoozeErrors('2027-03-14', 'x', today)).toEqual({});
    expect(snoozeErrors('2027-03-15', 'x', today).until).toBeDefined();
    expect(snoozeErrors('2026-12-20', ' ', today).reason).toBeDefined();
  });
});

describe('activities', () => {
  it('requires a title and a date', () => {
    const t = { start_time: '', end_time: '' };
    expect(activityInput.safeParse({ type: 'call', date: '2026-12-14', title: ' ', note: '', people: [], ...t }).success).toBe(false);
    expect(activityInput.parse({ type: 'call', date: '2026-12-14', title: ' Call ', note: '', people: ['A'], ...t })).toEqual({
      type: 'call', date: '2026-12-14', start_time: null, end_time: null, title: 'Call', note: null, people: ['A'],
    });
  });

  it('keeps meeting times, checks their order, and drops times for other types', () => {
    const base = { date: '2026-12-14', title: 'x', note: '', people: [] };
    expect(activityInput.parse({ ...base, type: 'meeting', start_time: '23:00', end_time: '23:30' })).toMatchObject({ start_time: '23:00', end_time: '23:30' });
    expect(activityInput.safeParse({ ...base, type: 'meeting', start_time: '23:00', end_time: '22:00' }).success).toBe(false);
    expect(activityInput.parse({ ...base, type: 'email', start_time: '10:00', end_time: '' })).toMatchObject({ start_time: null, end_time: null });
  });
});

describe('lists', () => {
  const rows = [
    { company_name: 'Sample Solar Co', name: 'Green products', next_action: 'Send deck', owner_id: 'a', type: 'bespoke', instrument: null, country: null, stage_id: 's1', freshness: 'stale' },
    { company_name: 'Demo Water', name: null, next_action: 'Call', owner_id: 'b', type: 'training', instrument: null, country: null, stage_id: 's2', freshness: 'fresh' },
  ];
  const none = { q: '', owner: '', type: '', instrument: '', country: '', stage: '', freshness: '' };
  it('filters stale and searches names and next steps', () => {
    expect(filterEngagements(rows, { ...none, freshness: 'stale' })).toHaveLength(1);
    expect(filterEngagements(rows, { ...none, q: 'green' })).toHaveLength(1);
    expect(filterEngagements(rows, { ...none, q: 'send DECK' })).toHaveLength(1);
    expect(filterEngagements(rows, { ...none, owner: 'b' })).toEqual([rows[1]]);
  });
  it('totals rupees and counts values without a rate', () => {
    expect(rupeeTotal([{ amount: 100, amount_inr: 100 }, { amount: 5, amount_inr: null }, { amount: null, amount_inr: null }])).toEqual({ total: 100, missing: 1 });
  });
  it('maps freshness to tag tones', () => {
    expect([freshnessTone('fresh'), freshnessTone('ageing'), freshnessTone('stale'), freshnessTone('closed')]).toEqual(['success', 'warning', 'danger', 'neutral']);
  });
});

describe('next-step filter', () => {
  it('keeps open deals whose next-step date has passed', async () => {
    const { filterEngagements } = await import('./rules');
    const base = { company_name: 'X', name: null, next_action: 'n', owner_id: 'o', type: null, instrument: null, country: null, stage_id: 's', freshness: 'fresh' };
    const rows = [
      { ...base, company_name: 'Late', next_action_date: '2026-12-13', stage_is_terminal: false },
      { ...base, company_name: 'Today', next_action_date: '2026-12-15', stage_is_terminal: false },
      { ...base, company_name: 'Done', next_action_date: '2026-12-01', stage_is_terminal: true },
    ];
    const f = { q: '', owner: '', type: '', instrument: '', country: '', stage: '', freshness: '', next: 'overdue', today: '2026-12-15' };
    expect(filterEngagements(rows, f).map((r) => r.company_name)).toEqual(['Late']);
    expect(filterEngagements(rows, { ...f, next: '' })).toHaveLength(3);
    // 15 Dec 2026 is a Tuesday: this week runs 14 to 20 Dec.
    const week = [
      { ...base, company_name: 'Mon', next_action_date: '2026-12-14', stage_is_terminal: false },
      { ...base, company_name: 'Sun', next_action_date: '2026-12-20', stage_is_terminal: false },
      { ...base, company_name: 'NextMon', next_action_date: '2026-12-21', stage_is_terminal: false },
      { ...base, company_name: 'Today', next_action_date: '2026-12-15', stage_is_terminal: false },
    ];
    expect(filterEngagements(week, { ...f, next: 'week' }).map((r) => r.company_name)).toEqual(['Mon', 'Sun', 'Today']);
    expect(filterEngagements(week, { ...f, next: 'today' }).map((r) => r.company_name)).toEqual(['Today']);
  });
});
