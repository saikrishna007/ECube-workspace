import { describe, expect, it } from 'vitest';
import type { ProposalPayload } from '../../ai/extract';
import { checkGroup, dealsFor, describeApplyError, firstDeal, initialForm, isEdited, stageFor, type Deal, type Stage } from './logic';

const stages: Stage[] = [
  { id: 's1', name: 'Prospect', track: 'cb', position: 1 },
  { id: 's2', name: 'Proposal', track: 'cb', position: 2 },
  { id: 's3', name: 'Won', track: 'cb', position: 3 },
  { id: 'x1', name: 'Prospect', track: 'sem', position: 1 },
];
const deal = (over: Partial<Deal> = {}): Deal => ({
  id: 'd1',
  company_id: 'c1',
  company_name: 'Sample Solar',
  name: 'Ethics module',
  track: 'cb',
  owner_id: 'team-1',
  stage_id: 's2',
  stage_name: 'Proposal',
  stage_position: 2,
  stage_is_terminal: false,
  next_action: 'Send intro deck',
  next_action_date: null,
  ...over,
});
const payload: ProposalPayload = {
  version: 1,
  source: 'paste',
  today: '2026-12-15',
  confidence: 0.8,
  unclear: [],
  modelUnclear: [],
  company: { text: 'Sample Solar', match: { id: 'c1', name: 'Sample Solar' }, choices: [] },
  groups: {
    activity: { type: 'call', title: 'Call', note: 'Asked for the deck', date_text: 'yesterday', date: '2026-12-14' },
    next_action: { text: 'Send the deck', date_text: 'Friday', date: '2026-12-18' },
    stage_change: { to: 'proposal', reason: null },
    contact_1: { name: 'Asha Sample', role: 'HR head', email: 'asha@example.com', phone: null },
  },
};
const mgmt = { role: 'management' as const, deal: deal(), companyId: 'c1', stages };

describe('which deals can be chosen', () => {
  const deals = [deal(), deal({ id: 'd2', owner_id: 'team-2' }), deal({ id: 'd3', stage_is_terminal: true, stage_position: 3 }), deal({ id: 'd4', company_id: 'c2' })];
  it('the team sees only their own; management every deal of the company', () => {
    expect(dealsFor(deals, 'c1', 'team', 'team-1').map((d) => d.id)).toEqual(['d1', 'd3']);
    expect(dealsFor(deals, 'c1', 'management', 'm').map((d) => d.id)).toEqual(['d1', 'd2', 'd3']);
  });
  it('starts on a deal only when exactly one is open', () => {
    expect(firstDeal(dealsFor(deals, 'c1', 'team', 'team-1'))).toBe('d1');
    expect(firstDeal(dealsFor(deals, 'c1', 'management', 'm'))).toBe('');
  });
});

describe('the stage the note names', () => {
  it('is found in the deal\'s track, whatever the case', () => {
    expect(stageFor('proposal', 'cb', stages)?.id).toBe('s2');
    expect(stageFor('PROSPECT', 'sem', stages)?.id).toBe('x1');
    expect(stageFor('Signed', 'cb', stages)).toBeNull();
    expect(stageFor('Proposal', null, stages)).toBeNull();
  });
});

describe('checking a part before Accept', () => {
  it('passes the suggestion as it stands, and knows when the person changed it', () => {
    for (const g of ['activity', 'next_action', 'contact_1'] as const) {
      const form = initialForm(payload, g, deal(), stages);
      expect(checkGroup(g, form, mgmt).ok).toBe(true);
      expect(isEdited(form, form)).toBe(false);
    }
    const form = initialForm(payload, 'next_action', deal(), stages);
    expect(isEdited({ ...form, text: 'Send the revised deck' }, form)).toBe(true);
    expect(isEdited({ ...form, text: ' Send the deck ' }, form)).toBe(false);
  });

  it('a log entry needs a kind, a date, a title and a deal', () => {
    const r = checkGroup('activity', { type: '', date: '', title: ' ', note: '' }, { ...mgmt, deal: null });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['date', 'deal', 'title', 'type']);
  });

  it('investor entries: management only, and never on a deal', () => {
    const inv = { type: 'investor', date: '2026-12-14', title: 'Sample investor call', note: '' };
    expect(checkGroup('activity', inv, { ...mgmt, role: 'team', deal: null })).toMatchObject({ ok: false, errors: { type: expect.any(String) } });
    expect(checkGroup('activity', inv, mgmt)).toMatchObject({ ok: false, errors: { deal: expect.any(String) } });
    expect(checkGroup('activity', inv, { ...mgmt, deal: null }).ok).toBe(true);
  });

  it('a stage change must be a stage of this deal, different from now, with a reason to go back', () => {
    expect(initialForm(payload, 'stage_change', deal(), stages)).toEqual({ stageId: 's2', reason: '' });
    expect(checkGroup('stage_change', { stageId: 's2', reason: '' }, mgmt)).toMatchObject({ ok: false, errors: { stageId: expect.any(String) } });
    expect(checkGroup('stage_change', { stageId: 'x1', reason: '' }, mgmt)).toMatchObject({ ok: false, errors: { stageId: expect.any(String) } });
    expect(checkGroup('stage_change', { stageId: 's1', reason: '' }, mgmt)).toMatchObject({ ok: false, errors: { reason: expect.any(String) } });
    expect(checkGroup('stage_change', { stageId: 's1', reason: 'Budget frozen' }, mgmt)).toEqual({ ok: true, vals: { stage_id: 's1', reason: 'Budget frozen' } });
    expect(checkGroup('stage_change', { stageId: 's3', reason: '' }, mgmt).ok).toBe(true);
  });

  it('a contact needs a company and a name; email and phone are checked', () => {
    const r = checkGroup('contact_1', { name: '', role: '', email: 'nope', phone: 'call me' }, { ...mgmt, companyId: '' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['company', 'email', 'name', 'phone']);
    expect(checkGroup('contact_1', { name: ' Asha  Sample ', role: '', email: 'Asha@Example.com', phone: '' }, mgmt)).toEqual({
      ok: true,
      vals: { name: 'Asha Sample', role: '', email: 'asha@example.com', phone: '' },
    });
  });

  it('a next action needs words and a deal', () => {
    expect(checkGroup('next_action', { text: '', date: '' }, { ...mgmt, deal: null })).toMatchObject({ ok: false, errors: { text: expect.any(String), deal: expect.any(String) } });
  });
});

describe('what the database says, in plain words', () => {
  it('explains a part already decided, a wrong deal and missing rights', () => {
    expect(describeApplyError({ message: 'ECUBE_AI_GROUP_DONE' })).toMatch(/already decided/);
    expect(describeApplyError({ message: 'ECUBE_AI_WRONG_DEAL' })).toMatch(/another company/);
    expect(describeApplyError({ message: 'NOT_PERMITTED' })).toMatch(/permission|allowed|access/i);
  });
});
