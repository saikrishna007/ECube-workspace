/**
 * Turning a list's rows into a CSV or Excel file. The rows come from the
 * database's export_rows(), which refuses anyone but management and records
 * the export; this file only lays them out. Pure except buildXlsx.
 */

export interface ExportColumn {
  /** Field of the database view row. */
  key: string;
  header: string;
  /** How to read the value: text (default), number, date, or list (an array joined by commas). */
  kind?: 'text' | 'number' | 'date' | 'list' | 'yesno';
}

export type ExportRow = Record<string, unknown>;

/** A spreadsheet must never run a value as a formula (= + - @, tab, return): such text gets a leading apostrophe. */
export function safeText(s: string): string {
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

/** The value of one cell, plain: numbers stay numbers, dates YYYY-MM-DD, empty stays empty. */
export function cellValue(row: ExportRow, col: ExportColumn): string | number | null {
  const v = row[col.key];
  if (v === null || v === undefined || v === '') return null;
  switch (col.kind) {
    case 'number': {
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isFinite(n) ? n : null;
    }
    case 'date':
      return String(v).slice(0, 10);
    case 'list':
      return Array.isArray(v) ? safeText(v.join(', ')) : safeText(String(v));
    case 'yesno':
      return v === true ? 'Yes' : v === false ? 'No' : null;
    default:
      return safeText(typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
}

function csvField(v: string | number | null): string {
  if (v === null) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV text with a header row, Windows line ends, and a byte-order mark so Excel reads ₹ and accents. */
export function buildCsv(rows: ExportRow[], columns: ExportColumn[]): string {
  const lines = [columns.map((c) => csvField(c.header)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvField(cellValue(r, c))).join(','));
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** "ECube CB 2026-12-15.csv" */
export function fileNameFor(title: string, today: string, ext: 'csv' | 'xlsx'): string {
  const clean = title.replace(/[^\p{L}\p{N} ()-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return `ECube ${clean} ${today}.${ext}`;
}

/** An Excel workbook with one sheet, a bold header row and sensible column widths. Loads exceljs only when used. */
export async function buildXlsx(rows: ExportRow[], columns: ExportColumn[], sheetName: string): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  book.creator = 'ECube Workspace';
  book.created = new Date();
  const sheet = book.addWorksheet(sheetName.slice(0, 31) || 'Export', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = columns.map((c) => ({
    header: c.header,
    key: c.key,
    width: Math.min(60, Math.max(10, c.header.length + 2, ...rows.slice(0, 200).map((r) => String(cellValue(r, c) ?? '').length + 2))),
    style: c.kind === 'number' ? { numFmt: '#,##0.##' } : {},
  }));
  sheet.getRow(1).font = { bold: true };
  for (const r of rows) {
    const values: Record<string, string | number | null> = {};
    for (const c of columns) values[c.key] = cellValue(r, c);
    sheet.addRow(values);
  }
  const buffer = await book.xlsx.writeBuffer();
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
