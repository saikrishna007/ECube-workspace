import { describe, expect, it } from 'vitest';
import { copy } from '../../copy/en';
import { buildInput, dateKeyToTimestamp, distinctValues, dueRank, dueText, initialValues, matchesSearch } from './rules';
import type { FieldDef } from './types';

const fields: FieldDef[] = [
  { key: 'name', label: 'Name', kind: 'text', max: 20, required: true },
  { key: 'type', label: 'Type', kind: 'text', max: 10 },
  { key: 'status', label: 'Status', kind: 'select', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] },
  { key: 'owner_id', label: 'Owner', kind: 'owner' },
  { key: 'due_date', label: 'Due', kind: 'date', stored: 'date' },
  { key: 'met', label: 'Met', kind: 'date', stored: 'timestamp', notFuture: true },
  { key: 'link', label: 'Link', kind: 'url', max: 50 },
  { key: 'notes', label: 'Notes', kind: 'textarea', max: 30 },
];
const TODAY = '2026-12-15';

describe('initialValues', () => {
  it('starts a new record with the first option and the current user as owner', () => {
    const v = initialValues(fields, null, 'me');
    expect(v.status).toBe('a');
    expect(v.owner_id).toBe('me');
    expect(v.name).toBe('');
  });
  it('reads an existing record, turning stored times into India dates', () => {
    const v = initialValues(fields, { name: 'X', status: 'b', owner_id: null, met: '2026-03-31T20:00:00Z', due_date: '2026-04-01' }, 'me');
    expect(v).toMatchObject({ name: 'X', status: 'b', owner_id: '', met: '2026-04-01', due_date: '2026-04-01' });
  });
});

describe('buildInput', () => {
  const base = { name: '  Sample   fund ', type: '', status: 'a', owner_id: '', due_date: '', met: '', link: '', notes: '' };
  it('tidies text and turns empty values into nothing', () => {
    const { data, errors } = buildInput(fields, base, TODAY);
    expect(errors).toEqual({});
    expect(data).toMatchObject({ name: 'Sample fund', type: null, owner_id: null, due_date: null, met: null, link: null, notes: null });
  });
  it('needs the required text and a listed option', () => {
    const { errors } = buildInput(fields, { ...base, name: ' ', status: 'z' }, TODAY);
    expect(errors.name).toBe(copy.records.errors.required('Name'));
    expect(errors.status).toBe(copy.records.errors.required('Status'));
  });
  it('checks lengths', () => {
    expect(buildInput(fields, { ...base, type: 'x'.repeat(11) }, TODAY).errors.type).toBe(copy.validation.tooLong(10));
  });
  it('accepts only full web addresses', () => {
    expect(buildInput(fields, { ...base, link: 'example.com' }, TODAY).errors.link).toBe(copy.records.errors.url);
    expect(buildInput(fields, { ...base, link: 'https://example.com/a' }, TODAY).data.link).toBe('https://example.com/a');
  });
  it('keeps due dates as days and stores contact dates at midday India time', () => {
    const { data } = buildInput(fields, { ...base, due_date: '2027-03-31', met: '2026-12-15' }, TODAY);
    expect(data.due_date).toBe('2027-03-31');
    expect(data.met).toBe(dateKeyToTimestamp('2026-12-15'));
  });
  it('refuses impossible and future dates where they make no sense', () => {
    expect(buildInput(fields, { ...base, due_date: '2026-02-30' }, TODAY).errors.due_date).toBe(copy.records.errors.date);
    expect(buildInput(fields, { ...base, met: '2026-12-16' }, TODAY).errors.met).toBe(copy.validation.futureContact);
  });
});

describe('lists and search', () => {
  it('lists distinct values in order, without blanks', () => {
    expect(distinctValues(['Strategic', null, 'Impact fund', ' ', 'Strategic'])).toEqual(['Impact fund', 'Strategic']);
  });
  it('matches every word, ignoring case', () => {
    expect(matchesSearch('Sample impact fund Impact', 'IMPACT sample')).toBe(true);
    expect(matchesSearch('Sample impact fund', 'impact angel')).toBe(false);
  });
});

describe('compliance due words', () => {
  it('says how late or how soon', () => {
    expect(dueText(-1)).toBe('1 day');
    expect(dueText(-3)).toBe('3 days');
    expect(dueText(0)).toBe('today');
    expect(dueText(1)).toBe('tomorrow');
    expect(dueText(14)).toBe('14 days');
    expect(dueText(null)).toBeNull();
  });
  it('ranks overdue first and filed last', () => {
    expect(dueRank('overdue')).toBeLessThan(dueRank('due_soon'));
    expect(dueRank('due_soon')).toBeLessThan(dueRank('later'));
    expect(dueRank('no_date')).toBeLessThan(dueRank('filed'));
  });
});
