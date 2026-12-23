import { Image } from 'expo-image';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text, TextInput } from '@/components/Text';
import { Chip, Empty, Icon, icons, LoadFailed, RetryBar, Segmented, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { listGroups } from '@/lib/groups';
import { useSignedUrls } from '@/lib/images';
import { CATEGORIES, formatPrice, loadListings } from '@/lib/market';
import { useSession } from '@/lib/session';
import { timeAgo } from '@/lib/time';
import type { Group, Listing, ListingCategory } from '@/lib/types';

type Tab = 'browse' | 'mine';

// The school's marketplace: textbooks, furniture, tickets and more, only from students at your school.
export default function Market() {
  const { profile } = useSession();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<Tab>('browse');
  const [category, setCategory] = useState<ListingCategory | null>(null);
  const [classId, setClassId] = useState<string | null>(null);
  const [classes, setClasses] = useState<Group[]>([]);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Listing[] | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await loadListings(tab === 'mine' ? { mine: true, sellerId: profile!.id } : { category, classId, search: query });
      setItems(list);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
      setItems((c) => c ?? []);
    }
  }, [tab, category, classId, query, profile]);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    if (category === 'textbooks' && !classes.length) listGroups('class').then(setClasses).catch(() => {});
    if (category !== 'textbooks') setClassId(null);
  }, [category, classes.length]);

  const cols = width >= 700 ? 3 : 2;
  const cardW = (Math.min(width, 900) - space(4) * 2 - space(3) * (cols - 1)) / cols;

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          title: 'Marketplace',
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel="Sell something" onPress={() => router.push('/market/sell')} style={{ height: 44, paddingHorizontal: space(2), flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
              <Icon name={icons.plus} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 16 }}>Sell</Text>
            </Pressable>
          ),
        }}
      />
      <FlatList
        key={cols}
        data={items ?? []}
        numColumns={cols}
        keyExtractor={(l) => l.id}
        columnWrapperStyle={{ gap: space(3), paddingHorizontal: space(4) }}
        contentContainerStyle={{ gap: space(4), paddingBottom: space(10) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        ListHeaderComponent={
          <View style={{ paddingTop: space(2) }}>
            <Segmented options={[{ key: 'browse', label: 'Browse' }, { key: 'mine', label: 'Your listings' }]} value={tab} onChange={setTab} />
            {tab === 'browse' ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), marginHorizontal: space(4), marginTop: space(2), paddingHorizontal: space(3), borderRadius: radius, backgroundColor: colors.surface, minHeight: 44 }}>
                  <Icon name={icons.search} size={18} color={colors.muted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search the marketplace…"
                    placeholderTextColor={colors.muted}
                    returnKeyType="search"
                    accessibilityLabel="Search the marketplace"
                    style={{ flex: 1, fontSize: 16, color: colors.text, paddingVertical: space(2), outlineWidth: 0 }}
                  />
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4), paddingVertical: space(3) }}>
                  <Chip label="All" selected={!category} onPress={() => setCategory(null)} />
                  {CATEGORIES.map((c) => (
                    <Chip key={c.key} label={c.label} selected={category === c.key} onPress={() => setCategory(category === c.key ? null : c.key)} />
                  ))}
                </ScrollView>
                {category === 'textbooks' && classes.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4), paddingBottom: space(3) }}>
                    <Chip label="Any class" selected={!classId} onPress={() => setClassId(null)} />
                    {classes.map((g) => (
                      <Chip key={g.id} label={g.code ?? g.name} selected={classId === g.id} onPress={() => setClassId(classId === g.id ? null : g.id)} />
                    ))}
                  </ScrollView>
                ) : null}
              </>
            ) : null}
            {items?.length ? <RetryBar message={error} onRetry={load} /> : null}
          </View>
        }
        ListEmptyComponent={
          error ? <LoadFailed message={error} onRetry={load} /> : items === null ? undefined : tab === 'mine' ? (
            <Empty title="You haven't listed anything" body="Tap Sell to post a textbook, a couch, tickets or anything else." action={{ label: 'Sell something', onPress: () => router.push('/market/sell') }} />
          ) : (
            <Empty title="Nothing here yet" body={query || category ? 'Try a different search or category.' : 'Be the first to sell something at your school.'} action={query || category ? undefined : { label: 'Sell something', onPress: () => router.push('/market/sell') }} />
          )
        }
        renderItem={({ item }) => <ListingTile l={item} width={cardW} showStatus={tab === 'mine'} />}
      />
    </View>
  );
}

function ListingTile({ l, width, showStatus }: { l: Listing; width: number; showStatus: boolean }) {
  const [url] = useSignedUrls('post-images', l.image_paths.slice(0, 1));
  const expired = new Date(l.expires_at) < new Date();
  const status = l.status === 'sold' ? 'Sold' : expired ? 'Expired' : null;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/market/[id]', params: { id: l.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${l.title}, ${formatPrice(l.price_cents)}`}
      style={({ pressed }) => ({ width, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ width, aspectRatio: 4 / 5, borderRadius: radius + 4, overflow: 'hidden', backgroundColor: colors.surface }}>
        {url ? <Image source={{ uri: url }} style={{ flex: 1 }} contentFit="cover" accessibilityIgnoresInvertColors /> : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Icon name={icons.bag} size={32} color={colors.muted} /></View>
        )}
        {showStatus && status ? (
          <View style={{ position: 'absolute', top: space(2), left: space(2), backgroundColor: colors.overlay, borderRadius: 999, paddingHorizontal: space(2), paddingVertical: 2 }}>
            <Text style={{ color: '#fff', fontSize: 12, fontWeight: '600' }}>{status}</Text>
          </View>
        ) : null}
      </View>
      <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, marginTop: space(2) }}>{formatPrice(l.price_cents)}</Text>
      <Text numberOfLines={2} style={{ fontSize: 15, color: colors.text }}>{l.title}</Text>
      <Text numberOfLines={1} style={{ fontSize: 13, color: colors.muted }}>{l.pickup ? `${l.pickup} · ` : ''}{timeAgo(l.created_at)}</Text>
    </Pressable>
  );
}
