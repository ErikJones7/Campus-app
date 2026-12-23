import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { unregisterPush } from './push';
import { setMySchool } from './school';
import { clearSavedTickets } from './tickets';
import { supabase } from './supabase';
import { PROFILE_COLUMNS, type Profile, type School } from './types';

type SessionState = {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  school: School | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
  /** True when the account couldn't be loaded and nothing is saved on this phone to show instead. */
  offline: boolean;
  retry: () => Promise<void>;
  /** Two-step sign-in: true when this account has an authenticator set up but this session hasn't entered a code yet. */
  needsCode: boolean;
  /** True when this session has passed two-step sign-in. */
  mfaVerified: boolean;
  refreshMfa: () => Promise<void>;
};

// The last profile that loaded, kept on this phone so the app still opens without signal.
const SAVED_PROFILE = 'campus.profile';
const START_TIMEOUT = 10_000;

function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  return Promise.race([Promise.resolve(p), new Promise<T>((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);
}

const Ctx = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [school, setSchool] = useState<School | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const [mfaVerified, setMfaVerified] = useState(false);
  const [offline, setOffline] = useState(false);
  // The account on screen came from this phone's saved copy, so keep trying for the live one.
  const [stale, setStale] = useState(false);
  const busy = useRef(false);

  const refreshMfa = useCallback(async () => {
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    setNeedsCode(data?.currentLevel === 'aal1' && data?.nextLevel === 'aal2');
    setMfaVerified(data?.currentLevel === 'aal2');
  }, []);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) {
      setProfile(null);
      setSchool(null);
      setOffline(false);
      setStale(false);
      return;
    }
    const [{ data: p, error }, { data: st, error: stError }] = await Promise.all([
      supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', s.user.id).maybeSingle(),
      supabase.rpc('my_account_status'),
    ]);
    if (error || stError) {
      const saved = await AsyncStorage.getItem(SAVED_PROFILE).then((v) => (v ? JSON.parse(v) : null)).catch(() => null);
      if (saved?.profile?.id === s.user.id) {
        setMySchool(saved.profile.school_id);
        setProfile((cur) => cur ?? saved.profile);
        setSchool((cur) => cur ?? saved.school);
        setStale(true);
        setOffline(false);
      } else setOffline(true);
      return;
    }
    const priv = (Array.isArray(st) ? st[0] : st) ?? {};
    const next = p ? ({ ...(p as object), ...priv } as Profile) : null;
    setMySchool(next?.school_id ?? null);
    setProfile(next);
    setOffline(false);
    setStale(false);
    if (p) {
      const { data: sc } = await supabase
        .from('schools')
        .select('id,name,short_name,is_review_school,anonymous_suggestions')
        .eq('id', p.school_id)
        .maybeSingle();
      setSchool((sc as School) ?? null);
      AsyncStorage.setItem(SAVED_PROFILE, JSON.stringify({ profile: next, school: sc ?? null })).catch(() => {});
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await withTimeout(supabase.auth.getSession(), START_TIMEOUT);
        if (!active) return;
        setSession(data.session);
        if (data.session) await withTimeout(refreshMfa(), START_TIMEOUT).catch(() => {});
        await withTimeout(loadProfile(data.session), START_TIMEOUT);
      } catch {
        if (active) setOffline(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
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

  const retry = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { data } = await withTimeout(supabase.auth.getSession(), START_TIMEOUT);
      if (data.session) await withTimeout(refreshMfa(), START_TIMEOUT).catch(() => {});
      await withTimeout(loadProfile(data.session), START_TIMEOUT);
      setSession(data.session);
      if (!data.session) setOffline(false);
    } catch {
      // Still no connection. The timer below tries again.
    } finally {
      busy.current = false;
    }
  }, [loadProfile, refreshMfa]);

  // Recover without a tap once the connection is back, and notice a ban or mute when the app is reopened.
  useEffect(() => {
    const timer = offline || stale ? setInterval(retry, 6000) : null;
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') retry(); });
    return () => {
      if (timer) clearInterval(timer);
      sub.remove();
    };
  }, [offline, stale, retry]);

  const signOut = useCallback(async () => {
    await unregisterPush().catch(() => {});
    await AsyncStorage.removeItem(SAVED_PROFILE).catch(() => {});
    await clearSavedTickets();
    await supabase.auth.signOut();
    setProfile(null);
    setSchool(null);
  }, []);

  return (
    <Ctx.Provider value={{ loading, session, profile, school, refreshProfile, signOut, needsCode, mfaVerified, refreshMfa, offline, retry }}>{children}</Ctx.Provider>
  );
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession must be used inside SessionProvider');
  return v;
}

export const isModerator = (p: Profile | null) => p?.role === 'ambassador' || p?.role === 'owner';
