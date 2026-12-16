import { describe, expect, it } from 'vitest';
import {
  applyChoices,
  buildDecision,
  errorCode,
  initialForm,
  lastWeeks,
  missing,
  needsSourceCheck,
  readPayload,
  recordLink,
  weekOf,
  weeklySeries,
  type ProposalForForm,
} from './rules';

const ME = '00000000-0000-0000-0000-00000000000a';
const OTHER = '00000000-0000-0000-0000-00000000000b';
const CO = '11111111-1111-1111-1111-111111111111';
const CI = '22222222-2222-2222-2222-222222222222';

const note: ProposalForForm = {
  kind: 'note',
  payload: { summarised: true, summary: 'Sample circular changes a sample form.', suggested_action: 'Read the sample circular', affects: ['csr'], date_mentioned: '1 April 2027' },
  title: 'Sample circular',
  summary: null,
  matched: { table: 'companies', id: CO },
};
const dates: ProposalForForm = {
  kind: 'date_change',
  payload: { label: 'Dates on the source page changed: check the source.', compliance_item_id: CI, dates_added: ['27 January 2027'], dates_removed: ['20 January 2027'] },
  title: 'Dates changed on a compliance source page',
  summary: null,
  matched: { table: 'compliance_items', id: CI },
};

describe('readPayload', () => {
  it('reads what is there and ignores the rest', () => {
    const v = readPayload({ summary: ' x ', affects: ['a', 3, ''], unclear: 'no' });
    expect(v.summary).toBe('x');
    expect(v.affects).toEqual(['a']);
    expect(v.unclear).toEqual([]);
    expect(readPayload(null).label).toBeNull();
    expect(readPayload([1]).summary).toBeNull();
  });
});

describe('initialForm', () => {
  it('starts from the suggestion, with the person accepting as owner and no due dates', () => {
    const f = initialForm(note, ME);
    expect(f.applyAs).toBe('note');
    expect(f.noteText).toBe('Sample circular changes a sample form.');
    expect(f.taskTitle).toBe('Read the sample circular');
    expect(f.target).toBe(`companies:${CO}`);
    expect(f.taskOwner).toBe(ME);
    expect(f.taskDue).toBe('');
    expect(f.readSource).toBe(false);
  });
  it('never fills in a new due date from the page or the AI', () => {
    const f = initialForm(dates, ME);
    expect(f.applyAs).toBe('date_change');
    expect(f.newDueDate).toBe('');
    expect(f.complianceItemId).toBe(CI);
  });
  it('a date change without a compliance item can only become a note or task', () => {
    const p = { ...dates, payload: {}, matched: null };
    expect(initialForm(p, ME).applyAs).toBe('note');
    expect(applyChoices('date_change', false)).toEqual(['note', 'task']);
    expect(applyChoices('rate_change')).toEqual(['note', 'task']);
  });
});

describe('missing and the source check', () => {
  it('needs the tick for compliance and date changes only', () => {
    expect(needsSourceCheck(note, initialForm(note, ME))).toBe(false);
    expect(needsSourceCheck(dates, initialForm(dates, ME))).toBe(true);
    const filings = { ...note, payload: { affects: ['ecube_filings'] } };
    expect(needsSourceCheck(filings, initialForm(filings, ME))).toBe(true);
  });
  it('asks for a typed date and the tick', () => {
    const f = initialForm(dates, ME);
    expect(missing(dates, f)).toEqual(['ECUBE_DUE_DATE', 'READ_SOURCE']);
    expect(missing(dates, { ...f, newDueDate: '2027-01-27', readSource: true })).toEqual([]);
  });
  it('asks for a record when the rules found none', () => {
    const p = { ...note, matched: null };
    expect(missing(p, initialForm(p, ME))).toEqual(['ECUBE_PICK_RECORD']);
  });
});

describe('buildDecision', () => {
  it('is an accept when nothing was changed', () => {
    const d = buildDecision(note, initialForm(note, ME), ME);
    expect(d.decision).toBe('accept');
    expect(d.details).toEqual({ apply_as: 'note', note: 'Sample circular changes a sample form.', target: { table: 'companies', id: CO } });
  });
  it('is an edit when the words, the way or the owner change', () => {
    const f = initialForm(note, ME);
    expect(buildDecision(note, { ...f, noteText: 'Other words' }, ME).decision).toBe('edit');
    const task = buildDecision(note, { ...f, applyAs: 'task', taskOwner: OTHER }, ME);
    expect(task.decision).toBe('edit');
    expect(task.details).toEqual({ apply_as: 'task', title: 'Read the sample circular', owner_id: OTHER, due_date: null, priority: 'medium' });
  });
  it('a due date change is always an edit and never names the item itself', () => {
    const d = buildDecision(dates, { ...initialForm(dates, ME), newDueDate: '2027-01-27', readSource: true }, ME);
    expect(d).toEqual({ decision: 'edit', details: { apply_as: 'date_change', due_date: '2027-01-27' } });
  });
});

describe('errors and links', () => {
  it('finds the code in a database message', () => {
    expect(errorCode({ message: 'ECUBE_PROPOSAL_DECIDED' })).toBe('ECUBE_PROPOSAL_DECIDED');
    expect(errorCode(new Error('NOT_PERMITTED'))).toBe('NOT_PERMITTED');
    expect(errorCode({ message: 'network' })).toBeNull();
  });
  it('links each record to its page', () => {
    expect(recordLink({ table: 'compliance_items', id: CI })).toBe(`/compliance/${CI}`);
    expect(recordLink({ table: 'engagements', id: CO }, { track: 'sem' })).toBe(`/sem/${CO}`);
    expect(recordLink({ table: 'engagements', id: CO })).toBeNull();
    expect(recordLink({ table: 'tasks', id: CO })).toBe('/tasks');
  });
});

describe('weeks in India time', () => {
  it('a Sunday evening in UTC can be Monday in India', () => {
    expect(weekOf('2026-12-20T19:00:00Z')).toBe('2026-12-21');
    expect(weekOf('2026-12-20T17:00:00Z')).toBe('2026-12-14');
  });
  it('lists weeks oldest first and fills empty ones with zero', () => {
    const weeks = lastWeeks('2026-12-14', 3);
    expect(weeks).toEqual(['2026-11-30', '2026-12-07', '2026-12-14']);
    const s = weeklySeries(
      [
        { week_start: '2026-12-14', status: 'accepted', proposals: 2 },
        { week_start: '2026-12-14', status: 'edited', proposals: 1 },
        { week_start: '2026-12-07', status: 'rejected', proposals: 4 },
      ],
      weeks,
    );
    expect(s).toEqual([
      { week: '2026-11-30', verified: 0, rejected: 0 },
      { week: '2026-12-07', verified: 0, rejected: 4 },
      { week: '2026-12-14', verified: 3, rejected: 0 },
    ]);
  });
});
