import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/components/Text';
import { GroupRow } from '@/components/Pages';
import { Badge, Button, Card, Empty, ErrorText, Segmented, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import { useSignedUrls } from '@/lib/images';
import { GROUP_SELECT } from '@/lib/groups';
import type { Group } from '@/lib/types';

type Item = {
  target_type: 'post' | 'comment' | 'suggestion' | 'profile' | 'group' | 'honor' | 'story' | 'message' | 'listing' | 'event';
  target_id: string;
  report_count: number;
  reasons: string[];
  details: string[];
  last_reported: string;
  preview: string | null;
  author_id: string | null;
  author_name: string | null;
  hidden: boolean;
  anonymous: boolean;
};

const REASON_LABEL: Record<string, string> = {
  harassment: 'Harassment', threat: 'Threat', hate: 'Hate speech', sexual: 'Sexual content', spam: 'Spam', scam: 'Scam',
  impersonation: 'Impersonation', staff_account: 'Staff account', other: 'Other',
};

type Seg = 'reports' | 'pages' | 'leaders';
type LeaderReq = { id: string; group_id: string; group_name: string; group_kind: string; user_id: string; display_name: string; title: string | null; note: string | null; created_at: string };

export default function Moderation() {
  const [seg, setSeg] = useState<Seg>('reports');
  const { mfaVerified } = useSession();
  if (!mfaVerified) {
    return (
      <View style={[styles.screen, { padding: space(5), gap: space(4) }]}>
        <Text style={{ fontSize: 18, fontWeight: '600', color: colors.text }}>Turn on two-step sign-in first</Text>
        <Text style={{ fontSize: 15, color: colors.muted }}>
          Moderation tools can see reports and hide content, so they only work after you sign in with an authenticator code.
        </Text>
        <Button title="Set up two-step sign-in" onPress={() => router.push('/settings/two-step')} />
      </View>
    );
  }
  return (
    <View style={[styles.screen, { paddingTop: space(3) }]}>
      <Segmented<Seg> options={[{ key: 'reports', label: 'Reports' }, { key: 'pages', label: 'New pages' }, { key: 'leaders', label: 'Leaders' }]} value={seg} onChange={setSeg} />
      {seg === 'reports' ? <Reports /> : seg === 'pages' ? <PendingPages /> : <LeaderRequests />}
    </View>
  );
}

// Student-created pages waiting for the verified mark. Merge duplicates from the page's menu.
function PendingPages() {
  const [groups, setGroups] = useState<Group[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('groups').select(GROUP_SELECT).eq('verified', false).is('merged_into', null).neq('kind', 'year').order('created_at', { ascending: false });
    if (error) setError(friendlyError(error));
    setGroups((data ?? []) as Group[]);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function verify(id: string) {
    const { error } = await supabase.rpc('mod_verify_group', { p_group: id, p_verified: true });
    if (error) setError(friendlyError(error));
    load();
  }
  return (
    <FlatList
      data={groups}
      keyExtractor={(g) => g.id}
      ListHeaderComponent={<View style={{ paddingHorizontal: space(4), paddingBottom: space(2) }}><Text style={styles.muted}>Check each page is real and not a duplicate. Open a duplicate and use “Merge into another page”.</Text><ErrorText>{error}</ErrorText></View>}
      renderItem={({ item }) => (
        <View style={{ backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border }}>
          <GroupRow group={item} subtitle={`${item.kind} · added ${timeAgo(item.created_at)}`} right={<Button title="Verify" kind="secondary" onPress={() => verify(item.id)} />} />
        </View>
      )}
      ListEmptyComponent={<Empty title="No pages waiting" />}
      contentContainerStyle={{ paddingBottom: space(24) }}
    />
  );
}

function LeaderRequests() {
  const [rows, setRows] = useState<LeaderReq[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('mod_leader_requests');
    if (error) setError(friendlyError(error));
    setRows((data ?? []) as LeaderReq[]);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function resolve(id: string, ok: boolean) {
    const { error } = await supabase.rpc('mod_resolve_leader_request', { p_request: id, p_approve: ok });
    if (error) setError(friendlyError(error));
    load();
  }
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.id}
      ListHeaderComponent={
        <View style={{ paddingHorizontal: space(4), paddingBottom: space(2) }}>
          <Text style={styles.muted}>Students asking to run a club or team page. Approve only people you can confirm.</Text>
          <Button title="Verify awards" kind="ghost" onPress={() => router.push('/verify-honors')} />
          <ErrorText>{error}</ErrorText>
        </View>
      }
      renderItem={({ item }) => (
        <Card style={{ marginHorizontal: space(4), marginBottom: space(3), padding: space(4) }}>
          <Text style={{ fontWeight: '700', color: colors.text }}>{item.display_name} wants to be {item.title || 'a leader'}</Text>
          <Text style={{ color: colors.primary, marginTop: 2 }} onPress={() => router.push(`/group/${item.group_id}`)}>{item.group_name}</Text>
          {item.note ? <Text style={[styles.muted, { marginTop: space(1), fontStyle: 'italic' }]}>"{item.note}"</Text> : null}
          <View style={{ flexDirection: 'row', gap: space(2), marginTop: space(3) }}>
            <Button title="Approve" onPress={() => resolve(item.id, true)} style={{ flex: 1 }} />
            <Button title="Decline" kind="secondary" onPress={() => resolve(item.id, false)} style={{ flex: 1 }} />
          </View>
        </Card>
      )}
      ListEmptyComponent={<Empty title="No requests" />}
      contentContainerStyle={{ paddingBottom: space(24) }}
    />
  );
}

function Reports() {
  const { profile } = useSession();
  const [items, setItems] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('mod_report_queue_named');
    setLoaded(true);
    if (error) return setError(friendlyError(error));
    setError(null);
    setItems((data ?? []) as Item[]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function act(it: Item, action: 'hide' | 'dismiss' | 'mute') {
    let res;
    if (action === 'hide' && it.target_type === 'honor') res = await supabase.from('profile_honors').delete().eq('id', it.target_id);
    else if (action === 'hide') res = await supabase.rpc('mod_set_hidden', { p_target_type: it.target_type, p_target_id: it.target_id, p_hidden: true });
    else if (action === 'dismiss') res = await supabase.rpc('mod_dismiss_target', { p_target_type: it.target_type, p_target_id: it.target_id });
    else res = await supabase.rpc('mod_mute', { p_user: it.author_id, p_days: 7 });
    if (res.error) setError(friendlyError(res.error));
    load();
  }

  function open(it: Item) {
    if (it.target_type === 'post') router.push(`/post/${it.target_id}`);
    else if (it.target_type === 'profile') router.push(`/user/${it.target_id}`);
    else if (it.target_type === 'group') router.push(`/group/${it.target_id}`);
    else if (it.target_type === 'honor' && it.author_id) router.push(`/user/${it.author_id}`);
    else if (it.target_type === 'listing') router.push(`/market/${it.target_id}`);
    else if (it.target_type === 'event') router.push(`/event/${it.target_id}`);
  }

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={items}
        keyExtractor={(i) => `${i.target_type}-${i.target_id}`}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
        ListHeaderComponent={
          <View style={{ padding: space(4) }}>
            <Text style={[styles.muted, { lineHeight: 18 }]}>
              {profile?.role === 'owner' ? 'Open reports from every school.' : 'Open reports at your school.'} Threats are listed first. Items with 3 or more reports are already hidden from students. Every action here is logged.
            </Text>
            <ErrorText>{error}</ErrorText>
          </View>
        }
        ListEmptyComponent={loaded ? <Empty title="No open reports" body="Nice. Check back later." /> : undefined}
        renderItem={({ item }) => (
          <Card style={{ marginHorizontal: space(4), marginBottom: space(3), padding: space(4) }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(2) }}>
              <Badge text={item.target_type} color={colors.muted} />
              {item.reasons.map((r) => (
                <Badge key={r} text={REASON_LABEL[r] ?? r} color={r === 'threat' ? colors.danger : colors.warning} />
              ))}
              {item.hidden ? <Badge text="Hidden" color={colors.warning} /> : null}
            </View>
            {item.target_type === 'story' ? <StoryThumb id={item.target_id} /> : null}
            {item.target_type === 'message' ? <MessageContext id={item.target_id} /> : null}
            <Text style={{ color: colors.text, lineHeight: 20 }} numberOfLines={5}>{item.preview || '(no text)'}</Text>
            <Text style={[styles.muted, { marginTop: space(2) }]}>
              {item.anonymous ? 'Anonymous author' : item.author_name || 'Student'} · {item.report_count} report{item.report_count > 1 ? 's' : ''} · last {timeAgo(item.last_reported)}
            </Text>
            {item.details.length ? <Text style={[styles.muted, { marginTop: space(1), fontStyle: 'italic' }]}>"{item.details[0]}"</Text> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(3) }}>
              {item.target_type !== 'profile' && !item.hidden ? <Button title={item.target_type === 'honor' ? 'Remove' : 'Hide'} kind="danger" onPress={() => act(item, 'hide')} /> : null}
              <Button title="Dismiss" kind="secondary" onPress={() => act(item, 'dismiss')} />
              {item.author_id ? <Button title="Mute 7 days" kind="secondary" onPress={() => act(item, 'mute')} /> : null}
              {!['comment', 'story', 'message'].includes(item.target_type) ? <Button title="Open" kind="ghost" onPress={() => open(item)} /> : null}
            </View>
          </Card>
        )}
        contentContainerStyle={{ paddingBottom: space(24) }}
      />
    </View>
  );
}

