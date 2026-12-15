/**
 * Lists a person has opened, kept in this browser for reading offline.
 *
 * - Kept per person: a different person signing in on the same phone finds
 *   nothing of the last person's, and the store is wiped.
 * - Kept for at most 24 hours from when it was saved, and only for the app
 *   version that saved it.
 * - Wiped on sign-out (see auth.tsx).
 *
 * The service worker never stores data; it keeps only the app's own files.
 * Uses TanStack Query's built-in dehydrate and hydrate; no extra package.
 */
import { dehydrate, hydrate, type DehydratedState, type Query, type QueryClient } from '@tanstack/react-query';

export const OFFLINE_KEY = 'ecube-offline-lists';
export const OFFLINE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** Keep the store well under the browser's limit (about 5 MB). */
export const OFFLINE_MAX_BYTES = 3_000_000;

interface Stored {
  userId: string;
  version: string;
  savedAt: number;
  state: DehydratedState;
}

/** Storage the browser offers, or none (tests, private modes that refuse it). */
function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** True when a value comes back the same after saving as JSON: plain lists, objects, text, numbers, yes/no and empty. A Map, Set or Date would not. */
export function jsonSafe(v: unknown): boolean {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(jsonSafe);
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    return (proto === Object.prototype || proto === null) && Object.values(v as Record<string, unknown>).every((x) => x !== undefined && jsonSafe(x));
  }
  return false;
}

/**
 * Only finished, successful reads are kept, and only if they come back unchanged
 * from the store; anything else simply loads online. Nothing typed by the person
 * is in the query cache.
 */
export function keepForOffline(query: Pick<Query, 'state' | 'queryKey'>): boolean {
  return query.state.status === 'success' && query.state.data !== undefined && jsonSafe(query.state.data);
}

/** Reads the store; returns the kept state only if it is this person's, this version's and fresh. */
export function readOffline(raw: string | null, userId: string, version: string, now: number): DehydratedState | null {
  if (!raw) return null;
  try {
    const stored = JSON.parse(raw) as Partial<Stored>;
    if (stored.userId !== userId || stored.version !== version) return null;
    if (typeof stored.savedAt !== 'number' || now - stored.savedAt > OFFLINE_MAX_AGE_MS || stored.savedAt > now + 60_000) return null;
    if (!stored.state || !Array.isArray(stored.state.queries)) return null;
    // Each list keeps its own time; drop any older than a day even if the store is newer.
    return { ...stored.state, queries: stored.state.queries.filter((q) => now - q.state.dataUpdatedAt <= OFFLINE_MAX_AGE_MS), mutations: [] };
  } catch {
    return null;
  }
}

/** The text to store, or null when it would be too big (nothing is stored then). */
export function writeOffline(state: DehydratedState, userId: string, version: string, now: number): string | null {
  const text = JSON.stringify({ userId, version, savedAt: now, state: { queries: state.queries, mutations: [] } } satisfies Stored);
  return text.length > OFFLINE_MAX_BYTES ? null : text;
}

/** Removes every kept list. Called on sign-out and when someone else signs in. */
export function clearOffline(): void {
  storage()?.removeItem(OFFLINE_KEY);
}

/** Puts this person's kept lists back into the cache. Anything else in the store is wiped. */
export function restoreOffline(client: QueryClient, userId: string, version: string, now = Date.now()): number {
  const store = storage();
  if (!store) return 0;
  const state = readOffline(store.getItem(OFFLINE_KEY), userId, version, now);
  if (!state) {
    clearOffline();
    return 0;
  }
  hydrate(client, state);
  // Kept lists are shown at once but count as old, so each one reloads when it is opened online.
  void client.invalidateQueries({ refetchType: 'none' });
  return state.queries.length;
}

/** Saves the cache whenever a read finishes, at most once a second. Returns a stop function. */
export function keepOffline(client: QueryClient, userId: string, version: string): () => void {
  const store = storage();
  if (!store) return () => undefined;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopped = false;
  const save = () => {
    timer = null;
    if (stopped) return;
    const text = writeOffline(dehydrate(client, { shouldDehydrateQuery: keepForOffline }), userId, version, Date.now());
    try {
      if (text) store.setItem(OFFLINE_KEY, text);
      else clearOffline();
    } catch {
      // Storage full or refused: reading online still works.
      clearOffline();
    }
  };
  const unsubscribe = client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.action.type !== 'success') return;
    if (!timer) timer = setTimeout(save, 1000);
  });
  // Save straight away if the page is closed or reloaded before the timer runs.
  const flush = () => {
    if (!timer) return;
    clearTimeout(timer);
    save();
  };
  const win = typeof window === 'undefined' ? null : window;
  win?.addEventListener('pagehide', flush);
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    win?.removeEventListener('pagehide', flush);
    unsubscribe();
  };
}
