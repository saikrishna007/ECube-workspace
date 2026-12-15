// @vitest-environment jsdom
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ConfirmDialog } from './feedback';

function Harness() {
  const [open, setOpen] = useState(false);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {/* A new onCancel on every render, as most callers pass. */}
      <ConfirmDialog open={open} title="Check" confirmLabel="Save" onConfirm={() => setOpen(false)} onCancel={() => setOpen(false)}>
        <input aria-label="First" autoFocus value={a} onChange={(e) => setA(e.target.value)} />
        <input aria-label="Second" value={b} onChange={(e) => setB(e.target.value)} />
      </ConfirmDialog>
    </>
  );
}

describe('ConfirmDialog focus', () => {
  it('keeps focus in the field being typed in, and returns focus to the opener on Escape', () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(screen.getByLabelText('First'));

    const second = screen.getByLabelText('Second');
    second.focus();
    fireEvent.change(second, { target: { value: 'typed' } });
    expect(document.activeElement).toBe(second);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
