import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bar, BarChart as RBarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { copy } from '../copy/en';
import './chart.css';
import './table.css';

/**
 * Grouped bar chart for a few series over categories (for example months),
 * with a legend, a hover tooltip, its source and as-of date, and a table view
 * of the same numbers. Colours come only from the chart series tokens.
 *
 * Import it from 'ui/BarChart' directly (not the ui index), so the charting
 * code loads only on pages that draw a chart.
 */

/** Series colour slots, in fixed order (validated together; see tokens.css). */
export type SeriesSlot = 'series-6' | 'series-3' | 'series-2' | 'series-5';

export interface ChartSeries {
  key: string;
  label: string;
  slot: SeriesSlot;
}

export interface ChartRow {
  key: string;
  /** Short label on the axis, e.g. "Apr". */
  label: string;
  /** Full label in the tooltip and table, e.g. "Apr 2026". */
  fullLabel: string;
  /** A series left out has no bar (shown as a dash in the table), unlike zero. */
  values: Record<string, number>;
}

interface BarChartProps {
  title: string;
  /** Where the numbers come from and as of when. Always shown under the chart. */
  source: string;
  series: ChartSeries[];
  rows: ChartRow[];
  /** Exact value, for tooltips and the table. */
  format: (n: number) => string;
  /** Short value for the axis. */
  axisFormat: (n: number) => string;
  /** Header of the first table column, e.g. "Month". */
  categoryLabel: string;
  /**
   * Where a bar leads, e.g. the filtered list behind it. Bars with a link can
   * be clicked; in the table view the same numbers are links, for keyboards.
   */
  linkOf?: (row: ChartRow, seriesKey: string) => string | undefined;
  /** Inside a dashboard widget: no card of its own (the widget shows the source). */
  bare?: boolean;
  /** Counts: whole-number axis steps only. */
  wholeNumbers?: boolean;
}

interface TooltipProps {
  active?: boolean;
  payload?: readonly { dataKey?: unknown; value?: unknown }[];
  label?: string | number;
}

export function BarChart({ title, source, series, rows, format, axisFormat, categoryLabel, linkOf, bare, wholeNumbers }: BarChartProps) {
  const [asTable, setAsTable] = useState(false);
  const navigate = useNavigate();
  const open = (index: number, seriesKey: string) => {
    const row = rows[index];
    const to = row && linkOf ? linkOf(row, seriesKey) : undefined;
    if (to) navigate(to);
  };
  const data = rows.map((r) => ({ name: r.label, full: r.fullLabel, ...r.values }));
  const fullOf = (label: string | number | undefined) => rows.find((r) => r.label === label)?.fullLabel ?? String(label ?? '');

  const renderTooltip = ({ active, payload, label }: TooltipProps) => {
    if (!active || !payload || payload.length === 0) return null;
    return (
      <div className="ui-chart__tooltip">
        <div className="ui-chart__tooltip-title">{fullOf(label)}</div>
        {series.map((s) => {
          const item = payload.find((p) => p.dataKey === s.key);
          if (item?.value === undefined || item.value === null) return null;
          return (
            <div key={s.key} className="ui-chart__tooltip-row">
              <span className="ui-chart__swatch" data-slot={s.slot} aria-hidden="true" />
              <span>{s.label}</span>
              <span className="ui-chart__tooltip-value">{format(Number(item?.value ?? 0))}</span>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <figure className={bare ? 'ui-chart ui-chart--bare' : 'ui-chart'}>
      <div className="ui-chart__head">
        <figcaption className="ui-chart__title">{title}</figcaption>
        <button type="button" className="ui-btn ui-btn--small" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
          {asTable ? copy.ui.showChart : copy.ui.showTable}
        </button>
      </div>
      {series.length > 1 && (
        <ul className="ui-chart__legend" aria-label={copy.ui.legend}>
          {series.map((s) => (
            <li key={s.key}>
              <span className="ui-chart__swatch" data-slot={s.slot} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      {asTable ? (
        <div className="ui-table-wrap">
          <table className="ui-table">
            <caption className="ui-sr-only">{title}</caption>
            <thead>
              <tr>
                <th scope="col">{categoryLabel}</th>
                {series.map((s) => (
                  <th key={s.key} scope="col" className="is-right ui-num">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <th scope="row">{r.fullLabel}</th>
                  {series.map((s) => (
                    <td key={s.key} className="is-right ui-num">
                      <TableValue to={r.values[s.key] === undefined ? undefined : linkOf?.(r, s.key)}>
                        {r.values[s.key] === undefined ? copy.ui.noFigure : format(r.values[s.key])}
                      </TableValue>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className={linkOf ? 'ui-chart__plot ui-chart__plot--links' : 'ui-chart__plot'}
          role="img"
          aria-label={`${title}. ${linkOf ? copy.ui.chartLinkHint : copy.ui.chartTableHint}`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <RBarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barGap={2} barCategoryGap="24%">
              <CartesianGrid vertical={false} stroke="var(--c-border)" />
              <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: 'var(--c-border-strong)' }} tick={{ fontSize: 12, fill: 'var(--c-text-3)' }} />
              <YAxis
                tickFormatter={(n: number) => axisFormat(n)}
                allowDecimals={!wholeNumbers}
                tickLine={false}
                axisLine={false}
                width={64}
                tick={{ fontSize: 12, fill: 'var(--c-text-3)' }}
              />
              <Tooltip content={renderTooltip} cursor={{ fill: 'var(--c-neutral-soft)' }} />
              {series.map((s) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={`var(--c-${s.slot})`}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={18}
                  isAnimationActive={false}
                  onClick={linkOf ? (_: unknown, index: number) => open(index, s.key) : undefined}
                />
              ))}
            </RBarChart>
          </ResponsiveContainer>
        </div>
      )}
      {linkOf && !asTable && <p className="ui-chart__hint">{copy.ui.chartLinkHint}</p>}
      {source && <p className="ui-chart__source">{source}</p>}
    </figure>
  );
}

function TableValue({ to, children }: { to: string | undefined; children: ReactNode }) {
  return to ? (
    <Link to={to} className="ui-link">
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}
