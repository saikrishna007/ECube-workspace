import { describe, expect, it } from 'vitest';
import type { Deal } from './api';
import { readSentence, type ReadContext } from './parse';
import { formFrom, linkableDeals, planSave } from './save';
import { voiceProblemOf } from './voice';

const ME = 'u-team';
const deals: Deal[] = [
  { id: 'd1', company_id: 'c1', company_name: 'Sample Solar Co', name: 'Green products', track: 'cb', owner_id: ME, stage_is_terminal: false },
  { id: 'd2', company_id: 'c1', company_name: 'Sample Solar Co', name: 'Equity listing', track: 'sem', owner_id: 'u-other', stage_is_terminal: false },
  { id: 'd3', company_id: 'c2', company_name: 'Mock Mobility', name: 'New engagement', track: 'cb', owner_id: 'u-other', stage_is_terminal: false },
];
const ctx: ReadContext = {
  today: '2026-12-15',
  people: [{ id: 'p1', name: 'Harsh Sample' }],
  companies: [
    { id: 'c1', name: 'Sample Solar Co' },
    { id: 'c2', name: 'Mock Mobility' },
  ],
};
const read = (s: string) => readSentence(s, ctx);

describe('who may link to which deal', () => {
  it('management may link any deal; the team only their own', () => {
    expect(linkableDeals(deals, 'management', ME)).toHaveLength(3);
    expect(linkableDeals(deals, 'team', ME).map((d) => d.id)).toEqual(['d1']);
  });
});

describe('the first form', () => {
  it('links the only open deal of the company the person may use', () => {
    expect(formFrom(read('Call Sample Solar tomorrow 4pm'), deals, 'team', ME)).toMatchObject({ saveAs: 'meeting', dealId: 'd1', date: '2026-12-16', start: '16:00' });
    // Management sees two deals for that company, so none is picked.
    expect(formFrom(read('Call Sample Solar tomorrow 4pm'), deals, 'management', ME)).toMatchObject({ saveAs: 'meeting', dealId: '' });
  });
  it('starts a team member on a personal task when they have no deal to link', () => {
    expect(formFrom(read('Call Mock Mobility tomorrow'), deals, 'team', ME)).toMatchObject({ saveAs: 'task', dealId: '' });
    expect(formFrom(read('Investor call Wednesday 4pm'), deals, 'team', ME)).toMatchObject({ saveAs: 'task', type: 'call' });
    expect(formFrom(read('Investor call Wednesday 4pm'), deals, 'management', ME)).toMatchObject({ saveAs: 'meeting', type: 'investor' });
  });
  it('fills people and outside names', () => {
    expect(formFrom(read('Meeting with Harsh and Kiran tomorrow'), deals, 'management', ME)).toMatchObject({ people: ['Harsh Sample'], others: 'Kiran' });
  });
});

describe('saving', () => {
  const base = formFrom(read('Call with Harsh at Sample Solar tomorrow 4pm for 30 minutes'), deals, 'team', ME);

  it('never saves without a date', () => {
    expect(planSave({ ...base, date: '' }, deals, 'team', ME)).toEqual({ kind: 'invalid', errors: { date: expect.any(String) } });
    expect(planSave({ ...base, saveAs: 'task', date: '' }, deals, 'team', ME).kind).toBe('invalid');
  });
  it('saves a team meeting on their own deal, tagged with its track', () => {
    const plan = planSave(base, deals, 'team', ME);
    expect(plan).toMatchObject({
      kind: 'meeting',
      input: { type: 'call', date: '2026-12-16', start_time: '16:00', end_time: '16:30', engagement_id: 'd1', module_tag: 'cb', people: ['Harsh Sample'] },
    });
  });
  it('refuses a team meeting on someone else’s deal or none', () => {
    expect(planSave({ ...base, dealId: 'd2' }, deals, 'team', ME).kind).toBe('invalid');
    expect(planSave({ ...base, dealId: '' }, deals, 'team', ME).kind).toBe('invalid');
    expect(planSave({ ...base, type: 'investor' }, deals, 'team', ME).kind).toBe('invalid');
  });
  it('lets management save unlinked, and an investor call never links a deal', () => {
    expect(planSave({ ...base, dealId: '' }, deals, 'management', ME)).toMatchObject({ kind: 'meeting', input: { engagement_id: null, module_tag: 'general' } });
    expect(planSave({ ...base, type: 'investor' }, deals, 'management', ME)).toMatchObject({ kind: 'meeting', input: { engagement_id: null, module_tag: 'investors' } });
  });
  it('turns it into a personal task with the time in the title', () => {
    expect(planSave({ ...base, saveAs: 'task' }, deals, 'team', ME)).toEqual({
      kind: 'task',
      input: { title: 'Call with Harsh at Sample Solar (4:00 pm–4:30 pm)', priority: 'medium', status: 'todo', due_date: '2026-12-16', tag: null },
    });
  });
  it('checks times like the meeting form', () => {
    expect(planSave({ ...base, start: '16:00', end: '15:00' }, deals, 'team', ME).kind).toBe('invalid');
  });
});

describe('voice problems', () => {
  it('gives each browser error a plain message, and none when stopped', () => {
    expect(voiceProblemOf('not-allowed')).toBe('denied');
    expect(voiceProblemOf('service-not-allowed')).toBe('denied');
    expect(voiceProblemOf('no-speech')).toBe('noSpeech');
    expect(voiceProblemOf('audio-capture')).toBe('noMic');
    expect(voiceProblemOf('network')).toBe('network');
    expect(voiceProblemOf('something-new')).toBe('other');
    expect(voiceProblemOf('aborted')).toBeNull();
  });
});
