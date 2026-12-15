import { useMemo, useState, type ReactNode } from 'react';
import { copy } from '../copy/en';
import { EmptyState, ErrorMessage, Loading } from './feedback';
import './table.css';

export interface Column<T> {
  key: string;
  header: string;
  /** Cell content. Defaults to the row's value at `key`. */
  render?: (row: T) => ReactNode;
  /** Value used for sorting. Leave out to make the column unsortable. */
  sortValue?: (row: T) => string | number | null | undefined;
  align?: 'left' | 'right';
  /** Hide on narrow screens. */
  hideOnNarrow?: boolean;
}

type SortDir = 'asc' | 'desc';

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  caption: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty: { title: string; body?: string; action?: { label: string; onClick: () => void } };
  onRowClick?: (row: T) => void;
  pageSize?: number;
  initialSort?: { key: string; dir: SortDir };
  /** Marks rows that are archived, so they can be shown differently. */
  isArchived?: (row: T) => boolean;
  /** On a phone, show each row as a card of label and value instead of a wide table. */
  stackOnPhone?: boolean;
}

function compare(a: string | number | null | undefined, b: string | number | null | undefined): number {
  // Empty values always go last, whatever the direction.
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en-IN', { numeric: true, sensitivity: 'base' });
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  loading,
  error,
  onRetry,
  empty,
  onRowClick,
  pageSize = 50,
  initialSort,
  isArchived,
  stackOnPhone = false,
}: DataTableProps<T>) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);

  const sorted = useMemo(() => {
    const list = rows ?? [];
    if (!sort) return list;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return list;
    const get = col.sortValue;
    const copyList = [...list];
    copyList.sort((x, y) => {
      const a = get(x);
      const b = get(y);
      const aEmpty = a === null || a === undefined || a === '';
      const bEmpty = b === null || b === undefined || b === '';
      if (aEmpty || bEmpty) return compare(a, b);
      return sort.dir === 'asc' ? compare(a, b) : compare(b, a);
    });
    return copyList;
  }, [rows, sort, columns]);

  if (loading) return <Loading />;
  if (error) return <ErrorMessage message={error} onRetry={onRetry} />;
  if (!rows || rows.length === 0) return <EmptyState {...empty} />;

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pageCount - 1);
  const visible = sorted.slice(current * pageSize, (current + 1) * pageSize);

  const toggleSort = (key: string) => {
    setPage(0);
    setSort((s) => (s && s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  };

  return (
    <div className="ui-table-wrap">
      <table className={`ui-table${stackOnPhone ? ' ui-table--stack' : ''}`}>
        <caption className="ui-sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              const ariaSort = active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={ariaSort}
                  className={[c.align === 'right' ? 'is-right' : '', c.hideOnNarrow ? 'is-wide-only' : ''].join(' ')}
                >
                  {c.sortValue ? (
                    <button type="button" className="ui-table__sort" onClick={() => toggleSort(c.key)}>
                      {c.header}
                      <span aria-hidden="true" className="ui-table__arrow">
                        {active ? (sort.dir === 'asc' ? '▲' : '▼') : '↕'}
                      </span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr
              key={rowKey(row)}
              className={[onRowClick ? 'is-clickable' : '', isArchived?.(row) ? 'is-archived' : ''].join(' ')}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={
                onRowClick
                  ? (e) => {
                      if (e.key === 'Enter') onRowClick(row);
                    }
                  : undefined
              }
              tabIndex={onRowClick ? 0 : undefined}
            >
              {columns.map((c) => (
                <td
                  key={c.key}
                  data-label={c.header}
                  className={[c.align === 'right' ? 'is-right ui-num' : '', c.hideOnNarrow ? 'is-wide-only' : ''].join(' ')}
                >
                  {c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {pageCount > 1 && (
        <nav className="ui-pager" aria-label={copy.ui.pages}>
          <span>{copy.ui.showing(current * pageSize + 1, current * pageSize + visible.length, sorted.length)}</span>
          <button type="button" className="ui-btn ui-btn--small" disabled={current === 0} onClick={() => setPage(current - 1)}>
            {copy.ui.previous}
          </button>
          <button
            type="button"
            className="ui-btn ui-btn--small"
            disabled={current >= pageCount - 1}
            onClick={() => setPage(current + 1)}
          >
            {copy.ui.next}
          </button>
        </nav>
      )}
    </div>
  );
}
