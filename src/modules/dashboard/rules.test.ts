import { describe, expect, it } from 'vitest';
import { eiConversion, fyChoices, fyFromParam, links, pipelineChartRows, pipelineConversion, stageIdOf, whyText } from './rules';

const stages = [
  { track: 'cb' as const, stage_id: 'c1', stage_name: 'Prospect', stage_position: 1, deal_count: 3, value_inr: 750000 },
  { track: 'cb' as const, stage_id: 'c2', stage_name: 'Discussion', stage_position: 2, deal_count: 2, value_inr: 600000 },
  { track: 'cb' as const, stage_id: 'c3', stage_name: 'Proposal', stage_position: 3, deal_count: 2, value_inr: 3200000 },
  { track: 'sem' as const, stage_id: 's1', stage_name: 'Prospect', stage_position: 1, deal_count: 1, value_inr: 0 },
  { track: 'sem' as const, stage_id: 's3', stage_name: 'Listed', stage_position: 3, deal_count: 1, value_inr: 680000 },
];

const rate = { usd_inr: 84, rate_source: 'rates' as const, rate_as_of: '2026-12-12' };

describe('year selector', () => {
  it('reads a sensible year from the address, else the current one', () => {
    expect(fyFromParam(null, 2026)).toBe(2026);
    expect(fyFromParam('2025', 2026)).toBe(2025);
    expect(fyFromParam('2027', 2026)).toBe(2027);
    expect(fyFromParam('2030', 2026)).toBe(2026);
    expect(fyFromParam('1999', 2026)).toBe(2026);
    expect(fyFromParam('20x6', 2026)).toBe(2026);
  });
  it('offers this year, last year and years with figures, newest first', () => {
    expect(fyChoices(2026, [])).toEqual([2026, 2025]);
    expect(fyChoices(2026, [2023, 2026, 2023, 1990])).toEqual([2026, 2025, 2023]);
  });
});

describe('links to the filtered lists', () => {
  it('puts every filter in the page address', () => {
    expect(links.stage('cb', 'abc')).toBe('/cb?stage=abc&view=list');
    expect(links.stale('sem')).toBe('/sem?freshness=stale&view=list');
    expect(links.nextOverdue('cb')).toBe('/cb?next=overdue&view=list');
    expect(links.overdueTasks()).toBe('/tasks?whose=everyone&due=overdue');
    expect(links.overdueTasks('p1')).toBe('/tasks?whose=everyone&due=overdue&owner=p1');
    expect(links.compliance('overdue')).toBe('/compliance?due=overdue&view=list');
    expect(links.compliance('due_soon', 'GST Network')).toBe('/compliance?due=due_soon&authority=GST+Network&view=list');
  });
});

describe('pipeline chart', () => {
  it('lists CB stages in order, then SEM-only stages; a missing stage has no bar', () => {
    const rows = pipelineChartRows(stages, 'deal_count');
    expect(rows.map((r) => r.key)).toEqual(['Prospect', 'Discussion', 'Proposal', 'Listed']);
    expect(rows[0].values).toEqual({ cb: 3, sem: 1 });
    expect(rows[2].values).toEqual({ cb: 2 });
    expect(rows[3].values).toEqual({ sem: 1 });
    expect(pipelineChartRows(stages, 'value_inr')[0].values).toEqual({ cb: 750000, sem: 0 });
  });
  it('finds the stage behind a bar for each track', () => {
    expect(stageIdOf(stages, 'Prospect', 'sem')).toBe('s1');
    expect(stageIdOf(stages, 'Proposal', 'sem')).toBeUndefined();
  });
});

describe('how amounts were converted', () => {
  const none = { all_usd_count: 0, all_usd_amount: 0, all_usd_value_inr: 0, all_no_rate_count: 0, all_no_amount_count: 0 };
  it('says when nothing was converted, and counts deals without an amount', () => {
    expect(pipelineConversion({ ...rate, ...none })).toEqual(['Every amount was entered in rupees, so nothing was converted.']);
    expect(pipelineConversion({ ...rate, ...none, all_no_amount_count: 4 })[1]).toBe('4 deals have no amount yet: counted, but not in the value.');
  });
  it('names the rate, its date and the result', () => {
    const lines = pipelineConversion({ ...rate, ...none, all_usd_count: 2, all_usd_amount: 3000, all_usd_value_inr: 252000 });
    expect(lines[0]).toBe('2 amounts were in US dollars ($3,000 in all), converted at ₹84.00 per US dollar (the stored rate for 12 Dec 2026) to ₹2,52,000.');
  });
  it('says what was left out when there is no rate', () => {
    const lines = pipelineConversion({ usd_inr: null, rate_source: null, rate_as_of: null, ...none, all_usd_count: 1, all_usd_amount: 10, all_no_rate_count: 1 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^1 US dollar amount is left out/);
  });
  it('EI: rupees only, or the rate used', () => {
    expect(eiConversion({ ...rate, fy_usd_count: 0, fy_no_rate_count: 0 })).toEqual(['Every payment was entered in rupees, so nothing was converted.']);
    expect(eiConversion({ ...rate, rate_source: 'setting', fy_usd_count: 1, fy_no_rate_count: 0 })[0]).toBe(
      '1 payment was in US dollars, converted at ₹84.00 per US dollar (the rate in Settings, last changed 12 Dec 2026).',
    );
  });
});

describe('why a deal needs action', () => {
  it('gives the overdue days first, then the days without a touch', () => {
    expect(whyText({ is_stale: true, is_overdue: true, days_since_touch: 20, days_overdue: 2 })).toBe('Next step 2 days late; No touch for 20 days');
    expect(whyText({ is_stale: true, is_overdue: false, days_since_touch: 16, days_overdue: null })).toBe('No touch for 16 days');
  });
});
