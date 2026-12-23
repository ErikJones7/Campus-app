import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { DateField, TimeField } from '@/components/DateTimeFields';
import { Text, TextInput } from '@/components/Text';
import { Button, Chip, Confirm, Empty, ErrorText, Field, LoadFailed, styles, useDiscardGuard } from '@/components/ui';
import { colors, radius, space, tap } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Game, GameStatus } from '@/lib/types';
import { addDays, atTime, defaultStart, sameDay } from '@/lib/when';
import { goBack } from '@/lib/nav';

const STATUSES: { key: GameStatus; label: string }[] = [
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'live', label: 'Live' },
  { key: 'final', label: 'Final' },
  { key: 'postponed', label: 'Postponed' },
  { key: 'canceled', label: 'Canceled' },
];

type ScoreSave = 'idle' | 'saving' | 'saved' | 'failed';

export default function EditGame() {
  const { team, id } = useLocalSearchParams<{ team: string; id?: string }>();
  const [opponent, setOpponent] = useState('');
  const [starts, setStarts] = useState(defaultStart);
  const [location, setLocation] = useState('');
  const [homeAway, setHomeAway] = useState<Game['home_away']>('home');
  const [status, setStatus] = useState<GameStatus>('scheduled');
  const [ours, setOurs] = useState('');
  const [theirs, setTheirs] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An existing game must load before the form appears; saving blank defaults would overwrite it.
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'missing' | 'denied'>('loading');
  // True once the game is live on the server, so each +1 can be sent straight away.
  const [liveOnServer, setLiveOnServer] = useState(false);
  const [scoreSave, setScoreSave] = useState<ScoreSave>('idle');

  const load = useCallback(async () => {
    setState('loading');
    if (!id) {
      const { data: can, error: e } = await supabase.rpc('can_manage_group', { p_group: team });
      return setState(e ? 'failed' : can ? 'ready' : 'denied');
    }
    const { data, error: e } = await supabase.from('games').select('*').eq('id', id).maybeSingle();
    if (e) return setState('failed');
    const g = data as Game | null;
    if (!g) return setState('missing');
    const { data: can, error: e2 } = await supabase.rpc('can_manage_group', { p_group: g.team_id });
    if (e2) return setState('failed');
    if (!can) return setState('denied');
    setOpponent(g.opponent);
    setStarts(new Date(g.starts_at));
    setLocation(g.location ?? '');
    setHomeAway(g.home_away);
    setStatus(g.status);
    setLiveOnServer(g.status === 'live');
    setOurs(g.our_score == null ? '' : String(g.our_score));
    setTheirs(g.their_score == null ? '' : String(g.their_score));
    setState('ready');
  }, [id, team]);
  useEffect(() => { load(); }, [load]);

  // A message about a field goes away once something changes.
  useEffect(() => setError(null), [opponent, starts, status]);

  const scored = status === 'final' || status === 'live';
  // Scores tapped during a live game save on their own, so only the other fields can be lost.
  const now = JSON.stringify([opponent, starts.getTime(), location, homeAway, status, liveOnServer && status === 'live' && scoreSave !== 'failed' ? null : [ours, theirs]]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (state === 'ready' && opened.current === null) opened.current = now;
  }, [state, now]);
  const dirty = state === 'ready' && opened.current !== null && opened.current !== now;
  const guard = useDiscardGuard(dirty);

  // Quick taps are sent together, always ending on the newest score.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waiting = useRef<{ our_score: number; their_score: number } | null>(null);
  const flush = useCallback(async () => {
    const next = waiting.current;
    if (!next || !id) return;
    waiting.current = null;
    setScoreSave('saving');
    const { data, error: e } = await supabase.from('games').update(next).eq('id', id).select('id');
    if (e || !data?.length) {
      setScoreSave('failed');
      setError(e ? friendlyError(e) : "You don't have permission to do that.");
    } else {
      setError(null);
      setScoreSave('saved');
    }
  }, [id]);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    flush();
  }, [flush]);

  function changeScore(who: 'ours' | 'theirs', text: string) {
    if (who === 'ours') setOurs(text);
    else setTheirs(text);
    if (!liveOnServer || status !== 'live') return;
    const a = who === 'ours' ? text : ours;
    const b = who === 'theirs' ? text : theirs;
    if (text === '') return;
    waiting.current = { our_score: Number(a || 0), their_score: Number(b || 0) };
    setScoreSave('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  }

  async function save() {
    setError(null);
    if (!opponent.trim()) return setError('Enter the opponent.');
    if (status === 'final' && (ours === '' || theirs === '')) return setError('Enter both scores for a final result.');
    if (scored && starts.getTime() > Date.now() + 15 * 60 * 1000) return setError(`This game hasn't started yet, so it can't be ${status === 'final' ? 'final' : 'live'}. Check the date and time.`);
    if (timer.current) clearTimeout(timer.current);
    waiting.current = null;
    const row = {
      opponent: opponent.trim(),
      starts_at: starts.toISOString(),
      location: location.trim() || null,
      home_away: homeAway,
      status,
      our_score: scored ? Number(ours || 0) : null,
      their_score: scored ? Number(theirs || 0) : null,
    };
    setBusy(true);
    const { data, error: e } = id
      ? await supabase.from('games').update(row).eq('id', id).select('id')
      : await supabase.from('games').insert({ ...row, team_id: team }).select('id');
    setBusy(false);
    if (e) return setError(friendlyError(e));
    if (!data?.length) return setError("You don't have permission to do that.");
    guard.leave(goBack);
  }

  async function remove() {
    setConfirmDelete(false);
    const { error: e } = await supabase.from('games').delete().eq('id', id!);
    if (e) return setError(friendlyError(e));
    guard.leave(goBack);
  }

  const title = <Stack.Screen options={{ title: id ? 'Edit game' : 'Add game', presentation: 'modal' }} />;
  if (state !== 'ready')
    return (
      <View style={styles.screen}>
        {title}
        {state === 'loading' ? <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} /> : state === 'failed' ? <LoadFailed onRetry={load} /> : state === 'denied' ? <Empty title="You can't edit this team" body="Only the people running a team can add or change its games." /> : <Empty title="This game isn't available" body="It may have been deleted." />}
      </View>
    );

  const today = new Date();
  const tomorrow = addDays(today, 1);
  const setDay = (d: Date) => setStarts(atTime(d, starts.getHours(), starts.getMinutes()));
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }} keyboardShouldPersistTaps="handled">
      {title}
      {scored && liveOnServer ? <Scores ours={ours} theirs={theirs} onChange={changeScore} saving={status === 'live' ? scoreSave : 'idle'} /> : null}
      <Field label="Opponent" value={opponent} onChangeText={setOpponent} placeholder="Northfield College" maxLength={80} autoFocus={!id} />
      <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(2) }}>
        <Chip label="Today" onPress={() => setDay(today)} selected={sameDay(starts, today)} />
        <Chip label="Tomorrow" onPress={() => setDay(tomorrow)} selected={sameDay(starts, tomorrow)} />
      </View>
      <View style={{ flexDirection: 'row', gap: space(3) }}>
        <View style={{ flex: 1.4 }}>
          <DateField value={starts} onChange={setStarts} />
        </View>
        <View style={{ flex: 1 }}>
          <TimeField label="Time" value={starts} startAt={starts} onChange={(t) => t && setStarts(atTime(starts, t.getHours(), t.getMinutes()))} />
        </View>
      </View>
      <Text style={styles.label}>Where</Text>
      <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(3) }}>
        <Chip label="Home" selected={homeAway === 'home'} onPress={() => setHomeAway('home')} />
        <Chip label="Away" selected={homeAway === 'away'} onPress={() => setHomeAway('away')} />
        <Chip label="Neutral" selected={homeAway === 'neutral'} onPress={() => setHomeAway('neutral')} />
      </View>
      <Field label="Location" value={location} onChangeText={setLocation} placeholder="Optional" maxLength={120} />
      <Text style={styles.label}>Status</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(4) }}>
        {STATUSES.map((s) => (
          <Chip key={s.key} label={s.label} selected={status === s.key} onPress={() => setStatus(s.key)} />
        ))}
      </View>
      {scored && !liveOnServer ? <Scores ours={ours} theirs={theirs} onChange={changeScore} saving="idle" /> : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} />
      {id ? <Button title="Delete game" kind="dangerGhost" onPress={() => setConfirmDelete(true)} style={{ marginTop: space(3) }} /> : null}
      <Confirm visible={confirmDelete} title="Delete this game?" body="It disappears from the schedule and scores. This can't be undone." confirmLabel="Delete" destructive onCancel={() => setConfirmDelete(false)} onConfirm={remove} />
      {guard.dialog}
    </ScrollView>
  );
}

