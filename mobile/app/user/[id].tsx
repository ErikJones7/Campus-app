import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { ProfileView } from '@/components/ProfileHeader';
import { ActionSheet, Button, Confirm, Empty, Icon, icons, LoadFailed, styles, type SheetAction } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { isModerator, useSession } from '@/lib/session';
import { openDirectChat } from '@/lib/chat';
import { supabase } from '@/lib/supabase';
import { PROFILE_COLUMNS, type FriendStatus, type Profile } from '@/lib/types';
import { goBack } from '@/lib/nav';

export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile: me, school } = useSession();
  const [p, setP] = useState<Profile | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [status, setStatus] = useState<FriendStatus | null>(null);
  const [confirmUnfriend, setConfirmUnfriend] = useState(false);
  const [muteDays, setMuteDays] = useState<number | null>(null);
  const [key, setKey] = useState(0);

  async function load() {
    const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle();
    setFailed(error ? friendlyError(error) : null);
    if (error) return;
    if (!data) setMissing(true);
    else {
      let extra = {};
      if (isModerator(me)) {
        const { data: st } = await supabase.rpc('mod_user_status', { p_user: id });
        extra = (Array.isArray(st) ? st[0] : st) ?? {};
      }
      setP({ ...(data as object), ...extra } as Profile);
    }
    const { data: soc } = await supabase.rpc('profile_social', { p_user: id });
    setStatus((soc as { status: FriendStatus } | null)?.status ?? null);
    setKey((k) => k + 1);
  }

  async function friendAction() {
    const { error } =
      status === 'none' ? await supabase.rpc('send_friend_request', { p_to: id })
      : status === 'requested' ? await supabase.rpc('cancel_friend_request', { p_to: id })
      : status === 'incoming' ? await supabase.rpc('respond_friend_request', { p_from: id, p_accept: true })
      : { error: null };
    if (status === 'friends') return setConfirmUnfriend(true);
    if (error) setNote(friendlyError(error));
    load();
  }

  async function unfriend() {
    setConfirmUnfriend(false);
    const { error } = await supabase.rpc('unfriend', { p_other: id });
    if (error) setNote(friendlyError(error));
    load();
  }

  useEffect(() => {
    if (id === me?.id) router.replace('/profile');
    else load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function block() {
    setConfirmBlock(false);
    const { error } = await supabase.from('blocks').insert({ blocker_id: me!.id, blocked_id: id });
    if (error && !error.message.includes('duplicate')) return setNote(friendlyError(error));
    goBack();
  }

  async function mute(days: number) {
    setMuteDays(null);
    const { error } = await supabase.rpc('mod_mute', { p_user: id, p_days: days });
    setNote(error ? friendlyError(error) : days ? `Muted for ${days} day${days > 1 ? 's' : ''}.` : 'Mute removed.');
    load();
  }

  if (missing) return <Empty title="This profile isn't available" />;
  if (!p) return failed ? <LoadFailed message={failed} onRetry={load} /> : <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />;

  const friendLabel = { none: 'Add friend', requested: 'Requested', incoming: 'Accept request', friends: 'Friends', self: '' }[status ?? 'none'];
  const actions: SheetAction[] = [
    { label: 'Report profile', onPress: () => router.push({ pathname: '/report', params: { type: 'profile', id } }) },
    { label: `Block ${p.display_name}`, destructive: true, onPress: () => setConfirmBlock(true) },
  ];
  if (isModerator(me) && p.role !== 'owner') {
    actions.push({ label: `Correct class year (moderator)`, onPress: () => router.push({ pathname: '/settings/class-year', params: { id, year: String(p.class_year ?? '') } }) });
    actions.push({ label: 'Mute for 1 day (moderator)', onPress: () => setMuteDays(1) });
    actions.push({ label: 'Mute for 7 days (moderator)', onPress: () => setMuteDays(7) });
    if (p.muted_until && new Date(p.muted_until) > new Date()) actions.push({ label: 'Remove mute (moderator)', onPress: () => mute(0) });
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: p.display_name,
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Profile options" hitSlop={12} onPress={() => setMenu(true)}>
              <Icon name={icons.more} color={colors.text} />
            </Pressable>
          ),
        }}
      />
      <ProfileView
        p={p}
        schoolName={school?.name}
        refreshKey={key}
        actions={
          status && status !== 'self' ? (
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <Button
                title="Message"
                kind="secondary"
                onPress={async () => {
                  try {
                    const chat = await openDirectChat(id);
                    router.push({ pathname: '/chat/[id]', params: { id: chat } });
                  } catch (e) {
                    setNote(friendlyError(e));
                  }
                }}
                style={{ minHeight: 36, paddingHorizontal: space(4), borderRadius: 999 }}
              />
              <Button
                title={friendLabel}
                kind={status === 'none' || status === 'incoming' ? 'primary' : 'secondary'}
                onPress={friendAction}
                style={{ minHeight: 36, paddingHorizontal: space(4), borderRadius: 999 }}
              />
            </View>
          ) : null
        }
        notice={
          <>
            {p.muted_until && new Date(p.muted_until) > new Date() && isModerator(me) ? (
              <Text style={{ color: colors.warning, marginTop: space(2) }}>Muted until {new Date(p.muted_until).toLocaleString()}</Text>
            ) : null}
            {note ? <Text style={{ color: colors.muted, marginTop: space(2) }}>{note}</Text> : null}
          </>
        }
      />
      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={actions} />
      <Confirm
        visible={confirmBlock}
        title={`Block ${p.display_name}?`}
        body="You won't see each other's posts, comments, stories or profiles, and you'll stop being friends. They aren't told. You can unblock in Settings."
        confirmLabel="Block"
        destructive
        onCancel={() => setConfirmBlock(false)}
        onConfirm={block}
      />
      <Confirm
        visible={muteDays !== null}
        title={`Mute ${p.display_name} for ${muteDays === 1 ? '1 day' : `${muteDays} days`}?`}
        body="They can still read, but can't post, reply or message until then. They'll see when it ends. This is logged."
        confirmLabel="Mute"
        destructive
        onCancel={() => setMuteDays(null)}
        onConfirm={() => muteDays && mute(muteDays)}
      />
      <Confirm
        visible={confirmUnfriend}
        title={`Unfriend ${p.display_name}?`}
        body="They aren't told. You can add each other again later."
        confirmLabel="Unfriend"
        destructive
        onCancel={() => setConfirmUnfriend(false)}
        onConfirm={unfriend}
      />
    </View>
  );
}
