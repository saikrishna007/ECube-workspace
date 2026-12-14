import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { clearSignInErrorFromUrl, parseSignInError, type SignInError } from '../lib/authErrors';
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

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) setSignInError(null);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id;
  const me = useQuery({
    queryKey: ['me', userId],
    queryFn: () => fetchMe(userId as string),
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    retry: 1,
  });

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
    // Nothing from the previous user may stay in memory.
    queryClient.clear();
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
