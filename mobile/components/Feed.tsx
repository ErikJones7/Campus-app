import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl } from 'react-native';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadPosts, type FeedScope } from '@/lib/feed';
import type { Post } from '@/lib/types';
import { PostCard } from './PostCard';
import { Empty, ErrorText } from './ui';

export function Feed({ authorId, groupId, schoolFeed, canManage, showGroup, header, emptyTitle, emptyBody, reloadKey }: FeedScope & {
  canManage?: boolean; showGroup?: boolean; header?: ReactElement; emptyTitle: string; emptyBody?: string; reloadKey?: unknown;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const r = await loadPosts({ authorId, groupId, schoolFeed });
      setPosts(r.posts);
      setLiked(r.liked);
      setMore(r.posts.length === 20);
      setError(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorId, groupId, schoolFeed, reloadKey]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  async function loadMore() {
    if (!more || !posts.length) return;
    const r = await loadPosts({ authorId, groupId, schoolFeed, before: posts[posts.length - 1].created_at });
    setPosts((p) => [...p, ...r.posts.filter((n) => !p.some((o) => o.id === n.id))]);
    setLiked((s) => new Set([...s, ...r.liked]));
    setMore(r.posts.length === 20);
  }

  return (
    <FlatList
      data={posts}
      keyExtractor={(p) => `${p.id}-${version}`}
      renderItem={({ item }) => <PostCard post={item} liked={liked.has(item.id)} onChanged={refresh} canManage={canManage} showGroup={showGroup} />}
      ListHeaderComponent={
        <>
          {header}
          <ErrorText>{error}</ErrorText>
        </>
      }
      ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} /> : <Empty title={emptyTitle} body={emptyBody} />}
      contentContainerStyle={{ paddingTop: space(3), paddingBottom: space(24) }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); refresh(); }} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
    />
  );
}
