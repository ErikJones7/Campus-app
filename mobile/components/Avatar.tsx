import { Image } from 'expo-image';
import { View } from 'react-native';
import { Text } from '@/components/Text';
import { colors } from '@/constants/theme';
import { useSignedUrls } from '@/lib/images';

export function Avatar({ path, name, size = 40, anonymous }: { path?: string | null; name?: string | null; size?: number; anonymous?: boolean }) {
  const [url] = useSignedUrls('avatars', [anonymous ? null : path]);
  const initials = anonymous
    ? '?'
    : (name || '?')
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
  if (url) return <Image source={{ uri: url }} accessibilityLabel={name ? `${name}'s profile picture` : 'Profile picture'} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: anonymous ? colors.muted : colors.chip, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: anonymous ? '#fff' : colors.primary, fontWeight: '700', fontSize: size * 0.38 }}>{initials}</Text>
    </View>
  );
}
