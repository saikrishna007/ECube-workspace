/**
 * Reads a sign-in error that Supabase puts in the address after a failed
 * Google sign-in, and turns it into one of a few plain cases.
 *
 * When the sign-in gate (migration 005) refuses an email, Supabase reports it
 * as a database error ("Database error saving new user"), sometimes with our
 * marker text ECUBE_EMAIL_NOT_ALLOWED. Both mean the email is not on the list.
 */

export type SignInError = 'not-allowed' | 'cancelled' | 'other';

export function parseSignInError(search: string, hash: string): SignInError | null {
  const params = new URLSearchParams(search);
  const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const error = params.get('error') ?? hashParams.get('error');
  const description = params.get('error_description') ?? hashParams.get('error_description') ?? '';
  if (!error && !description) return null;

  if (/ECUBE_EMAIL_NOT_ALLOWED|database error saving new user/i.test(description)) return 'not-allowed';
  if (error === 'access_denied') return 'cancelled';
  return 'other';
}

/** Removes the error parameters from the address bar without reloading. */
export function clearSignInErrorFromUrl(): void {
  const url = new URL(window.location.href);
  ['error', 'error_code', 'error_description'].forEach((k) => url.searchParams.delete(k));
  url.hash = '';
  window.history.replaceState(null, '', url.pathname + url.search);
}
