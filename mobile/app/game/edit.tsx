import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Chip, Confirm, ErrorText, Field, styles } from '@/components/ui';
import { space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Game, GameStatus } from '@/lib/types';

const pad = (n: number) => String(n).padStart(2, '0');
const toDateText = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toTimeText = (d: Date) => {
  const h = d.getHours();
  return `${((h + 11) % 12) + 1}:${pad(d.getMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
};

// "2026-12-24" + "7:30 PM" -> Date in the phone's time zone.
function parseWhen(date: string, time: string): Date | null {
  const dm = date.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  const tm = time.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?$/i);
  if (!dm || !tm) return null;
  let h = Number(tm[1]);
  const m = Number(tm[2] ?? 0);
  const ap = tm[3]?.toLowerCase();
  if (ap?.startsWith('p') && h < 12) h += 12;
  if (ap?.startsWith('a') && h === 12) h = 0;
  if (h > 23 || m > 59) return null;
  const d = new Date(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3]), h, m);
  return isNaN(d.getTime()) ? null : d;
}

const STATUSES: { key: GameStatus; label: string }[] = [
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'live', label: 'Live' },
  { key: 'final', label: 'Final' },
  { key: 'postponed', label: 'Postponed' },
  { key: 'canceled', label: 'Canceled' },
];

export default function EditGame() {
  const { team, id } = useLocalSearchParams<{ team: string; id?: string }>();
  const [opponent, setOpponent] = useState('');
  const [date, setDate] = useState(toDateText(new Date(Date.now() + 864e5)));
  const [time, setTime] = useState('7:00 PM');
  const [location, setLocation] = useState('');
  const [homeAway, setHomeAway] = useState<Game['home_away']>('home');
  const [status, setStatus] = useState<GameStatus>('scheduled');
  const [ours, setOurs] = useState('');
  const [theirs, setTheirs] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    supabase.from('games').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      const g = data as Game | null;
      if (!g) return;
      const d = new Date(g.starts_at);
      setOpponent(g.opponent);
      setDate(toDateText(d));
      setTime(toTimeText(d));
      setLocation(g.location ?? '');
      setHomeAway(g.home_away);
      setStatus(g.status);
      setOurs(g.our_score == null ? '' : String(g.our_score));
      setTheirs(g.their_score == null ? '' : String(g.their_score));
    });
  }, [id]);

  async function save() {
    setError(null);
    if (!opponent.trim()) return setError('Enter the opponent.');
    const when = parseWhen(date, time);
    if (!when) return setError('Check the date (2026-12-24) and time (7:30 PM).');
    const scored = status === 'final' || status === 'live';
    if (status === 'final' && (ours === '' || theirs === '')) return setError('Enter both scores for a final result.');
    const row = {
      opponent: opponent.trim(),
      starts_at: when.toISOString(),
      location: location.trim() || null,
      home_away: homeAway,
      status,
      our_score: scored && ours !== '' ? Number(ours) : null,
      their_score: scored && theirs !== '' ? Number(theirs) : null,
    };
    setBusy(true);
    const { error } = id ? await supabase.from('games').update(row).eq('id', id) : await supabase.from('games').insert({ ...row, team_id: team });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    router.back();
  }

  async function remove() {
    setConfirmDelete(false);
    const { error } = await supabase.from('games').delete().eq('id', id!);
    if (error) return setError(friendlyError(error));
    router.back();
  }

  const d0 = new Date();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: id ? 'Edit game' : 'Add game', presentation: 'modal' }} />
      <Field label="Opponent" value={opponent} onChangeText={setOpponent} placeholder="Northfield College" maxLength={80} autoFocus={!id} />
      <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(2) }}>
        <Chip label="Today" onPress={() => setDate(toDateText(d0))} selected={date === toDateText(d0)} />
        <Chip label="Tomorrow" onPress={() => setDate(toDateText(new Date(d0.getTime() + 864e5)))} selected={date === toDateText(new Date(d0.getTime() + 864e5))} />
      </View>
      <View style={{ flexDirection: 'row', gap: space(3) }}>
        <View style={{ flex: 1 }}>
          <Field label="Date" value={date} onChangeText={setDate} placeholder="2026-12-24" autoCapitalize="none" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Time" value={time} onChangeText={setTime} placeholder="7:00 PM" autoCapitalize="characters" />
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
      {status === 'final' || status === 'live' ? (
        <View style={{ flexDirection: 'row', gap: space(3) }}>
          <View style={{ flex: 1 }}>
            <Field label="Our score" placeholder="Us" value={ours} onChangeText={(t) => setOurs(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Their score" placeholder="Them" value={theirs} onChangeText={(t) => setTheirs(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} />
          </View>
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} />
      {id ? <Button title="Delete game" kind="ghost" onPress={() => setConfirmDelete(true)} style={{ marginTop: space(3) }} /> : null}
      <Confirm visible={confirmDelete} title="Delete this game?" confirmLabel="Delete" destructive onCancel={() => setConfirmDelete(false)} onConfirm={remove} />
    </ScrollView>
  );
}
