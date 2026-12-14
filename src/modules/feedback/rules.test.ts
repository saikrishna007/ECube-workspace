import { describe, expect, it } from 'vitest';
import { feedbackInput, pageAddress } from './rules';

describe('feedback', () => {
  it('needs a message under 2000 characters', () => {
    expect(feedbackInput.safeParse('  ').success).toBe(false);
    expect(feedbackInput.safeParse('x'.repeat(2001)).success).toBe(false);
    expect(feedbackInput.parse(' Board is slow ')).toBe('Board is slow');
  });
  it('sends the page with its filters, kept short', () => {
    expect(pageAddress('/cb', '?freshness=stale')).toBe('/cb?freshness=stale');
    expect(pageAddress('', '')).toBe('/');
    expect(pageAddress('/x', '?' + 'a'.repeat(600))).toHaveLength(500);
  });
});
