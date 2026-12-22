import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { unregisterPush } from './push';
import { supabase } from './supabase';
import { PROFILE_COLUMNS, type Profile, type School } from './types';

type SessionState = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  school: School | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Two-step sign-in: true when this account has an authenticator set up but this session hasn't entered a code yet. */
  needsCode: boolean;
  /** True when this session has passed two-step sign-in. */
  mfaVerified: boolean;
  refreshMfa: () => Promise<void>;
};

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [mfaVerified, setMfaVerified] = useState(false);

  const refreshMfa = useCallback(async () => {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setNeedsCode(data?.currentLevel === 'aal1' && data?.nextLevel === 'aal2');
    setMfaVerified(data?.currentLevel === 'aal2');
  }, []);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setSchool(null);
      return;
    }
    const [{ data: p }, { data: st }] = await Promise.all([
      supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', s.user.id).maybeSingle(),
      supabase.rpc('my_account_status'),
    ]);
    const priv = (Array.isArray(st) ? st[0] : st) ?? {};
    setProfile(p ? ({ ...(p as object), ...priv } as Profile) : null);
    if (p) {
      const { data: sc } = await supabase
        .from('schools')
        .select('id,name,short_name,is_review_school,anonymous_suggestions')
        .eq('id', p.school_id)
        .maybeSingle();
      setSchool((sc as School) ?? null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) await refreshMfa().catch(() => {});
      await loadProfile(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      // Deferred so the queries don't run inside the auth callback. Two-step status and the profile
      // load first, then the session switches, so the app moves straight from sign-in to the right
      // screen (code screen, onboarding or Home) without showing the app for a moment.
      setTimeout(async () => {
        if (s) await refreshMfa().catch(() => {});
        else { setNeedsCode(false); setMfaVerified(false); }
        await loadProfile(s).catch(() => {});
        setSession(s);
      }, 0);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [loadProfile, refreshMfa]);

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await loadProfile(data.session);
  }, [loadProfile]);

  const signOut = useCallback(async () => {
    await unregisterPush().catch(() => {});
    await supabase.auth.signOut();
    setProfile(null);
    setSchool(null);
  }, []);

  return (
    <Ctx.Provider value={{ loading, session, profile, school, refreshProfile, signOut, needsCode, mfaVerified, refreshMfa }}>{children}</Ctx.Provider>
  );
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}

export const isModerator = (p: Profile | null) => p?.role === 'ambassador' || p?.role === 'owner';
