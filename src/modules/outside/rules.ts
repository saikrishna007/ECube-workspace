import { addDays, mondayOf, toDateKey } from '../../lib/format';

/**
 * Outside changes inbox (Prompt 24d): plain rules with no screen or database,
 * so they can be tested on their own. The database (migration 026) checks
 * everything again; these only shape the form and the messages.
 */

export const KINDS = ['note', 'task', 'date_change', 'rate_change'] as const;
export type Kind = (typeof KINDS)[number];
export const STATUSES = ['pending', 'accepted', 'edited', 'rejected'] as const;
export type Status = (typeof STATUSES)[number];
export const APPLY_AS = ['note', 'task', 'date_change'] as const;
export type ApplyAs = (typeof APPLY_AS)[number];
export const PRIORITIES = ['high', 'medium', 'low'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const RECORD_TABLES = ['compliance_items', 'companies', 'engagements', 'investor_conversations', 'activities', 'tasks'] as const;
export type RecordTable = (typeof RECORD_TABLES)[number];
export interface RecordRef {
  table: RecordTable;
  id: string;
}

/** What the inbox shows from a proposal's payload. Every field may be missing. */
export interface PayloadView {
  label: string | null;
  summarised: boolean | null;
  reason: string | null;
  summary: string | null;
  affects: string[];
  suggestedAction: string | null;
  dateMentioned: string | null;
  confidence: string | null;
  unclear: string[];
  datesAdded: string[];
  datesRemoved: string[];
  complianceItemId: string | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []);

/** Read a payload defensively: it is written by a job, so nothing is assumed. */
export function readPayload(payload: unknown): PayloadView {
  const p = payload && typeof payload === 'object' && !Array.isArray(payload) ? (payload as Record<string, unknown>) : {};
  return {
    label: str(p.label),
    summarised: typeof p.summarised === 'boolean' ? p.summarised : null,
    reason: str(p.reason),
    summary: str(p.summary),
    affects: strs(p.affects),
    suggestedAction: str(p.suggested_action),
    dateMentioned: str(p.date_mentioned),
    confidence: str(p.confidence),
    unclear: strs(p.unclear),
    datesAdded: strs(p.dates_added),
    datesRemoved: strs(p.dates_removed),
    complianceItemId: str(p.compliance_item_id),
  };
}

export function readRecord(value: unknown): RecordRef | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const table = RECORD_TABLES.find((t) => t === v.table);
  const id = typeof v.id === 'string' ? v.id : null;
  return table && id ? { table, id } : null;
}

/** Where a record opens. Engagements need their track; a log entry opens its deal. */
export function recordLink(ref: RecordRef, extra: { track?: string | null; engagementId?: string | null } = {}): string | null {
  switch (ref.table) {
    case 'compliance_items':
      return `/compliance/${ref.id}`;
    case 'companies':
      return `/companies/${ref.id}`;
    case 'investor_conversations':
      return `/investors/${ref.id}`;
    case 'engagements':
      return extra.track ? `/${extra.track}/${ref.id}` : null;
    case 'activities':
      return null;
    case 'tasks':
      return '/tasks';
  }
}

// ---------- The decision form ----------

export interface DecisionForm {
  applyAs: ApplyAs;
  noteText: string;
  /** "table:id" of the record for a note, or '' when none is chosen. */
  target: string;
  taskTitle: string;
  taskOwner: string;
  taskDue: string;
  taskPriority: Priority;
  /** Typed by the person from the source. Never filled in from the page or the AI. */
  newDueDate: string;
  complianceItemId: string;
  readSource: boolean;
}

export interface ProposalForForm {
  kind: Kind;
  payload: unknown;
  title: string | null;
  summary: string | null;
  matched: RecordRef | null;
}

const NOTE_TABLES: RecordTable[] = ['compliance_items', 'companies', 'engagements', 'investor_conversations'];

export const targetKey = (ref: RecordRef | null) => (ref && NOTE_TABLES.includes(ref.table) ? `${ref.table}:${ref.id}` : '');
export function parseTarget(key: string): RecordRef | null {
  const [table, id] = key.split(':');
  return readRecord({ table, id });
}

/** The first applying choice for a kind. A rate change has none of its own. */
export function defaultApplyAs(kind: Kind, hasComplianceItem = true): ApplyAs {
  if (kind === 'date_change' && !hasComplianceItem) return 'note';
  return kind === 'rate_change' ? 'note' : kind;
}

/** Which ways a kind may be applied (the database refuses the others). */
export function applyChoices(kind: Kind, hasComplianceItem = true): ApplyAs[] {
  return kind === 'date_change' && hasComplianceItem ? ['date_change', 'note', 'task'] : ['note', 'task'];
}

