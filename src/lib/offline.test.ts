import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import { clearOffline, jsonSafe, keepOffline, OFFLINE_KEY, OFFLINE_MAX_AGE_MS, readOffline, restoreOffline, writeOffline } from './offline';

const NOW = Date.UTC(2026, 11, 15, 6, 0, 0);
const state = (updatedAt = NOW) => ({
  mutations: [],
  queries: [{ queryKey: ['tasks'], queryHash: '["tasks"]', state: { data: [{ id: 1 }], dataUpdatedAt: updatedAt, status: 'success' } }],
}) as never;

class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
  key() { return null; }
  get length() { return this.m.size; }
}

describe('reading the store', () => {
  const text = writeOffline(state(), 'u1', 'v1', NOW)!;
  it('gives back the same person’s lists', () => {
    expect(readOffline(text, 'u1', 'v1', NOW + 1000)?.queries).toHaveLength(1);
  });
  it('never gives one person’s lists to another', () => {
    expect(readOffline(text, 'u2', 'v1', NOW)).toBeNull();
  });
  it('drops lists from another app version', () => {
    expect(readOffline(text, 'u1', 'v2', NOW)).toBeNull();
  });
  it('drops everything after 24 hours', () => {
    expect(readOffline(text, 'u1', 'v1', NOW + OFFLINE_MAX_AGE_MS)).not.toBeNull();
    expect(readOffline(text, 'u1', 'v1', NOW + OFFLINE_MAX_AGE_MS + 1)).toBeNull();
  });
  it('drops a single list older than 24 hours even in a newer store', () => {
    const mixed = writeOffline(state(NOW - OFFLINE_MAX_AGE_MS - 1), 'u1', 'v1', NOW)!;
    expect(readOffline(mixed, 'u1', 'v1', NOW)?.queries).toEqual([]);
  });
  it('ignores a damaged store or a clock far in the future', () => {
    expect(readOffline('{not json', 'u1', 'v1', NOW)).toBeNull();
    expect(readOffline(JSON.stringify({ userId: 'u1', version: 'v1', savedAt: NOW }), 'u1', 'v1', NOW)).toBeNull();
    expect(readOffline(writeOffline(state(), 'u1', 'v1', NOW + 3_600_000)!, 'u1', 'v1', NOW)).toBeNull();
  });
  it('refuses to store more than the limit', () => {
    const big = { mutations: [], queries: [{ queryKey: ['x'], queryHash: 'x', state: { data: 'a'.repeat(3_100_000), dataUpdatedAt: NOW, status: 'success' } }] } as never;
    expect(writeOffline(big, 'u1', 'v1', NOW)).toBeNull();
  });
});

describe('keeping and restoring', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', new MemoryStorage());
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('keeps finished reads, restores them for the same person, and wipes them for anyone else', async () => {
    const a = new QueryClient();
    const stop = keepOffline(a, 'u1', 'v1');
    await a.fetchQuery({ queryKey: ['tasks', 'mine'], queryFn: async () => ['Call Sample Solar'] });
    await a.fetchQuery({ queryKey: ['broken'], queryFn: async () => Promise.reject(new Error('x')), retry: false }).catch(() => undefined);
    vi.advanceTimersByTime(1100);
    stop();
    const raw = localStorage.getItem(OFFLINE_KEY)!;
    expect(raw).toContain('Call Sample Solar');
    expect(raw).not.toContain('broken');

    const b = new QueryClient();
    expect(restoreOffline(b, 'u1', 'v1')).toBe(1);
    expect(b.getQueryData(['tasks', 'mine'])).toEqual(['Call Sample Solar']);
    // Shown at once, but reloaded when opened online.
    expect(b.getQueryState(['tasks', 'mine'])?.isInvalidated).toBe(true);

    const c = new QueryClient();
    expect(restoreOffline(c, 'u2', 'v1')).toBe(0);
    expect(c.getQueryData(['tasks', 'mine'])).toBeUndefined();
    expect(localStorage.getItem(OFFLINE_KEY)).toBeNull();
  });

  it('keeps only lists that come back unchanged; a Map, Set or Date is left to load online', async () => {
    expect(jsonSafe([{ id: 'a', n: 1, ok: true, x: null, tags: ['a'] }])).toBe(true);
    expect(jsonSafe({ people: new Map([['a', 'Mgmt Sample']]) })).toBe(false);
    expect(jsonSafe(new Set(['a']))).toBe(false);
    expect(jsonSafe({ when: new Date() })).toBe(false);
    expect(jsonSafe({ gone: undefined })).toBe(false);
    expect(jsonSafe(Number.NaN)).toBe(false);
    const a = new QueryClient();
    const stop = keepOffline(a, 'u1', 'v1');
    await a.fetchQuery({ queryKey: ['history'], queryFn: async () => ({ rows: [], people: new Map([['a', 'Mgmt Sample']]) }) });
    await a.fetchQuery({ queryKey: ['tasks'], queryFn: async () => ['Call Sample Solar'] });
    vi.advanceTimersByTime(1100);
    stop();
    const b = new QueryClient();
    expect(restoreOffline(b, 'u1', 'v1')).toBe(1);
    expect(b.getQueryData(['history'])).toBeUndefined();
    expect(b.getQueryData(['tasks'])).toEqual(['Call Sample Solar']);
  });

  it('saves at once when the page is closed before the timer runs', async () => {
    const page = new EventTarget();
    vi.stubGlobal('window', page);
    const a = new QueryClient();
    const stop = keepOffline(a, 'u1', 'v1');
    await a.fetchQuery({ queryKey: ['views'], queryFn: async () => ['Team deals'] });
    expect(localStorage.getItem(OFFLINE_KEY)).toBeNull();
    page.dispatchEvent(new Event('pagehide'));
    expect(localStorage.getItem(OFFLINE_KEY)).toContain('Team deals');
    stop();
  });

  it('clearOffline removes the store', () => {
    localStorage.setItem(OFFLINE_KEY, writeOffline(state(), 'u1', 'v1', NOW)!);
    clearOffline();
    expect(localStorage.getItem(OFFLINE_KEY)).toBeNull();
  });

  it('stops saving once stopped (signed out)', async () => {
    const a = new QueryClient();
    const stop = keepOffline(a, 'u1', 'v1');
    await a.fetchQuery({ queryKey: ['t'], queryFn: async () => 1 });
    stop();
    vi.advanceTimersByTime(2000);
    expect(localStorage.getItem(OFFLINE_KEY)).toBeNull();
  });
});
