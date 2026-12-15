import { formatDate, formatDateTime, formatNumberIN, formatINR, formatUSD } from '../../lib/format';
import { copy } from '../../copy/en';
import type { ChartRow } from '../../ui/BarChart';

/**
 * Monday review: choosing the year, links to the filtered lists, and turning
 * view rows into chart rows and plain sentences. No totals are worked out
 * here; they come from the views.
 */

const t = copy.dashboard;

export type Track = 'cb' | 'sem';

/** The year in the page address (?fy=2026), if it is a sensible one; otherwise the current year. */
export function fyFromParam(param: string | null, current: number): number {
  if (!param || !/^\d{4}$/.test(param)) return current;
  const year = Number(param);
  return year >= 2000 && year <= current + 1 ? year : current;
}

/** The current year, the one before, and any year with figures; newest first. */
export function fyChoices(current: number, withFigures: number[]): number[] {
  return [...new Set([current, current - 1, ...withFigures.filter((y) => y >= 2000 && y <= current + 1)])].sort((a, b) => b - a);
}

// ---------- Links to the filtered lists (filters live in the page address) ----------

function withParams(path: string, params: Record<string, string>): string {
  return `${path}?${new URLSearchParams(params).toString()}`;
}

export const links = {
  stage: (track: Track, stageId: string) => withParams(`/${track}`, { stage: stageId, view: 'list' }),
  stale: (track: Track) => withParams(`/${track}`, { freshness: 'stale', view: 'list' }),
  nextOverdue: (track: Track) => withParams(`/${track}`, { next: 'overdue', view: 'list' }),
  deal: (track: Track, id: string) => `/${track}/${id}`,
  overdueTasks: (personId?: string) =>
    withParams('/tasks', { whose: 'everyone', due: 'overdue', ...(personId ? { owner: personId } : {}) }),
  compliance: (due: 'overdue' | 'due_soon', authority?: string | null) =>
    withParams('/compliance', { due, ...(authority ? { authority } : {}), view: 'list' }),
  financials: '/financials',
  ei: '/ei',
};

// ---------- Pipeline ----------

interface StageRow {
  track: Track;
  stage_id: string;
  stage_name: string;
  stage_position: number;
  deal_count: number;
  value_inr: number;
}

/**
 * One chart row per stage name: CB stages in their order, then any stage
 * only SEM has. A track without that stage has no bar, rather than a zero.
 * The row key is the stage name; stageIdOf finds the stage for each track.
 */
export function pipelineChartRows(rows: StageRow[], metric: 'deal_count' | 'value_inr'): ChartRow[] {
  const byOrder = [...rows].sort((a, b) => (a.track === b.track ? a.stage_position - b.stage_position : a.track === 'cb' ? -1 : 1));
  const names = [...new Set(byOrder.map((r) => r.stage_name))];
  return names.map((name) => {
    const values: Record<string, number> = {};
    for (const r of rows) if (r.stage_name === name) values[r.track] = r[metric];
    return { key: name, label: name, fullLabel: name, values };
  });
}

/** The stage id behind a pipeline bar, for its link. */
export function stageIdOf(rows: StageRow[], stageName: string, track: string): string | undefined {
  return rows.find((r) => r.stage_name === stageName && r.track === track)?.stage_id;
}

interface RateInfo {
  usd_inr: number | null;
  rate_source: 'rates' | 'setting' | null;
  rate_as_of: string | null;
}

function rateFrom(r: RateInfo): string {
  const date = r.rate_as_of ? formatDate(r.rate_as_of) : '—';
  return r.rate_source === 'setting' ? t.pipeline.fromSetting(date) : t.pipeline.fromRates(date);
}

/** How the pipeline's US dollar amounts were converted, and what was left out. One sentence each. */
export function pipelineConversion(
  r: RateInfo & { all_usd_count: number; all_usd_amount: number; all_usd_value_inr: number; all_no_rate_count: number; all_no_amount_count: number },
): string[] {
  const lines: string[] = [];
  const converted = r.all_usd_count - r.all_no_rate_count;
  if (r.all_usd_count === 0) lines.push(t.pipeline.allRupees);
  else if (converted > 0 && r.usd_inr !== null)
    lines.push(t.pipeline.converted(converted, formatUSD(r.all_usd_amount), formatNumberIN(r.usd_inr, 2), rateFrom(r), formatINR(r.all_usd_value_inr)));
  if (r.all_no_rate_count > 0) lines.push(t.pipeline.noRate(r.all_no_rate_count));
  if (r.all_no_amount_count > 0) lines.push(t.pipeline.noAmount(r.all_no_amount_count));
  return lines;
}

/** How EI's US dollar payments were converted, if any. */
export function eiConversion(r: RateInfo & { fy_usd_count: number; fy_no_rate_count: number }): string[] {
  if (r.fy_usd_count === 0) return [t.ei.allRupees];
  const lines: string[] = [];
  const converted = r.fy_usd_count - r.fy_no_rate_count;
  if (converted > 0 && r.usd_inr !== null) lines.push(t.ei.converted(converted, formatNumberIN(r.usd_inr, 2), rateFrom(r)));
  if (r.fy_no_rate_count > 0) lines.push(t.ei.noRate(r.fy_no_rate_count));
  return lines;
}

// ---------- Freshness of each widget ----------

/** "last changed 15 Dec 2026, 9:30 am", or that nothing is recorded yet. */
export function updatedText(lastUpdated: string | null | undefined): string {
  return lastUpdated ? t.updated(formatDateTime(lastUpdated)) : t.neverUpdated;
}

/** Why a deal needs action, in words. */
export function whyText(d: { is_stale: boolean; is_overdue: boolean; days_since_touch: number | null; days_overdue: number | null }): string {
  const parts: string[] = [];
  if (d.is_overdue && d.days_overdue !== null) parts.push(t.deals.whyOverdue(d.days_overdue));
  if (d.is_stale && d.days_since_touch !== null) parts.push(t.deals.whyStale(d.days_since_touch));
  return parts.join('; ');
}
