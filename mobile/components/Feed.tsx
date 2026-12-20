import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl } from 'react-native';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { loadPosts, type FeedScope } from '@/lib/feed';
import { useSession } from '@/lib/session';
import type { Post } from '@/lib/types';
import { PostCard } from './PostCard';
import { Empty, ErrorText } from './ui';

export function Feed({ authorId, groupId, timeline, mediaOnly, canManage, showGroup, header, emptyTitle, emptyBody, reloadKey }: FeedScope & {
  canManage?: boolean; showGroup?: boolean; header?: ReactElement; emptyTitle: string; emptyBody?: string; reloadKey?: unknown;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const [reposted, setReposted] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [more, setMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const { session } = useSession();
  const userId = session?.user.id;

  const refresh = useCallback(async () => {
    try {
      // If the first request after launch stalls, try once more instead of spinning forever.
      const r = await withRetry(() => loadPosts({ authorId, groupId, timeline, mediaOnly }));
      setPosts(r.posts);
      setLiked(r.liked);
      setReposted(r.reposted);
      setCursor(r.cursor);
      setMore(r.more);
      setError(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorId, groupId, timeline, mediaOnly, reloadKey, userId]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  async function loadMore() {
    if (!more || !cursor) return;
    const r = await loadPosts({ authorId, groupId, timeline, mediaOnly, before: cursor });
    setPosts((p) => [...p, ...r.posts.filter((n) => !p.some((o) => o.id === n.id))]);
    setLiked((s) => new Set([...s, ...r.liked]));
    setReposted((s) => new Set([...s, ...r.reposted]));
    setCursor(r.cursor);
    setMore(r.more);
  }

  return (
    <FlatList
      data={posts}
      keyExtractor={(p) => `${p.id}-${version}`}
      renderItem={({ item }) => (
        <PostCard post={item} liked={liked.has(item.id)} reposted={reposted.has(item.id)} onChanged={refresh} canManage={canManage} showGroup={showGroup} />
      )}
      ListHeaderComponent={
        <>
          {header}
          <ErrorText>{error}</ErrorText>
        </>
      }
      ListEmptyComponent={loading ? <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} /> : <Empty title={emptyTitle} body={emptyBody} />}
      contentContainerStyle={{ paddingBottom: space(28) }}
      refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.muted} onRefresh={() => { setRefreshing(true); refresh(); }} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
    />
  );
}

async function withRetry<T>(fn: () => Promise<T>, ms = 8000): Promise<T> {
  const timed = () => Promise.race([fn(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  try {
    return await timed();
  } catch (e) {
    if ((e as Error).message !== 'timeout') throw e;
    return await timed();
  }
}
