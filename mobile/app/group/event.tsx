import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { DateField, TimeField } from '@/components/DateTimeFields';
import { EVENT_KIND } from '@/components/Schedule';
import { Text } from '@/components/Text';
import { Button, Chip, Confirm, Empty, ErrorText, Field, Icon, icons, LoadFailed, styles, Toggle, useDiscardGuard } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { uploadImage, useSignedUrls } from '@/lib/images';
import { pickAndCrop } from '@/lib/media';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { CampusEvent, EventKind } from '@/lib/types';
import { addDays, atTime, defaultStart, sameDay } from '@/lib/when';
import { goBack } from '@/lib/nav';

const KINDS = Object.entries(EVENT_KIND).map(([key, label]) => ({ key: key as EventKind, label }));

// Page leaders (and ambassadors, for campus-wide events) add and edit events.
// With no page given, it's a campus event like a dance.
export default function EditEvent() {
  const { group, id, preset } = useLocalSearchParams<{ group?: string; id?: string; preset?: 'practice' }>();
  const { profile } = useSession();
  const [title, setTitle] = useState(preset === 'practice' ? 'Practice' : '');
  const [kind, setKind] = useState<EventKind>(preset === 'practice' ? 'meeting' : group ? 'event' : 'social');
  const [starts, setStarts] = useState(defaultStart);
  const [ends, setEnds] = useState<Date | null>(null);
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
  // An existing event must load before the form appears; saving blank defaults would overwrite it.
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'missing' | 'denied'>('loading');
  const wasCanceled = useRef(false);

  const load = useCallback(async () => {
    setState('loading');
    // Page events need someone running the page; campus events need a moderator.
    const allowed = async (page: string | null | undefined) => {
      if (!page) return isModerator(profile);
      const { data: can, error: e } = await supabase.rpc('can_manage_group_event', { p_group: page });
      if (e) throw e;
      return !!can;
    };
    if (!id) {
      try {
        return setState((await allowed(group)) ? 'ready' : 'denied');
      } catch {
        return setState('failed');
      }
    }
    const { data, error: e0 } = await supabase.from('events').select('*').eq('id', id).maybeSingle();
    if (e0) return setState('failed');
    const e = data as CampusEvent | null;
    if (!e) return setState('missing');
    try {
      if (!(await allowed(e.group_id))) return setState('denied');
    } catch {
      return setState('failed');
    }
    setTitle(e.title);
    setKind(e.kind);
    setStarts(new Date(e.starts_at));
    setEnds(e.ends_at ? new Date(e.ends_at) : null);
    setLocation(e.location ?? '');
    setDescription(e.description ?? e.notes ?? '');
    setCapacity(e.capacity ? String(e.capacity) : '');
    setTicketed(e.ticketed);
    setCover({ path: e.cover_path });
    setCanceled(e.canceled);
    wasCanceled.current = e.canceled;
    setState('ready');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, group, profile?.role]);
  useEffect(() => { load(); }, [load]);

  // What the form held when it opened, to know if there's anything to lose.
  const now = JSON.stringify([title, kind, starts.getTime(), ends?.getTime() ?? null, location, description, capacity, ticketed, cover.uri ?? cover.path ?? null, canceled]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (state === 'ready' && opened.current === null) opened.current = now;
  }, [state, now]);
  const dirty = state === 'ready' && opened.current !== null && opened.current !== now;
  const guard = useDiscardGuard(dirty);

  // A message about a field goes away once something changes.
  useEffect(() => setError(null), [now]);

  async function pickCover() {
    try {
      const c = await pickAndCrop('banner');
      if (c) setCover({ uri: c.uri });
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  async function save() {
    setError(null);
    if (!title.trim()) return setError('Give the event a name.');
    if (!id && starts < new Date()) return setError('That time has already passed. Pick a later date or time.');
    let until = ends ? atTime(starts, ends.getHours(), ends.getMinutes()) : null;
    if (until && until <= starts) until = addDays(until, 1); // ends after midnight
    const cap = capacity.trim() ? parseInt(capacity, 10) : null;
    if (capacity.trim() && (!cap || cap < 1 || cap > 100000)) return setError('Capacity should be a number, like 150.');
    setBusy(true);
    try {
      const cover_path = cover.uri ? await uploadImage('post-images', profile!.school_id, profile!.id, cover.uri, 'image/jpeg') : cover.path ?? null;
      const row = {
        title: title.trim(), kind, starts_at: starts.toISOString(), ends_at: until?.toISOString() ?? null,
        location: location.trim() || null, description: description.trim() || null, notes: null,
        capacity: cap, ticketed, cover_path,
      };
      const { data: saved, error: e } = id
        ? await supabase.from('events').update({ ...row, canceled }).eq('id', id).select('id')
        : await supabase.from('events').insert({ ...row, group_id: group ?? null }).select('id');
      if (e) throw e;
      if (!saved?.length) throw new Error('not_allowed');
      guard.leave(goBack);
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
    guard.leave(() => router.dismissAll());
  }

  const today = new Date();
  const tomorrow = addDays(today, 1);
  const setDay = (d: Date) => setStarts(atTime(d, starts.getHours(), starts.getMinutes()));
  const coverShown = cover.uri ?? coverUrl;
  if (state !== 'ready')
    return (
      <View style={styles.screen}>
        <Stack.Screen options={{ title: id ? 'Edit event' : 'Add event' }} />
        {state === 'loading' ? <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} /> : state === 'failed' ? <LoadFailed onRetry={load} /> : state === 'denied' ? <Empty title="You can't add or edit this event" body={group || id ? 'Only the people running a page can change its events.' : 'Ambassadors add campus-wide events. Page leaders can add events on their page.'} /> : <Empty title="This event isn't available" body="It may have been deleted." />}
      </View>
    );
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
        <Chip label="Today" onPress={() => setDay(today)} selected={sameDay(starts, today)} />
        <Chip label="Tomorrow" onPress={() => setDay(tomorrow)} selected={sameDay(starts, tomorrow)} />
      </View>
      <DateField value={starts} onChange={setStarts} />
      <View style={{ flexDirection: 'row', gap: space(3) }}>
        <View style={{ flex: 1 }}><TimeField label="Starts" value={starts} startAt={starts} onChange={(t) => t && setStarts(atTime(starts, t.getHours(), t.getMinutes()))} /></View>
        <View style={{ flex: 1 }}><TimeField label="Ends" optional value={ends} startAt={new Date(starts.getTime() + 2 * 3600 * 1000)} onChange={setEnds} /></View>
      </View>
      <Field label="Location" value={location} onChangeText={setLocation} placeholder="Optional" maxLength={120} />
      <Field label="Details" value={description} onChangeText={setDescription} placeholder="What to expect, what to bring…" maxLength={2000} multiline />
      <Field label="Capacity (optional)" value={capacity} onChangeText={setCapacity} keyboardType="number-pad" placeholder="No limit" hint="Once this many people are going, RSVPs close." />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), marginBottom: space(4) }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>Free tickets</Text>
          <Text style={{ fontSize: 14, color: colors.muted }}>Everyone going gets a QR ticket. Scan them at the door with this app.</Text>
        </View>
        <Toggle value={ticketed} onValueChange={setTicketed} label="Free tickets" />
      </View>
      {id ? (
        <View style={{ marginBottom: space(4) }}>
          <Text style={styles.label}>Event status</Text>
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Chip label="Going ahead" selected={!canceled} onPress={() => setCanceled(false)} />
            <Chip label="Canceled" selected={canceled} onPress={() => setCanceled(true)} />
          </View>
          {canceled && !wasCanceled.current ? <Text style={styles.hint}>Everyone going or interested gets a notification when you save.</Text> : null}
        </View>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Save" onPress={save} loading={busy} />
      {id ? <Button title="Delete event" kind="dangerGhost" onPress={() => setConfirmDelete(true)} style={{ marginTop: space(3) }} /> : null}
      <Confirm visible={confirmDelete} title="Delete this event?" body="RSVPs and tickets are removed too. To tell people it's off, mark it canceled instead." confirmLabel="Delete" destructive onCancel={() => setConfirmDelete(false)} onConfirm={remove} />
      {guard.dialog}
    </ScrollView>
  );
}
