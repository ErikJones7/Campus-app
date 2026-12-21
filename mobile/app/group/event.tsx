import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import { EVENT_KIND } from '@/components/Schedule';
import { Text } from '@/components/Text';
import { Button, Chip, Confirm, ErrorText, Field, Icon, icons, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { uploadImage, useSignedUrls } from '@/lib/images';
import { pickAndCrop } from '@/lib/media';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { CampusEvent, EventKind } from '@/lib/types';
import { parseWhen, toDateText, toTimeText } from '@/lib/when';

const KINDS = Object.entries(EVENT_KIND).map(([key, label]) => ({ key: key as EventKind, label }));

// Page leaders (and ambassadors, for campus-wide events) add and edit events.
// With no page given, it's a campus event like a dance.
export default function EditEvent() {
  const { group, id } = useLocalSearchParams<{ group?: string; id?: string }>();
  const { profile } = useSession();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<EventKind>(group ? 'event' : 'social');
  const [date, setDate] = useState(toDateText(new Date(Date.now() + 864e5)));
  const [time, setTime] = useState('7:00 PM');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [capacity, setCapacity] = useState('');
  const [ticketed, setTicketed] = useState(false);
  const [cover, setCover] = useState<{ path?: string | null; uri?: string }>({});
  const [canceled, setCanceled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coverUrl] = useSignedUrls('post-images', cover.path ? [cover.path] : []);

  useEffect(() => {
    if (!id) return;
    supabase.from('events').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      const e = data as (CampusEvent & { notes: string | null }) | null;
      if (!e) return;
      const d = new Date(e.starts_at);
      setTitle(e.title);
      setKind(e.kind);
      setDate(toDateText(d));
      setTime(toTimeText(d));
      setEndTime(e.ends_at ? toTimeText(new Date(e.ends_at)) : '');
      setLocation(e.location ?? '');
      setDescription(e.description ?? e.notes ?? '');
      setCapacity(e.capacity ? String(e.capacity) : '');
      setTicketed(e.ticketed);
      setCover({ path: e.cover_path });
      setCanceled(e.canceled);
    });
  }, [id]);

  async function pickCover() {
    const c = await pickAndCrop('banner');
    if (c) setCover({ uri: c.uri });
  }

  async function save() {
    setError(null);
    if (!title.trim()) return setError('Give the event a name.');
    const when = parseWhen(date, time);
    if (!when) return setError('Check the date (2026-12-24) and time (7:30 PM).');
    let ends: Date | null = null;
    if (endTime.trim()) {
      ends = parseWhen(date, endTime);
      if (!ends) return setError('Check the end time (10:00 PM).');
      if (ends <= when) ends = new Date(ends.getTime() + 864e5); // ends after midnight
    }
    const cap = capacity.trim() ? parseInt(capacity, 10) : null;
    if (capacity.trim() && (!cap || cap < 1 || cap > 100000)) return setError('Capacity should be a number, like 150.');
    setBusy(true);
    try {
      const cover_path = cover.uri ? await uploadImage('post-images', profile!.school_id, profile!.id, cover.uri, 'image/jpeg') : cover.path ?? null;
      const row = {
        title: title.trim(), kind, starts_at: when.toISOString(), ends_at: ends?.toISOString() ?? null,
        location: location.trim() || null, description: description.trim() || null, notes: null,
        capacity: cap, ticketed, cover_path, canceled,
      };
      const { error: e } = id
        ? await supabase.from('events').update(row).eq('id', id)
        : await supabase.from('events').insert({ ...row, group_id: group ?? null });
      if (e) throw e;
      router.back();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setConfirmDelete(false);
    const { error: e } = await supabase.from('events').delete().eq('id', id!);
    if (e) return setError(friendlyError(e));
    router.dismissAll();
  }

  const d0 = new Date();
  const coverShown = cover.uri ?? coverUrl;
  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ padding: space(5), paddingBottom: space(12) }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: id ? 'Edit event' : group ? 'Add event' : 'New campus event' }} />
      <Pressable
        onPress={pickCover}
        accessibilityRole="button"
        accessibilityLabel={coverShown ? 'Change cover photo' : 'Add a cover photo'}
        style={{ aspectRatio: 3, borderRadius: radius + 4, overflow: 'hidden', backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginBottom: space(4), borderWidth: coverShown ? 0 : 1.5, borderStyle: 'dashed', borderColor: colors.border }}
      >
        {coverShown ? (
          <Image source={{ uri: coverShown }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" accessibilityIgnoresInvertColors />
        ) : (
          <View style={{ alignItems: 'center', gap: space(1) }}>
            <Icon name={icons.photo} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: '600' }}>Add a cover photo</Text>
          </View>
        )}
      </Pressable>
      <Field label="Name" value={title} onChangeText={setTitle} placeholder={group ? 'Movie night' : 'Winter formal'} maxLength={80} autoFocus={!id} />
      <Text style={styles.label}>Type</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(3) }}>
        {KINDS.map((k) => <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />)}
      </View>
      <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(2) }}>
        <Chip label="Today" onPress={() => setDate(toDateText(d0))} selected={date === toDateText(d0)} />
        <Chip label="Tomorrow" onPress={() => setDate(toDateText(new Date(d0.getTime() + 864e5)))} selected={date === toDateText(new Date(d0.getTime() + 864e5))} />
      </View>
      <Field label="Date" value={date} onChangeText={setDate} placeholder="2026-12-24" autoCapitalize="none" />
      <View style={{ flexDirection: 'row', gap: space(3) }}>
        <View style={{ flex: 1 }}><Field label="Starts" value={time} onChangeText={setTime} placeholder="7:00 PM" autoCapitalize="characters" /></View>
        <View style={{ flex: 1 }}><Field label="Ends (optional)" value={endTime} onChangeText={setEndTime} placeholder="10:00 PM" autoCapitalize="characters" /></View>
      </View>
      <Field label="Location" value={location} onChangeText={setLocation} placeholder="Optional" maxLength={120} />
      <Field label="Details" value={description} onChangeText={setDescription} placeholder="What to expect, what to bring…" maxLength={2000} multiline />
      <Field label="Capacity (optional)" value={capacity} onChangeText={setCapacity} keyboardType="number-pad" placeholder="No limit" hint="Once this many people are going, RSVPs close." />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(4) }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>Free tickets</Text>
          <Text style={{ fontSize: 14, color: colors.muted }}>Everyone going gets a QR ticket. Scan them at the door with this app.</Text>
        </View>
        <Switch value={ticketed} onValueChange={setTicketed} accessibilityLabel="Free tickets" trackColor={{ true: colors.primary }} />
      </View>
      {id ? (
        <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(4) }}>
          <Chip label="On" selected={!canceled} onPress={() => setCanceled(false)} />
          <Chip label="Canceled" selected={canceled} onPress={() => setCanceled(true)} />
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} />
      {id ? <Button title="Delete event" kind="ghost" onPress={() => setConfirmDelete(true)} style={{ marginTop: space(3) }} /> : null}
      <Confirm visible={confirmDelete} title="Delete this event?" body="RSVPs and tickets are removed too." confirmLabel="Delete" destructive onCancel={() => setConfirmDelete(false)} onConfirm={remove} />
    </ScrollView>
  );
}
