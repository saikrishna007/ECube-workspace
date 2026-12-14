import { describe, expect, it } from 'vitest';
import {
  companyInput,
  contactInput,
  dateKeyToTimestamp,
  filterCompanies,
  nameKey,
  needsReview,
  reviewCutoff,
  sectorsOf,
  tidyName,
  timestampToDateKey,
} from './rules';

describe('company names', () => {
  it('tidies spaces the way the database requires', () => {
    expect(tidyName('  Sample   Solar\tCo ')).toBe('Sample Solar Co');
  });

  it('treats case and spacing as the same company', () => {
    expect(nameKey('Sample Solar Co')).toBe(nameKey('SAMPLE  solar co'));
    expect(nameKey('Sample Solar Co')).toBe(nameKey('SampleSolarCo'));
    expect(nameKey('Sample Solar Co')).not.toBe(nameKey('Sample Solar Corp'));
  });
});

describe('company form', () => {
  it('requires a name and tidies optional fields', () => {
    const r = companyInput.safeParse({ name: '  Demo   Water ', sector: ' ', notes: '', owner_id: null });
    expect(r.success).toBe(true);
    expect(r.data).toEqual({ name: 'Demo Water', sector: null, notes: null, owner_id: null });
    expect(companyInput.safeParse({ name: '   ', sector: '', notes: '', owner_id: null }).success).toBe(false);
  });
});

describe('contact form', () => {
  const base = { name: 'Sample Person', role: '', email: '', phone: '', last_contacted: '' };
  it('lower-cases email and rejects bad shapes', () => {
    expect(contactInput.parse({ ...base, email: ' Person@Example.COM ' }).email).toBe('person@example.com');
    expect(contactInput.safeParse({ ...base, email: 'not-an-email' }).success).toBe(false);
    expect(contactInput.safeParse({ ...base, phone: '+91 98765 43210' }).success).toBe(true);
    expect(contactInput.safeParse({ ...base, phone: 'call me' }).success).toBe(false);
  });
  it('refuses a last contact date in the future', () => {
    expect(contactInput.safeParse({ ...base, last_contacted: '2999-01-01' }).success).toBe(false);
  });
});

describe('dates', () => {
  it('keeps the chosen day in India time', () => {
    expect(timestampToDateKey(dateKeyToTimestamp('2026-04-01'))).toBe('2026-04-01');
    expect(dateKeyToTimestamp('')).toBeNull();
  });
});

describe('filters', () => {
  const rows = [
    { name: 'Sample Solar Co', sector: 'Energy', owner_id: 'a' },
    { name: 'Demo Water Ltd', sector: 'Water', owner_id: null },
    { name: 'Test Agritech', sector: 'Energy', owner_id: 'b' },
  ];
  it('searches ignoring case and spacing', () => {
    expect(filterCompanies(rows, { q: 'samplesolar', sector: '', owner: '' })).toHaveLength(1);
    expect(filterCompanies(rows, { q: 'DEMO  water', sector: '', owner: '' })).toHaveLength(1);
  });
  it('filters by sector and owner, including no owner', () => {
    expect(filterCompanies(rows, { q: '', sector: 'Energy', owner: '' })).toHaveLength(2);
    expect(filterCompanies(rows, { q: '', sector: '', owner: 'none' })).toEqual([rows[1]]);
  });
  it('lists distinct sectors in order', () => {
    expect(sectorsOf(rows)).toEqual(['Energy', 'Water']);
  });
});

describe('review contacts', () => {
  it('works out six months back, clamping short months', () => {
    expect(reviewCutoff(6, '2026-12-14')).toBe('2026-06-14');
    expect(reviewCutoff(6, '2026-08-31')).toBe('2026-02-28');
    expect(reviewCutoff(6, '2027-03-31')).toBe('2026-09-30');
  });
  it('flags contacts never contacted or older than the cutoff', () => {
    expect(needsReview(null, '2026-06-14')).toBe(true);
    expect(needsReview(dateKeyToTimestamp('2026-06-13'), '2026-06-14')).toBe(true);
    expect(needsReview(dateKeyToTimestamp('2026-06-14'), '2026-06-14')).toBe(false);
  });
});

describe('owner ids', () => {
  it('accepts any well-formed id, including fixed test ids', () => {
    const base = { name: 'Sample', sector: '', notes: '' };
    expect(companyInput.safeParse({ ...base, owner_id: '00000000-0000-0000-0000-00000000000b' }).success).toBe(true);
    expect(companyInput.safeParse({ ...base, owner_id: 'not-an-id' }).success).toBe(false);
  });
});
