/**
 * Export all: every table to one Excel file. The rows come from the
 * database's backup_tables() and backup_rows(), which refuse anyone but
 * management; the export is recorded in the history with log_export().
 *
 * This is a readable copy for people. The weekly database backup
 * (docs/BACKUP_RESTORE.md) is the copy used to restore.
 */
import { z } from 'zod';
import { requireSupabase } from '../../lib/supabase';
import { safeText, type ExportRow } from '../search/exporting';

export const BACKUP_PAGE_SIZE = 1000;

export interface BackupTable {
  name: string;
  /** The table's columns in table order, from the database. */
  columns?: string[];
  /** Rows counted by the database when the export started. */
  expected: number;
  rows: ExportRow[];
}

/** One cell, kept exact so the file can be checked against the database: text as text, numbers as numbers, lists and objects as JSON. */
export function backupCell(v: unknown): string | number | boolean | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'object') return safeText(JSON.stringify(v));
  return safeText(String(v));
}

/** The table's columns in table order, then any other name found in the rows, so nothing is ever left out. */
export function columnsOf(rows: ExportRow[], known: string[] = []): string[] {
  const seen = new Set<string>(known);
  for (const r of rows) for (const k of Object.keys(r)) seen.add(k);
  return [...seen];
}

/** Tables whose rows read do not match the count the database gave. Empty means the file is complete. */
export function incomplete(tables: BackupTable[]): string[] {
  return tables.filter((t) => t.rows.length !== t.expected).map((t) => t.name);
}

const tableList = z.array(z.object({ table_name: z.string(), row_count: z.coerce.number(), columns: z.array(z.string()).nullable() }));
const rowPage = z.array(z.record(z.string(), z.unknown()));

/** Reads every table, a page at a time. onProgress gets (tables done, tables in all). */
export async function readAllTables(onProgress?: (done: number, total: number) => void): Promise<BackupTable[]> {
  const db = requireSupabase();
  const listed = await db.rpc('backup_tables');
  if (listed.error) throw listed.error;
  const list = tableList.parse(listed.data);
  const out: BackupTable[] = [];
  for (const [i, t] of list.entries()) {
    onProgress?.(i, list.length);
    const rows: ExportRow[] = [];
    for (let from = 0; ; from += BACKUP_PAGE_SIZE) {
      const page = await db.rpc('backup_rows', { table_name: t.table_name, page_from: from, page_size: BACKUP_PAGE_SIZE });
      if (page.error) throw page.error;
      const got = rowPage.parse(page.data);
      rows.push(...got);
      if (got.length < BACKUP_PAGE_SIZE) break;
    }
    out.push({ name: t.table_name, columns: t.columns ?? [], expected: t.row_count, rows });
  }
  onProgress?.(list.length, list.length);
  return out;
}

/** Records the export in the admin history. */
export async function logExportAll(tables: BackupTable[]): Promise<void> {
  const rows = tables.reduce((n, t) => n + t.rows.length, 0);
  const { error } = await requireSupabase().rpc('log_export', {
    list: 'all',
    file_format: 'xlsx',
    row_count: rows,
    filters: `${tables.length} tables`,
  });
  if (error) throw error;
}

export interface BackupLabels {
  contentsSheet: string;
  table: string;
  rows: string;
  exportedAt: string;
  exportedBy: string;
  note: string;
}

/** The workbook: a contents sheet, then one sheet per table with every column. Loads exceljs only when used. */
export async function buildBackupXlsx(tables: BackupTable[], meta: { when: string; by: string }, labels: BackupLabels): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  book.creator = 'ECube Workspace';
  book.created = new Date();

  const contents = book.addWorksheet(labels.contentsSheet);
  contents.columns = [
    { header: labels.table, key: 'table', width: 28 },
    { header: labels.rows, key: 'rows', width: 12 },
  ];
  contents.getRow(1).font = { bold: true };
  for (const t of tables) contents.addRow({ table: t.name, rows: t.rows.length });
  contents.addRow({});
  contents.addRow({ table: labels.exportedAt, rows: meta.when });
  contents.addRow({ table: labels.exportedBy, rows: meta.by });
  contents.addRow({ table: labels.note });

  for (const t of tables) {
    const cols = columnsOf(t.rows, t.columns);
    const sheet = book.addWorksheet(t.name.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    sheet.columns = cols.map((c) => ({
      header: c,
      key: c,
      width: Math.min(50, Math.max(10, c.length + 2, ...t.rows.slice(0, 100).map((r) => String(backupCell(r[c]) ?? '').length + 2))),
    }));
    sheet.getRow(1).font = { bold: true };
    for (const r of t.rows) {
      const values: Record<string, string | number | boolean | null> = {};
      for (const c of cols) values[c] = backupCell(r[c]);
      sheet.addRow(values);
    }
  }
  const buffer = await book.xlsx.writeBuffer();
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
