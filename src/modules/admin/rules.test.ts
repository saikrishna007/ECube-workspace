import { describe, expect, it } from 'vitest';
import { copy } from '../../copy/en';
import { adminErrorMessage, isRestorable, parseSetting, reassignParts, reassignTotal, typedCountMatches, userInput } from './rules';

describe('people', () => {
  it('tidies the name and lower-cases the email', () => {
    expect(userInput.parse({ name: '  New   Sample ', email: ' New.Sample@Gmail.com ', role: 'team' })).toEqual({
      name: 'New Sample',
      email: 'new.sample@gmail.com',
      role: 'team',
    });
  });
  it('needs a name and a proper email', () => {
    expect(userInput.safeParse({ name: ' ', email: 'a@gmail.com', role: 'team' }).success).toBe(false);
    expect(userInput.safeParse({ name: 'A', email: 'not-an-email', role: 'team' }).success).toBe(false);
    expect(userInput.safeParse({ name: 'A', email: 'a@gmail.com', role: 'owner' }).success).toBe(false);
  });
});

describe('settings', () => {
  const current = { ageing_days: 7, stale_days: 14 };
  it('needs whole numbers for day counts', () => {
    expect(parseSetting('stale_days', '21', current)).toEqual({ ok: true, value: 21 });
    expect(parseSetting('stale_days', '', current).ok).toBe(false);
    expect(parseSetting('stale_days', '0', current).ok).toBe(false);
    expect(parseSetting('stale_days', '2.5', current).ok).toBe(false);
    expect(parseSetting('contact_review_months', '61', current).ok).toBe(false);
  });
  it('keeps Ageing below Stale', () => {
    expect(parseSetting('ageing_days', '14', current)).toEqual({ ok: false, error: copy.admin.settings.errors.ageingStale });
    expect(parseSetting('stale_days', '7', current).ok).toBe(false);
    expect(parseSetting('ageing_days', '10', current)).toEqual({ ok: true, value: 10 });
  });
  it('lets the rate and EI commitment be empty, and reads Indian commas', () => {
    expect(parseSetting('usd_inr', '', current)).toEqual({ ok: true, value: null });
    expect(parseSetting('usd_inr', '84.5', current)).toEqual({ ok: true, value: 84.5 });
    expect(parseSetting('usd_inr', '0', current).ok).toBe(false);
    expect(parseSetting('ei_annual_commitment', '25,00,000', current)).toEqual({ ok: true, value: 2500000 });
    expect(parseSetting('ei_annual_commitment', '-5', current).ok).toBe(false);
  });
});

describe('admin messages', () => {
  it('turns database rule names into plain words', () => {
    expect(adminErrorMessage({ message: 'ECUBE_LAST_MANAGER' })).toMatch(/Management/);
    expect(adminErrorMessage({ message: 'duplicate key value violates unique constraint "allowed_users_email_live"' })).toMatch(/already on the list/);
    expect(adminErrorMessage({ message: 'ECUBE_REASSIGN_COUNT_CHANGED' })).toMatch(/changed while you were confirming/);
  });
});

describe('reassign confirmation', () => {
  it('needs the exact number typed', () => {
    expect(typedCountMatches(' 12 ', 12)).toBe(true);
    expect(typedCountMatches('11', 12)).toBe(false);
    expect(typedCountMatches('', 12)).toBe(false);
  });
  it('restores only known tables', () => {
    expect(isRestorable('companies')).toBe(true);
    expect(isRestorable('allowed_users')).toBe(false);
  });
});

describe('reassignParts', () => {
  it('names only the kinds a person owns', () => {
    expect(reassignParts({ companies: 2, engagements: 1, investors: 0, candidates: 3, compliance: 0 })).toBe('2 companies, 1 engagement and 3 candidates');
    expect(reassignParts({ compliance: 1 })).toBe('1 compliance item');
    expect(reassignParts({ investors: 2, compliance: 2 })).toBe('2 investor conversations and 2 compliance items');
  });
  it('adds up every kind', () => {
    expect(reassignTotal({ companies: 1, engagements: 2, investors: 3, candidates: 4, compliance: 5 })).toBe(15);
  });
});
