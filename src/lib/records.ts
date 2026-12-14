import { requireSupabase } from './supabase';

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
  if (message === 'NOT_PERMITTED' || /row-level security|permission denied/i.test(message)) {
    return 'You do not have permission to change this record. Ask a Workspace admin if you think you should.';
  }
  if (/failed to fetch|network/i.test(message)) {
    return 'Could not reach the database. Check the internet connection and try again.';
  }
  if (/duplicate key|unique/i.test(message)) {
    return 'A record with the same name already exists. Search for it instead of adding a new one.';
  }
  return 'Something went wrong while saving. Try again. If it keeps happening, use Send feedback.';
}