// Big +1 and -1 buttons for keeping score one-handed from the sideline.
function Scores({ ours, theirs, onChange, saving }: { ours: string; theirs: string; onChange: (who: 'ours' | 'theirs', v: string) => void; saving: ScoreSave }) {
  const note = { idle: null, saving: 'Saving the score…', saved: 'Score saved. Students see it now.', failed: "Score not saved. Tap + or − to try again." }[saving];
  return (
    <View style={{ marginBottom: space(5) }}>
      <View style={{ flexDirection: 'row', gap: space(3) }}>
        <Score label="Us" value={ours} onChange={(v) => onChange('ours', v)} />
        <Score label="Them" value={theirs} onChange={(v) => onChange('theirs', v)} />
      </View>
      {note ? <Text accessibilityLiveRegion="polite" style={{ color: saving === 'failed' ? colors.danger : colors.muted, fontSize: 14, textAlign: 'center', marginTop: space(2) }}>{note}</Text> : null}
    </View>
  );
}

function Score({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const n = Number(value || 0);
  const step = (by: number) => onChange(String(Math.min(999, Math.max(0, n + by))));
  const button = (text: string, a11y: string, by: number) => (
    <Pressable
      onPress={() => step(by)}
      disabled={by < 0 && n === 0}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      style={({ pressed }) => ({ flex: 1, minHeight: 52, borderRadius: radius, alignItems: 'center', justifyContent: 'center', backgroundColor: by > 0 ? colors.primary : colors.surface, opacity: by < 0 && n === 0 ? 0.4 : pressed ? 0.8 : 1 })}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: by > 0 ? colors.primaryText : colors.text }}>{text}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: space(2), borderWidth: 1, borderColor: colors.border, borderRadius: radius + 4, padding: space(3) }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: colors.muted }}>{label}</Text>
      <TextInput
        value={value}
        // Anything that isn't a plain whole number (like "-3" or "2.5") is ignored, not turned into another score.
        onChangeText={(t) => /^\d{0,3}$/.test(t) && onChange(t === '' ? '' : String(Number(t)))}
        keyboardType="number-pad"
        selectTextOnFocus
        maxLength={3}
        placeholder="0"
        placeholderTextColor={colors.muted}
        accessibilityLabel={`${label === 'Us' ? 'Our' : 'Their'} score`}
        style={{ width: '100%', minHeight: tap, textAlign: 'center', fontSize: 34, fontWeight: '700', color: colors.text, outlineWidth: 0 }}
      />
      <View style={{ flexDirection: 'row', gap: space(2), alignSelf: 'stretch' }}>
        {button('−', `${label}: take one off`, -1)}
        {button('+', `${label}: add one`, 1)}
      </View>
    </View>
  );
}
