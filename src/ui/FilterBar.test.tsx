// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { FilterBar, useFilters, type FilterDef } from './FilterBar';
import { copy } from '../copy/en';

const defs: FilterDef[] = [
  { type: 'select', key: 'stage', label: 'Stage', options: [{ value: 'active', label: 'Active' }, { value: 'done', label: 'Done' }] },
  { type: 'date-range', key: 'due', label: 'Due' },
];

function Harness() {
  const filters = useFilters(defs);
  const location = useLocation();
  return (
    <>
      <FilterBar defs={defs} filters={filters} />
      <output data-testid="search">{location.search}</output>
    </>
  );
}

function renderAt(url: string) {
  render(
    <MemoryRouter initialEntries={[url]}>
      <Harness />
    </MemoryRouter>,
  );
}

const search = () => screen.getByTestId('search').textContent;

afterEach(cleanup);

describe('FilterBar', () => {
  it('reads filters from the address', () => {
    renderAt('/cb?stage=done&due_from=2026-04-01');
    expect((screen.getByRole('combobox', { name: 'Stage' }) as HTMLSelectElement).value).toBe('done');
    expect((screen.getByLabelText(`Due: ${copy.ui.from}`) as HTMLInputElement).value).toBe('2026-04-01');
    expect(screen.getByRole('button', { name: copy.ui.clearFilters(2) })).toBeTruthy();
  });

  it('writes a change to the address and resets the page', () => {
    renderAt('/cb?page=3');
    fireEvent.change(screen.getByRole('combobox', { name: 'Stage' }), { target: { value: 'active' } });
    expect(search()).toBe('?stage=active');
  });

  it('clears only its own filters', () => {
    renderAt('/cb?stage=done&due_to=2026-12-31&archived=1');
    fireEvent.click(screen.getByRole('button', { name: copy.ui.clearFilters(2) }));
    expect(search()).toBe('?archived=1');
  });
});
