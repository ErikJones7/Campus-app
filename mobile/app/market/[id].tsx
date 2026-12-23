import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Text } from '@/components/Text';
import { TakeDown } from '@/components/TakeDown';
import { ActionSheet, Button, Confirm, Empty, ErrorText, Icon, icons, LoadFailed, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { openDirectChat } from '@/lib/chat';
import { friendlyError } from '@/lib/errors';
import { useSignedUrls } from '@/lib/images';
import { CATEGORY_LABEL, CONDITION_LABEL, formatPrice, loadListing } from '@/lib/market';
import { isModerator, useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { Listing } from '@/lib/types';
import { goBack } from '@/lib/nav';

// One listing: photos, price, details and a button to message the seller.
export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const { width } = useWindowDimensions();
  const [l, setL] = useState<Listing | null | undefined>(undefined);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmHide, setConfirmHide] = useState(false);
  const urls = useSignedUrls('post-images', l?.image_paths ?? []);

  const load = useCallback(async () => {
    try {
      setL(await loadListing(id));
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (l === undefined && error) return <View style={styles.screen}><LoadFailed message={error} onRetry={load} /></View>;
  if (l === undefined) return <View style={[styles.screen, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={colors.primary} /></View>;
  if (!l) return <View style={styles.screen}><Empty title="This listing isn't available" body="It may have sold, expired or been removed." /></View>;

  const mine = l.seller_id === profile?.id;
  const expired = new Date(l.expires_at) < new Date();
  const photoW = Math.min(width, 600);

  async function message() {
    setBusy(true);
    try {
      const chat = await openDirectChat(l!.seller_id, l!.id);
      router.push({ pathname: '/chat/[id]', params: { id: chat, listing: l!.id } });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  async function setStatus(status: 'active' | 'sold') {
    const { error: e } = await supabase.from('listings').update({ status }).eq('id', l!.id);
    if (e) return setError(friendlyError(e));
    load();
  }
  async function renew() {
    const { error: e } = await supabase.rpc('renew_listing', { p_listing: l!.id });
    if (e) return setError(friendlyError(e));
    load();
  }
  async function remove() {
    setConfirmDelete(false);
    const { error: e } = await supabase.from('listings').delete().eq('id', l!.id);
    if (e) return setError(friendlyError(e));
    goBack();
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
        {l.image_paths.length ? (
          <View style={{ alignSelf: 'center', width: photoW }}>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / photoW))}
              accessibilityLabel={`${l.image_paths.length} photos`}
            >
              {l.image_paths.map((p, i) => (
                <Image key={p} source={urls[i] ? { uri: urls[i]! } : undefined} style={{ width: photoW, aspectRatio: 4 / 5, backgroundColor: colors.surface }} contentFit="cover" accessibilityLabel={`Photo ${i + 1} of ${l.title}`} />
              ))}
            </ScrollView>
            {l.image_paths.length > 1 ? (
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, paddingVertical: space(2) }}>
                {l.image_paths.map((p, i) => <View key={p} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: i === page ? colors.primary : colors.border }} />)}
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={{ padding: space(4), gap: space(2) }}>
          {l.status === 'sold' || expired ? (
            <View style={{ alignSelf: 'flex-start', backgroundColor: colors.surface, borderRadius: 999, paddingHorizontal: space(3), paddingVertical: 4 }}>
              <Text style={{ color: colors.text, fontWeight: '600', fontSize: 13 }}>{l.status === 'sold' ? 'Sold' : 'Expired'}</Text>
            </View>
          ) : null}
          <Text style={{ fontSize: 24, fontWeight: '700', color: colors.text }}>{formatPrice(l.price_cents)}</Text>
          <Text style={{ fontSize: 20, fontWeight: '600', color: colors.text }}>{l.title}</Text>
          <Text style={{ fontSize: 14, color: colors.muted }}>
            {CATEGORY_LABEL[l.category]}{l.condition ? ` · ${CONDITION_LABEL[l.condition]}` : ''}{l.class_group ? ` · ${l.class_group.code ?? l.class_group.name}` : ''} · Listed {timeAgo(l.created_at)}
          </Text>
          {l.pickup ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginTop: space(1) }}>
              <Icon name={icons.location} size={18} color={colors.muted} />
              <Text style={{ fontSize: 15, color: colors.text }}>Pickup: {l.pickup}</Text>
            </View>
          ) : null}
          {l.description ? <Text style={{ fontSize: 16, lineHeight: 23, color: colors.text, marginTop: space(2) }}>{l.description}</Text> : null}

          <Pressable
            onPress={() => router.push({ pathname: '/user/[id]', params: { id: l.seller_id } })}
            accessibilityRole="button"
            accessibilityLabel={`Seller: ${l.seller?.display_name}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), marginTop: space(4), paddingVertical: space(3), borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line }}
          >
            <Avatar path={l.seller?.avatar_path} name={l.seller?.display_name} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{l.seller?.display_name}{mine ? ' (you)' : ''}</Text>
              <Text style={{ fontSize: 14, color: colors.muted }}>@{l.seller?.handle}{l.seller?.class_year ? ` · Class of '${String(l.seller.class_year).slice(2)}` : ''}</Text>
            </View>
            <Icon name={icons.chevron} size={18} color={colors.muted} />
          </Pressable>

          <View style={{ flexDirection: 'row', gap: space(3), backgroundColor: colors.primarySoft, borderRadius: radius + 4, padding: space(3), marginTop: space(3) }}>
            <Icon name={icons.shield} size={20} color={colors.primary} />
            <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: colors.text }}>
              Meet somewhere public on campus, like the student center, in daylight. Check the item before you pay, and never pay ahead of time.
            </Text>
          </View>
          <ErrorText>{error}</ErrorText>
        </View>
      </ScrollView>

      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: space(4), paddingBottom: space(8), borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg, gap: space(2) }}>
        {mine ? (
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <Button title="Edit" kind="secondary" onPress={() => router.push({ pathname: '/market/sell', params: { id: l.id } })} style={{ flex: 1 }} />
            {expired && l.status === 'active' ? (
              <Button title="Renew for 30 days" onPress={renew} style={{ flex: 2 }} />
            ) : l.status === 'sold' ? (
              <Button title="Mark available" onPress={() => setStatus('active')} style={{ flex: 2 }} />
            ) : (
              <Button title="Mark as sold" onPress={() => setStatus('sold')} style={{ flex: 2 }} />
            )}
          </View>
        ) : (
          <Button title="Message seller" onPress={message} loading={busy} disabled={l.status !== 'active' || expired} />
        )}
      </View>

      <ActionSheet
        visible={menu}
        onClose={() => setMenu(false)}
        actions={
          mine
            ? [{ label: 'Delete listing', destructive: true, onPress: () => setConfirmDelete(true) }]
            : [
                { label: 'Report listing', destructive: true, onPress: () => router.push({ pathname: '/report', params: { type: 'listing', id: l.id } }) },
                ...(isModerator(profile) ? [{ label: 'Take down (moderator)', destructive: true, onPress: () => setConfirmHide(true) }] : []),
              ]
        }
      />
      <Confirm visible={confirmDelete} title="Delete this listing?" body="It will be removed from the marketplace." confirmLabel="Delete" destructive onConfirm={remove} onCancel={() => setConfirmDelete(false)} />
      <TakeDown visible={confirmHide} type="listing" id={l.id} onClose={() => setConfirmHide(false)} onDone={goBack} />
    </View>
  );
}
