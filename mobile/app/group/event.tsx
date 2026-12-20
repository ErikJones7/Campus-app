import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { Button, Chip, Confirm, ErrorText, Field, styles } from '@/components/ui';
import { space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { ClubEvent, ClubEventKind } from '@/lib/types';
import { parseWhen, toDateText, toTimeText } from '@/lib/when';

const KINDS: { key: ClubEventKind; label: string }[] = [
  { key: 'event', label: 'Event' },
  { key: 'meeting', label: 'Meeting' },
  { key: 'match', label: 'Match' },
];

// Club leaders add and edit their club's schedule.
export default function EditEvent() {
  const { group, id } = useLocalSearchParams<{ group: string; id?: string }>();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ClubEventKind>('event');
  const [date, setDate] = useState(toDateText(new Date(Date.now() + 864e5)));
  const [time, setTime] = useState('7:00 PM');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [canceled, setCanceled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    supabase.from('events').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      const e = data as ClubEvent | null;
      if (!e) return;
      const d = new Date(e.starts_at);
      setTitle(e.title);
      setKind(e.kind);
      setDate(toDateText(d));
      setTime(toTimeText(d));
      setLocation(e.location ?? '');
      setNotes(e.notes ?? '');
      setCanceled(e.canceled);
    });
  }, [id]);

  async function save() {
    setError(null);
    if (!title.trim()) return setError('Give the event a name.');
    const when = parseWhen(date, time);
    if (!when) return setError('Check the date (2026-12-24) and time (7:30 PM).');
    const row = { title: title.trim(), kind, starts_at: when.toISOString(), location: location.trim() || null, notes: notes.trim() || null, canceled };
    setBusy(true);
    const { error } = id ? await supabase.from('events').update(row).eq('id', id) : await supabase.from('events').insert({ ...row, group_id: group });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    router.back();
  }

  async function remove() {
    setConfirmDelete(false);
    const { error } = await supabase.from('events').delete().eq('id', id!);
    if (error) return setError(friendlyError(error));
    router.back();
  }

  const d0 = new Date();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5) }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: id ? 'Edit event' : 'Add event' }} />
      <Field label="Name" value={title} onChangeText={setTitle} placeholder="Movie night" maxLength={80} autoFocus={!id} />
      <Text style={styles.label}>Type</Text>
      <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(3) }}>
        {KINDS.map((k) => (
          <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
        ))}
      </View>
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
      <Field label="Location" value={location} onChangeText={setLocation} placeholder="Optional" maxLength={120} />
      <Field label="Details" value={notes} onChangeText={setNotes} placeholder="Optional" maxLength={300} multiline />
      {id ? (
        <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(4) }}>
          <Chip label="On" selected={!canceled} onPress={() => setCanceled(false)} />
          <Chip label="Canceled" selected={canceled} onPress={() => setCanceled(true)} />
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} />
      {id ? <Button title="Delete event" kind="ghost" onPress={() => setConfirmDelete(true)} style={{ marginTop: space(3) }} /> : null}
      <Confirm visible={confirmDelete} title="Delete this event?" confirmLabel="Delete" destructive onCancel={() => setConfirmDelete(false)} onConfirm={remove} />
    </ScrollView>
  );
}
