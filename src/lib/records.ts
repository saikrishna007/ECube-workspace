import { requireSupabase } from './supabase';
import { copy } from '../copy/en';
import { READ_ONLY } from '../demo/config';

/**
 * Archive and restore: the only way records are removed. Nothing is hard
 * deleted. The database rules decide who may do it; a refused update changes
 * no rows, which is reported as an error here.
 */

async function setDeletedAt(table: string, id: string, value: string | null): Promise<void> {
  const { data, error } = await requireSupabase()
    .from(table)
    .update({ deleted_at: value })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('NOT_PERMITTED');
}

export function archiveRecord(table: string, id: string): Promise<void> {
  return setDeletedAt(table, id, new Date().toISOString());
}

export function restoreRecord(table: string, id: string): Promise<void> {
  return setDeletedAt(table, id, null);
}

/** Turns a Supabase or network error into a plain message. */
export function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : '';
  if (message.includes(READ_ONLY)) return copy.demo.notSaved;
  if (message === 'NOT_PERMITTED' || /row-level security|permission denied|MANAGEMENT_ONLY/i.test(message)) {
    return copy.saveErrors.permission;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return copy.saveErrors.offline;
  }
  if (/failed to fetch|network|load failed/i.test(message)) {
    return copy.saveErrors.network;
  }
  if (/duplicate key|unique/i.test(message)) {
    return copy.saveErrors.duplicate;
  }
  return copy.saveErrors.generic;
}
