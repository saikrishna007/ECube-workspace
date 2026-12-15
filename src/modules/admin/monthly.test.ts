import { describe, expect, it } from 'vitest';
import { formatBytes, lastWeeks, sizeLevel, usageGrid } from './monthly';

describe('monthly check', () => {
  it('gives the Mondays of the last weeks, oldest first, across a month end', () => {
    expect(lastWeeks('2026-12-15', 4)).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
    expect(lastWeeks('2026-12-14', 1)).toEqual(['2026-12-14']);
    expect(lastWeeks('2026-12-20', 1)).toEqual(['2026-12-14']);
  });

  it('writes sizes plainly', () => {
    expect(formatBytes(12_998_451)).toBe('12.4 MB');
    expect(formatBytes(839_680)).toBe('820 KB');
    expect(formatBytes(500)).toBe('500 bytes');
    expect(formatBytes(500 * 1024 * 1024)).toBe('500 MB');
  });

  it('warns at 70% of the free limit and alarms at 90%', () => {
    const limit = 500 * 1024 * 1024;
    expect(sizeLevel(limit * 0.1, limit)).toEqual({ percent: 10, tone: 'success' });
    expect(sizeLevel(limit * 0.7, limit).tone).toBe('warning');
    expect(sizeLevel(limit * 0.95, limit).tone).toBe('danger');
    expect(sizeLevel(limit * 2, limit).percent).toBe(100);
  });

  it('puts usage in a grid of modules by weeks, with 0 where nobody opened it', () => {
    const grid = usageGrid(
      [
        { week_start: '2026-12-14', module: 'cb', people: 3, visits: 5 },
        { week_start: '2026-12-07', module: 'cb', people: 1, visits: 1 },
      ],
      ['2026-12-07', '2026-12-14'],
      ['cb', 'sem'],
    );
    expect(grid).toEqual([
      { module: 'cb', people: [1, 3], visits: [1, 5] },
      { module: 'sem', people: [0, 0], visits: [0, 0] },
    ]);
  });
});
