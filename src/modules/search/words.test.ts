import { describe, expect, it } from 'vitest';
import { hasFilters, listLink, understand, type WordLabels } from './words';

const labels: WordLabels = {
  track: (n) => `Track: ${n}`,
  owner: (n) => `Owner: ${n}`,
  stage: (n) => `Stage: ${n}`,
  freshness: { stale: 'Stale', ageing: 'Ageing', fresh: 'Fresh' },
  next: { overdue: 'Next step past its date', week: 'Next step this week', today: 'Next step today' },
  trackNames: { cb: 'CB', sem: 'SEM' },
  mine: 'me',
};
const people = [
  { id: 'p-harsh', name: 'Harsh Sample' },
  { id: 'p-sree', name: 'Sree Sample' },
  { id: 'p-asha1', name: 'Asha Rao' },
  { id: 'p-asha2', name: 'Asha Menon' },
];
const stages = [
  { id: 'cb-prospect', name: 'Prospect', track: 'cb' as const },
  { id: 'cb-proposal', name: 'Proposal', track: 'cb' as const },
  { id: 'cb-completed', name: 'Completed', track: 'cb' as const },
  { id: 'sem-prospect', name: 'Prospect', track: 'sem' as const },
  { id: 'sem-active', name: 'Active', track: 'sem' as const },
];
const read = (q: string) => understand(q, { people, stages, me: people[1], labels });
const chips = (q: string) => read(q).chips.map((c) => `${c.key}=${c.value}`);

describe('words to filters', () => {
  it('reads owner, freshness and track together, in any order', () => {
    expect(chips('Harsh stale cb')).toEqual(['track=cb', 'owner=p-harsh', 'freshness=stale']);
    expect(chips('stale deals of harsh sample')).toEqual(['owner=p-harsh', 'freshness=stale']);
    expect(read('stale deals of harsh sample').rest).toBe('');
  });
  it('reads the track by name, including two-word names', () => {
    expect(chips('capacity building proposal')).toEqual(['track=cb', 'stage=cb-proposal']);
    expect(chips('SEM prospects')).toEqual(['track=sem']);
    expect(chips('sem prospect')).toEqual(['track=sem', 'stage=sem-prospect']);
  });
  it('takes a shared stage name for the track named, else CB', () => {
    expect(chips('prospect')).toEqual(['stage=cb-prospect']);
    expect(read('prospect').track).toBe('cb');
    expect(chips('active')).toEqual(['stage=sem-active']);
    expect(read('active').track).toBe('sem');
  });
  it('keeps a stage the named track does not have as text', () => {
    const u = read('sem proposal');
    expect(u.chips.map((c) => c.key)).toEqual(['track']);
    expect(u.rest).toBe('proposal');
  });
  it('reads date words for the next step', () => {
    expect(chips('overdue')).toEqual(['next=overdue']);
    expect(chips('late deals')).toEqual(['next=overdue']);
    expect(chips('this week')).toEqual(['next=week']);
    expect(chips('due today')).toEqual(['next=today']);
    expect(chips('aging and overdue cb')).toEqual(['track=cb', 'freshness=ageing', 'next=overdue']);
  });
  it('reads my and mine as the signed-in person', () => {
    expect(chips('my stale deals')).toEqual(['owner=p-sree', 'freshness=stale']);
    expect(read('mine').chips[0].label).toBe('Owner: me');
  });
  it('uses a first name only when one person has it', () => {
    expect(chips('sree')).toEqual(['owner=p-sree']);
    expect(chips('asha')).toEqual([]);
    expect(chips('asha menon')).toEqual(['owner=p-asha2']);
  });
  it('keeps words it does not understand as the text search', () => {
    const u = read('stale solar');
    expect(u.chips.map((c) => c.key)).toEqual(['freshness']);
    expect(u.rest).toBe('solar');
    expect(read('Sample Solar Co').chips).toEqual([]);
    expect(read('Sample Solar Co').rest).toBe('sample solar co');
  });
  it('sets no deal filters when the words are about another list', () => {
    expect(chips('overdue tasks')).toEqual([]);
    expect(chips('investor harsh')).toEqual([]);
    expect(read('compliance overdue').rest).toBe('compliance overdue');
  });
  it('ignores punctuation and case, and takes each kind once', () => {
    expect(chips('STALE, Harsh!')).toEqual(['owner=p-harsh', 'freshness=stale']);
    expect(chips('stale fresh')).toEqual(['freshness=stale']);
  });
  it('builds the list address and drops a removed chip', () => {
    const u = read('harsh stale solar sem');
    expect(hasFilters(u)).toBe(true);
    expect(listLink(u)).toBe('/sem?owner=p-harsh&freshness=stale&q=solar&view=list');
    expect(listLink(u, ['owner'])).toBe('/sem?freshness=stale&q=solar&view=list');
    expect(hasFilters(read('solar'))).toBe(false);
  });
  it('labels each chip in plain words', () => {
    expect(read('harsh overdue sem').chips.map((c) => c.label)).toEqual(['Track: SEM', 'Owner: Harsh Sample', 'Next step past its date']);
  });
});

describe('the likely questions (docs/reference/search_questions.md)', () => {
  it.each([
    ['stale cb', ['track=cb', 'freshness=stale']],
    ['my stale', ['owner=p-sree', 'freshness=stale']],
    ['my ageing', ['owner=p-sree', 'freshness=ageing']],
    ['harsh cb', ['track=cb', 'owner=p-harsh']],
    ['overdue', ['next=overdue']],
    ['overdue sem', ['track=sem', 'next=overdue']],
    ['this week', ['next=week']],
    ['cb this week', ['track=cb', 'next=week']],
    ['today', ['next=today']],
    ['proposal', ['stage=cb-proposal']],
    ['sree stale sem', ['track=sem', 'owner=p-sree', 'freshness=stale']],
  ])('"%s" becomes filters', (q, expected) => {
    expect(chips(q)).toEqual(expected);
    expect(read(q).rest).toBe('');
  });
  it('a plain name stays a text search', () => {
    expect(chips('Sample Solar')).toEqual([]);
    expect(read('Sample Solar').rest.toLowerCase()).toBe('sample solar');
  });
});
