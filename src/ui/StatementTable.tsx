import './table.css';
import './statement.css';

/**
 * A financial statement: a label column, then number columns. Headings group
 * lines, totals are set apart, and a row can carry a short verdict (for
 * example "Worse" than budget) in words, never colour alone. Scrolls sideways
 * on narrow screens with the label column kept in view.
 */

export interface StatementColumn {
  key: string;
  label: string;
}

export interface StatementRow {
  key: string;
  label: string;
  kind: 'heading' | 'line' | 'total' | 'grand';
  /** One per number column; ignored for headings. */
  cells?: string[];
  /** Shown after the cell of the column named by flagColumn (the last column if not given). */
  flag?: { tone: 'good' | 'bad' | 'neutral'; text: string; title?: string };
}

export function StatementTable({
  caption,
  labelHeader,
  columns,
  rows,
  flagColumn,
}: {
  caption: string;
  labelHeader: string;
  columns: StatementColumn[];
  rows: StatementRow[];
  flagColumn?: string;
}) {
  const flagAt = flagColumn ? columns.findIndex((c) => c.key === flagColumn) : columns.length - 1;
  return (
    <div className="ui-table-wrap ui-statement-wrap">
      <table className="ui-table ui-statement">
        <caption className="ui-sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" className="ui-statement__label">
              {labelHeader}
            </th>
            {columns.map((c) => (
              <th key={c.key} scope="col" className="is-right ui-num">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) =>
            r.kind === 'heading' ? (
              <tr key={r.key} className="ui-statement__heading">
                <th scope="colgroup" colSpan={columns.length + 1} className="ui-statement__label">
                  {r.label}
                </th>
              </tr>
            ) : (
              <tr key={r.key} className={`ui-statement__${r.kind}`}>
                <th scope="row" className="ui-statement__label">
                  {r.label}
                </th>
                {columns.map((c, i) => (
                  <td key={c.key} className="is-right ui-num">
                    {r.cells?.[i] ?? ''}
                    {i === flagAt && r.flag && r.flag.text && (
                      <span className="ui-statement__flag" data-tone={r.flag.tone} title={r.flag.title}>
                        {r.flag.text}
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
