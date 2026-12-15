import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { clearSignInErrorFromUrl, parseSignInError, type SignInError } from '../lib/authErrors';
import { clearOffline, keepOffline, restoreOffline } from '../lib/offline';
import type { Role } from '../modules/registry';

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export type AuthState =
  | { status: 'not-configured' }
  | { status: 'loading' }
  | { status: 'signed-out'; error: SignInError | null }
  | { status: 'not-allowed'; email: string }
  | { status: 'role-error' }
  | { status: 'signed-in'; user: CurrentUser };

interface AuthApi {
  state: AuthState;
  signIn: () => Promise<{ ok: boolean }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthApi | null>(null);

/**
 * Removes any browser cache that is not the app's own files. The service
 * worker stores no data, so this is a safeguard for anything added later.
 */
async function clearDataCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => !n.startsWith('workbox-precache')).map((n) => caches.delete(n)));
  } catch {
    // Not available (old browser or private mode): nothing to clear.
  }
}

/** Reads the caller's role and display name. Role null means not on the allowed list. */
async function fetchMe(userId: string): Promise<{ role: Role | null; name: string | null }> {
  if (!supabase) throw new Error('Supabase is not configured');
  const [role, profile] = await Promise.all([
    supabase.rpc('my_role'),
    supabase.from('profiles').select('name').eq('id', userId).maybeSingle(),
  ]);
  if (role.error) throw role.error;
  // A user who is not on the list cannot read profiles, so a missing profile is not an error.
  return { role: (role.data as Role | null) ?? null, name: profile.data?.name ?? null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [signInError, setSignInError] = useState<SignInError | null>(() =>
    parseSignInError(window.location.search, window.location.hash),
  );

  useEffect(() => {
    if (signInError) clearSignInErrorFromUrl();
  }, [signInError]);

  const shownUser = useRef<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      // Lists this person opened recently, for reading offline. Anyone else's are wiped.
      if (data.session) restoreOffline(queryClient, data.session.user.id, __BUILD_ID__);
      else clearOffline();
      shownUser.current = data.session?.user.id ?? null;
      setSession(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      const nextId = next?.user.id ?? null;
      // Signed out elsewhere, or a different person: nothing of the last one may stay.
      if (shownUser.current && nextId !== shownUser.current) {
        clearOffline();
        queryClient.clear();
      }
      shownUser.current = nextId;
      setSession(next);
      if (next) setSignInError(null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

  const userId = session?.user.id;
  const me = useQuery({
    queryKey: ['me', userId],
    queryFn: () => fetchMe(userId as string),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const role = me.data?.role ?? null;

  // While signed in and on the list, keep each list that finishes loading for offline reading.
  useEffect(() => {
    if (!userId || !role) return;
    return keepOffline(queryClient, userId, __BUILD_ID__);
  }, [queryClient, userId, role]);

  // Taken off the list, or moved to another role: lists kept under the old
  // access must not stay on the device or on screen.
  const roleSeen = useRef<{ userId: string; role: Role | null } | null>(null);
  useEffect(() => {
    if (!userId || !me.data) return;
    const before = roleSeen.current;
    roleSeen.current = { userId, role: me.data.role };
    const changed = before !== null && before.userId === userId && before.role !== me.data.role;
    if (!me.data.role || changed) {
      clearOffline();
      if (changed) void queryClient.resetQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    }
  }, [queryClient, userId, me.data]);

  const signIn = useCallback(async () => {
    if (!supabase) return { ok: false };
    setSignInError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin },
    });
    return { ok: !error };
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut({ scope: 'local' });
    // Nothing from the previous user may stay in memory or on the device.
    shownUser.current = null;
    clearOffline();
    queryClient.clear();
    await clearDataCaches();
    setSession(null);
  }, [queryClient]);

  const state: AuthState = useMemo(() => {
    if (!supabase) return { status: 'not-configured' };
    if (session === undefined) return { status: 'loading' };
    if (session === null) return { status: 'signed-out', error: signInError };
    if (me.isPending) return { status: 'loading' };
    if (me.isError) return { status: 'role-error' };
    const email = session.user.email ?? '';
    if (!me.data.role) return { status: 'not-allowed', email };
    return {
      status: 'signed-in',
      user: { id: session.user.id, email, name: me.data.name ?? email, role: me.data.role },
    };
  }, [session, signInError, me.isPending, me.isError, me.data]);

  const api = useMemo(() => ({ state, signIn, signOut }), [state, signIn, signOut]);
  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** The signed-in user. Only call inside routes protected by RequireAuth. */
export function useCurrentUser(): CurrentUser {
  const { state } = useAuth();
  if (state.status !== 'signed-in') throw new Error('No signed-in user');
  return state.user;
}
