import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/Text';
import { colors, space } from '@/constants/theme';
import { STATUS } from '@/lib/suggestions';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/time';
import type { Suggestion } from '@/lib/types';
import { Badge, Icon, icons } from './ui';

export function SuggestionCard({ s, voted, linkToDetail = true }: { s: Suggestion; voted: boolean; linkToDetail?: boolean }) {
  const { profile } = useSession();
  const [isVoted, setVoted] = useState(voted);
  const [count, setCount] = useState(s.vote_count);

  async function toggle() {
    const next = !isVoted;
    setVoted(next);
    setCount((c) => c + (next ? 1 : -1));
    const { error } = next
      ? await supabase.from('suggestion_votes').insert({ suggestion_id: s.id, user_id: profile!.id })
      : await supabase.from('suggestion_votes').delete().eq('suggestion_id', s.id).eq('user_id', profile!.id);
    if (error) {
      setVoted(!next);
      setCount((c) => c + (next ? -1 : 1));
    }
  }

  const st = STATUS[s.status];
  return (
    <View style={{ paddingHorizontal: space(4), paddingVertical: space(4), flexDirection: 'row', gap: space(3), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line }}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityState={{ selected: isVoted }} accessibilityLabel={`${isVoted ? 'Remove upvote' : 'Upvote'}, ${count} vote${count === 1 ? '' : 's'}`} style={{ alignItems: 'center', width: 48, minHeight: 48 }}>
        <Icon name={isVoted ? icons.upFill : icons.up} size={30} color={isVoted ? colors.accentInk : colors.muted} />
        <Text style={{ fontWeight: '700', color: isVoted ? colors.accentInk : colors.text, marginTop: 2, fontVariant: ['tabular-nums'] }}>{count}</Text>
      </Pressable>
      <Pressable accessibilityRole={linkToDetail ? 'link' : undefined} style={{ flex: 1 }} disabled={!linkToDetail} onPress={() => router.push(`/suggestion/${s.id}`)}>
        <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap', marginBottom: space(1.5) }}>
          <Badge text={st.label} color={st.color} />
          {s.hidden ? <Badge text="Hidden" color={colors.warning} /> : null}
          {s.flagged ? <Badge text="Flagged" color={colors.warning} /> : null}
        </View>
        <Text style={{ fontSize: 16, fontWeight: '600', color: colors.text }}>{s.title}</Text>
        {s.body ? <Text numberOfLines={linkToDetail ? 3 : undefined} style={{ color: colors.text, marginTop: space(1), fontSize: 15, lineHeight: 21 }}>{s.body}</Text> : null}
        <Text style={{ color: colors.muted, fontSize: 13, marginTop: space(2) }}>
          {s.anonymous ? 'Anonymous' : s.author?.display_name || 'Student'} · {timeAgo(s.created_at)}
        </Text>
        {s.admin_response ? (
          <View style={{ marginTop: space(3), padding: space(3), backgroundColor: colors.bg, borderRadius: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>What the administration said</Text>
            <Text style={{ color: colors.text, marginTop: 2 }} numberOfLines={linkToDetail ? 2 : undefined}>{s.admin_response}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}
