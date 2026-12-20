import { Text, View } from 'react-native';
import { colors, space } from '@/constants/theme';
import type { Profile } from '@/lib/types';
import { Avatar } from './Avatar';
import { Badge } from './ui';

export function ProfileHeader({ p, schoolName }: { p: Profile; schoolName?: string }) {
  const line = [p.class_year ? `Class of ${p.class_year}` : null, p.major].filter(Boolean).join(' · ');
  return (
    <View style={{ alignItems: 'center', padding: space(5) }}>
      <Avatar path={p.avatar_path} name={p.display_name} size={88} />
      <Text style={{ fontSize: 22, fontWeight: '700', color: colors.text, marginTop: space(3) }}>{p.display_name}</Text>
      {p.role === 'ambassador' ? <View style={{ marginTop: space(1.5) }}><Badge text="Student ambassador" /></View> : null}
      {line ? <Text style={{ color: colors.muted, marginTop: space(1.5) }}>{line}</Text> : null}
      {schoolName ? <Text style={{ color: colors.muted, marginTop: 2 }}>{schoolName}</Text> : null}
      {p.bio ? <Text style={{ color: colors.text, marginTop: space(3), textAlign: 'center', lineHeight: 20 }}>{p.bio}</Text> : null}
    </View>
  );
}
