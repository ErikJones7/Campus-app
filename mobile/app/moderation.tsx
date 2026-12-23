import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { GroupRow } from '@/components/Pages';
import { Text } from '@/components/Text';
import { Button, Card, Chip, Confirm, Empty, ErrorText, Icon, icons, LoadFailed, NoticeText, RetryBar, Segmented, styles } from '@/components/ui';
import { colors, radius, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { GROUP_SELECT } from '@/lib/groups';
import { useSignedUrls, type Bucket } from '@/lib/images';
import { describeEntry, hideItem, loadQueue, REASON_LABEL, TYPE_LABEL, type LogEntry, type QueueItem } from '@/lib/moderation';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { Group } from '@/lib/types';
import { HonorsToVerify } from './verify-honors';

type Seg = 'reports' | 'pages' | 'leaders' | 'awards' | 'history';
type Counts = { reports: number; pages: number; leaders: number; awards: number };
type LeaderReq = { id: string; group_id: string; group_name: string; group_kind: string; user_id: string; display_name: string; title: string | null; note: string | null; created_at: string };

export default function Moderation() {
  const { tab } = useLocalSearchParams<{ tab?: Seg }>();
  const [seg, setSeg] = useState<Seg>(tab ?? 'reports');
  const [counts, setCounts] = useState<Counts | null>(null);
  const { mfaVerified } = useSession();
  useEffect(() => { if (tab) setSeg(tab); }, [tab]);
  const count = useCallback(() => {
    supabase.rpc('mod_counts').then(({ data }) => data && setCounts(data as Counts));
  }, []);
  useFocusEffect(useCallback(() => { if (mfaVerified) count(); }, [count, mfaVerified]));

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
  const label = (text: string, n?: number) => (n ? `${text} (${n})` : text);
  return (
    <View style={[styles.screen, { paddingTop: space(3) }]}>
      <Segmented<Seg>
        options={[
          { key: 'reports', label: label('Reports', counts?.reports) },
          { key: 'pages', label: label('Pages', counts?.pages) },
          { key: 'leaders', label: label('Leaders', counts?.leaders) },
          { key: 'awards', label: label('Awards', counts?.awards) },
          { key: 'history', label: 'History' },
        ]}
        value={seg}
        onChange={setSeg}
      />
      {seg === 'reports' ? <Reports onChanged={count} /> : seg === 'pages' ? <PendingPages onChanged={count} /> : seg === 'leaders' ? <LeaderRequests onChanged={count} /> : seg === 'awards' ? <HonorsToVerify onChanged={count} /> : <History onChanged={count} />}
    </View>
  );
}

const spinner = () => <ActivityIndicator style={{ marginTop: space(10) }} color={colors.primary} />;

// Student-created pages waiting for the verified mark. Merge duplicates from the page's menu.
function PendingPages({ onChanged }: { onChanged: () => void }) {
  const [groups, setGroups] = useState<(Group & { school?: { name: string } | null })[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { profile } = useSession();
  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('groups')
      .select(`${GROUP_SELECT}, school:schools(name)`)
      .eq('verified', false)
      .eq('hidden', false)
      .eq('source', 'student')
      .is('merged_into', null)
      .neq('kind', 'year')
      .order('created_at', { ascending: false });
    if (error) return setError(friendlyError(error));
    setError(null);
    setGroups(data as unknown as Group[]);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function verify(id: string) {
    const { error } = await supabase.rpc('mod_verify_group', { p_group: id, p_verified: true });
    if (error) return setError(friendlyError(error));
    await load();
    onChanged();
  }
  if (!groups) return error ? <LoadFailed message={error} onRetry={load} /> : spinner();
  return (
    <FlatList
      data={groups}
      keyExtractor={(g) => g.id}
      ListHeaderComponent={
        <View>
          <Text style={[styles.muted, { paddingHorizontal: space(4), paddingBottom: space(2) }]}>Check each page is real and not a duplicate. Open a duplicate and use “Merge into another page”.</Text>
          <RetryBar message={error} onRetry={load} />
        </View>
      }
      renderItem={({ item }) => (
        <View style={{ backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border }}>
          <GroupRow
            group={item}
            subtitle={[item.kind, `added ${timeAgo(item.created_at)}`, profile?.role === 'owner' ? item.school?.name : null].filter(Boolean).join(' · ')}
            right={<Button title="Verify" kind="secondary" onPress={() => verify(item.id)} />}
          />
        </View>
      )}
      ListEmptyComponent={<Empty title="No pages waiting" />}
      contentContainerStyle={{ paddingBottom: space(24) }}
    />
  );
}

function LeaderRequests({ onChanged }: { onChanged: () => void }) {
  const [rows, setRows] = useState<LeaderReq[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('mod_leader_requests');
    if (error) return setError(friendlyError(error));
    setError(null);
    setRows((data ?? []) as LeaderReq[]);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function resolve(id: string, ok: boolean) {
    const { error } = await supabase.rpc('mod_resolve_leader_request', { p_request: id, p_approve: ok });
    if (error) return setError(friendlyError(error));
    await load();
    onChanged();
  }
  if (!rows) return error ? <LoadFailed message={error} onRetry={load} /> : spinner();
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.id}
      ListHeaderComponent={
        <View>
          <Text style={[styles.muted, { paddingHorizontal: space(4), paddingBottom: space(2) }]}>Students asking to run a club, team or class page. Approve only people you can confirm. They get a notification either way.</Text>
          <RetryBar message={error} onRetry={load} />
        </View>
      }
      renderItem={({ item }) => (
        <Card style={{ marginHorizontal: space(4), marginBottom: space(3), padding: space(4) }}>
          <Text accessibilityRole="link" onPress={() => router.push(`/user/${item.user_id}`)} style={{ fontWeight: '700', color: colors.text }}>{item.display_name} wants to be {item.title || 'a leader'}</Text>
          <Text accessibilityRole="link" style={{ color: colors.primary, marginTop: 2, paddingVertical: space(1) }} onPress={() => router.push(`/group/${item.group_id}`)}>{item.group_name}</Text>
          {item.note ? <Text style={[styles.muted, { marginTop: space(1), fontStyle: 'italic' }]}>“{item.note}”</Text> : null}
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

type Ask = { kind: 'hide' | 'dismiss' | 'mute'; items: QueueItem[] };
const keyOf = (i: QueueItem) => `${i.target_type}-${i.target_id}`;

// The report queue: one line per item, opened for the photos, the author's record and the actions.
function Reports({ onChanged }: { onChanged: () => void }) {
  const { profile } = useSession();
  const owner = profile?.role === 'owner';
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await loadQueue());
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const reasons = useMemo(() => [...new Set((items ?? []).flatMap((i) => i.reasons))], [items]);
  const active = filter && reasons.includes(filter) ? filter : null;
  const shown = (items ?? []).filter((i) => !active || i.reasons.includes(active));
  const chosen = shown.filter((i) => picked.has(keyOf(i)));

  async function run({ kind, items: list }: Ask) {
    setAsk(null);
    setBusy(true);
    setError(null);
    let done = 0;
    let failed: string | null = null;
    for (const it of list) {
      const { error: e } =
        kind === 'hide' ? await hideItem(it)
        : kind === 'dismiss' ? await supabase.rpc('mod_dismiss_target', { p_target_type: it.target_type, p_target_id: it.target_id })
        : await supabase.rpc('mod_mute', { p_user: it.author_id, p_days: 7 });
      if (e) failed = friendlyError(e);
      else done++;
    }
    setBusy(false);
    setPicked(new Set());
    setPicking(false);
    await load();
    onChanged();
    // The queue may have changed hands meanwhile, so say exactly what went through.
    if (failed) setError(list.length > 1 ? `${done} of ${list.length} done. ${failed}` : failed);
    else setNotice(kind === 'mute' ? `${list[0].author_name ?? 'Student'} is muted for 7 days.` : kind === 'hide' ? `${done === 1 ? 'Taken down' : `${done} taken down`}. You can undo this under History.` : `${done === 1 ? 'Report closed' : `${done} reports closed`}.`);
  }

  if (!items) return error ? <LoadFailed message={error} onRetry={load} /> : spinner();
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={shown}
        keyExtractor={keyOf}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
        ListHeaderComponent={
          <View>
            <Text style={[styles.muted, { lineHeight: 18, paddingHorizontal: space(4), paddingBottom: space(2) }]}>
              {owner ? 'Every school. ' : ''}Threats come first. Three reports hide something until you decide. People are never told who reported them.
            </Text>
            {items.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2), paddingHorizontal: space(4), paddingBottom: space(2) }}>
                <Chip label={picking ? 'Done selecting' : 'Select'} selected={picking} onPress={() => { setPicking(!picking); setPicked(new Set()); }} />
                {reasons.length > 1 ? <Chip label="All" selected={!active} onPress={() => setFilter(null)} /> : null}
                {reasons.length > 1 ? reasons.map((r) => <Chip key={r} label={REASON_LABEL[r] ?? r} selected={active === r} onPress={() => setFilter(r)} />) : null}
              </ScrollView>
            ) : null}
            {notice ? <View style={{ paddingHorizontal: space(4) }}><NoticeText>{notice}</NoticeText></View> : null}
            <RetryBar message={error} onRetry={load} />
          </View>
        }
        ListEmptyComponent={<Empty title="No open reports" body="You'll get a notification when something new comes in." />}
        renderItem={({ item }) => (
          <ReportRow
            item={item}
            school={owner ? item.school_name : null}
            open={!picking && openKey === keyOf(item)}
            picked={picking ? picked.has(keyOf(item)) : null}
            busy={busy}
            onPress={() => {
              const k = keyOf(item);
              if (!picking) return setOpenKey(openKey === k ? null : k);
              const next = new Set(picked);
              if (!next.delete(k)) next.add(k);
              setPicked(next);
            }}
            onAsk={(kind) => (kind === 'dismiss' ? run({ kind, items: [item] }) : setAsk({ kind, items: [item] }))}
          />
        )}
        contentContainerStyle={{ paddingBottom: space(24) }}
      />
      {picking ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), padding: space(4), paddingBottom: space(8), borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg }}>
          <Text style={{ flex: 1, color: colors.text }}>{chosen.length} selected</Text>
          <Button title="Dismiss" kind="secondary" disabled={!chosen.length || busy} onPress={() => setAsk({ kind: 'dismiss', items: chosen })} />
          <Button title="Take down" kind="danger" disabled={!chosen.length || busy} onPress={() => setAsk({ kind: 'hide', items: chosen })} />
        </View>
      ) : null}
      <Confirm
        visible={!!ask}
        title={
          ask?.kind === 'mute' ? `Mute ${ask.items[0].author_name ?? 'this student'} for 7 days?`
          : ask?.kind === 'dismiss' ? `Dismiss ${ask.items.length} reports?`
          : ask && ask.items.length > 1 ? `Take down ${ask.items.length} items?` : 'Take this down?'
        }
        body={
          ask?.kind === 'mute' ? "They can still read, but can't post, reply or message until then. They'll see when it ends. The report stays open."
          : ask?.kind === 'dismiss' ? 'Everything stays up, and the people who reported it are told it was checked.'
          : 'Other students stop seeing it, and the person who shared it is told it broke the Community Guidelines.'
        }
        confirmLabel={ask?.kind === 'mute' ? 'Mute' : ask?.kind === 'dismiss' ? 'Dismiss' : 'Take down'}
        destructive={ask?.kind !== 'dismiss'}
        onCancel={() => setAsk(null)}
        onConfirm={() => ask && run(ask)}
      />
    </View>
  );
}

