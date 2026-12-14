// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SwimLaneBoard } from './SwimLaneBoard';
import { copy } from '../copy/en';

interface Deal {
  id: string;
  name: string;
  stage: string;
  owner: string;
}

const items: Deal[] = [
  { id: '1', name: 'Sample A', stage: 'prospect', owner: 'asha' },
  { id: '2', name: 'Sample B', stage: 'active', owner: 'asha' },
  { id: '3', name: 'Sample C', stage: 'prospect', owner: 'ravi' },
];

afterEach(cleanup);

describe('SwimLaneBoard', () => {
  function renderBoard() {
    render(
      <SwimLaneBoard
        label="Test board"
        columns={[
          { id: 'prospect', title: 'Prospect' },
          { id: 'active', title: 'Active' },
        ]}
        lanes={[
          { id: 'asha', title: 'Asha' },
          { id: 'ravi', title: 'Ravi' },
          { id: 'none', title: 'Nobody' },
        ]}
        items={items}
        itemKey={(d) => d.id}
        columnOf={(d) => d.stage}
        laneOf={(d) => d.owner}
        renderCard={(d) => d.name}
      />,
    );
  }

  it('places each card in its stage column and owner lane', () => {
    renderBoard();
    const cell = screen.getByRole('list', { name: copy.ui.cellLabel('Prospect', 'Asha', 1) });
    expect(cell.textContent).toContain('Sample A');
    expect(screen.getByRole('list', { name: copy.ui.cellLabel('Prospect', 'Ravi', 1) }).textContent).toContain('Sample C');
  });

  it('hides empty lanes', () => {
    renderBoard();
    expect(screen.queryByText('Nobody')).toBeNull();
  });

  it('collapses a lane', () => {
    renderBoard();
    fireEvent.click(screen.getByRole('button', { name: /Asha/ }));
    expect(screen.queryByText('Sample A')).toBeNull();
    expect(screen.getByText('Sample C')).toBeTruthy();
  });
});
