import type { ReactNode } from 'react';
import type { z } from 'zod';
import type { BoardColumn, Column, Option } from '../../ui';

/**
 * One description per management record module (investor conversations,
 * candidates, compliance). The shared screens in this folder read it to build
 * the list, the board, the form and the detail page, so the three modules
 * behave the same way.
 */

/** Columns every management record has, from the database view. */
export interface BaseRow {
  id: string;
  owner_id: string | null;
  owner_name: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type FieldDef =
  | { key: string; label: string; kind: 'text' | 'textarea'; max: number; required?: boolean; hint?: string; suggest?: boolean }
  | { key: string; label: string; kind: 'url'; max: number; hint?: string }
  | { key: string; label: string; kind: 'select'; options: Option[]; hint?: string }
  /** stored: 'date' keeps the day (due dates); 'timestamp' stores midday India time on that day. */
  | { key: string; label: string; kind: 'date'; stored: 'date' | 'timestamp'; hint?: string; notFuture?: boolean }
  | { key: string; label: string; kind: 'owner' };

export interface RecordText {
  title: string;
  description: string;
  add: string;
  newTitle: string;
  editTitle: (name: string) => string;
  back: string;
  listCaption: string;
  boardLabel: string;
  emptyTitle: string;
  emptyBody: string;
  emptyFilteredTitle: string;
  emptyFilteredBody: string;
  emptyArchivedTitle: string;
  loadError: string;
  notFoundTitle: string;
  notFoundBody: string;
  saved: (name: string) => string;
  archivedBanner: string;
  searchPlaceholder: string;
}

/** A way to group the board into horizontal lanes. Owner lanes are added for every module. */
export interface LaneDef<R> {
  key: string;
  label: string;
  of: (row: R) => string | null;
}

/** A drop-down filter. Options come from the rows when not given. */
export interface ExtraFilter<R> {
  key: string;
  label: string;
  of: (row: R) => string | null;
  options?: Option[];
}

export interface RecordDef<R extends BaseRow> {
  /** Address and cache key: /investors, /candidates, /compliance. */
  id: 'investors' | 'candidates' | 'compliance';
  table: string;
  view: string;
  schema: z.ZodType<R>;
  text: RecordText;
  fields: FieldDef[];
  titleOf: (row: R) => string;
  subtitleOf: (row: R) => string | null;
  /** The board's columns: a status or stage field and its values, in order. */
  group: { field: keyof R & string; label: string; columns: BoardColumn[] };
  lanes: LaneDef<R>[];
  defaultView: 'board' | 'list';
  listColumns: Column<R>[];
  initialSort: { key: string; dir: 'asc' | 'desc' };
  filters: ExtraFilter<R>[];
  searchText: (row: R) => string;
  cardTags?: (row: R) => ReactNode;
  cardMeta?: (row: R) => ReactNode;
  /** Details shown on the record's page, before owner, notes and last changed. */
  details: (row: R) => { label: string; value: ReactNode; wide?: boolean }[];
  /** Readable value for a field in the change history; null means use the plain value. */
  historyValue?: (field: string, value: unknown) => string | null;
  /** Extra buttons on the record's page, such as "Mark as verified". */
  Actions?: (props: { row: R }) => ReactNode;
  /** Shown above the filters, such as summary tiles. */
  Summary?: (props: { rows: R[] }) => ReactNode;
}
