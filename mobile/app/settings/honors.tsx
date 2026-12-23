import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/Text';
import { VerifiedMark } from '@/components/Pages';
import { Button, Card, Chip, Confirm, ErrorText, Field, RetryBar, SectionTitle, styles } from '@/components/ui';
import { colors, space } from '@/constants/theme';
import { friendlyError } from '@/lib/errors';
import { myMemberships } from '@/lib/groups';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import type { Honor, HonorKind, HonorLevel, Membership } from '@/lib/types';

const KINDS: { key: HonorKind; label: string }[] = [
  { key: 'championship', label: 'Championship' },
  { key: 'award', label: 'Award' },
  { key: 'honor', label: 'Honor' },
];
const LEVELS: { key: HonorLevel; label: string }[] = [
  { key: 'school', label: 'School' },
  { key: 'conference', label: 'Conference' },
  { key: 'regional', label: 'Regional' },
  { key: 'state', label: 'State' },
  { key: 'national', label: 'National' },
];

// Students add their own awards. A captain, club leader or ambassador can confirm them, which adds the verified mark.
export default function Honors() {
  const { profile } = useSession();
  const [loaded, setLoaded] = useState<Honor[] | null>(null);
  const [groups, setGroups] = useState<Membership[]>([]);
  const [kind, setKind] = useState<HonorKind>('championship');
  const [title, setTitle] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [level, setLevel] = useState<HonorLevel | null>('state');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [del, setDel] = useState<Honor | null>(null);

  const load = useCallback(async () => {
    try {
      const [{ data, error: e }, pages] = await Promise.all([
        supabase.from('profile_honors').select('*, group:groups(id, name)').eq('user_id', profile!.id).order('created_at', { ascending: false }),
        myMemberships(profile!.id),
      ]);
      if (e) throw e;
      setLoaded((data ?? []) as unknown as Honor[]);
      setGroups(pages.filter((m) => m.group!.kind === 'team' || m.group!.kind === 'club'));
      setLoadError(null);
    } catch (e) {
      setLoadError(friendlyError(e));
    }
  }, [profile]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function add() {
    setError(null);
    if (title.trim().length < 2) return setError('Describe the award, like "State Champion, Women\'s Soccer".');
    const y = year ? Number(year) : null;
    if (year && (!y || y < 1990 || y > 2100)) return setError('Year should look like 2025.');
    setBusy(true);
    const { error } = await supabase.from('profile_honors').insert({ kind, title: title.trim(), year: y, level, group_id: groupId });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setTitle('');
    load();
  }

  async function remove() {
    const h = del!;
    setDel(null);
    const { error } = await supabase.from('profile_honors').delete().eq('id', h.id);
    if (error) setError(friendlyError(error));
    load();
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingVertical: space(4) }} keyboardShouldPersistTaps="handled">
      <Card style={{ marginHorizontal: space(4), padding: space(4) }}>
        <Text style={[styles.label, { fontSize: 16 }]}>Add an award</Text>
        <View style={{ flexDirection: 'row', gap: space(2), marginBottom: space(3) }}>
          {KINDS.map((k) => (
            <Chip key={k.key} label={k.label} selected={kind === k.key} onPress={() => setKind(k.key)} />
          ))}
        </View>
        <Field label="Title" value={title} onChangeText={setTitle} placeholder={kind === 'championship' ? "State Champion, Women's Soccer" : "Dean's List, Fall 2026"} maxLength={100} />
        <Field label="Year" value={year} onChangeText={(t) => setYear(t.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={4} />
        <Text style={styles.label}>Level</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(3) }}>
          {LEVELS.map((l) => (
            <Chip key={l.key} label={l.label} selected={level === l.key} onPress={() => setLevel(level === l.key ? null : l.key)} />
          ))}
        </View>
        {groups.length ? (
          <>
            <Text style={styles.label}>Earned with</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginBottom: space(2) }}>
              {groups.map((m) => (
                <Chip key={m.group_id} label={m.group!.name} selected={groupId === m.group_id} onPress={() => setGroupId(groupId === m.group_id ? null : m.group_id)} />
              ))}
            </View>
            <Text style={[styles.hint, { marginBottom: space(3) }]}>Pick a team or club so its captain or leader can verify it.</Text>
          </>
        ) : loaded === null ? null : (
          <Text style={[styles.hint, { marginBottom: space(3) }]}>Join a team or club to have its captain verify this. Ambassadors can verify any award.</Text>
        )}
        <ErrorText>{error}</ErrorText>
        <Button title="Add to profile" onPress={add} loading={busy} />
      </Card>

      <SectionTitle>{loaded ? `On your profile (${loaded.length})` : 'On your profile'}</SectionTitle>
      <RetryBar message={loadError} onRetry={load} />
      {loaded === null && !loadError ? <ActivityIndicator style={{ marginTop: space(4) }} color={colors.primary} /> : null}
      {loaded?.length === 0 ? <Text style={[styles.muted, { paddingHorizontal: space(4), paddingVertical: space(2) }]}>Nothing yet. Awards you add show up here and on your profile.</Text> : null}
      {(loaded ?? []).map((h) => (
        <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4), paddingVertical: space(3), backgroundColor: colors.card, borderBottomWidth: 1, borderColor: colors.border }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
              <Text style={{ fontWeight: '600', color: colors.text, flexShrink: 1 }}>{h.title}</Text>
              {h.verified_at ? <VerifiedMark size={14} /> : null}
            </View>
            <Text style={styles.muted}>{[h.year, h.group?.name, h.verified_at ? 'Verified' : 'Waiting for verification'].filter(Boolean).join(' · ')}</Text>
          </View>
          <Pressable onPress={() => setDel(h)} hitSlop={10} accessibilityRole="button" accessibilityLabel={`Remove ${h.title}`}>
            <Text style={{ color: colors.danger, fontWeight: '600' }}>Remove</Text>
          </Pressable>
        </View>
      ))}
      <Text style={[styles.muted, { padding: space(4) }]}>To change an award, remove it and add it again. It will need to be verified again.</Text>
      <Confirm visible={!!del} title="Remove this award?" confirmLabel="Remove" destructive onCancel={() => setDel(null)} onConfirm={remove} />
    </ScrollView>
  );
}