function ReportRow({ item, school, open, picked, busy, onPress, onAsk }: {
  item: QueueItem; school: string | null; open: boolean; picked: boolean | null; busy: boolean; onPress: () => void; onAsk: (kind: Ask['kind']) => void;
}) {
  const urls = useSignedUrls((item.bucket ?? 'post-images') as Bucket, item.images);
  const urgent = item.reasons.includes('threat');
  const target =
    item.post_id ? `/post/${item.post_id}`
    : item.target_type === 'profile' ? `/user/${item.target_id}`
    : item.target_type === 'group' ? `/group/${item.target_id}`
    : item.target_type === 'listing' ? `/market/${item.target_id}`
    : item.target_type === 'event' ? `/event/${item.target_id}`
    : null;
  const canMute = !!item.author_id && !item.anonymous && item.author_role !== 'owner' && !item.author_banned;
  const record = [
    item.author_hidden ? `${item.author_hidden} other ${item.author_hidden === 1 ? 'item' : 'items'} taken down` : 'Nothing else taken down',
    item.author_mutes ? `muted ${item.author_mutes} ${item.author_mutes === 1 ? 'time' : 'times'}` : 'never muted',
    item.author_banned ? 'banned' : null,
    item.author_muted_until ? `muted until ${new Date(item.author_muted_until).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : null,
  ].filter(Boolean).join(' · ');
  return (
    <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line, backgroundColor: open ? colors.card : undefined }}>
      <Pressable
        accessibilityRole={picked === null ? 'button' : 'checkbox'}
        accessibilityState={picked === null ? { expanded: open } : { checked: picked }}
        onPress={onPress}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), minHeight: 72 }}>
        {picked !== null ? (
          <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: picked ? colors.primary : colors.muted, backgroundColor: picked ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {picked ? <Icon name={icons.check} size={14} color={colors.primaryText} /> : null}
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: urgent ? colors.danger : colors.warning }}>
            {item.reasons.map((r) => REASON_LABEL[r] ?? r).join(', ')}{item.hidden ? ' · hidden for now' : ''}
          </Text>
          <Text numberOfLines={open ? undefined : 1} style={{ color: colors.text, fontSize: 15, lineHeight: 21 }}>{item.preview || (item.images.length ? 'Photo, no text' : 'No text')}</Text>
          <Text numberOfLines={open ? undefined : 1} style={styles.muted}>
            {[TYPE_LABEL[item.target_type], item.anonymous ? 'Anonymous author' : item.author_name ?? 'Deleted account', item.report_count > 1 ? `${item.report_count} reports` : null, timeAgo(item.last_reported), school].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {!open && urls[0] ? <Image source={{ uri: urls[0] }} accessibilityLabel="Has a photo" style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: colors.surface }} contentFit="cover" /> : null}
        {picked === null ? <Icon name={open ? icons.chevronDown : icons.chevron} size={18} color={colors.muted} /> : null}
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: space(4), paddingBottom: space(4), gap: space(3) }}>
          {urls.length ? (
            <ScrollView horizontal contentContainerStyle={{ gap: space(2) }}>
              {urls.map((u, i) => (u ? <Image key={i} source={{ uri: u }} accessibilityLabel={`Reported photo ${i + 1} of ${urls.length}`} style={{ width: 180, height: 240, borderRadius: radius, backgroundColor: colors.surface }} contentFit="contain" /> : null))}
            </ScrollView>
          ) : null}
          {item.target_type === 'message' ? <MessageContext id={item.target_id} /> : null}
          {item.details.map((d, i) => <Text key={i} style={[styles.muted, { fontStyle: 'italic' }]}>Reporter's note: “{d}”</Text>)}
          <View style={{ gap: 2 }}>
            {item.author_id && item.author_name ? (
              <Text accessibilityRole="link" onPress={() => router.push(`/user/${item.author_id}`)} style={{ color: colors.primary, fontWeight: '600', paddingVertical: space(1) }}>
                {item.author_name}{item.author_handle ? ` @${item.author_handle}` : ''}
              </Text>
            ) : null}
            {!item.anonymous && item.author_id ? <Text style={styles.muted}>{record}</Text> : null}
            {item.posted_at ? <Text style={styles.muted}>Shared {timeAgo(item.posted_at)}</Text> : null}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {!item.hidden || item.target_type === 'profile' ? <Button title={item.target_type === 'profile' ? 'Clear their text' : item.target_type === 'honor' ? 'Remove award' : 'Take down'} kind="danger" disabled={busy} onPress={() => onAsk('hide')} /> : <Button title="Keep hidden" kind="danger" disabled={busy} onPress={() => onAsk('hide')} />}
            <Button title={item.hidden ? 'Close report only' : 'Dismiss'} kind="secondary" disabled={busy} onPress={() => onAsk('dismiss')} />
            {canMute ? <Button title="Mute 7 days" kind="secondary" disabled={busy} onPress={() => onAsk('mute')} /> : null}
            {target ? <Button title="Open" kind="ghost" onPress={() => router.push(target as never)} /> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

// Who did what, newest first, with Undo on anything still hidden.
function History({ onChanged }: { onChanged: () => void }) {
  const { profile } = useSession();
  const [rows, setRows] = useState<LogEntry[] | null>(null);
  const [hiddenOnly, setHiddenOnly] = useState(false);
  const [more, setMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async (before?: number) => {
    const { data, error: e } = await supabase.rpc('audit_entries', { p_before: before ?? null, p_limit: 50 });
    if (e) return setError(friendlyError(e));
    setError(null);
    const list = (data ?? []) as LogEntry[];
    setMore(list.length === 50);
    setRows((cur) => (before ? [...(cur ?? []), ...list] : list));
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  async function undo(r: LogEntry) {
    const { error: e } = await supabase.rpc('mod_set_hidden', { p_target_type: r.target_type, p_target_id: r.target_id, p_hidden: false });
    if (e) return setError(friendlyError(e));
    await load();
    onChanged();
  }
  if (!rows) return error ? <LoadFailed message={error} onRetry={() => load()} /> : spinner();
  // One item can be hidden and restored several times; Undo sits on its latest "hide" only.
  const latest = new Set<string>();
  const canUndo = new Set<number>();
  for (const r of rows) {
    if (r.action !== 'hide' || !r.target_id || latest.has(r.target_id)) continue;
    latest.add(r.target_id);
    if (r.hidden_now) canUndo.add(r.id);
  }
  const shown = hiddenOnly ? rows.filter((r) => canUndo.has(r.id)) : rows;
  return (
    <FlatList
      data={shown}
      keyExtractor={(r) => String(r.id)}
      refreshControl={<RefreshControl refreshing={false} onRefresh={() => load()} />}
      ListHeaderComponent={
        <View>
          <View style={{ flexDirection: 'row', gap: space(2), paddingHorizontal: space(4), paddingBottom: space(2) }}>
            <Chip label="Everything" selected={!hiddenOnly} onPress={() => setHiddenOnly(false)} />
            <Chip label="Still hidden" selected={hiddenOnly} onPress={() => setHiddenOnly(true)} />
          </View>
          <RetryBar message={error} onRetry={() => load()} />
        </View>
      }
      renderItem={({ item }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(4), paddingVertical: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: colors.text, lineHeight: 20 }}><Text style={{ fontWeight: '700' }}>{item.actor_name}</Text> {describeEntry(item)}</Text>
            <Text style={styles.muted}>{[timeAgo(item.created_at), profile?.role === 'owner' ? item.school_name : null].filter(Boolean).join(' · ')}</Text>
          </View>
          {canUndo.has(item.id) ? <Button title="Undo" kind="secondary" onPress={() => undo(item)} /> : null}
        </View>
      )}
      ListEmptyComponent={<Empty title={hiddenOnly ? 'Nothing is hidden' : 'No actions yet'} />}
      ListFooterComponent={more && rows.length ? <Button title="Show older" kind="ghost" onPress={() => load(rows[rows.length - 1].id)} style={{ margin: space(4) }} /> : undefined}
      contentContainerStyle={{ paddingBottom: space(24) }}
    />
  );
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
      <View>
        <Button title="Show messages around it" kind="secondary" onPress={show} />
        <Text style={[styles.muted, { fontSize: 12, marginTop: space(1) }]}>Shows 5 messages before and after. Opening it is logged.</Text>
        <ErrorText>{error}</ErrorText>
      </View>
    );
  return (
    <View style={{ gap: space(1), padding: space(3), borderRadius: 10, backgroundColor: colors.surface }}>
      {rows.map((r) => (
        <Text key={r.id} style={{ color: colors.text, fontWeight: r.is_reported ? '700' : '400', fontSize: 14 }}>
          {r.sender_name ?? 'Student'}: {r.body ?? (r.has_media ? '[photo, video or file]' : '')}{r.is_reported ? '  (reported)' : ''}
        </Text>
      ))}
    </View>
  );
}