/** The form as first shown: the suggestion's own words, the person accepting as owner, no due dates. */
export function initialForm(p: ProposalForForm, me: string): DecisionForm {
  const v = readPayload(p.payload);
  const noteText = (v.summary ?? p.summary ?? p.title ?? '').slice(0, 2000);
  const complianceItemId = v.complianceItemId ?? (p.matched?.table === 'compliance_items' ? p.matched.id : '');
  return {
    applyAs: defaultApplyAs(p.kind, complianceItemId !== ''),
    noteText,
    target: targetKey(p.matched),
    taskTitle: (v.suggestedAction ?? p.title ?? '').slice(0, 200),
    taskOwner: me,
    taskDue: '',
    taskPriority: 'medium',
    newDueDate: '',
    complianceItemId,
    readSource: false,
  };
}

/** A compliance suggestion (or any due date change) needs the "I have read the source" tick. */
export function needsSourceCheck(p: ProposalForForm, form: DecisionForm): boolean {
  if (p.kind === 'date_change' || form.applyAs === 'date_change') return true;
  if (p.matched?.table === 'compliance_items') return true;
  return readPayload(p.payload).affects.includes('ecube_filings');
}

/** What is still missing before the form can be sent. Empty when ready. */
export function missing(p: ProposalForForm, form: DecisionForm): string[] {
  const out: string[] = [];
  if (form.applyAs === 'note') {
    if (form.noteText.trim() === '' || form.noteText.length > 2000) out.push('ECUBE_NOTE_TEXT');
    if (!parseTarget(form.target)) out.push('ECUBE_PICK_RECORD');
  } else if (form.applyAs === 'task') {
    if (form.taskTitle.trim() === '' || form.taskTitle.length > 200) out.push('ECUBE_TASK_TITLE');
    if (!form.taskOwner) out.push('ECUBE_TASK_OWNER');
  } else if (form.newDueDate === '' || !form.complianceItemId) {
    out.push('ECUBE_DUE_DATE');
  }
  if (needsSourceCheck(p, form) && !form.readSource) out.push('READ_SOURCE');
  return out;
}

export interface Decision {
  decision: 'accept' | 'edit';
  details: Record<string, unknown>;
}

/**
 * The call to decide_outside_proposal. "accept" only when the person kept the
 * suggested way and words; any change (another way, other words, another
 * record, a typed date) is "edit". A due date change is always typed, so it is
 * always an edit.
 */
export function buildDecision(p: ProposalForForm, form: DecisionForm, me: string): Decision {
  const start = initialForm(p, me);
  let details: Record<string, unknown>;
  let changed = form.applyAs !== start.applyAs;
  if (form.applyAs === 'note') {
    const target = parseTarget(form.target);
    details = target ? { apply_as: 'note', note: form.noteText.trim(), target } : { apply_as: 'note', note: form.noteText.trim() };
    changed ||= form.noteText.trim() !== start.noteText.trim() || form.target !== start.target;
  } else if (form.applyAs === 'task') {
    details = {
      apply_as: 'task',
      title: form.taskTitle.trim(),
      owner_id: form.taskOwner,
      due_date: form.taskDue || null,
      priority: form.taskPriority,
    };
    changed ||= form.taskTitle.trim() !== start.taskTitle.trim() || form.taskOwner !== me || form.taskDue !== '' || form.taskPriority !== 'medium';
  } else {
    // The compliance item comes from the suggestion itself, never from the form.
    details = { apply_as: 'date_change', due_date: form.newDueDate };
    changed = true;
  }
  return { decision: changed ? 'edit' : 'accept', details };
}

/** The ECUBE_ code in a database error, or null. */
export function errorCode(error: unknown): string | null {
  const message = error && typeof error === 'object' && 'message' in error ? String((error as { message: unknown }).message) : String(error ?? '');
  const m = message.match(/ECUBE_[A-Z_]+|NOT_PERMITTED/);
  return m ? m[0] : null;
}

// ---------- Weeks (Monday to Sunday, India time) ----------

/** Monday of the India-time week an instant falls in. */
export function weekOf(instant: string | Date): string {
  return mondayOf(toDateKey(typeof instant === 'string' ? new Date(instant) : instant));
}

/** The Mondays of the last n weeks, oldest first, ending with this one. */
export function lastWeeks(thisMonday: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addDays(thisMonday, -7 * (n - 1 - i)));
}

export const isVerified = (s: Status) => s === 'accepted' || s === 'edited';

export interface WeekCount {
  week_start: string;
  status: string;
  proposals: number;
}

/** Verified and rejected per week, for the chart: zero-filled for each week asked. */
export function weeklySeries(rows: WeekCount[], weeks: string[]): { week: string; verified: number; rejected: number }[] {
  return weeks.map((week) => {
    const inWeek = rows.filter((r) => r.week_start === week);
    const sum = (pred: (s: string) => boolean) => inWeek.filter((r) => pred(r.status)).reduce((a, r) => a + r.proposals, 0);
    return { week, verified: sum((s) => s === 'accepted' || s === 'edited'), rejected: sum((s) => s === 'rejected') };
  });
}
