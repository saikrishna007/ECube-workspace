// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DataTable, type Column } from './DataTable';
import { copy } from '../copy/en';

interface Row {
  id: string;
  name: string;
  value: number | null;
}

const columns: Column<Row>[] = [
  { key: 'name', header: 'Name', sortValue: (r) => r.name },
  { key: 'value', header: 'Value', sortValue: (r) => r.value, align: 'right', render: (r) => r.value ?? '' },
];

const rows: Row[] = [
  { id: '1', name: 'Bravo', value: 20 },
  { id: '2', name: 'Alpha', value: null },
  { id: '3', name: 'Charlie', value: 5 },
];

const empty = { title: 'Nothing yet' };

function names() {
  return screen
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getAllByRole('cell')[0].textContent);
}

afterEach(cleanup);

describe('DataTable', () => {
  it('sorts by a column and puts empty values last both ways', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} caption="Test" empty={empty} />);
    const valueSort = screen.getByRole('button', { name: /Value/ });
    fireEvent.click(valueSort);
    expect(names()).toEqual(['Charlie', 'Bravo', 'Alpha']);
    fireEvent.click(valueSort);
    expect(names()).toEqual(['Bravo', 'Charlie', 'Alpha']);
    expect(screen.getByRole('columnheader', { name: /Value/ }).getAttribute('aria-sort')).toBe('descending');
  });

  it('can stack rows on a phone, naming each cell by its column', () => {
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} caption="Test" empty={empty} stackOnPhone />);
    expect(screen.getByRole('table').className).toContain('ui-table--stack');
    const cells = screen.getAllByRole('cell');
    expect(cells.every((c) => c.getAttribute('data-label'))).toBe(true);
  });

  it('shows the empty state when there are no rows', () => {
    render(<DataTable columns={columns} rows={[]} rowKey={(r) => r.id} caption="Test" empty={empty} />);
    expect(screen.getByText('Nothing yet')).toBeTruthy();
  });

  it('shows an error with a retry button', () => {
    const retry = vi.fn();
    render(
      <DataTable columns={columns} rows={undefined} rowKey={(r) => r.id} caption="Test" empty={empty} error="Broke" onRetry={retry} />,
    );
    fireEvent.click(screen.getByRole('button', { name: copy.ui.retry }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('pages long lists', () => {
    const many: Row[] = Array.from({ length: 7 }, (_, i) => ({ id: String(i), name: `Row ${i + 1}`, value: i }));
    render(<DataTable columns={columns} rows={many} rowKey={(r) => r.id} caption="Test" empty={empty} pageSize={5} />);
    expect(names()).toHaveLength(5);
    expect(screen.getByText(copy.ui.showing(1, 5, 7))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.ui.next }));
    expect(names()).toEqual(['Row 6', 'Row 7']);
  });

  it('opens a row with a click', () => {
    const open = vi.fn();
    render(<DataTable columns={columns} rows={rows} rowKey={(r) => r.id} caption="Test" empty={empty} onRowClick={open} />);
    fireEvent.click(screen.getByText('Charlie'));
    expect(open).toHaveBeenCalledWith(rows[2]);
  });
});