// Moderators see the reported photo itself, even after the story has expired.
function StoryThumb({ id }: { id: string }) {
  const [path, setPath] = useState<string | null>(null);
  useFocusEffect(
    useCallback(() => {
      supabase.from('stories').select('image_path,poster_path,media_type').eq('id', id).maybeSingle().then(({ data }) => setPath((data?.media_type === 'video' ? data?.poster_path : data?.image_path) ?? null));
    }, [id]),
  );
  const [url] = useSignedUrls('post-images', [path]);
  if (!url) return null;
  return <Image source={{ uri: url }} accessibilityLabel="Reported story photo" style={{ width: 120, height: 213, borderRadius: 10, marginBottom: space(2), backgroundColor: colors.surface }} contentFit="cover" />;
}

// A reported message, with up to 5 messages before and after it so the moderator can judge it in context.
// Opening this is logged. Moderators can't read any other part of a chat.
function MessageContext({ id }: { id: string }) {
  const [rows, setRows] = useState<{ id: string; sender_name: string | null; body: string | null; has_media: boolean; created_at: string; is_reported: boolean }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function show() {
    const { data, error: e } = await supabase.rpc('mod_message_context', { p_message: id });
    if (e) return setError(friendlyError(e));
    setRows((data ?? []) as never);
  }
  if (!rows)
    return (
      <View style={{ marginBottom: space(2) }}>
        <Button title="Show messages around it" kind="ghost" onPress={show} />
        <Text style={[styles.muted, { fontSize: 12 }]}>Shows 5 messages before and after. Opening it is logged.</Text>
        <ErrorText>{error}</ErrorText>
      </View>
    );
  return (
    <View style={{ gap: space(1), marginBottom: space(3), padding: space(3), borderRadius: 10, backgroundColor: colors.surface }}>
      {rows.map((r) => (
        <Text key={r.id} style={{ color: colors.text, fontWeight: r.is_reported ? '700' : '400', fontSize: 14 }}>
          {r.sender_name ?? 'Student'}: {r.body ?? (r.has_media ? '[photo, video or file]' : '')}{r.is_reported ? '  (reported)' : ''}
        </Text>
      ))}
    </View>
  );
}
