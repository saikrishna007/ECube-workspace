// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { activeChips, FilterBar, useFilters, type FilterDef } from './FilterBar';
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

  it('has a phone button that folds the filters and names how many are in use', () => {
    renderAt('/cb?stage=done');
    const toggle = screen.getByRole('button', { name: copy.ui.filtersToggleCount(1) });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-controls')).toBe(screen.getByRole('search').id);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });
  it('clears only its own filters', () => {
    renderAt('/cb?stage=done&due_to=2026-12-31&archived=1');
    fireEvent.click(screen.getByRole('button', { name: copy.ui.clearFilters(2) }));
    expect(search()).toBe('?archived=1');
  });
});

describe('activeChips', () => {
  it('names each filter in use with its chosen label', () => {
    const defs = [
      { type: 'search' as const, key: 'q', label: 'Search' },
      { type: 'select' as const, key: 'owner', label: 'Owner', options: [{ value: 'u1', label: 'Asha' }] },
      { type: 'date-range' as const, key: 'due', label: 'Due' },
    ];
    expect(activeChips(defs, {})).toEqual([]);
    expect(activeChips(defs, { q: 'solar', owner: 'u1', due_from: '2026-12-01' })).toEqual([
      { keys: ['q'], label: 'Search: “solar”' },
      { keys: ['owner'], label: 'Owner: Asha' },
      { keys: ['due_from', 'due_to'], label: 'Due: 2026-12-01 – …' },
    ]);
  });
});
