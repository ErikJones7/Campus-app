import { Image } from 'expo-image';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { GroupAvatar } from '@/components/Pages';
import { QrCode } from '@/components/QrCode';
import { EVENT_KIND } from '@/components/Schedule';
import { Text } from '@/components/Text';
import { ActionSheet, Button, Empty, ErrorText, Icon, icons, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { EVENT_SELECT, formatTime, weekdayLabel } from '@/lib/groups';
import { useSignedUrls } from '@/lib/images';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { CampusEvent, Profile, Rsvp, Ticket } from '@/lib/types';

type Person = Pick<Profile, 'id' | 'display_name' | 'avatar_path' | 'handle'>;

// One event: details, RSVP (Going or Interested), who's going, calendar, and your free ticket.
// Organizers also get Edit, Scan tickets and check-in counts.
export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const [e, setE] = useState<CampusEvent | null | undefined>(undefined);
  const [rsvp, setRsvp] = useState<Rsvp>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [going, setGoing] = useState<Person[]>([]);
  const [stats, setStats] = useState<{ tickets: number; checked_in: number } | null>(null);
  const [organizer, setOrganizer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cover] = useSignedUrls('post-images', e?.cover_path ? [e.cover_path] : []);

  const load = useCallback(async () => {
    const me = profile!.id;
    const [{ data: ev, error: err }, { data: mine }, { data: t }, { data: g }, statsRes] = await Promise.all([
      supabase.from('events').select(EVENT_SELECT).eq('id', id).maybeSingle(),
      supabase.from('event_rsvps').select('status').eq('event_id', id).eq('user_id', me).maybeSingle(),
      supabase.from('tickets').select('id, event_id, code, status, checked_in_at').eq('event_id', id).eq('user_id', me).maybeSingle(),
      supabase.from('event_rsvps').select('user:profiles(id, display_name, avatar_path, handle)').eq('event_id', id).eq('status', 'going').order('created_at').limit(50),
      // Only organizers may read check-in numbers, so this also tells us who can manage the event.
      supabase.rpc('event_checkin_stats', { p_event: id }),
    ]);
    if (err) setError(friendlyError(err));
    setE((ev as unknown as CampusEvent) ?? null);
    setRsvp(((mine as { status: Rsvp } | null)?.status ?? null) as Rsvp);
    setTicket((t as Ticket | null) ?? null);
    setGoing(((g ?? []) as unknown as { user: Person | null }[]).map((r) => r.user).filter(Boolean) as Person[]);
    setOrganizer(!statsRes.error);
    setStats(statsRes.error ? null : (statsRes.data as { tickets: number; checked_in: number }));
  }, [id, profile]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  if (e === undefined) return <View style={[styles.screen, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={colors.primary} /></View>;
  if (!e) return <View style={styles.screen}><Empty title="This event isn't available" body="It may have been deleted." /></View>;

  const start = new Date(e.starts_at);
  const end = e.ends_at ? new Date(e.ends_at) : new Date(start.getTime() + 3 * 3600 * 1000);
  const over = end < new Date();
  const full = e.capacity != null && e.going_count >= e.capacity && rsvp !== 'going';
  const closed = e.canceled || over;

  async function answer(next: Rsvp) {
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.rpc('rsvp_event', { p_event: id, p_status: next });
    setBusy(false);
    if (err) return setError(friendlyError(err));
    load();
  }

  async function addToCalendar() {
    try {
      const Cal = await import('expo-calendar/legacy');
      await Cal.createEventInCalendarAsync({
        title: e!.title,
        startDate: start,
        endDate: end,
        location: e!.location ?? undefined,
        notes: e!.description ?? undefined,
      });
    } catch (err) {
      setError(friendlyError(err));
    }
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: '',
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="More options" onPress={() => setMenu(true)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={icons.more} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: space(28) }}>
        {cover ? <Image source={{ uri: cover }} style={{ width: '100%', aspectRatio: 3, backgroundColor: colors.surface }} contentFit="cover" accessibilityIgnoresInvertColors /> : null}
        <View style={{ padding: space(4), gap: space(2) }}>
          {e.canceled ? (
            <View style={{ alignSelf: 'flex-start', backgroundColor: colors.danger, borderRadius: 999, paddingHorizontal: space(3), paddingVertical: 4 }}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>Canceled</Text>
            </View>
          ) : null}
          <Text style={{ fontSize: 14, fontWeight: '600', color: colors.accentInk }}>{EVENT_KIND[e.kind]}{e.ticketed ? ' · Free tickets' : ''}</Text>
          <Text style={{ fontSize: 26, fontWeight: '700', color: colors.text }}>{e.title}</Text>

          <InfoRow icon={icons.calendar} title={start.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })} sub={`${formatTime(e.starts_at)}${e.ends_at ? ` to ${formatTime(e.ends_at)}` : ''}`} />
          {e.location ? <InfoRow icon={icons.location} title={e.location} /> : null}
          {e.group ? (
            <Pressable onPress={() => router.push({ pathname: '/group/[id]', params: { id: e.group!.id } })} accessibilityRole="button" accessibilityLabel={`Hosted by ${e.group.name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(2) }}>
              <GroupAvatar group={e.group} size={36} round />
              <Text style={{ flex: 1, fontSize: 15, color: colors.text }}>Hosted by <Text style={{ fontWeight: '600' }}>{e.group.name}</Text></Text>
              <Icon name={icons.chevron} size={18} color={colors.muted} />
            </Pressable>
          ) : (
            <InfoRow icon={icons.megaphone} title="Campus event" />
          )}

          {e.description ? <Text style={{ fontSize: 16, lineHeight: 23, color: colors.text, marginTop: space(2) }}>{e.description}</Text> : null}

          {ticket && ticket.status !== 'canceled' && rsvp === 'going' ? (
            <View style={{ alignItems: 'center', gap: space(2), marginTop: space(4), padding: space(5), borderRadius: radius + 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>Your ticket</Text>
              {ticket.status === 'used' ? (
                <Text style={{ color: colors.success, fontWeight: '600' }}>Checked in{ticket.checked_in_at ? ` at ${formatTime(ticket.checked_in_at)}` : ''}</Text>
              ) : (
                <Text style={{ color: colors.muted, fontSize: 14, textAlign: 'center' }}>Show this at the door. Turn your screen brightness up.</Text>
              )}
              <View style={{ padding: space(2), backgroundColor: '#fff', borderRadius: radius, opacity: ticket.status === 'used' ? 0.35 : 1 }}>
                <QrCode value={ticket.code} size={220} label={`Ticket QR code for ${e.title}`} />
              </View>
              <Text selectable style={{ fontSize: 13, color: colors.muted, letterSpacing: 1 }}>{ticket.code.match(/.{1,4}/g)?.join(' ')}</Text>
            </View>
          ) : null}

          {organizer ? (
            <View style={{ marginTop: space(4), padding: space(4), borderRadius: radius + 4, backgroundColor: colors.primarySoft, gap: space(3) }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: colors.primary }}>You're an organizer</Text>
              <Text style={{ color: colors.text, fontSize: 15 }}>
                {e.going_count} going{e.capacity ? ` of ${e.capacity}` : ''} · {e.interested_count} interested
                {e.ticketed && stats ? ` · ${stats.checked_in} of ${stats.tickets} checked in` : ''}
              </Text>
              <View style={{ flexDirection: 'row', gap: space(2) }}>
                <Button title="Edit" kind="secondary" onPress={() => router.push({ pathname: '/group/event', params: { id: e.id, group: e.group_id ?? undefined } })} style={{ flex: 1 }} />
                {e.ticketed ? <Button title="Scan tickets" onPress={() => router.push({ pathname: '/event/scan', params: { id: e.id } })} style={{ flex: 1 }} /> : null}
              </View>
            </View>
          ) : null}

          <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '700', color: colors.text, marginTop: space(5) }}>
            {e.going_count} going{e.interested_count ? ` · ${e.interested_count} interested` : ''}
          </Text>
          {going.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3), marginTop: space(2) }}>
              {going.map((p) => (
                <Pressable key={p.id} onPress={() => router.push({ pathname: '/user/[id]', params: { id: p.id } })} accessibilityRole="button" accessibilityLabel={p.display_name} style={{ alignItems: 'center', width: 64 }}>
                  <Avatar path={p.avatar_path} name={p.display_name} size={48} />
                  <Text numberOfLines={1} style={{ fontSize: 12, color: colors.text, marginTop: 4 }}>{p.display_name.split(' ')[0]}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={{ color: colors.muted, fontSize: 15 }}>No one yet. Be the first.</Text>
          )}
          <ErrorText>{error}</ErrorText>
        </View>
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space(4), paddingBottom: space(8), borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg, gap: space(2) }}>
        {closed ? (
          <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 15 }}>{e.canceled ? 'This event was canceled.' : 'This event has ended.'}</Text>
        ) : (
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Button
              title={rsvp === 'going' ? 'Going ✓' : full ? 'Full' : e.ticketed ? 'Get free ticket' : 'Going'}
              kind={rsvp === 'going' ? 'secondary' : 'primary'}
              disabled={busy || full}
              onPress={() => answer(rsvp === 'going' ? null : 'going')}
              style={{ flex: 2 }}
            />
            <Button
              title={rsvp === 'interested' ? 'Interested ✓' : 'Interested'}
              kind="secondary"
              disabled={busy}
              onPress={() => answer(rsvp === 'interested' ? null : 'interested')}
              style={{ flex: 1.4 }}
            />
            {Platform.OS !== 'web' ? (
              <Pressable onPress={addToCalendar} accessibilityRole="button" accessibilityLabel="Add to calendar" style={{ width: 48, height: 48, borderRadius: radius, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icons.calendar} color={colors.primary} />
              </Pressable>
            ) : null}
          </View>
        )}
      </View>

      <ActionSheet
        visible={menu}
        onClose={() => setMenu(false)}
        actions={[
          ...(Platform.OS !== 'web' ? [{ label: 'Add to calendar', onPress: addToCalendar }] : []),
          { label: 'Report event', destructive: true, onPress: () => router.push({ pathname: '/report', params: { type: 'event', id: e.id } }) },
        ]}
      />
    </View>
  );
}

function InfoRow({ icon, title, sub }: { icon: (typeof icons)[keyof typeof icons]; title: string; sub?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(1) }}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={18} color={colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.text }}>{title}</Text>
        {sub ? <Text style={{ fontSize: 14, color: colors.muted }}>{sub}</Text> : null}
      </View>
    </View>
  );
}
