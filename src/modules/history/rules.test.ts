import { describe, expect, it } from 'vitest';
import { historyEntries, plainValue, type AuditRow } from './rules';

const row = (over: Partial<AuditRow>): AuditRow => ({
  id: 1,
  table_name: 'engagements',
  record_id: 'e1',
  action: 'update',
  changed_by: 'u1',
  changed_by_name: 'Mgmt Sample',
  changed_at: '2026-12-14T10:00:00Z',
  changed_fields: [],
  old_values: null,
  new_values: null,
  ...over,
});

describe('change history', () => {
  const fmt = (field: string, v: unknown) => (field === 'stage_id' ? (v === 's1' ? 'Prospect' : v === 's2' ? 'Discussion' : null) : null);

  it('shows each changed field with old and new values, newest first', () => {
    const entries = historyEntries(
      [
        row({ id: 1, changed_at: '2026-12-10T10:00:00Z', action: 'insert' }),
        row({ id: 2, changed_fields: ['next_action', 'stage_id'], old_values: { next_action: 'Call', stage_id: 's1' }, new_values: { next_action: 'Send deck', stage_id: 's2' } }),
      ],
      fmt,
    );
    expect(entries.map((e) => e.action)).toEqual(['update', 'insert']);
    expect(entries[0].changes).toEqual([
      { field: 'next_action', label: 'Next step', from: 'Call', to: 'Send deck' },
      { field: 'stage_id', label: 'Stage', from: 'Prospect', to: 'Discussion' },
    ]);
    expect(entries[0].who).toBe('Mgmt Sample');
  });

  it('drops updates that only touched hidden fields', () => {
    const entries = historyEntries([row({ changed_fields: ['last_touched_at'], old_values: { last_touched_at: 'a' }, new_values: { last_touched_at: 'b' } })], fmt, ['last_touched_at']);
    expect(entries).toEqual([]);
  });

  it('names who made the change, or says when they are unknown', () => {
    expect(historyEntries([row({ action: 'archive', changed_by: null })], fmt)[0].who).toBe('the system');
    expect(historyEntries([row({ action: 'archive', changed_by_name: null })], fmt)[0].who).toBe('someone no longer listed');
  });

  it('writes empty values plainly', () => {
    expect(plainValue(null)).toBe('empty');
    expect(plainValue('')).toBe('empty');
    expect(plainValue([])).toBe('empty');
    expect(plainValue(['a', 'b'])).toBe('a, b');
    expect(plainValue(12)).toBe('12');
  });
});
