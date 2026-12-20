import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/Text';
import { Feed } from '@/components/Feed';
import { ProfileHeader } from '@/components/ProfileHeader';
import { ActionSheet, Confirm, Empty, Icon, icons, styles, type SheetAction } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile: me, school } = useSession();
  const [p, setP] = useState<Profile | null>(null);
  const [missing, setMissing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function load() {
    const { data } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
    if (!data) setMissing(true);
    else setP(data as Profile);
  }

  useEffect(() => {
    if (id === me?.id) router.replace('/me');
    else load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function block() {
    setConfirmBlock(false);
    const { error } = await supabase.from('blocks').insert({ blocker_id: me!.id, blocked_id: id });
    if (error && !error.message.includes('duplicate')) return setNote(friendlyError(error));
    router.back();
  }

  async function mute(days: number) {
    const { error } = await supabase.rpc('mod_mute', { p_user: id, p_days: days });
    setNote(error ? friendlyError(error) : days ? `Muted for ${days} day${days > 1 ? 's' : ''}.` : 'Mute removed.');
    load();
  }

  if (missing) return <Empty title="This profile isn't available" />;
  if (!p) return null;

  const actions: SheetAction[] = [
    { label: 'Report profile', onPress: () => router.push({ pathname: '/report', params: { type: 'profile', id } }) },
    { label: `Block ${p.display_name}`, destructive: true, onPress: () => setConfirmBlock(true) },
  ];
  if (isModerator(me) && p.role !== 'owner') {
    actions.push({ label: `Correct class year (moderator)`, onPress: () => router.push({ pathname: '/settings/class-year', params: { id, year: String(p.class_year ?? '') } }) });
    actions.push({ label: 'Mute for 1 day (moderator)', onPress: () => mute(1) });
    actions.push({ label: 'Mute for 7 days (moderator)', onPress: () => mute(7) });
    if (p.muted_until && new Date(p.muted_until) > new Date()) actions.push({ label: 'Remove mute (moderator)', onPress: () => mute(0) });
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: p.display_name,
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Profile options" hitSlop={12} onPress={() => setMenu(true)}>
              <Icon name={icons.more} color={colors.primary} />
            </Pressable>
          ),
        }}
      />
      <Feed
        authorId={id}
        showGroup
        emptyTitle="No posts yet"
        header={
          <View>
            <ProfileHeader p={p} schoolName={school?.name}>
            {p.muted_until && new Date(p.muted_until) > new Date() && isModerator(me) ? (
              <Text style={{ textAlign: 'center', color: colors.warning, marginBottom: space(2) }}>Muted until {new Date(p.muted_until).toLocaleString()}</Text>
            ) : null}
            {note ? <Text style={{ textAlign: 'center', color: colors.muted, marginBottom: space(2) }}>{note}</Text> : null}
            </ProfileHeader>
          </View>
        }
      />
      <ActionSheet visible={menu} onClose={() => setMenu(false)} actions={actions} />
      <Confirm
        visible={confirmBlock}
        title={`Block ${p.display_name}?`}
        body="You won't see each other's posts, comments, suggestions or profiles. They aren't told. You can unblock in Settings."
        confirmLabel="Block"
        destructive
        onCancel={() => setConfirmBlock(false)}
        onConfirm={block}
      />
    </View>
  );
}
